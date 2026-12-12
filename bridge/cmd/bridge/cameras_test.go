package main

import (
	"context"
	"encoding/json"
	"image"
	"io"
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

// The tracker's events reach the backend as Board Manager's would: a visit's darts with their
// segment and where they landed, a miss as Board Manager names it, a bounce-out without coords, a
// takeout with how long it took, what moves as motion.state.
func TestFromVisionMapsTheTrackersEvents(t *testing.T) {
	started := time.Date(2026, 12, 11, 20, 0, 0, 0, time.UTC)
	at := started.Add(1500 * time.Millisecond)
	visit := "01JF0000000000000000000000"
	t20 := vision.StandardRings.DartAt(vision.Point{X: 0, Y: 0.6})
	miss := vision.StandardRings.DartAt(vision.Point{X: 0, Y: -1.1})
	evs := fromVision([]vision.Event{
		{Kind: vision.VisitOpened, At: at, Visit: visit},
		{Kind: vision.DartDetected, At: at, Visit: visit, Index: 0, Dart: t20},
		{Kind: vision.DartDetected, At: at, Visit: visit, Index: 1, Dart: miss},
		{Kind: vision.DartDetected, At: at, Visit: visit, Index: 2, Dart: vision.BounceOut},
		{Kind: vision.DartDetected, At: at, Visit: visit, Index: 3, Dart: t20},
		{Kind: vision.TakeoutStarted, At: at, Visit: visit},
		{Kind: vision.TakeoutFinished, At: at, Visit: visit, Took: 2300 * time.Millisecond},
		{Kind: vision.MotionChanged, At: at, Motion: vision.MotionHand},
	}, started)

	var got []string
	for _, e := range evs {
		if !e.RecvWall.Equal(at) || e.RecvMonoNs != int64(1500*time.Millisecond) {
			t.Errorf("%s at %v, mono %d; want %v, %d", e.Kind, e.RecvWall, e.RecvMonoNs, at, int64(1500*time.Millisecond))
		}
		raw, err := json.Marshal(e.Data)
		if err != nil {
			t.Fatal(err)
		}
		got = append(got, e.Kind+" "+string(raw))
	}
	want := []string{
		`visit.opened {"visit_id":"` + visit + `"}`,
		`dart.detected {"dart":{"coords":{"x":0,"y":0.6},"polar":{"r":0.6,"theta_deg":90},"score":60,"segment":{"bed":"Triple","multiplier":3,"name":"T20","number":20}},"index":0,"source_seq":0,"visit_id":"` + visit + `"}`,
		`dart.detected {"dart":{"coords":{"x":0,"y":-1.1},"polar":{"r":1.1,"theta_deg":-90},"score":0,"segment":{"bed":"Outside","multiplier":0,"name":"M3","number":3}},"index":1,"source_seq":0,"visit_id":"` + visit + `"}`,
		`dart.detected {"dart":{"bouncer":true,"score":0,"segment":{"bed":"Outside","multiplier":0,"name":"Miss","number":0}},"index":2,"source_seq":0,"visit_id":"` + visit + `"}`,
		`takeout.started {"trigger":"motion.isHand","visit_id":"` + visit + `"}`,
		`takeout.finished {"duration_ms":2300,"trigger":"numThrows.zero","visit_id":"` + visit + `"}`,
		`motion.state {"state":"hand"}`,
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("events:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}

// The backend keeps the motion state in memory only: on every (re)connect the camera source sends
// the last one again, with the time it began.
func TestCameraSourceResendsTheMotionStateOnConnect(t *testing.T) {
	rig := vision.SynthRig(64, 36)
	det, err := vision.NewDetector([]vision.Homography{rig[0].Board}, vision.StandardRings, "")
	if err != nil {
		t.Fatal(err)
	}
	feed := make(shotFeed)
	src := &cameraSource{cams: vision.CameraSource{Shots: feed, Tracker: vision.NewTracker(det)}, det: det, resendMotion: make(chan struct{}, 1)}
	src.attach(context.Background(), transport.New(transport.Config{}))
	events := make(chan []differ.Event, 16)
	done := make(chan error, 1)
	go func() { done <- src.Run(context.Background(), events) }()

	at := time.Date(2026, 12, 11, 20, 0, 0, 0, time.UTC)
	feed <- vision.Shot{At: at, View: []*image.Gray{image.NewGray(image.Rect(0, 0, 64, 36))}}
	first := <-events
	src.onConnect(context.Background())
	again := <-events
	for _, batch := range [][]differ.Event{first, again} {
		if len(batch) != 1 || batch[0].Kind != "motion.state" || batch[0].Data.(*schema.MotionStateData).State != schema.MotionStateDataStateWaiting || !batch[0].RecvWall.Equal(at) {
			t.Errorf("batch %+v, want motion.state waiting at %v", batch, at)
		}
	}
	close(feed)
	if err := <-done; err != nil {
		t.Error(err)
	}
}

type shotFeed chan vision.Shot

func (f shotFeed) Next() (vision.Shot, error) {
	s, ok := <-f
	if !ok {
		return vision.Shot{}, io.EOF
	}
	return s, nil
}

// What the camera source needs is checked when the bridge starts, each failure saying what is missing.
func TestOpenCamerasSaysWhatIsMissing(t *testing.T) {
	dir := t.TempDir()
	cfgPath := filepath.Join(dir, "bridge.toml")
	bin := filepath.Join(dir, "dartcade-vision")
	if err := os.WriteFile(bin, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", "")

	_, err := openCameras(context.Background(), Config{}, cfgPath)
	if err == nil || !strings.Contains(err.Error(), "no dartcade-vision binary") {
		t.Errorf("no binary: %v", err)
	}
	_, err = openCameras(context.Background(), Config{VisionBin: filepath.Join(dir, "missing")}, cfgPath)
	if err == nil || !strings.Contains(err.Error(), "vision_bin") {
		t.Errorf("vision_bin missing: %v", err)
	}
	_, err = openCameras(context.Background(), Config{VisionBin: bin}, cfgPath)
	if err == nil || !strings.Contains(err.Error(), "no calibration at "+filepath.Join(dir, "vision.json")) {
		t.Errorf("no calibration: %v", err)
	}
	cal := vision.Calibration{Width: 1280, Height: 720, Cameras: []vision.CameraCalibration{{Device: "/dev/v4l/by-path/cam0", Board: vision.SynthRig(1280, 720)[0].Board}}}
	if err := cal.Save(filepath.Join(dir, "vision.json")); err != nil {
		t.Fatal(err)
	}
	_, err = openCameras(context.Background(), Config{VisionBin: bin, Cameras: "/dev/v4l/by-path/nope"}, cfgPath)
	if err == nil || !strings.Contains(err.Error(), `camera "/dev/v4l/by-path/nope" not found`) {
		t.Errorf("no such camera: %v", err)
	}
}

// Board Manager stays the source unless the cameras are asked for, and only it needs a board URL.
func TestLoadConfigPicksTheSource(t *testing.T) {
	cfg, err := loadConfig(map[string]string{"board_url": "http://board:3180", "bridge_id": "br_test"}, "")
	if err != nil || cfg.Source != sourceBoardManager {
		t.Errorf("default: source %q, err %v", cfg.Source, err)
	}
	cfg, err = loadConfig(map[string]string{"source": "cameras", "bridge_id": "br_test"}, "")
	if err != nil || cfg.Source != sourceCameras {
		t.Errorf("cameras without a board URL: source %q, err %v", cfg.Source, err)
	}
	if _, err := loadConfig(map[string]string{"bridge_id": "br_test"}, ""); err == nil || !strings.Contains(err.Error(), "board_url is required") {
		t.Errorf("board-manager without a board URL: %v", err)
	}
	if _, err := loadConfig(map[string]string{"source": "webcam", "board_url": "http://board:3180", "bridge_id": "br_test"}, ""); err == nil || !strings.Contains(err.Error(), `source "webcam"`) {
		t.Errorf("unknown source: %v", err)
	}
	t.Setenv("DARTCADE_VISION_BIN", "") // the end-to-end test's binary, which would win over the file
	os.Unsetenv("DARTCADE_VISION_BIN")
	path := filepath.Join(t.TempDir(), "bridge.toml")
	if err := os.WriteFile(path, []byte("source = \"cameras\"\ncameras = \"a,b\"\nvision_bin = \"/opt/dartcade-vision\"\nbridge_id = \"br_test\"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	cfg, err = loadConfig(nil, path)
	if err != nil || cfg.Source != sourceCameras || cfg.Cameras != "a,b" || cfg.VisionBin != "/opt/dartcade-vision" {
		t.Errorf("bridge.toml: %+v, err %v", cfg, err)
	}
}

// The camera source takes 30 shots a second unless camera_fps lowers it (a Raspberry Pi's 15).
func TestLoadConfigCameraFPS(t *testing.T) {
	cfg, err := loadConfig(map[string]string{"source": "cameras", "bridge_id": "br_test"}, "")
	if err != nil || cfg.CameraFPS != 30 {
		t.Errorf("default: camera_fps %d, err %v", cfg.CameraFPS, err)
	}
	cfg, err = loadConfig(map[string]string{"source": "cameras", "camera_fps": "15", "bridge_id": "br_test"}, "")
	if err != nil || cfg.CameraFPS != 15 {
		t.Errorf("15: camera_fps %d, err %v", cfg.CameraFPS, err)
	}
	if _, err := loadConfig(map[string]string{"source": "cameras", "camera_fps": "2", "bridge_id": "br_test"}, ""); err == nil || !strings.Contains(err.Error(), "camera_fps 2") {
		t.Errorf("2: %v", err)
	}
}

// The synthetic cameras through the camera source, scored by the dartcade-vision binary: the first
// dart opens a visit and lands in the S20.
func TestCameraSourceScoresSyntheticDarts(t *testing.T) {
	bin := os.Getenv("DARTCADE_VISION_BIN") // CI fetches the pinned release's once it exists
	if bin == "" {
		t.Skip("DARTCADE_VISION_BIN not set: the dartcade-vision binary locates the darts")
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	src, err := openCameras(ctx, Config{Cameras: "synthetic", VisionBin: bin}, "")
	if err != nil {
		t.Fatal(err)
	}
	events := make(chan []differ.Event, 16)
	done := make(chan error, 1)
	go func() { done <- src.Run(ctx, events) }()

	var got []differ.Event
	motion := 0
	timeout := time.After(20 * time.Second)
	for len(got) < 2 {
		select {
		case evs := <-events:
			for _, e := range evs {
				if e.Kind == "motion.state" {
					motion++
				} else {
					got = append(got, e)
				}
			}
		case <-timeout:
			t.Fatalf("events so far %+v, want a visit and its first dart", got)
		}
	}
	if got[0].Kind != "visit.opened" || got[1].Kind != "dart.detected" {
		t.Fatalf("events %s, %s; want visit.opened, dart.detected", got[0].Kind, got[1].Kind)
	}
	if d := got[1].Data.(*schema.DartDetectedData); d.Index != 0 || d.Dart.Segment.Name != "S20" {
		t.Errorf("first dart %d %s, want 0 S20", d.Index, d.Dart.Segment.Name)
	}
	if motion < 3 { // waiting, then stable, a dart moving and stable again
		t.Errorf("%d motion states before the first dart, want the board's motion as it changed", motion)
	}
	cancel()
	select {
	case err := <-done:
		if err != nil {
			t.Errorf("camera source: %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("camera source did not stop")
	}
	for range events { // closed by Run, or this hangs
	}
	// dartcade-vision stopped with the source (synthetic cameras run no ffmpeg)
	tasks, _ := filepath.Glob("/proc/self/task/*/children")
	for _, f := range tasks {
		if b, _ := os.ReadFile(f); len(strings.TrimSpace(string(b))) > 0 {
			t.Errorf("child processes %s outlived the camera source", b)
		}
	}
}

// The camera source has no Board Manager: a bm.request gets an answer that says so, not a call.
func TestRelayBMWithoutBoardManagerSaysSo(t *testing.T) {
	var sent []any
	relayBM(context.Background(), &cameraSource{}, func(v any) bool { sent = append(sent, v); return true }, json.RawMessage(`{"id":"r1","op":"state"}`))
	raw, _ := json.Marshal(sent)
	if want := `[{"data":{"error":"no Board Manager on the camera source","id":"r1"},"kind":"bm.response"}]`; string(raw) != want {
		t.Errorf("sent %s, want %s", raw, want)
	}
}
