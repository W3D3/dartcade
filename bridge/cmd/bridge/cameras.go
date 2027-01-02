package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"dartcade/bridge/internal/camera"
	"dartcade/bridge/internal/diag"
	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
	"dartcade/bridge/internal/transport"
	"github.com/W3D3/dartcade-vision/go/detect"
	"github.com/W3D3/dartcade-vision/go/station"
	"github.com/W3D3/dartcade-vision/go/vision"
	"github.com/charmbracelet/log"
)

// defaultCameraFPS is how many shots a second the camera source takes unless camera_fps says
// otherwise, dartcade-vision-station's default.
const defaultCameraFPS = 30

// defaultSize is the frame size the cameras open at before they are calibrated, dartcade-vision-station's default.
var defaultSize = vision.Size{Width: 1280, Height: 720}

// cameraSizeChoices are the frame sizes camera_size and cameras.configure accept (schema CameraSize).
var cameraSizeChoices = []string{"640x360", "960x540", "1280x720", "1920x1080"}

// lockSettle is how long the cameras' automatics get to settle on the lighting before the lock
// keeps what they chose, as dartcade-vision-station waits.
var lockSettle = 3 * time.Second

// cameraSettings is what the board's owner picks for the camera source (cameras.configure), kept in
// bridge.toml as cameraKeys.
type cameraSettings struct {
	Cameras []string // inputs in scoring order; empty: every camera
	FPS     int
	Size    string // "1280x720"; empty: the calibration's
	Lock    bool   // lock exposure and white balance once the cameras settled
}

func settingsOf(cfg Config) cameraSettings {
	var cams []string
	for _, in := range strings.Split(cfg.Cameras, ",") {
		if in = strings.TrimSpace(in); in != "" {
			cams = append(cams, in)
		}
	}
	return cameraSettings{Cameras: cams, FPS: cfg.CameraFPS, Size: cfg.CameraSize, Lock: cfg.CameraLock}
}

// calibrationIdle is how long scoring stays paused after the last calibration request when the
// owner leaves the page without saying done.
const calibrationIdle = 10 * time.Minute

// cameraSource scores the board from the bridge's own cameras: the tracker's events, as Board
// Manager's would reach the backend. It scores once every camera is calibrated in calPath, and
// calibrates them on the backend's vision.request with dartcade-vision-station's own handlers.
type cameraSource struct {
	closeCams    context.CancelFunc // closes the cameras before the run ends (releaseCameras); nil for synthetic ones
	released     atomic.Bool        // the cameras were closed on purpose: Run ends without an error
	bin          string             // the dartcade-vision binary
	calPath      string             // vision.json
	shots        vision.Shots
	devices      []*vision.Camera
	station      http.Handler // dartcade-vision-station's routes on these cameras (never run: only its calibration is used)
	started      time.Time    // for recv_mono_ns
	resendMotion chan struct{}
	reload       chan struct{} // the calibration or the pause changed: start a new tracker
	reset        chan struct{} // the app's Reset: forget the open visit, start a new tracker
	motionShare  float64       // the tracker's MotionShare; 0: its default
	stable       func()        // called on each stable motion state (the synthetic board starts on the first)
	health       *health
	checking     atomic.Bool // a drift check is running
	lastCheck    time.Time   // the last drift check (Run's goroutine only)

	settings    cameraSettings                                 // what the cameras run with
	cfgPath     string                                         // bridge.toml, where cameras.configure keeps the settings
	pinned      bool                                           // a flag or the environment sets them: cameras.configure is refused
	listDevices func(context.Context) ([]vision.Device, error) // the machine's cameras
	locked      chan struct{}                                  // closed once the lock is set, skipped or given up

	mu           sync.Mutex
	homs         []vision.Homography // the cameras' calibration, for the stills; nil while one has none
	calibration  camera.Calibration  // for the combined still's weights
	calibrating  time.Time           // the last calibrate or fit while they pause scoring; zero: not paused
	rings        detect.Rings        // the board's, for the drift check
	fits         []float64           // each camera's calibration fit in mm, 0: unknown
	calibratedAt time.Time           // when calPath was saved
	locks        []schema.CameraLock // what the lock did on each camera
	restore      []func()            // gives each locked camera its automatics back
	refused      string              // why the last cameras.configure was refused
	status       string              // the board's state, as Board Manager's /api/state says it

	tr      *transport.Transport
	stills  *camera.Fetcher
	samples samples // each dart's frames, while the backend collects them
}

