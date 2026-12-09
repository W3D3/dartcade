package vision

import (
	"fmt"
	"image/jpeg"
	"math/rand/v2"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// An admin export of synthetic warped stills: every camera's view is the board top-down, the darts
// leaning a different way in each, as Board Manager's warps show them.
func TestBenchReadsAnExport(t *testing.T) {
	dir := t.TempDir()
	rng := rand.New(rand.NewPCG(11, 12))
	cams := make([]*SynthCamera, 3)
	for i := range cams {
		lean := []Point{{0, -1}, {0.87, 0.5}, {-0.87, 0.5}}[i]
		cams[i] = &SynthCamera{Board: WarpedStill(300), Width: 300, Height: 300, Lean: lean, Rings: StandardRings}
	}
	var labels strings.Builder
	for id, tip := range []Point{{0.02, 0.6}, {-0.3, -0.2}, {0.5, 0.1}} {
		sid := fmt.Sprint(100 + id)
		os.MkdirAll(filepath.Join(dir, sid), 0o755)
		for c, cam := range cams {
			for phase, darts := range map[string][]SynthDart{"before": nil, "after": {{Tip: tip}}} {
				f, _ := os.Create(filepath.Join(dir, sid, fmt.Sprintf("%s-%d.jpg", phase, c)))
				jpeg.Encode(f, cam.Render(darts, 1, 2, rng), &jpeg.Options{Quality: 90})
				f.Close()
			}
		}
		fmt.Fprintf(&labels, `{"id":"%s","capturedAt":"2026-12-09T10:00:00Z","game":"g","label":"corrected_spot","final":{"segment":"%s","coords":{"x":%v,"y":%v}}}`+"\n",
			sid, StandardRings.SegmentAt(tip).Name, tip.X, tip.Y)
	}
	os.WriteFile(filepath.Join(dir, "labels.jsonl"), []byte(labels.String()), 0o644)

	var out strings.Builder
	results, err := RunBench(dir, 25, 20)
	if err != nil {
		t.Fatal(err)
	}
	WriteSummary(&out, results)
	if !strings.Contains(out.String(), "corrected     3 darts  found 100.0%  segment right 100.0%") {
		t.Errorf("report:\n%s", out.String())
	}
}

func TestBenchReadsARecordedDataset(t *testing.T) {
	dir := t.TempDir()
	tip := Point{0.02, 0.6}
	ds, rec, rig := recordOne(t, dir, tip)
	ds.Click(rec.ID, 0, rig[0].Board.Apply(tip))
	var out strings.Builder
	results, err := RunBench(dir, 25, 40)
	if err != nil {
		t.Fatal(err)
	}
	WriteSummary(&out, results)
	if !strings.Contains(out.String(), "tip           1 darts  found 100.0%  segment right 100.0%") {
		t.Errorf("report:\n%s", out.String())
	}
}

// A dart the detector gets wrong (labelled elsewhere): it fails in the JUnit report and is on the
// report's page with its board view and camera frames.
func TestBenchReportsTheWrongDarts(t *testing.T) {
	dir := t.TempDir()
	ds, rec, _ := recordOne(t, dir, Point{0.02, 0.6})
	ds.ClickBoard(rec.ID, Point{-0.4, -0.3}) // a person says it landed far from where it did
	results, err := RunBench(dir, 25, 40)
	if err != nil {
		t.Fatal(err)
	}
	var junit strings.Builder
	if err := WriteJUnit(&junit, results); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(junit.String(), `tests="1" failures="1"`) || !strings.Contains(junit.String(), "detected T20, label S16") {
		t.Errorf("junit:\n%s", junit.String())
	}
	out := filepath.Join(t.TempDir(), "report")
	if err := WriteReport(out, results); err != nil {
		t.Fatal(err)
	}
	page, err := os.ReadFile(filepath.Join(out, "index.html"))
	if err != nil || !strings.Contains(string(page), rec.ID) || strings.Contains(string(page), "{{DATA}}") {
		t.Errorf("page: %v", err)
	}
	for _, name := range []string{rec.ID + "-board.png", rec.ID + "-after-0.jpg", rec.ID + "-after-2.jpg"} {
		if _, err := os.Stat(filepath.Join(out, name)); err != nil {
			t.Error(err)
		}
	}
}
