package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image/jpeg"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"dartcade/bridge/internal/camera"
	"dartcade/bridge/internal/diag"
	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
	"dartcade/bridge/internal/transport"
	"github.com/W3D3/dartcade-vision/go/detect"
	"github.com/W3D3/dartcade-vision/go/vision"
	"github.com/charmbracelet/log"
)

// defaultCameraFPS is how many shots a second the camera source takes unless camera_fps says
// otherwise, dartcade-vision-station's default.
const defaultCameraFPS = 30

// cameraSource scores the board from the bridge's own cameras: the tracker's events, as Board
// Manager's would reach the backend.
type cameraSource struct {
	cams         vision.CameraSource
	det          *vision.Detector
	started      time.Time // for recv_mono_ns
	resendMotion chan struct{}
	devices      []*vision.Camera
	homs         []vision.Homography
	calibration  camera.Calibration // for the combined still's weights
	stable       func()             // called on each stable motion state (the synthetic board starts on the first)

	tr     *transport.Transport
	stills *camera.Fetcher
}

// openCameras is the camera source: the cameras cfg names (all by default) at the frame size
// vision.json in the config dir was calibrated for, and a tracker over them. It fails when the
// dartcade-vision binary, the calibration or a camera is missing.
func openCameras(ctx context.Context, cfg Config, cfgPath string) (*cameraSource, error) {
	bin, err := findVisionBin(cfg.VisionBin)
	if err != nil {
		return nil, err
	}
	if cfg.Cameras == "synthetic" {
		cams, cal, ready := synthCameras(ctx)
		src, err := trackCameras(ctx, cams, cal, bin, defaultCameraFPS)
		if err == nil {
			src.cams.Tracker.MotionShare = 0.0005 // a synthetic dart is thinner than a real one
			src.stable = ready
		}
		return src, err
	}
	calPath := filepath.Join(filepath.Dir(cfgPath), "vision.json")
	cal, err := vision.LoadCalibration(calPath)
	if err != nil {
		return nil, fmt.Errorf("reading the calibration %s: %w", calPath, err)
	}
	if len(cal.Cameras) == 0 {
		return nil, fmt.Errorf("no calibration at %s: calibrate the cameras with dartcade-vision-station first", calPath)
	}
	devs, err := vision.ListDevices(ctx)
	if err != nil {
		return nil, fmt.Errorf("listing the cameras: %w", err)
	}
	if devs, err = pickDevices(devs, cfg.Cameras); err != nil {
		return nil, err
	}
	cams := make([]*vision.Camera, len(devs))
	for i, d := range devs {
		if cams[i], err = vision.OpenCamera(ctx, d, vision.Size{Width: cal.Width, Height: cal.Height, FPS: cfg.CameraFPS}); err != nil {
			return nil, fmt.Errorf("opening camera %s: %w", d.Input, err)
		}
		log.Info("camera open", "input", d.Input)
	}
	return trackCameras(ctx, cams, cal, bin, cfg.CameraFPS)
}

