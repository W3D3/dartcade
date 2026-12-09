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
	"time"
)

// The real-data benchmark: the detector on labelled darts, from a dataset recorded by `bridge vision
// --record` (raw camera frames, each record's own calibration, tips clicked by a person) or from
// the admin page's sample export (<id>/before-<cam>.jpg, <id>/after-<cam>.jpg, labels.jsonl). The
// export's stills are warped top-down onto the board (px = W/2 + x·W/3, py = W/2 − y·W/3), so every
// camera's homography is that one map: it measures the tip finding and fusion on real photographs,
// not our calibration.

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

// benchCase is one labelled dart, from either layout.
type benchCase struct {
	id               string
	load             func() (before, after []*image.Gray, err error)
	empty            func() ([]*image.Gray, error) // the board before the visit's first dart; nil: unknown
	homs             []Homography                  // nil: warped stills, whatever their width
	rings            Rings
	tip              *Point // the label's position, if it has one
	segment          string
	tier, day, group string
}

// BenchResult is the detector on one labelled dart.
type BenchResult struct {
	ID               string
	Tier, Day, Group string
	Label            string // the label's segment
	LabelTip         *Point // the label's position, if it has one
	Found            bool
	Tip              Point  // the detector's, if found
	Segment          string // the detector's, if found
	Right            bool
	ErrorMM          float64 // the tip's distance from the label's; NaN without both
	Sightings        []Sighting
	Homographies     []Homography
	Rings            Rings
	load             func() (before, after []*image.Gray, err error)
}

// RunBench runs the detector over every labelled dart in dir: a dataset recorded by `bridge vision
// --record` (it has dataset.json; its tip and segment labels count) or an admin sample export.
func RunBench(dir string, threshold uint8, minArea int) ([]BenchResult, error) {
	var cases []benchCase
	var err error
	if _, statErr := os.Stat(filepath.Join(dir, "dataset.json")); statErr == nil {
		cases, err = datasetCases(dir)
	} else {
		cases, err = exportCases(dir)
	}
	if err != nil {
		return nil, err
	}
	var out []BenchResult
	for _, c := range cases {
		before, after, err := c.load()
		if err != nil {
			return nil, err
		}
		homs := c.homs
		if homs == nil {
			homs = slices.Repeat([]Homography{WarpedStill(before[0].Rect.Dx())}, len(before))
		}
		det, err := NewDetector(homs, c.rings)
		if err != nil {
			return nil, err
		}
		det.Threshold, det.MinArea = threshold, minArea
		var empty []*image.Gray
		if c.empty != nil {
			if empty, err = c.empty(); err != nil {
				return nil, err
			}
		}
		tip, seen, found := det.Locate(before, after, empty)
		r := BenchResult{
			ID: c.id, Tier: c.tier, Day: c.day, Group: c.group, Label: normaliseName(c.segment), LabelTip: c.tip,
			Found: found, Sightings: seen, Homographies: homs, Rings: c.rings, ErrorMM: math.NaN(), load: c.load,
		}
		if found {
			r.Tip, r.Segment = tip, c.rings.SegmentAt(tip).Name
			r.Right = r.Segment == r.Label
			if c.tip != nil {
				r.ErrorMM = dist(tip, *c.tip) * MMPerUnit
			}
		}
		out = append(out, r)
	}
	return out, nil
}

// WriteSummary writes the tallies: per tier, then per day and per game or session (numbered, not
// named).
func WriteSummary(w io.Writer, results []BenchResult) {
	tiers, days, groups := map[string]*Tally{}, map[string]*Tally{}, map[string]*Tally{}
	var tierOrder, dayOrder, groupOrder []string
	group := func(m map[string]*Tally, order *[]string, k string) *Tally {
		if m[k] == nil {
			m[k] = &Tally{}
			*order = append(*order, k)
		}
		return m[k]
	}
	for _, r := range results {
		for _, t := range []*Tally{group(tiers, &tierOrder, r.Tier), group(days, &dayOrder, r.Day), group(groups, &groupOrder, r.Group)} {
			t.add(r.Found, r.Right, r.ErrorMM, r.LabelTip != nil)
		}
	}
	for _, k := range tierOrder {
		fmt.Fprintf(w, "%-10s %s\n", k, tiers[k])
	}
	fmt.Fprintln(w, "by day:")
	for _, d := range dayOrder {
		fmt.Fprintf(w, "  %s %s\n", d, days[d])
	}
	fmt.Fprintln(w, "by game or session:")
	for i, g := range groupOrder {
		fmt.Fprintf(w, "  %-8s %s\n", fmt.Sprint("#", i+1), groups[g])
	}
}

// exportCases is an admin sample export's darts.
func exportCases(dir string) ([]benchCase, error) {
	samples, err := LoadSamples(dir)
	if err != nil {
		return nil, err
	}
	var cases []benchCase
	for _, s := range samples {
		if s.Final == nil {
			continue
		}
		cases = append(cases, benchCase{
			id: s.ID, load: func() ([]*image.Gray, []*image.Gray, error) { return s.stills(dir) },
			rings: StandardRings, tip: s.Final.Coords, segment: s.Final.Segment,
			tier: s.tier(), day: s.CapturedAt[:min(10, len(s.CapturedAt))], group: s.Game,
		})
	}
	return cases, nil
}

// datasetCases is a recorded dataset's darts with a clicked tip or a typed segment (misses and
// non-darts are left out: the detector is measured on where it puts a dart; a typed segment counts
// for the segment only). A session is a run of records less than ten
// minutes apart.
func datasetCases(dir string) ([]benchCase, error) {
	ds, err := OpenDataset(dir)
	if err != nil {
		return nil, err
	}
	var cases []benchCase
	var last time.Time
	session := 0
	records := ds.Records()
	frames := func(id, phase string, cams int) (out []*image.Gray, err error) {
		for cam := range cams {
			g, err := readGray(ds.FramePath(id, phase, cam))
			if err != nil {
				return nil, err
			}
			out = append(out, g)
		}
		return out, nil
	}
	for p, r := range records {
		// The visit's first record, whose before is the empty board: back while the darts count down
		first := p
		for first > 0 && records[first-1].Index <= records[first].Index && records[first].At.Sub(records[first-1].At) < time.Minute {
			first--
		}
		if r.At.Sub(last) > 10*time.Minute {
			session++
		}
		last = r.At
		if r.Label == nil || r.Label.Kind != LabelTip && r.Label.Kind != LabelSegment {
			continue
		}
		cases = append(cases, benchCase{
			id: r.ID,
			load: func() (before, after []*image.Gray, err error) {
				if before, err = frames(r.ID, "before", len(r.Homographies)); err != nil {
					return nil, nil, err
				}
				after, err = frames(r.ID, "after", len(r.Homographies))
				return before, after, err
			},
			empty: func() ([]*image.Gray, error) { return frames(records[first].ID, "before", len(r.Homographies)) },
			homs:  r.Homographies, rings: r.Board(), tip: r.Label.Tip, segment: r.Label.Segment,
			tier: r.Label.Kind, day: r.At.Format("2006-01-02"), group: fmt.Sprint(session),
		})
	}
	return cases, nil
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
