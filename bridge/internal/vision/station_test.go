package vision

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
)

// The prototype as on a board, with synthetic frames streamed in place of ffmpeg's: calibrate each
// camera through the page's API, throw a dart, see it on the page, label it, find its recording.
func TestStationScoresAndRecordsADart(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	rig := SynthRig(320, 180)
	var darts atomic.Pointer[[]SynthDart]
	darts.Store(&[]SynthDart{})
	cams := make([]*Camera, len(rig))
	for i, rc := range rig {
		cams[i] = newCamera(Device{Name: fmt.Sprint("cam", i), Input: fmt.Sprint("cam", i)}, Size{320, 180, 30})
		r, w := io.Pipe()
		go cams[i].read(r)
		go func() {
			rng := rand.New(rand.NewPCG(uint64(i), 9))
			for ctx.Err() == nil {
				w.Write(rc.Render(*darts.Load(), 1, 2, rng).Pix)
				time.Sleep(10 * time.Millisecond)
			}
			w.Close()
		}()
	}
	dir := t.TempDir()
	data, err := OpenDataset(filepath.Join(dir, "rec"))
	if err != nil {
		t.Fatal(err)
	}
	st, err := NewStation(cams, filepath.Join(dir, "state", "vision.json"), data, 0) // a state dir not made yet
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(st.Handler())
	defer srv.Close()
	go st.Run(ctx, 20*time.Millisecond)

	for i, rc := range rig {
		var clicks []Point
		for _, p := range CalibrationPoints() {
			clicks = append(clicks, rc.Board.Apply(p))
		}
		post(t, srv.URL+"/api/calibrate", map[string]any{"cam": i, "clicks": clicks})
	}
	type state struct {
		Phase   string     `json:"phase"`
		Records []Record   `json:"records"`
		Cams    []camState `json:"cams"`
	}
	waitFor := func(what string, ok func(state) bool) state {
		t.Helper()
		for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
			var s state
			res, err := http.Get(srv.URL + "/api/state")
			if err != nil {
				t.Fatal(err)
			}
			json.NewDecoder(res.Body).Decode(&s)
			res.Body.Close()
			if ok(s) {
				return s
			}
		}
		t.Fatalf("timed out waiting for %s", what)
		return state{}
	}
	s := waitFor("the empty board", func(s state) bool { return s.Phase == "ready: throw" })
	if !s.Cams[2].Calibrated || s.Cams[2].ErrorPx > 1e-6 {
		t.Errorf("camera 2: %+v", s.Cams[2])
	}

	tip := Point{0.02, 0.6}
	darts.Store(&[]SynthDart{{Tip: tip}})
	s = waitFor("the dart", func(s state) bool { return len(s.Records) == 1 })
	if d := s.Records[0].Detected; d == nil || d.Segment != "T20" || len(d.Sightings) != 3 {
		t.Errorf("dart %+v", d)
	}
	darts.Store(&[]SynthDart{{Tip: tip}, {Tip: Point{-0.789, -0.573}, Turn: 0.2}})
	s = waitFor("the second dart", func(s state) bool { return len(s.Records) == 2 })
	if d := s.Records[1].Detected; d == nil || d.Segment != "D16" || s.Records[1].Index != 1 {
		t.Errorf("second dart %+v", s.Records[1])
	}

	first, second := s.Records[0].ID, s.Records[1].ID
	post(t, srv.URL+"/api/click", map[string]any{"id": first, "cam": 0, "pixel": rig[0].Board.Apply(tip)})
	post(t, srv.URL+"/api/click", map[string]any{"id": first, "cam": 1, "pixel": rig[1].Board.Apply(tip)})
	post(t, srv.URL+"/api/mark", map[string]any{"id": second, "kind": LabelMiss})

	var files []string
	for deadline := time.Now().Add(5 * time.Second); len(files) < 14 && time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
		files, _ = filepath.Glob(filepath.Join(data.Dir(), "*", "*"))
	}
	if len(files) != 14 { // per record: before and after of each camera, and record.json
		t.Errorf("recorded %v", files)
	}
	// What a later session (or the labelling page) reads back
	again, err := OpenDataset(data.Dir())
	if err != nil {
		t.Fatal(err)
	}
	recs := again.Records()
	if len(recs) != 2 || recs[0].Label == nil || len(recs[0].Label.Clicks) != 2 || recs[0].ErrorMM() > 2 || recs[1].Label == nil || recs[1].Label.Kind != LabelMiss {
		t.Errorf("read back %+v", recs)
	}
}

func post(t *testing.T, url string, body any) {
	t.Helper()
	raw, _ := json.Marshal(body)
	res, err := http.Post(url, "application/json", bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode >= 300 {
		msg, _ := io.ReadAll(res.Body)
		t.Fatalf("%s: %d %s", url, res.StatusCode, msg)
	}
}
