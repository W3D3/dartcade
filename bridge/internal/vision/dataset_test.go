package vision

import (
	"io"
	"math"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// A dataset recorded from the synthetic rig: one dart, its frames written (Add writes them in the
// background, record.json last).
func recordOne(t *testing.T, dir string, tip Point) (*Dataset, Record, []*SynthCamera) {
	t.Helper()
	rng := rand.New(rand.NewPCG(21, 22))
	rig := SynthRig(320, 180)
	ds, err := OpenDataset(dir)
	if err != nil {
		t.Fatal(err)
	}
	rec := ds.Add(time.Now(), 0, calibrations(rig), render(rig, nil, rng), render(rig, []SynthDart{{Tip: tip}}, rng), nil)
	for deadline := time.Now().Add(5 * time.Second); time.Now().Before(deadline); time.Sleep(10 * time.Millisecond) {
		if files, _ := filepath.Glob(filepath.Join(dir, rec.ID, "*")); len(files) == 7 {
			return ds, *rec, rig
		}
	}
	t.Fatal("frames not written")
	return nil, Record{}, nil
}

func TestClicksMakeTheLabel(t *testing.T) {
	tip := Point{-0.4, 0.3}
	ds, rec, rig := recordOne(t, t.TempDir(), tip)
	// Camera 0 a pixel off one way, camera 1 a pixel off the other: the label is their mean
	px0, px1 := rig[0].Board.Apply(tip), rig[1].Board.Apply(tip)
	if _, err := ds.Click(rec.ID, 0, Point{px0.X + 1, px0.Y}); err != nil {
		t.Fatal(err)
	}
	got, err := ds.Click(rec.ID, 1, Point{px1.X - 1, px1.Y})
	if err != nil {
		t.Fatal(err)
	}
	// A pixel at 320×180 is about 2 mm on the board
	if mm := math.Hypot(got.Label.Tip.X-tip.X, got.Label.Tip.Y-tip.Y) * MMPerUnit; mm > 2.5 || got.Label.Segment != SegmentAt(tip).Name {
		t.Errorf("label %+v, %.2f mm off", got.Label, mm)
	}
	// A second click on camera 0 replaces its first
	got, _ = ds.Click(rec.ID, 0, px0)
	if len(got.Label.Clicks) != 2 {
		t.Errorf("clicks %+v", got.Label.Clicks)
	}
	if _, err := ds.Click(rec.ID, 7, px0); err == nil {
		t.Error("clicked a camera the record doesn't have")
	}
	// Marked a miss, then cleared
	if got, _ = ds.Mark(rec.ID, LabelMiss); got.Label.Kind != LabelMiss || got.Label.Clicks != nil {
		t.Errorf("miss %+v", got.Label)
	}
	if got, _ = ds.Mark(rec.ID, ""); got.Label != nil {
		t.Errorf("cleared %+v", got.Label)
	}
}

func TestLabelPageServesARecordedDataset(t *testing.T) {
	ds, rec, rig := recordOne(t, t.TempDir(), Point{0.02, 0.6})
	srv := httptest.NewServer(LabelHandler(ds))
	defer srv.Close()
	get := func(path string) (int, string) {
		res, err := http.Get(srv.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		body, _ := io.ReadAll(res.Body)
		return res.StatusCode, string(body)
	}
	if code, body := get("/api/records"); code != 200 || !strings.Contains(body, rec.ID) {
		t.Errorf("records: %d %s", code, body)
	}
	if code, body := get("/rec/" + rec.ID + "/after/2"); code != 200 || !strings.HasPrefix(body, "\x89PNG") {
		t.Errorf("frame: %d", code)
	}
	for _, path := range []string{"/rec/..%2Fdataset.json/after/0", "/rec/" + rec.ID + "/record.json/0", "/rec/nope/after/0"} {
		if code, _ := get(path); code != 404 {
			t.Errorf("%s: %d, want 404", path, code)
		}
	}
	post(t, srv.URL+"/api/click", map[string]any{"id": rec.ID, "cam": 2, "pixel": rig[2].Board.Apply(Point{0.02, 0.6})})
	if got := ds.Records()[0].Label; got == nil || got.Segment != "T20" {
		t.Errorf("label %+v", got)
	}
}