// openCameras is the camera source: the cameras cfg names (all by default), at the frame size
// vision.json in the config dir was calibrated for, else at defaultSize. It fails when the
// dartcade-vision binary or a camera is missing; without a calibration it waits for one.
func openCameras(ctx context.Context, cfg Config, cfgPath string) (*cameraSource, error) {
	bin, err := findVisionBin(cfg.VisionBin)
	if err != nil {
		return nil, err
	}
	if cfg.Cameras == "synthetic" {
		cams, rig, ready := synthCameras(ctx)
		calPath, err := synthCalibration(ctx, rig, cfgPath)
		if err != nil {
			return nil, err
		}
		src, err := newCameraSource(ctx, cams, calPath, bin, defaultCameraFPS)
		if err == nil {
			src.motionShare = 0.0005 // a synthetic dart is thinner than a real one
			src.stable = ready
			src.settings = settingsOf(cfg) // cameras = "synthetic", which keep writes back
			src.settings.FPS = defaultCameraFPS
			src.cfgPath, src.pinned = cfgPath, cfg.CamerasPinned
			src.listDevices = func(context.Context) ([]vision.Device, error) { return devicesOf(cams), nil }
			src.takeRetry()
			close(src.locked)
		}
		return src, err
	}
	calPath := filepath.Join(filepath.Dir(cfgPath), "vision.json")
	cal, err := vision.LoadCalibration(calPath)
	if err != nil {
		return nil, fmt.Errorf("reading the calibration %s: %w", calPath, err)
	}
	size := defaultSize
	size.FPS = cfg.CameraFPS
	if cfg.CameraSize != "" {
		fmt.Sscanf(cfg.CameraSize, "%dx%d", &size.Width, &size.Height) // checked by loadConfig
	} else if cal.Width > 0 {
		size.Width, size.Height = cal.Width, cal.Height
	}
	devs, err := vision.ListDevices(ctx)
	if err != nil {
		return nil, fmt.Errorf("listing the cameras: %w", err)
	}
	if devs, err = pickDevices(devs, cfg.Cameras); err != nil {
		return nil, err
	}
	camCtx, closeCams := context.WithCancel(ctx)
	cams := make([]*vision.Camera, 0, len(devs))
	for _, d := range devs {
		cam, err := vision.OpenCamera(camCtx, d, size)
		if err == nil {
			cams = append(cams, cam)
			err = awaitFrames(cams[len(cams)-1:], firstFrameWait)
		}
		if err != nil {
			closeCams()
			waitClosed(cams)
			return nil, fmt.Errorf("opening camera %s at %dx%d: %w", d.Input, size.Width, size.Height, err)
		}
		log.Info("camera open", "input", d.Input, "size", size)
	}
	go func() { <-ctx.Done(); closeCams() }()
	src, err := newCameraSource(ctx, cams, calPath, bin, cfg.CameraFPS)
	if err != nil {
		return nil, err
	}
	src.settings, src.cfgPath, src.pinned, src.listDevices = settingsOf(cfg), cfgPath, cfg.CamerasPinned, vision.ListDevices
	src.closeCams = closeCams
	src.takeRetry()
	if cfg.CameraLock {
		go src.lock(ctx)
	} else {
		close(src.locked)
	}
	return src, nil
}

// firstFrameWait bounds the wait for a camera's first picture when it opens.
const firstFrameWait = 15 * time.Second

// awaitFrames waits until every camera sent a picture, so settings a camera can't run (a frame size
// it doesn't have) fail when the cameras open, where the bridge can go back to the previous ones.
func awaitFrames(cams []*vision.Camera, wait time.Duration) error {
	deadline := time.After(wait)
	for _, c := range cams {
		for f, _ := c.Latest(); f == nil; f, _ = c.Latest() {
			select {
			case <-c.Done():
				return fmt.Errorf("the camera stopped: %w", c.Err())
			case <-deadline:
				return fmt.Errorf("no picture in %s", wait)
			case <-time.After(50 * time.Millisecond):
			}
		}
	}
	return nil
}

// waitClosed waits (up to releaseTimeout) for cams to close once their context ended.
func waitClosed(cams []*vision.Camera) {
	deadline := time.After(releaseTimeout)
	for _, c := range cams {
		select {
		case <-c.Done():
		case <-deadline:
			log.Warn("camera source: a camera is still open", "camera", c.Device.Input)
			return
		}
	}
}

// cameraRetry carries a cameras.configure across the bridge's restart: the settings to go back to
// when the ones it kept don't open, then why they didn't, for the next run's cameras.status.
type cameraRetry struct {
	prev *cameraSettings
	err  string
}

var retry atomic.Pointer[cameraRetry]