// trackCameras tracks darts on cams with their calibration in cal, located by the dartcade-vision
// binary bin, fps shots a second. It starts bin once first, so a binary that can't run here fails
// now, not at the first dart.
func trackCameras(ctx context.Context, cams []*vision.Camera, cal vision.Calibration, bin string, fps int) (*cameraSource, error) {
	hs := make([]vision.Homography, len(cams))
	probe := make([]detect.Camera, len(cams))
	for i, c := range cams {
		cc, ok := cal.For(c)
		if !ok {
			return nil, fmt.Errorf("camera %s has no calibration for %dx%d: calibrate it with dartcade-vision-station", c.Device.Input, c.Size.Width, c.Size.Height)
		}
		hs[i] = cc.Board
		probe[i] = detect.Camera{Homography: [9]float64(cc.Board), Width: c.Size.Width, Height: c.Size.Height}
	}
	d, err := detect.Start(bin, probe, detect.Rings(cal.Board()))
	if err != nil {
		return nil, fmt.Errorf("starting %s: %w", bin, err)
	}
	d.Close()
	det, err := vision.NewDetector(hs, cal.Board(), bin)
	if err != nil {
		return nil, err
	}
	raw := make([][9]float64, len(hs))
	for i, h := range hs {
		raw[i] = h
	}
	return &cameraSource{
		cams:         vision.CameraSource{Shots: vision.NewLive(ctx, cams, time.Second/time.Duration(fps)), Tracker: vision.NewTracker(det)},
		det:          det,
		started:      time.Now(),
		resendMotion: make(chan struct{}, 1),
		devices:      cams,
		homs:         hs,
		calibration:  camera.CalibrationOf(raw, float64(cal.Width), float64(cal.Height)),
	}, nil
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
// stops, then stops dartcade-vision. A signal on resendMotion sends the current motion state
// again (the backend just connected). It is eventCh's only sender, so it closes it when it returns.
func (c *cameraSource) Run(ctx context.Context, eventCh chan<- []differ.Event) error {
	defer close(eventCh)
	defer c.det.Close()
	out := make(chan []vision.Event, 16)
	done := make(chan error, 1)
	go func() { done <- c.cams.Run(ctx, out) }()
	var motion []differ.Event // the last motion.state, as differ.ReplayMotion keeps it
	for {
		select {
		case evs, ok := <-out:
			if !ok {
				return <-done
			}
			batch := fromVision(evs, c.started)
			if n := len(batch); n > 0 && batch[n-1].Kind == "motion.state" {
				motion = batch[n-1:]
				if c.stable != nil && motion[0].Data.(*schema.MotionStateData).State == schema.MotionStateDataStateStable {
					c.stable()
				}
			}
			sendBatch(eventCh, batch)
		case <-c.resendMotion:
			sendBatch(eventCh, motion)
		}
	}
}

func (c *cameraSource) describe(trCfg *transport.Config, _ *diag.Setup) {
	trCfg.Source = schema.BridgeHelloDataSourceCameras
}

// After a dart, a takeout or a connect: a still from each camera's newest frame, as Board Manager's
// path fetches them, and the combined still from each round (only while the backend is up)
func (c *cameraSource) attach(ctx context.Context, tr *transport.Transport) {
	c.tr = tr
	combined := camera.NewCompositorWith(func(context.Context) (camera.Calibration, error) { return c.calibration, nil }, tr.SendStill)
	c.stills = camera.NewGrabbing(func() int { return len(c.devices) }, c.grab, func(st camera.Still) {
		tr.SendStill(st)
		combined.Add(ctx, st)
	})
}

func (c *cameraSource) onConnect(ctx context.Context) {
	select {
	case c.resendMotion <- struct{}{}:
	default:
	}
	c.stills.Trigger(ctx, 0)
}

func (c *cameraSource) afterBatch(ctx context.Context, seq uint64, evs []differ.Event) {
	if c.tr.Connected() && triggersStills(evs) {
		c.stills.Trigger(ctx, seq)
	}
}

// grab is camera cam's newest frame straightened onto the board, as a JPEG (gray: the cameras
// deliver gray frames).
func (c *cameraSource) grab(_ context.Context, cam int) ([]byte, error) {
	frame, _ := c.devices[cam].Latest()
	if frame == nil {
		return nil, errors.New("no frame yet")
	}
	var buf bytes.Buffer
	err := jpeg.Encode(&buf, vision.Straighten(frame, c.homs[cam], camera.Size), &jpeg.Options{Quality: 85})
	return buf.Bytes(), err
}

// relay says there is no Board Manager to call.
func (c *cameraSource) relay(_ context.Context, req schema.BmRequestData, send func(any) bool) {
	msg := "no Board Manager on the camera source"
	send(map[string]any{"kind": "bm.response", "data": schema.BmResponseData{Id: req.Id, Error: &msg}})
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
