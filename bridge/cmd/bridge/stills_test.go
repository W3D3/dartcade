package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"image/jpeg"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"

	"dartcade/bridge/internal/camera"
	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
	"dartcade/bridge/internal/transport"
	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

func TestTriggersStills(t *testing.T) {
	batch := func(kinds ...string) []differ.Event {
		evs := make([]differ.Event, len(kinds))
		for i, k := range kinds {
			evs[i] = differ.Event{Kind: k}
		}
		return evs
	}
	if !triggersStills(batch("bm.frame", "visit.opened", "dart.detected")) {
		t.Error("a dart should trigger stills")
	}
	if !triggersStills(batch("bm.frame", "takeout.finished")) {
		t.Error("a takeout should trigger stills")
	}
	if triggersStills(batch("bm.frame", "motion", "board.status")) {
		t.Error("telemetry should not trigger stills")
	}
}

func TestCalibrationChanged(t *testing.T) {
	status := func(st, ev string) []differ.Event {
		return []differ.Event{{Kind: "bm.frame"}, {Kind: "board.status", Data: &schema.BoardStatusData{Status: st, Event: ev}}}
	}
	if !calibrationChanged(status("Calibrating", "Calibration started")) || !calibrationChanged(status("Running", "Calibration finished")) {
		t.Error("a calibration should be noticed")
	}
	if calibrationChanged(status("Throw", "Throw detected")) || calibrationChanged([]differ.Event{{Kind: "motion"}}) {
		t.Error("not a calibration")
	}
}

// The camera source sends stills from its own frames on the same triggers as Board Manager's path:
// one per camera and the combined one on a connect (no seq), and after a dart or a takeout, tied to
// its batch and the round before.
func TestCameraSourceSendsStillsFromItsFrames(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the fake dartcade-vision is a shell script")
	}
	bin := filepath.Join(t.TempDir(), "dartcade-vision")
	if err := os.WriteFile(bin, []byte("#!/bin/sh\nread config\necho '{\"v\": 1, \"ready\": true}'\ncat > /dev/null\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	src, err := openCameras(ctx, Config{Cameras: "synthetic", VisionBin: bin}, "")
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range src.devices {
		for f, _ := c.Latest(); f == nil; f, _ = c.Latest() {
			time.Sleep(10 * time.Millisecond)
		}
	}

	stills := make(chan schema.CameraStillData, 32)
	backend := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		defer conn.CloseNow()
		conn.SetReadLimit(2 * camera.MaxBytes)
		for {
			var m struct {
				Kind string          `json:"kind"`
				Data json.RawMessage `json:"data"`
			}
			if err := wsjson.Read(ctx, conn, &m); err != nil {
				return
			}
			var st schema.CameraStillData
			if m.Kind == "camera.still" && json.Unmarshal(m.Data, &st) == nil {
				stills <- st
			}
		}
	}))
	defer backend.Close()
	tr := transport.New(transport.Config{BackendURL: "ws" + strings.TrimPrefix(backend.URL, "http"), BridgeID: "br", BootID: "bt"})
	src.attach(ctx, tr)
	tr.OnConnect(func() { src.onConnect(ctx) })
	go tr.Start(ctx) //nolint

	round := func(name string, want func(schema.CameraStillData) bool) {
		t.Helper()
		var cams []int
		for len(cams) < camera.MaxCameras+1 {
			select {
			case st := <-stills:
				if !want(st) {
					t.Errorf("%s: still of cam %d with source_seq %v, previous_seq %v", name, st.Cam, seqOf(st.SourceSeq), seqOf(st.PreviousSeq))
				}
				img, err := jpeg.Decode(base64.NewDecoder(base64.StdEncoding, strings.NewReader(st.Data)))
				if err != nil || img.Bounds().Dx() != camera.Size || img.Bounds().Dy() != camera.Size {
					t.Errorf("%s: cam %d still is not a %d px JPEG: %v", name, st.Cam, camera.Size, err)
				}
				cams = append(cams, st.Cam)
			case <-time.After(5 * time.Second):
				t.Fatalf("%s: stills of cams %v, want 0–3", name, cams)
			}
		}
		slices.Sort(cams)
		if !slices.Equal(cams, []int{0, 1, 2, camera.CombinedCam}) {
			t.Errorf("%s: stills of cams %v, want 0–3", name, cams)
		}
	}
	round("connect", func(st schema.CameraStillData) bool { return st.SourceSeq == nil })
	src.afterBatch(ctx, 7, []differ.Event{{Kind: "visit.opened"}, {Kind: "dart.detected"}, {Kind: "motion.state"}})
	round("dart", func(st schema.CameraStillData) bool {
		return st.Cam == camera.CombinedCam || seqOf(st.SourceSeq) == 7 && st.PreviousSeq == nil
	})
	src.afterBatch(ctx, 9, []differ.Event{{Kind: "motion.state"}})
	src.afterBatch(ctx, 12, []differ.Event{{Kind: "takeout.finished"}, {Kind: "motion.state"}})
	round("takeout", func(st schema.CameraStillData) bool {
		return st.Cam == camera.CombinedCam || seqOf(st.SourceSeq) == 12 && seqOf(st.PreviousSeq) == 7
	})
}

func seqOf(seq *int) int {
	if seq == nil {
		return 0
	}
	return *seq
}