// fallBack answers cameras that didn't open: when a cameras.configure just changed the settings it
// writes the previous ones back and says to run again on them; otherwise false (nothing to go back to).
func fallBack(cfgPath string, err error) bool {
	r := retry.Swap(nil)
	if r == nil || r.prev == nil {
		return false
	}
	if werr := saveSettings(cfgPath, *r.prev); werr != nil {
		log.Error("cannot go back to the previous camera settings", "err", werr)
		return false
	}
	log.Error("the new camera settings don't open, back to the previous ones", "err", err)
	retry.Store(&cameraRetry{err: "the new camera settings didn't open, so the bridge went back to the previous ones: " + err.Error()})
	return true
}

// takeRetry ends a cameras.configure's restart once the cameras opened: a fall back's reason goes
// into the next cameras.status.
func (c *cameraSource) takeRetry() {
	if r := retry.Swap(nil); r != nil {
		c.refused = r.err
	}
}

// devicesOf is the devices cams were opened on.
func devicesOf(cams []*vision.Camera) []vision.Device {
	out := make([]vision.Device, len(cams))
	for i, c := range cams {
		out[i] = c.Device
	}
	return out
}

// newCameraSource scores cams, fps shots a second, once calPath calibrates them all.
func newCameraSource(ctx context.Context, cams []*vision.Camera, calPath, bin string, fps int) (*cameraSource, error) {
	data, _ := station.OpenDataset("") // in memory, and empty: the station never runs, so it records nothing
	st, err := station.NewStation(cams, calPath, data, station.Tuning{Detector: bin})
	if err != nil {
		return nil, fmt.Errorf("reading the calibration %s: %w", calPath, err)
	}
	hl := newHealth(time.Now())
	src := &cameraSource{
		bin:          bin,
		calPath:      calPath,
		shots:        countedShots{vision.NewLive(ctx, cams, time.Second/time.Duration(fps)), hl},
		health:       hl,
		devices:      cams,
		station:      st.Handler(),
		started:      time.Now(),
		resendMotion: make(chan struct{}, 1),
		reload:       make(chan struct{}, 1),
		reset:        make(chan struct{}, 1),
		locked:       make(chan struct{}),
	}
	cal, err := vision.LoadCalibration(calPath)
	if err != nil {
		return nil, fmt.Errorf("reading the calibration %s: %w", calPath, err)
	}
	src.useCalibration(cal)
	return src, nil
}

// track is a tracker on calPath's calibration, or nil while the source can't score: a calibration
// pauses it, a camera isn't calibrated, or dartcade-vision can't run on it (logged: the owner
// recalibrates from the app, so the bridge stays connected).
func (c *cameraSource) track() (*vision.Tracker, *vision.Detector) {
	cal, err := vision.LoadCalibration(c.calPath)
	if err != nil {
		log.Error("camera source: cannot read the calibration", "path", c.calPath, "err", err)
	}
	hs := c.useCalibration(cal)
	c.mu.Lock()
	if !c.calibrating.IsZero() && time.Since(c.calibrating) >= calibrationIdle {
		c.calibrating = time.Time{}
	}
	paused := !c.calibrating.IsZero()
	c.mu.Unlock()
	switch {
	case paused:
		log.Info("camera source: not scoring while the cameras are calibrated")
		c.setStatus(statusCalibrating)
		return nil, nil
	case hs == nil:
		log.Warn("camera source: not scoring until every camera is calibrated")
		c.setStatus(statusSetup)
		return nil, nil
	}
	c.setStatus(statusError) // until the tracker runs
	probe := make([]detect.Camera, len(hs))
	for i, cam := range c.devices {
		probe[i] = detect.Camera{Homography: [9]float64(hs[i]), Width: cam.Size.Width, Height: cam.Size.Height}
	}
	// Once first, so a binary that can't run here says so now, not at the first dart
	d, err := detect.Start(c.bin, probe, detect.Rings(cal.Board()))
	if err != nil {
		log.Error("camera source: cannot start dartcade-vision", "bin", c.bin, "err", err)
		return nil, nil
	}
	d.Close()
	det, err := vision.NewDetector(hs, cal.Board(), c.bin)
	if err != nil {
		log.Error("camera source: the calibration doesn't fit", "err", err)
		return nil, nil
	}
	det.Fail = func(err error) { c.health.fail(err, time.Now()) }
	c.mu.Lock()
	scored := sampleCal{homs: hs, rings: detect.Rings(cal.Board()), at: c.calibratedAt}
	c.mu.Unlock()
	tracker := vision.NewTracker(det)
	tracker.OnChange = func(index int, before, after []*image.Gray, tip vision.Point, seen []vision.Sighting, found bool, _ []vision.Shot) {
		c.samples.changed(scored, index, time.Now(), before, after, tip, seen, found)
		if found {
			c.health.dart(len(after), seen)
		}
	}
	if c.motionShare > 0 {
		tracker.MotionShare = c.motionShare
	}
	log.Info("camera source: scoring", "cameras", len(hs))
	c.setStatus(statusRunning)
	return tracker, det
}

