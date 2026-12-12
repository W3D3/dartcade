package main

import (
	"math"
	"sync"
	"time"

	"dartcade/bridge/internal/schema"
	"github.com/W3D3/dartcade-vision/go/vision"
)

const (
	// healthEvery is how often camera.health goes out besides each connect and each drift check.
	healthEvery = 30 * time.Second
	// driftEvery is how often each camera's calibration is checked against the board's edges, while
	// the board is idle.
	driftEvery = 10 * time.Minute
	// recentDarts is how many scored darts the per-camera unseen count covers.
	recentDarts = 20
	// minFPSWindow is the shortest window the frame rate is measured over: a report sooner (a
	// connect, a drift check) repeats the last one.
	minFPSWindow = 5 * time.Second
	// maxText caps the error texts the schema carries.
	maxText = 200
)

// health is what the camera source measured for camera.health: written by the tracker's and the
// drift check's goroutines, read by the reporter.
type health struct {
	mu        sync.Mutex
	shots     int
	since     time.Time // start of the shots' window
	fps       float64   // the last full window's
	recent    [][]bool  // per scored dart, the last recentDarts: which cameras saw it
	failures  int
	lastErr   string
	lastErrAt time.Time
	drift     map[int]schema.CameraHealthCameraDrift
}

func newHealth(now time.Time) *health {
	return &health{since: now, drift: map[int]schema.CameraHealthCameraDrift{}}
}

func (h *health) shot() {
	h.mu.Lock()
	h.shots++
	h.mu.Unlock()
}

// dart notes which of n cameras saw a scored dart.
func (h *health) dart(n int, seen []vision.Sighting) {
	saw := make([]bool, n)
	for _, s := range seen {
		if s.Cam < n {
			saw[s.Cam] = true
		}
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.recent = append(h.recent, saw); len(h.recent) > recentDarts {
		h.recent = h.recent[1:]
	}
}

func (h *health) fail(err error, at time.Time) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.failures++
	h.lastErr, h.lastErrAt = clip(err.Error()), at
}

func (h *health) setDrift(cam int, d schema.CameraHealthCameraDrift) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.drift[cam] = d
}

// clearDrift forgets every drift check: they measured a calibration no longer in use.
func (h *health) clearDrift() {
	h.mu.Lock()
	defer h.mu.Unlock()
	clear(h.drift)
}

// camStatus is one camera's state when a report is made.
type camStatus struct {
	input   string
	age     time.Duration // since its newest frame arrived
	delay   time.Duration // 0: unknown
	stopped bool
	err     error
	fitMM   float64 // 0: unknown
}

// report is camera.health's data at now.
func (h *health) report(now time.Time, cams []camStatus, calibratedAt time.Time) schema.CameraHealthData {
	h.mu.Lock()
	defer h.mu.Unlock()
	out := schema.CameraHealthData{SentAt: now, Cameras: make([]schema.CameraHealthCamera, len(cams))}
	if secs := now.Sub(h.since).Seconds(); secs >= minFPSWindow.Seconds() {
		h.fps = math.Round(float64(h.shots)/secs*10) / 10
		h.shots, h.since = 0, now
	}
	out.Fps = h.fps
	if !calibratedAt.IsZero() {
		out.CalibratedAt = &calibratedAt
	}
	for i, c := range cams {
		cam := schema.CameraHealthCamera{Index: i, Input: c.input, FrameAgeMs: int(c.age.Milliseconds()), Darts: len(h.recent), Stopped: c.stopped}
		for _, saw := range h.recent {
			if i < len(saw) && !saw[i] {
				cam.Unseen++
			}
		}
		if c.delay > 0 {
			cam.DelayMs = ptr(int(c.delay.Milliseconds()))
		}
		if c.fitMM > 0 {
			cam.FitMm = ptr(c.fitMM)
		}
		if c.err != nil {
			cam.Error = ptr(clip(c.err.Error()))
		}
		if d, ok := h.drift[i]; ok {
			cam.Drift = &d
		}
		out.Cameras[i] = cam
	}
	out.Detector.Failures = h.failures
	if h.lastErr != "" {
		out.Detector.LastError, out.Detector.LastErrorAt = ptr(h.lastErr), ptr(h.lastErrAt)
	}
	return out
}

// countedShots counts the tracker's shots for the frame rate.
type countedShots struct {
	vision.Shots
	h *health
}

func (c countedShots) Next() (vision.Shot, error) {
	s, err := c.Shots.Next()
	if err == nil {
		c.h.shot()
	}
	return s, err
}

// driftPoints is where drift is measured, in board units: the bull and the outer double wire every
// 18 degrees, the parts of the board a dart's score depends on.
var driftPoints = func() []vision.Point {
	pts := []vision.Point{{}}
	for a := 0; a < 360; a += 18 {
		r := float64(a) * math.Pi / 180
		pts = append(pts, vision.Point{X: math.Cos(r), Y: math.Sin(r)})
	}
	return pts
}()

// driftMM is how far, at most, the board as refined (board → image) lies from the board as
// calibrated (board → image), measured on the board in millimetres.
func driftMM(calibrated, refined vision.Homography) (float64, error) {
	toBoard, err := calibrated.Inverse()
	if err != nil {
		return 0, err
	}
	var most float64
	for _, p := range driftPoints {
		q := toBoard.Apply(refined.Apply(p))
		most = math.Max(most, math.Hypot(q.X-p.X, q.Y-p.Y))
	}
	return math.Round(most*vision.MMPerUnit*10) / 10, nil
}

func clip(s string) string {
	if r := []rune(s); len(r) > maxText {
		return string(r[:maxText-1]) + "…"
	}
	return s
}

func ptr[T any](v T) *T { return &v }
