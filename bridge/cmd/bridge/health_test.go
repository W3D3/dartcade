package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
	"dartcade/bridge/internal/transport"
	"github.com/W3D3/dartcade-vision/go/vision"
	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

func TestHealthReportCountsWhatEachCameraMissed(t *testing.T) {
	t0 := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)
	h := newHealth(t0)
	for range 30 { // more than recentDarts: only the last 20 count
		h.dart(3, []vision.Sighting{{Cam: 0}, {Cam: 1}, {Cam: 2}})
	}
	for range 4 {
		h.dart(3, []vision.Sighting{{Cam: 0}, {Cam: 2}})
	}
	for range 150 {
		h.shot()
	}
	h.fail(errors.New("no blob"), t0.Add(time.Second))
	h.setDrift(2, schema.CameraHealthCameraDrift{CheckedAt: t0, Mm: ptr(2.5)})
	cams := []camStatus{
		{input: "/dev/video0", age: 30 * time.Millisecond, delay: 80 * time.Millisecond, fitMM: 0.6},
		{age: 4 * time.Second},
		{age: time.Minute, stopped: true, err: errors.New("device gone")},
	}

	r := h.report(t0.Add(10*time.Second), cams, t0.Add(-time.Hour))

	if r.Fps != 15 {
		t.Errorf("fps %v, want 15", r.Fps)
	}
	if r.CalibratedAt == nil || !r.CalibratedAt.Equal(t0.Add(-time.Hour)) {
		t.Errorf("calibrated_at %v", r.CalibratedAt)
	}
	c0, c1, c2 := r.Cameras[0], r.Cameras[1], r.Cameras[2]
	if c0.Darts != recentDarts || c0.Unseen != 0 || c1.Unseen != 4 || c2.Unseen != 0 {
		t.Errorf("darts/unseen %d/%d %d %d, want 20/0 4 0", c0.Darts, c0.Unseen, c1.Unseen, c2.Unseen)
	}
	if c0.Input != "/dev/video0" || c0.FrameAgeMs != 30 || *c0.DelayMs != 80 || *c0.FitMm != 0.6 || c0.Drift != nil {
		t.Errorf("camera 0 %+v", c0)
	}
	if c1.DelayMs != nil || c1.FitMm != nil {
		t.Errorf("camera 1 reports what is unknown: %+v", c1)
	}
	if !c2.Stopped || *c2.Error != "device gone" || *c2.Drift.Mm != 2.5 {
		t.Errorf("camera 2 %+v", c2)
	}
	if r.Detector.Failures != 1 || *r.Detector.LastError != "no blob" {
		t.Errorf("detector %+v", r.Detector)
	}

	// A report right after keeps the last full window's frame rate instead of measuring over 1 s
	if r := h.report(t0.Add(11*time.Second), cams, time.Time{}); r.Fps != 15 || r.CalibratedAt != nil {
		t.Errorf("fps %v calibrated_at %v, want 15 and none", r.Fps, r.CalibratedAt)
	}
}

// boardAt is a calibration (board → image): a board unit is 300 px, its centre at (640, 360).
var boardAt = vision.Homography{300, 0, 640, 0, 300, 360, 0, 0, 1}

// shifted is h moved by dx pixels in the image.
func shifted(h vision.Homography, dx float64) vision.Homography {
	h[0], h[1], h[2] = h[0]+dx*h[6], h[1]+dx*h[7], h[2]+dx*h[8]
	return h
}

func TestDriftMMIsTheBoardsShiftInMillimetres(t *testing.T) {
	if mm, _ := driftMM(boardAt, boardAt); mm != 0 {
		t.Errorf("same fit: %v mm", mm)
	}
	// 3 px at 300 px per 170 mm is 1.7 mm
	if mm, _ := driftMM(boardAt, shifted(boardAt, 3)); mm != 1.7 {
		t.Errorf("3 px: %v mm, want 1.7", mm)
	}
	// Turned by 1° about the bull: the double wire moves 170·2·sin(0.5°) = 3 mm, the bull not at all
	r := math.Pi / 180
	turned := vision.Homography{300 * math.Cos(r), -300 * math.Sin(r), 640, 300 * math.Sin(r), 300 * math.Cos(r), 360, 0, 0, 1}
	if mm, _ := driftMM(boardAt, turned); mm != 3 {
		t.Errorf("1°: %v mm, want 3", mm)
	}
	if _, err := driftMM(vision.Homography{}, boardAt); err == nil {
		t.Error("a degenerate calibration has no drift")
	}
}