// useCalibration keeps cal's fit of every camera for the stills and the health report and returns
// it, or nil (and no stills) when a camera has none.
func (c *cameraSource) useCalibration(cal vision.Calibration) []vision.Homography {
	hs := make([]vision.Homography, len(c.devices))
	raw := make([][9]float64, len(c.devices))
	fits := make([]float64, len(c.devices))
	for i, cam := range c.devices {
		cc, ok := cal.For(cam)
		if !ok {
			hs = nil
			break
		}
		hs[i], raw[i], fits[i] = cc.Board, cc.Board, cc.ErrorMM
	}
	var saved time.Time
	if info, err := os.Stat(c.calPath); err == nil {
		saved = info.ModTime()
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if !saved.Equal(c.calibratedAt) {
		c.health.clearDrift() // measured against the calibration before
	}
	c.homs, c.fits, c.calibratedAt, c.rings = hs, fits, saved, detect.Rings(cal.Board())
	if hs != nil {
		c.calibration = camera.CalibrationOf(raw, float64(cal.Width), float64(cal.Height))
	}
	return hs
}

// findVisionBin is the dartcade-vision binary: path if given, else the one next to the bridge,
// else the one on the PATH.
func findVisionBin(path string) (string, error) {
	if path != "" {
		found, err := exec.LookPath(path)
		if err != nil {
			return "", fmt.Errorf("vision_bin: %w", err)
		}
		return found, nil
	}
	if self, err := os.Executable(); err == nil {
		if next, err := exec.LookPath(filepath.Join(filepath.Dir(self), "dartcade-vision")); err == nil {
			return next, nil
		}
	}
	if found, err := exec.LookPath("dartcade-vision"); err == nil {
		return found, nil
	}
	return "", errors.New("no dartcade-vision binary next to the bridge or on the PATH (vision_bin, --vision-bin)")
}

// pickDevices is the cameras named in list (comma-separated inputs), or all of them.
func pickDevices(all []vision.Device, list string) ([]vision.Device, error) {
	if list == "" {
		if len(all) == 0 {
			return nil, errors.New("no cameras found")
		}
		return all, nil
	}
	var out []vision.Device
	for _, in := range strings.Split(list, ",") {
		in = strings.TrimSpace(in)
		i := slices.IndexFunc(all, func(d vision.Device) bool { return d.Input == in })
		if i < 0 {
			return nil, fmt.Errorf("camera %q not found (dartcade-vision-station --list shows them)", in)
		}
		out = append(out, all[i])
	}
	return out, nil
}

// Run sends the camera source's events as event batches on eventCh until ctx ends or a camera
// stops. Each calibration change starts a new tracker on the same cameras. A signal on
// resendMotion sends the current motion state again (the backend just connected). It is eventCh's
// only sender, so it closes it when it returns.
func (c *cameraSource) Run(ctx context.Context, eventCh chan<- []differ.Event) error {
	defer close(eventCh)
	defer func() {
		if ctx.Err() != nil {
			c.release()
		}
	}()
	defer c.sendHealth()      // a camera that stopped is in it
	var motion []differ.Event // the last motion.state, as differ.ReplayMotion keeps it
	for {
		tracker, det := c.track()
		again, err := c.score(ctx, tracker, eventCh, &motion)
		if det != nil {
			det.Close()
		}
		if c.released.Load() {
			return nil
		}
		if !again || err != nil {
			return err
		}
	}
}

// score runs tracker (nil: none, the source waits) until ctx ends (false), a camera stops (false,
// why) or the calibration changes (true).
func (c *cameraSource) score(ctx context.Context, tracker *vision.Tracker, eventCh chan<- []differ.Event, motion *[]differ.Event) (bool, error) {
	run, cancel := context.WithCancel(ctx)
	defer cancel()
	var out chan []vision.Event // nil while no tracker runs: never ready
	done := make(chan error, 1)
	if tracker != nil {
		out = make(chan []vision.Event, 16)
		go func() { done <- vision.CameraSource{Shots: c.shots, Tracker: tracker}.Run(run, out) }()
	}
	stop := func() error {
		cancel()
		if out == nil {
			return nil
		}
		for range out {
		}
		return <-done
	}
	var visit string            // the open visit's id, "" when none is
	var resume <-chan time.Time // the pause runs out
	c.mu.Lock()
	if !c.calibrating.IsZero() {
		resume = time.After(time.Until(c.calibrating.Add(calibrationIdle)))
	}
	c.mu.Unlock()
	for {
		select {
		case evs, ok := <-out:
			if !ok {
				return false, <-done
			}
			batch := fromVision(evs, c.started)
			stable := false
			if n := len(batch); n > 0 && batch[n-1].Kind == "motion.state" {
				*motion = batch[n-1:]
				state := (*motion)[0].Data.(*schema.MotionStateData).State
				stable = state == schema.MotionStateDataStateStable
				status := statusRunning
				if state == schema.MotionStateDataStateTakeout {
					status = statusTakeout
				}
				c.setStatus(status)
				if c.stable != nil && stable {
					c.stable()
				}
			}
			for _, e := range evs {
				switch e.Kind {
				case vision.VisitOpened:
					visit = e.Visit
				case vision.TakeoutFinished:
					visit = ""
				}
			}
			// The board is idle and empty: check the calibration against the board's edges
			if stable && visit == "" && time.Since(c.lastCheck) >= driftEvery && c.checking.CompareAndSwap(false, true) {
				c.lastCheck = time.Now()
				go c.checkDrift()
			}
			sendBatch(eventCh, batch)
		case <-c.resendMotion:
			sendBatch(eventCh, *motion)
		case <-c.reload:
			return true, stop()
		case <-c.reset:
			sendBatch(eventCh, c.cleared(visit, time.Now()))
			return true, stop()
		case <-resume:
			return true, stop()
		case <-ctx.Done():
			return false, stop()
		}
	}
}

// lock keeps each camera's exposure and white balance at what its automatics chose after
// lockSettle, so a change in the picture is the board, not the camera adjusting; release gives
// the automatics back. Given up when ctx ends first.
func (c *cameraSource) lock(ctx context.Context) {
	defer close(c.locked)
	select {
	case <-ctx.Done():
		return
	case <-time.After(lockSettle):
	}
	for _, cam := range c.devices {
		restore, summary, err := vision.LockSettings(cam.Device)
		if err != nil {
			summary = "not locked: " + err.Error()
		}
		log.Info("camera settings", "input", cam.Device.Input, "settings", summary)
		c.mu.Lock()
		c.restore = append(c.restore, restore)
		c.locks = append(c.locks, schema.CameraLock{Input: cam.Device.Input, Summary: summary})
		c.mu.Unlock()
	}
	c.sendStatus(ctx)
}

// configureCameras answers the backend's cameras.configure: it keeps the settings in bridge.toml and
// calls restart, so the bridge runs again on them (as a source switch does), or reports why not
// with cameras.status, changing nothing.
func (c *cameraSource) configureCameras(ctx context.Context, data json.RawMessage, restart func()) {
	var d schema.CamerasConfigureData
	if err := json.Unmarshal(data, &d); err != nil {
		log.Debug("cameras.configure: malformed, dropped", "err", err)
		return
	}
	s := cameraSettings{Cameras: d.Cameras, FPS: int(d.Fps), Size: string(d.Size), Lock: d.Lock}
	if err := c.keep(ctx, s); err != nil {
		log.Warn("camera settings refused", "err", err)
		c.mu.Lock()
		c.refused = err.Error()
		c.mu.Unlock()
		c.sendStatus(ctx)
		return
	}
	log.Info("starting again with the new camera settings", "cameras", s.Cameras, "fps", s.FPS, "size", s.Size, "lock", s.Lock)
	restart()
}

// keep writes s to bridge.toml once every camera it names is on the machine.
func (c *cameraSource) keep(ctx context.Context, s cameraSettings) error {
	switch {
	case c.pinned:
		return errors.New("the camera settings are set on the bridge's machine (a --camera flag or DARTCADE_CAMERA*): change them there")
	case c.cfgPath == "":
		return errors.New("the bridge has no bridge.toml to keep the settings in")
	}
	all, err := c.listDevices(ctx)
	if err != nil {
		return fmt.Errorf("listing the cameras: %w", err)
	}
	for i, in := range s.Cameras {
		if slices.Contains(s.Cameras[:i], in) {
			return fmt.Errorf("camera %q is listed twice", in) // it would be opened twice, and the second open fails
		}
	}
	if _, err := pickDevices(all, strings.Join(s.Cameras, ",")); err != nil {
		return err
	}
	if slices.Equal(c.settings.Cameras, []string{"synthetic"}) {
		s.Cameras = c.settings.Cameras // the made-up cameras exist only under that name
	}
	prev := c.settings
	retry.Store(&cameraRetry{prev: &prev})
	return saveSettings(c.cfgPath, s)
}

// saveSettings writes s to bridge.toml at cfgPath as cameraKeys.
func saveSettings(cfgPath string, s cameraSettings) error {
	for _, kv := range [][2]string{{"cameras", strings.Join(s.Cameras, ",")}, {"camera_fps", strconv.Itoa(s.FPS)}, {"camera_size", s.Size}, {"camera_lock", strconv.FormatBool(s.Lock)}} {
		if err := setConfigKey(cfgPath, kv[0], kv[1]); err != nil {
			return err
		}
	}
	return nil
}

// sendStatus sends cameras.status: the machine's cameras and what the source runs with.
func (c *cameraSource) sendStatus(ctx context.Context) {
	if c.tr == nil {
		return
	}
	all, err := c.listDevices(ctx)
	if err != nil {
		log.Warn("listing the cameras", "err", err)
	}
	cal, _ := vision.LoadCalibration(c.calPath)
	var size vision.Size
	if len(c.devices) > 0 {
		size = c.devices[0].Size
	}
	devices := make([]schema.CameraDevice, len(all))
	for i, d := range all {
		devices[i] = schema.CameraDevice{Input: d.Input, Name: d.Name, Calibrated: calibrated(cal, d.Input, size)}
	}
	c.mu.Lock()
	st := schema.CamerasStatusData{
		Devices: devices,
		Cameras: make([]string, len(c.devices)),
		Fps:     schema.CameraFps(c.settings.FPS),
		Lock:    c.settings.Lock,
		Size:    fmt.Sprintf("%dx%d", size.Width, size.Height),
		Locks:   append([]schema.CameraLock{}, c.locks...),
	}
	if c.refused != "" { // said once: a later status is about what runs then
		st.Error = &c.refused
		c.refused = ""
	}
	c.mu.Unlock()
	for i, cam := range c.devices {
		st.Cameras[i] = cam.Device.Input
	}
	c.tr.SendMessage(map[string]any{"kind": "cameras.status", "data": st})
}

// calibrated says whether cal has the camera input at frame size s.
func calibrated(cal vision.Calibration, input string, s vision.Size) bool {
	return cal.Width == s.Width && cal.Height == s.Height &&
		slices.ContainsFunc(cal.Cameras, func(cc vision.CameraCalibration) bool { return cc.Device == input })
}

// releaseTimeout bounds the wait for a camera to close once its context ended.
const releaseTimeout = 5 * time.Second

// release waits for the cameras to close (they end with the context they were opened with), so a
// source started next can open them again.
func (c *cameraSource) release() {
	if c.locked != nil {
		<-c.locked
	}
	c.mu.Lock()
	for _, f := range c.restore {
		f()
	}
	c.restore = nil
	c.mu.Unlock()
	deadline := time.After(releaseTimeout)
	for _, d := range c.devices {
		select {
		case <-d.Done():
		case <-deadline:
			log.Warn("camera source: a camera is still open", "camera", d.Device.Input)
			return
		}
	}
}

// restart has Run start a new tracker.
// releaseCameras closes the cameras and waits until they are, while the run goes on: a switch to
// Board Manager frees them before Autodarts starts.
func (c *cameraSource) releaseCameras() {
	c.released.Store(true)
	if c.closeCams != nil {
		c.closeCams()
		waitClosed(c.devices)
	}
}

func (c *cameraSource) restart() {
	select {
	case c.reload <- struct{}{}:
	default:
	}
}

func (c *cameraSource) describe(trCfg *transport.Config, _ *diag.Setup) {
	trCfg.Source = schema.BridgeHelloDataSourceCameras
}

// After a dart, a takeout or a connect: a still from each camera's newest frame, as Board Manager's
// path fetches them, and the combined still from each round (only while the backend is up)
func (c *cameraSource) attach(ctx context.Context, tr *transport.Transport) {
	c.tr = tr
	combined := camera.NewCompositorWith(func(context.Context) (camera.Calibration, error) {
		c.mu.Lock()
		defer c.mu.Unlock()
		if c.homs == nil {
			return camera.Calibration{}, errors.New("the cameras aren't calibrated")
		}
		return c.calibration, nil
	}, tr.SendStill)
	c.stills = camera.NewGrabbing(func() int { return len(c.devices) }, c.grab, func(st camera.Still) {
		tr.SendStill(st)
		combined.Add(ctx, st)
	})
	go func() {
		tick := time.NewTicker(healthEvery)
		defer tick.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
				c.sendHealth()
			}
		}
	}()
}

