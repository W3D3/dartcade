package vision

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"image/jpeg"
	"image/png"
	"io"
	"math"
	"os"
	"path/filepath"
	"strings"
)

// WriteJUnit writes results as a JUnit report, one test case per dart (class: its label's tier):
// a dart found in the wrong segment, or not found, fails.
func WriteJUnit(w io.Writer, results []BenchResult) error {
	type failure struct {
		Message string `xml:"message,attr"`
		Text    string `xml:",chardata"`
	}
	type testCase struct {
		Class   string   `xml:"classname,attr"`
		Name    string   `xml:"name,attr"`
		Failure *failure `xml:"failure,omitempty"`
	}
	type suite struct {
		XMLName  xml.Name   `xml:"testsuite"`
		Name     string     `xml:"name,attr"`
		Tests    int        `xml:"tests,attr"`
		Failures int        `xml:"failures,attr"`
		Cases    []testCase `xml:"testcase"`
	}
	s := suite{Name: "vision bench", Tests: len(results)}
	for _, r := range results {
		c := testCase{Class: "vision." + r.Tier, Name: fmt.Sprintf("%s %s", r.ID, r.Label)}
		if !r.Right {
			s.Failures++
			c.Failure = &failure{Message: r.verdict(), Text: r.verdict()}
		}
		s.Cases = append(s.Cases, c)
	}
	if _, err := io.WriteString(w, xml.Header); err != nil {
		return err
	}
	enc := xml.NewEncoder(w)
	enc.Indent("", "  ")
	if err := enc.Encode(s); err != nil {
		return err
	}
	_, err := io.WriteString(w, "\n")
	return err
}

// verdict is a line saying how the detector did on the dart.
func (r BenchResult) verdict() string {
	switch {
	case !r.Found:
		return fmt.Sprintf("no dart found, label %s", r.Label)
	case math.IsNaN(r.ErrorMM):
		return fmt.Sprintf("detected %s, label %s", r.Segment, r.Label)
	default:
		return fmt.Sprintf("detected %s, label %s, %.1f mm off", r.Segment, r.Label, r.ErrorMM)
	}
}

//go:embed report.html
var reportPage string

// WriteReport writes a page to look through the darts the detector got wrong into dir: index.html
// with the summary and every wrong dart (its cameras' frames and board view, the label, the
// detector's tip and each camera's), and the images it shows. Opened from disk, no server.
func WriteReport(dir string, results []BenchResult) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	type shown struct {
		ID, Label, Segment, Verdict string
		Found                       bool
		LabelTip                    *Point
		Tip                         Point
		Sightings                   []Sighting
		Homographies                []Homography
		Rings                       Rings
		Board                       string
		Frames                      []string
	}
	var wrong []shown
	for _, r := range results {
		if r.Right {
			continue
		}
		before, after, err := r.load()
		if err != nil {
			return err
		}
		s := shown{ID: r.ID, Label: r.Label, Segment: r.Segment, Verdict: r.verdict(), Found: r.Found, LabelTip: r.LabelTip,
			Tip: r.Tip, Sightings: r.Sightings, Homographies: r.Homographies, Rings: r.Rings, Board: r.ID + "-board.png"}
		if err := writeImage(filepath.Join(dir, s.Board), func(w io.Writer) error {
			return png.Encode(w, BoardView(before, after, r.Homographies, boardViewSize))
		}); err != nil {
			return err
		}
		for cam, img := range after {
			name := fmt.Sprintf("%s-after-%d.jpg", r.ID, cam)
			if err := writeImage(filepath.Join(dir, name), func(w io.Writer) error { return jpeg.Encode(w, img, &jpeg.Options{Quality: 90}) }); err != nil {
				return err
			}
			s.Frames = append(s.Frames, name)
		}
		wrong = append(wrong, s)
	}
	var summary strings.Builder
	WriteSummary(&summary, results)
	data, err := json.Marshal(map[string]any{"summary": summary.String(), "total": len(results), "wrong": wrong})
	if err != nil {
		return err
	}
	data = bytes.ReplaceAll(data, []byte("</"), []byte(`<\/`)) // inside a <script>
	page := strings.Replace(reportPage, "{{DATA}}", string(data), 1)
	page = strings.Replace(page, "{{ZOOM}}", string(zoomScript), 1)
	return os.WriteFile(filepath.Join(dir, "index.html"), []byte(page), 0o644)
}

func writeImage(path string, encode func(io.Writer) error) error {
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	if err := encode(f); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}