// Once the board is at rest, the camera source checks each camera's calibration against the
// board's edges and reports the drift, or why it couldn't fit, in camera.health.
func TestCameraSourceReportsTheDriftOnceTheBoardRests(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the fake dartcade-vision is a shell script")
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	cams, cal, _ := synthCameras(ctx)
	moved := shifted(cal.Cameras[0].Board, 4)
	fits, _ := json.Marshal(map[string]any{"cameras": []map[string]any{
		{"homography": moved, "points": 40, "error_px": 0.5, "error_mm": 0.3, "error": ""},
		{"homography": [9]float64{}, "error": "no board edges in view"},
		{"homography": cal.Cameras[2].Board, "points": 40},
	}})
	bin := filepath.Join(t.TempDir(), "dartcade-vision")
	script := fmt.Sprintf("#!/bin/sh\nif [ \"$1\" = calibrate ]; then cat > /dev/null; echo '%s'; exit 0; fi\nread config\necho '{\"v\": 1, \"ready\": true}'\ncat > /dev/null\n", fits)
	if err := os.WriteFile(bin, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	calPath, err := synthCalibration(ctx, cal, "")
	if err != nil {
		t.Fatal(err)
	}
	src, err := newCameraSource(ctx, cams, calPath, bin, defaultCameraFPS)
	if err != nil {
		t.Fatal(err)
	}
	src.motionShare = 0.0005

	reports := make(chan schema.CameraHealthData, 16)
	backend := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		defer conn.CloseNow()
		conn.SetReadLimit(1 << 24)
		for {
			var m struct {
				Kind string          `json:"kind"`
				Data json.RawMessage `json:"data"`
			}
			if err := wsjson.Read(ctx, conn, &m); err != nil {
				return
			}
			var h schema.CameraHealthData
			if m.Kind == "camera.health" && json.Unmarshal(m.Data, &h) == nil {
				reports <- h
			}
		}
	}))
	defer backend.Close()
	tr := transport.New(transport.Config{BackendURL: "ws" + strings.TrimPrefix(backend.URL, "http"), BridgeID: "br", BootID: "bt"})
	src.attach(ctx, tr)
	connected := make(chan struct{}, 1)
	tr.OnConnect(func() { connected <- struct{}{} })
	go tr.Start(ctx) //nolint
	select {
	case <-connected:
	case <-time.After(10 * time.Second):
		t.Fatal("no connection")
	}
	events := make(chan []differ.Event, 64)
	go src.Run(ctx, events) //nolint
	go func() {
		for range events {
		}
	}()

	deadline := time.After(20 * time.Second)
	for {
		select {
		case h := <-reports:
			if len(h.Cameras) != 3 || h.Cameras[0].Drift == nil {
				continue
			}
			want, _ := driftMM(cal.Cameras[0].Board, moved)
			c0, c1, c2 := h.Cameras[0].Drift, h.Cameras[1].Drift, h.Cameras[2].Drift
			if c0.Mm == nil || *c0.Mm != want || want == 0 {
				t.Errorf("camera 0 drift %+v, want %v mm", c0, want)
			}
			if c1.Error == nil || *c1.Error != "no board edges in view" {
				t.Errorf("camera 1 drift %+v, want the fit's error", c1)
			}
			if c2.Mm == nil || *c2.Mm != 0 {
				t.Errorf("camera 2 drift %+v, want 0 mm", c2)
			}
			return
		case <-deadline:
			t.Fatal("no camera.health with a drift check")
		}
	}
}