// sendHealth sends camera.health now (only while the backend is up).
func (c *cameraSource) sendHealth() {
	if c.tr == nil || !c.tr.Connected() {
		return
	}
	c.mu.Lock()
	fits, calibratedAt := c.fits, c.calibratedAt
	c.mu.Unlock()
	now := time.Now()
	cams := make([]camStatus, len(c.devices))
	for i, d := range c.devices {
		_, at := d.Latest()
		cams[i] = camStatus{input: d.Device.Input, age: now.Sub(at), delay: d.Delay()}
		if at.IsZero() {
			cams[i].age = now.Sub(c.started)
		}
		if i < len(fits) {
			cams[i].fitMM = fits[i]
		}
		select {
		case <-d.Done():
			cams[i].stopped, cams[i].err = true, d.Err()
		default:
		}
	}
	c.tr.SendMessage(map[string]any{"kind": "camera.health", "data": c.health.report(now, cams, calibratedAt)})
}

// checkDrift fits each camera's calibration to the board's edges in its newest frame and keeps
// how far it moved, then reports. The calibration in use stays: recalibrating is the player's call.
func (c *cameraSource) checkDrift() {
	defer c.checking.Store(false)
	defer c.sendHealth()
	c.mu.Lock()
	homs, rings := c.homs, c.rings
	c.mu.Unlock()
	if homs == nil {
		return
	}
	at := time.Now()
	req := make([]detect.CalibrateCamera, 0, len(c.devices))
	idx := make([]int, 0, len(c.devices))
	for i, d := range c.devices {
		frame, _ := d.Latest()
		if frame == nil {
			continue
		}
		h := [9]float64(homs[i])
		req = append(req, detect.CalibrateCamera{Frame: frame, Homography: &h})
		idx = append(idx, i)
	}
	if len(req) == 0 {
		return
	}
	fits, _, err := detect.Calibrate(c.bin, req, rings, false)
	for k, i := range idx {
		d := schema.CameraHealthCameraDrift{CheckedAt: at}
		switch {
		case err != nil:
			d.Error = ptr(clip(err.Error()))
		case k >= len(fits):
			d.Error = ptr("no fit for this camera")
		case fits[k].Error != "":
			d.Error = ptr(clip(fits[k].Error))
		default:
			mm, derr := driftMM(homs[i], vision.Homography(fits[k].Homography))
			if derr != nil {
				d.Error = ptr(clip(derr.Error()))
			} else {
				d.Mm = &mm
				log.Info("camera calibration checked", "camera", i, "drift_mm", mm)
			}
		}
		c.health.setDrift(i, d)
	}
}

