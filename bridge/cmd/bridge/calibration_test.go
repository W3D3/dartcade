package main

import (
	"context"
	"encoding/base64"
	"image/jpeg"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
	"dartcade/bridge/internal/transport"
	"github.com/W3D3/dartcade-vision/go/vision"
)

// The app's calibration on the synthetic cameras, with the dartcade-vision binary: uncalibrated
// they score nothing; a click on each camera's 20 and Fit board calibrate them, scoring stays
// paused until done, and then the first dart lands in the S20.
func TestCalibratingFromTheAppScores(t *testing.T) {
	bin := os.Getenv("DARTCADE_VISION_BIN")
	if bin == "" {
		t.Skip("DARTCADE_VISION_BIN not set: the dartcade-vision binary calibrates")
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	dir := t.TempDir()
	src, err := openCameras(ctx, Config{Cameras: "synthetic", VisionBin: bin}, filepath.Join(dir, "bridge.toml"))
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range src.devices {
		for f, _ := c.Latest(); f == nil; f, _ = c.Latest() {
			time.Sleep(10 * time.Millisecond)
		}
	}
	src.attach(ctx, transport.New(transport.Config{}))
	events := make(chan []differ.Event, 64)
	done := make(chan error, 1)
	go func() { done <- src.Run(ctx, events) }()
	ask := func(req schema.VisionRequestData) schema.VisionResponseData {
		t.Helper()
		req.Id = "r"
		return src.answer(req)
	}
	cam := func(i int) *int { return &i }

	st := ask(schema.VisionRequestData{Op: schema.VisionRequestDataOpState})
	if st.Status != http.StatusOK || len(st.State.Cameras) != 3 || st.State.Cameras[0].Calibrated || st.State.Calibrating {
		t.Fatalf("before: %+v", st)
	}
	frame := ask(schema.VisionRequestData{Op: schema.VisionRequestDataOpFrame, Cam: cam(1)})
	if frame.Image == nil {
		t.Fatalf("frame: %d %v", frame.Status, *frame.Error)
	}
	img, err := jpeg.Decode(base64.NewDecoder(base64.StdEncoding, strings.NewReader(*frame.Image)))
	if err != nil || img.Bounds().Dx() != 1280 {
		t.Fatalf("frame: %v %v", err, frame.Error)
	}
	if got := ask(schema.VisionRequestData{Op: schema.VisionRequestDataOpFit}); got.Status != http.StatusConflict {
		t.Errorf("fit before every camera is calibrated: %d %v, want 409", got.Status, got.Error)
	}

	rig := vision.SynthRig(1280, 720)
	single20 := vision.Point{Y: (vision.StandardRings.Treble + vision.StandardRings.Outer) / 2}
	for i, rc := range rig {
		p := rc.Board.Apply(single20)
		got := ask(schema.VisionRequestData{Op: schema.VisionRequestDataOpCalibrate, Cam: cam(i), Twenty: &schema.VisionPoint{X: p.X, Y: p.Y}})
		if got.Status != http.StatusOK {
			t.Fatalf("camera %d: %d %s", i, got.Status, *got.Error)
		}
		c := got.State.Cameras[i]
		if !c.Calibrated || *c.ErrorPx > 2 || len(c.Wires) != 26 || !got.State.Calibrating {
			t.Fatalf("camera %d after calibrating: %+v", i, got.State)
		}
		if bull := c.Wires[0][0]; math.Hypot(bull.X-rc.Board.Apply(vision.Point{}).X, bull.Y-rc.Board.Apply(vision.Point{}).Y) > 40 {
			t.Errorf("camera %d: the bull's wire at %+v, far from the bull", i, bull)
		}
	}
	if got := ask(schema.VisionRequestData{Op: schema.VisionRequestDataOpFit}); got.Status != http.StatusOK || got.State.Rings == nil {
		t.Fatalf("fit: %d %v", got.Status, got.Error)
	}
	select {
	case evs := <-events:
		t.Fatalf("scored while calibrating: %+v", evs)
	case <-time.After(time.Second):
	}

	if got := ask(schema.VisionRequestData{Op: schema.VisionRequestDataOpDone}); got.Status != http.StatusOK || got.State.Calibrating {
		t.Fatalf("done: %+v", got)
	}
	timeout := time.After(30 * time.Second)
	for {
		select {
		case evs := <-events:
			for _, e := range evs {
				if d, ok := e.Data.(*schema.DartDetectedData); ok {
					if d.Dart.Segment.Name != "S20" {
						t.Errorf("first dart %s, want S20", d.Dart.Segment.Name)
					}
					cancel()
					if err := <-done; err != nil {
						t.Error(err)
					}
					return
				}
			}
		case <-timeout:
			t.Fatal("no dart scored after calibrating")
		}
	}
}

// A request the station can't take says why and leaves scoring running, and a Board Manager bridge
// refuses them all.
func TestCalibrationRequestsSayWhyTheyFail(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	bin := filepath.Join(t.TempDir(), "dartcade-vision")
	if err := os.WriteFile(bin, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	src, err := openCameras(ctx, Config{Cameras: "synthetic", VisionBin: bin}, filepath.Join(t.TempDir(), "bridge.toml"))
	if err != nil {
		t.Fatal(err)
	}
	nine := 9
	for _, tc := range []struct {
		req    schema.VisionRequestData
		status int
	}{
		{schema.VisionRequestData{Op: schema.VisionRequestDataOpCalibrate, Cam: &nine}, http.StatusBadRequest},
		{schema.VisionRequestData{Op: schema.VisionRequestDataOpCalibrate, Cam: &nine, Twenty: &schema.VisionPoint{}}, http.StatusBadRequest},
		{schema.VisionRequestData{Op: schema.VisionRequestDataOpFrame, Cam: &nine}, http.StatusNotFound},
		{schema.VisionRequestData{Op: "reset"}, http.StatusBadRequest},
	} {
		if got := src.answer(tc.req); got.Status != tc.status || got.Error == nil || *got.Error == "" {
			t.Errorf("%s: %d %v, want %d with why", tc.req.Op, got.Status, got.Error, tc.status)
		}
	}
	if !src.calibrating.IsZero() {
		t.Error("a refused request paused scoring")
	}

	sent := make(chan any, 1)
	(&boardManager{}).vision(ctx, schema.VisionRequestData{Id: "r", Op: schema.VisionRequestDataOpState}, func(m any) bool { sent <- m; return true })
	res := (<-sent).(map[string]any)["data"].(schema.VisionResponseData)
	if res.Id != "r" || res.Status != http.StatusConflict {
		t.Errorf("Board Manager source: %+v, want 409", res)
	}
}
