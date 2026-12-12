package main

import (
	"context"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"dartcade/bridge/internal/transport"
	"github.com/W3D3/dartcade-vision/go/vision"
)

// settingsSource is a camera source on the devices cam0 and cam1 with its bridge.toml in a temp dir.
func settingsSource(t *testing.T) *cameraSource {
	t.Helper()
	cfgPath := filepath.Join(t.TempDir(), "bridge.toml")
	if err := os.WriteFile(cfgPath, []byte("source = \"cameras\"\nbridge_id = \"br_test\"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	return &cameraSource{
		cfgPath: cfgPath,
		listDevices: func(context.Context) ([]vision.Device, error) {
			return []vision.Device{{Input: "cam0"}, {Input: "cam1"}}, nil
		},
	}
}

// A cameras.configure the bridge can run is kept in bridge.toml, and the bridge starts again on it.
func TestConfigureCamerasKeepsThemAndRestarts(t *testing.T) {
	src := settingsSource(t)
	defer retry.Store(nil)
	restarted := false
	src.configureCameras(context.Background(), json.RawMessage(`{"cameras":["cam1","cam0"],"fps":15,"lock":false,"size":"960x540"}`), func() { restarted = true })
	if !restarted {
		t.Fatal("the bridge did not start again")
	}
	cfg, err := loadConfig(nil, src.cfgPath)
	if err != nil {
		t.Fatal(err)
	}
	if got, want := settingsOf(cfg), (cameraSettings{Cameras: []string{"cam1", "cam0"}, FPS: 15, Size: "960x540"}); !reflect.DeepEqual(got, want) {
		t.Errorf("kept %+v, want %+v", got, want)
	}
}

// One the bridge can't run, or may not take, changes nothing and says why.
func TestConfigureCamerasRefusesWithoutChanging(t *testing.T) {
	for name, tc := range map[string]struct {
		data   string
		pinned bool
		want   string
	}{
		"unknown camera": {data: `{"cameras":["cam9"],"fps":30,"lock":true,"size":"1280x720"}`, want: `camera "cam9" not found`},
		"camera twice":   {data: `{"cameras":["cam0","cam1","cam0"],"fps":30,"lock":true,"size":"1280x720"}`, want: `camera "cam0" is listed twice`},
		"pinned":         {data: `{"cameras":[],"fps":30,"lock":true,"size":"1280x720"}`, pinned: true, want: "set on the bridge's machine"},
	} {
		t.Run(name, func(t *testing.T) {
			src := settingsSource(t)
			src.pinned = tc.pinned
			before, _ := os.ReadFile(src.cfgPath)
			src.configureCameras(context.Background(), json.RawMessage(tc.data), func() { t.Error("the bridge started again") })
			if !strings.Contains(src.refused, tc.want) {
				t.Errorf("refused %q, want %q", src.refused, tc.want)
			}
			if after, _ := os.ReadFile(src.cfgPath); string(after) != string(before) {
				t.Errorf("bridge.toml changed:\n%s", after)
			}
		})
	}
}

// The camera keys load from bridge.toml with their defaults; a flag or a DARTCADE_ variable for one
// of them pins them, since it wins over what the app keeps there.
func TestCameraSettingsLoadAndPin(t *testing.T) {
	src := settingsSource(t)
	cfg, err := loadConfig(nil, src.cfgPath)
	if err != nil {
		t.Fatal(err)
	}
	if got := settingsOf(cfg); !reflect.DeepEqual(got, cameraSettings{FPS: 30, Lock: true}) || cfg.CamerasPinned {
		t.Errorf("defaults %+v pinned %v, want every camera at 30 fps, locked, not pinned", got, cfg.CamerasPinned)
	}
	if cfg, _ = loadConfig(map[string]string{"camera_fps": "15"}, src.cfgPath); !cfg.CamerasPinned {
		t.Error("--camera-fps did not pin the camera settings")
	}
	t.Setenv("DARTCADE_CAMERAS", "cam0")
	if cfg, _ = loadConfig(nil, src.cfgPath); !cfg.CamerasPinned {
		t.Error("DARTCADE_CAMERAS did not pin the camera settings")
	}
	if err := setConfigKey(src.cfgPath, "camera_size", "800x600"); err != nil {
		t.Fatal(err)
	}
	if _, err := loadConfig(nil, src.cfgPath); err == nil || !strings.Contains(err.Error(), `camera_size "800x600"`) {
		t.Errorf("camera_size 800x600: %v", err)
	}
}

// The lock waits for the automatics to settle, says per camera what it did, and release gives the
// automatics back.
func TestCameraLockRestoresOnRelease(t *testing.T) {
	defer func(d time.Duration) { lockSettle = d }(lockSettle)
	lockSettle = 0
	r, w := io.Pipe()
	cam := vision.ReadCamera(vision.Device{Input: "cam0"}, vision.Size{Width: 4, Height: 4}, r)
	src := &cameraSource{devices: []*vision.Camera{cam}, locked: make(chan struct{})}
	src.lock(context.Background())
	if len(src.locks) != 1 || src.locks[0].Input != "cam0" || src.locks[0].Summary == "" {
		t.Errorf("locks %+v, want what the lock did on cam0", src.locks)
	}
	restored := false
	src.restore = append(src.restore, func() { restored = true })
	w.Close()
	src.release()
	if !restored {
		t.Error("the automatics were not given back")
	}
}

// The made-up cameras exist only as "synthetic": choosing among them keeps that name.
func TestConfigureSyntheticCamerasKeepsThem(t *testing.T) {
	src := settingsSource(t)
	src.settings = cameraSettings{Cameras: []string{"synthetic"}, FPS: 30}
	src.listDevices = func(context.Context) ([]vision.Device, error) {
		return []vision.Device{{Input: "synthetic0"}, {Input: "synthetic1"}}, nil
	}
	defer retry.Store(nil)
	src.configureCameras(context.Background(), json.RawMessage(`{"cameras":["synthetic1"],"fps":15,"lock":false,"size":"1280x720"}`), func() {})
	cfg, err := loadConfig(nil, src.cfgPath)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Cameras != "synthetic" || cfg.CameraFPS != 15 {
		t.Errorf("kept cameras %q at %d fps, want synthetic at 15", cfg.Cameras, cfg.CameraFPS)
	}
}

// Settings a cameras.configure kept that don't open go back to the ones before it, and the next
// run's status says why; with no change to go back to, the bridge can't help it.
func TestCamerasThatDontOpenFallBack(t *testing.T) {
	src := settingsSource(t)
	src.settings = cameraSettings{Cameras: []string{"cam0"}, FPS: 30, Lock: true}
	defer retry.Store(nil)
	src.configureCameras(context.Background(), json.RawMessage(`{"cameras":["cam1"],"fps":30,"lock":true,"size":"1920x1080"}`), func() {})
	if !fallBack(src.cfgPath, io.ErrUnexpectedEOF) {
		t.Fatal("no fall back after a cameras.configure")
	}
	cfg, err := loadConfig(nil, src.cfgPath)
	if err != nil {
		t.Fatal(err)
	}
	if got := settingsOf(cfg); !reflect.DeepEqual(got, src.settings) {
		t.Errorf("went back to %+v, want %+v", got, src.settings)
	}
	next := &cameraSource{}
	next.takeRetry()
	if !strings.Contains(next.refused, "went back to the previous ones") {
		t.Errorf("the next run reports %q", next.refused)
	}
	if fallBack(src.cfgPath, io.ErrUnexpectedEOF) {
		t.Error("a second fall back, with nothing to go back to")
	}
}

// A refusal is reported once; later statuses are about what runs.
func TestRefusalIsReportedOnce(t *testing.T) {
	src := settingsSource(t)
	src.tr = transport.New(transport.Config{})
	src.refused = "camera \"cam9\" not found"
	src.sendStatus(context.Background())
	if src.refused != "" {
		t.Errorf("still refused %q after reporting it", src.refused)
	}
}

// A camera that stops before its first picture (a frame size it doesn't have) fails the open.
func TestAwaitFramesCatchesACameraThatStops(t *testing.T) {
	r, w := io.Pipe()
	stops := vision.ReadCamera(vision.Device{Input: "cam0"}, vision.Size{Width: 2, Height: 2}, r)
	w.Close()
	if err := awaitFrames([]*vision.Camera{stops}, time.Second); err == nil || !strings.Contains(err.Error(), "stopped") {
		t.Errorf("stopped camera: %v", err)
	}
	r2, w2 := io.Pipe()
	sends := vision.ReadCamera(vision.Device{Input: "cam1"}, vision.Size{Width: 2, Height: 2}, r2)
	go w2.Write(make([]byte, 4))
	if err := awaitFrames([]*vision.Camera{sends}, time.Second); err != nil {
		t.Errorf("sending camera: %v", err)
	}
	w2.Close()
}