func (c *cameraSource) onConnect(ctx context.Context) {
	c.sendHealth()
	select {
	case c.resendMotion <- struct{}{}:
	default:
	}
	c.stills.Trigger(ctx, 0)
	go c.sendStatus(ctx)
}

func (c *cameraSource) afterBatch(ctx context.Context, seq uint64, evs []differ.Event) {
	if c.tr.Connected() && triggersStills(evs) {
		c.stills.Trigger(ctx, seq)
	}
	if c.tr.Connected() {
		if d := c.samples.take(evs); d != nil {
			go c.sendSample(d, seq)
		}
	}
}

// grab is camera cam's newest frame straightened onto the board, as a JPEG (gray: the cameras
// deliver gray frames). None while the cameras aren't calibrated: there is no board to straighten.
func (c *cameraSource) grab(_ context.Context, cam int) ([]byte, error) {
	c.mu.Lock()
	homs := c.homs
	c.mu.Unlock()
	if homs == nil {
		return nil, errors.New("the cameras aren't calibrated")
	}
	frame, _ := c.devices[cam].Latest()
	if frame == nil {
		return nil, errors.New("no frame yet")
	}
	var buf bytes.Buffer
	err := jpeg.Encode(&buf, vision.Straighten(frame, homs[cam], camera.Size), &jpeg.Options{Quality: 85})
	return buf.Bytes(), err
}

