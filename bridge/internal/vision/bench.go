package vision

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"io"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// The real-data benchmark: the detector on a directory in the admin page's sample export layout
// (<id>/before-<cam>.jpg, <id>/after-<cam>.jpg, labels.jsonl). Those stills are warped top-down
// onto the board (px = W/2 + x·W/3, py = W/2 − y·W/3), so every camera's homography is that one
// map: this measures the tip finding and fusion on real photographs, not our calibration.

// Sample is one line of labels.jsonl.
type Sample struct {
	ID         string `json:"id"`
	CapturedAt string `json:"capturedAt"`
	Game       string `json:"game"`
	Label      string `json:"label"` // autodarts, corrected_spot, corrected_segment
	Final      *struct {
		Segment string `json:"segment"`
		Coords  *Point `json:"coords"`
	} `json:"final"`
}

// WarpedStill is the homography of a warped still w pixels wide.
func WarpedStill(w int) Homography {
	f := float64(w)
	return Homography{f / 3, 0, f / 2, 0, -f / 3, f / 2, 0, 0, 1}
}

// LoadSamples reads dir's labels.jsonl.
func LoadSamples(dir string) ([]Sample, error) {
	f, err := os.Open(filepath.Join(dir, "labels.jsonl"))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var out []Sample
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	for sc.Scan() {
		var s Sample
		if err := json.Unmarshal(sc.Bytes(), &s); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, sc.Err()
}

func (s Sample) stills(dir string) (before, after []*image.Gray, err error) {
	for cam := 0; ; cam++ {
		b, errB := readGray(filepath.Join(dir, s.ID, fmt.Sprintf("before-%d.jpg", cam)))
		a, errA := readGray(filepath.Join(dir, s.ID, fmt.Sprintf("after-%d.jpg", cam)))
		if errors.Is(errB, fs.ErrNotExist) && cam > 0 {
			return before, after, nil
		}
		if errB != nil || errA != nil {
			return nil, nil, fmt.Errorf("sample %s camera %d: %v %v", s.ID, cam, errB, errA)
		}
		before, after = append(before, b), append(after, a)
	}
}

// tier is how far a label can be trusted, as the benchmark reports it.
func (s Sample) tier() string {
	if strings.HasPrefix(s.Label, "corrected") {
		return "corrected"
	}
	return "confirmed" // left as scored in a game: the scorer's answer, accepted by the player
}

// Tally is the result over a group of darts.
type Tally struct {
	Darts, Found, SegmentRight int
	ErrorsMM                   []float64 // where the label has a position
}

func (t *Tally) add(found, right bool, errMM float64, hasPos bool) {
	t.Darts++
	if found {
		t.Found++
		if right {
			t.SegmentRight++
		}
		if hasPos {
			t.ErrorsMM = append(t.ErrorsMM, errMM)
		}
	}
}

func (t Tally) String() string {
	pct := func(n int) float64 { return 100 * float64(n) / math.Max(1, float64(t.Darts)) }
	out := fmt.Sprintf("%4d darts  found %5.1f%%  segment right %5.1f%%", t.Darts, pct(t.Found), pct(t.SegmentRight))
	if len(t.ErrorsMM) > 0 {
		e := slices.Sorted(slices.Values(t.ErrorsMM))
		q := func(p float64) float64 { return e[int(p*float64(len(e)-1))] }
		out += fmt.Sprintf("  tip error median %5.1f mm  p90 %5.1f mm", q(0.5), q(0.9))
	}
	return out
}

// Bench runs det (made for warped stills) over every sample in dir and writes the tallies to w:
// per tier, then per day and per game (games numbered, not named).
func Bench(dir string, threshold uint8, minArea int, w io.Writer) error {
	samples, err := LoadSamples(dir)
	if err != nil {
		return err
	}
	tiers := map[string]*Tally{}
	days, games := map[string]*Tally{}, map[string]*Tally{}
	var dayOrder, gameOrder []string
	group := func(m map[string]*Tally, order *[]string, k string) *Tally {
		if m[k] == nil {
			m[k] = &Tally{}
			*order = append(*order, k)
		}
		return m[k]
	}
	var det *Detector
	for _, s := range samples {
		if s.Final == nil {
			continue
		}
		before, after, err := s.stills(dir)
		if err != nil {
			return err
		}
		if det == nil {
			hs := make([]Homography, len(before))
			for i := range hs {
				hs[i] = WarpedStill(before[0].Rect.Dx())
			}
			if det, err = NewDetector(hs); err != nil {
				return err
			}
			det.Threshold, det.MinArea = threshold, minArea
		}
		tip, _, found := det.Locate(before, after)
		right := found && SegmentAt(tip).Name == normaliseName(s.Final.Segment)
		var errMM float64
		hasPos := s.Final.Coords != nil
		if hasPos {
			errMM = math.Hypot(tip.X-s.Final.Coords.X, tip.Y-s.Final.Coords.Y) * MMPerUnit
		}
		for _, t := range []*Tally{
			group(tiers, new([]string), s.tier()),
			group(days, &dayOrder, s.CapturedAt[:min(10, len(s.CapturedAt))]),
			group(games, &gameOrder, s.Game),
		} {
			t.add(found, right, errMM, hasPos)
		}
	}
	for _, k := range []string{"corrected", "confirmed"} {
		if t := tiers[k]; t != nil {
			fmt.Fprintf(w, "%-10s %s\n", k, t)
		}
	}
	fmt.Fprintln(w, "by day:")
	for _, d := range dayOrder {
		fmt.Fprintf(w, "  %s %s\n", d, days[d])
	}
	fmt.Fprintln(w, "by game:")
	for i, g := range gameOrder {
		fmt.Fprintf(w, "  game %-3d %s\n", i+1, games[g])
	}
	return nil
}

// normaliseName reads the game's segment names as SegmentAt's: the inner bull is Bull, a miss
// M<n> or Miss.
func normaliseName(n string) string {
	switch n {
	case "50", "D25", "BULL":
		return "Bull"
	case "S25":
		return "25"
	}
	return n
}