// relay answers the backend's board commands as Board Manager would, so the app's status, Start,
// Stop, Reset, Start with the game and Reset on next player work on a camera board too. Stop
// closes the cameras (the bridge runs again without them, restart); Calibrate is the app's
// Calibration tab here.
func (c *cameraSource) relay(_ context.Context, req schema.BmRequestData, send func(any) bool, restart func()) {
	switch req.Op {
	case schema.BmRequestDataOpState:
		c.mu.Lock()
		status := c.status
		c.mu.Unlock()
		send(boardAnswer(req.Id, status, true))
	case schema.BmRequestDataOpStart:
		send(boardOK(req.Id))
	case schema.BmRequestDataOpStop:
		camerasOff.Store(true)
		send(boardOK(req.Id))
		go afterAnswer(restart)
	case schema.BmRequestDataOpReset:
		select {
		case c.reset <- struct{}{}:
		default:
		}
		send(boardOK(req.Id))
	default:
		send(boardRefused(req.Id, req.Op))
	}
}

// cleared is the app's Reset of an open visit, as Board Manager's reset reaches the backend; none
// when no visit is open.
func (c *cameraSource) cleared(visit string, at time.Time) []differ.Event {
	if visit == "" {
		return nil
	}
	data := &schema.VisitClearedData{VisitId: schema.VisitId(visit), Reason: schema.VisitClearedDataReasonManualReset}
	return []differ.Event{{Kind: "visit.cleared", Data: data, RecvWall: at, RecvMonoNs: at.Sub(c.started).Nanoseconds()}}
}

func (c *cameraSource) setStatus(s string) {
	c.mu.Lock()
	c.status = s
	c.mu.Unlock()
}

// fromVision is the tracker's events as Board Manager's would reach the backend.
func fromVision(evs []vision.Event, started time.Time) []differ.Event {
	out := make([]differ.Event, 0, len(evs))
	for _, e := range evs {
		visit := schema.VisitId(e.Visit)
		kind := e.Kind
		var data any
		switch e.Kind {
		case vision.VisitOpened:
			data = &schema.VisitOpenedData{VisitId: visit}
		case vision.DartDetected:
			if e.Index > 2 { // a visit is three darts: the schema has no place for a fourth
				log.Warn("camera source: a fourth dart in the visit, not sent", "segment", e.Dart.Segment.Name)
				continue
			}
			data = &schema.DartDetectedData{VisitId: visit, Index: e.Index, Dart: cameraDart(e.Dart)}
		case vision.TakeoutStarted:
			// shortcut: the schema's triggers are Board Manager's; the closest is borrowed (the backend
			// doesn't read it). Add a camera trigger to the schema if anything comes to depend on it.
			data = &schema.TakeoutStartedData{VisitId: visit, Trigger: schema.TakeoutStartedDataTriggerMotionIsHand}
		case vision.TakeoutFinished:
			data = &schema.TakeoutFinishedData{VisitId: visit, Trigger: schema.TakeoutFinishedDataTriggerNumThrowsZero, DurationMs: int(e.Took.Milliseconds())}
		case vision.MotionChanged:
			// Board Manager's motion flags have no counterpart here, so no motion event: only the state
			st, ok := motionStates[e.Motion]
			if !ok {
				continue
			}
			kind, data = "motion.state", &schema.MotionStateData{State: st}
		default:
			continue
		}
		out = append(out, differ.Event{Kind: kind, Data: data, RecvWall: e.At, RecvMonoNs: e.At.Sub(started).Nanoseconds()})
	}
	return out
}

// motionStates is the tracker's motion as motion.state has it. A takeout's partial or full is left
// out: the tracker can't tell them apart.
var motionStates = map[vision.Motion]schema.MotionStateDataState{
	vision.MotionStable:  schema.MotionStateDataStateStable,
	vision.MotionWaiting: schema.MotionStateDataStateWaiting,
	vision.MotionDart:    schema.MotionStateDataStateDart,
	vision.MotionHand:    schema.MotionStateDataStateHand,
	vision.MotionTakeout: schema.MotionStateDataStateTakeout,
}

// cameraDart is a dart the cameras saw. One off the board is a near miss (M<n>); a bounce-out is a
// Miss with no coords, as Board Manager sends it.
func cameraDart(d vision.Dart) schema.Dart {
	seg := d.Segment
	if d.Bounced {
		bouncer := true
		return schema.Dart{Segment: schema.Segment{Name: "Miss", Bed: schema.SegmentBedOutside}, Bouncer: &bouncer}
	}
	return schema.Dart{
		Segment: schema.Segment{Name: seg.Name, Number: seg.Number, Bed: schema.SegmentBed(seg.Bed), Multiplier: schema.SegmentMultiplier(seg.Multiplier)},
		Score:   d.Score,
		Coords:  &schema.Coords{X: d.Tip.X, Y: d.Tip.Y},
		Polar:   differ.Polar(d.Tip.X, d.Tip.Y),
	}
}
