package main

import (
	"context"
	"fmt"
	"io"
	"math/rand/v2"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"

	"github.com/W3D3/dartcade-vision/go/vision"
)

// synthDarts is what lands on the synthetic board, a few seconds apart, before a hand pulls them out.
var synthDarts = []vision.SynthDart{
	{Tip: vision.Point{X: 0, Y: 0.4}},              // S20
	{Tip: vision.Point{X: 0.4, Y: 0}, Turn: 0.3},   // S6
	{Tip: vision.Point{X: 0, Y: -0.4}, Turn: -0.3}, // S3
}

// synthCameras is three made-up cameras on one board and their calibration (cameras = "synthetic"),
// for trying the camera source without a board. Once ready is called (the tracker knows the empty
// board), a visit of synthDarts lands, a hand pulls them out, and again, until ctx ends.
func synthCameras(ctx context.Context) (cams []*vision.Camera, cal vision.Calibration, ready func()) {
	s := vision.Size{Width: 1280, Height: 720, FPS: defaultCameraFPS}
	rig := vision.SynthRig(s.Width, s.Height)
	cal = vision.Calibration{Width: s.Width, Height: s.Height}
	frames := make([]atomic.Pointer[[]byte], len(rig))
	show := func(darts []vision.SynthDart, hand bool) {
		for i, rc := range rig {
			rng := rand.New(rand.NewPCG(uint64(i), uint64(len(darts))))
			img := rc.Render(darts, 1, 2, rng)
			if hand {
				img = rc.RenderHand(darts, rng)
			}
			frames[i].Store(&img.Pix)
		}
	}
	show(nil, false)
	cams = make([]*vision.Camera, len(rig))
	for i, rc := range rig {
		dev := vision.Device{Name: fmt.Sprint("synthetic camera ", i), Input: fmt.Sprint("synthetic", i)}
		cal.Cameras = append(cal.Cameras, vision.CameraCalibration{Device: dev.Input, Board: rc.Board})
		r, w := io.Pipe()
		cams[i] = vision.ReadCamera(dev, s, r)
		go func() {
			for ctx.Err() == nil {
				w.Write(*frames[i].Load())
				time.Sleep(time.Second / defaultCameraFPS)
			}
			w.Close()
		}()
	}
	start := make(chan struct{})
	go func() {
		select {
		case <-ctx.Done():
			return
		case <-start:
		}
		tick := time.NewTicker(3 * time.Second)
		defer tick.Stop()
		for n := 0; ; n = (n + 1) % (len(synthDarts) + 1) {
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
			}
			if n == len(synthDarts) {
				show(synthDarts, true)
				time.Sleep(1500 * time.Millisecond)
				show(nil, false)
				continue
			}
			show(synthDarts[:n+1], false)
		}
	}()
	return cams, cal, sync.OnceFunc(func() { close(start) })
}

// synthCalibration is where the synthetic cameras' calibration is kept, never the real board's
// vision.json: vision-synthetic.json in the config dir, which starts uncalibrated so the app's
// calibration can be tried on them, or without a config dir a file that holds their true calibration
// until ctx ends.
func synthCalibration(ctx context.Context, cal vision.Calibration, cfgPath string) (string, error) {
	if cfgPath != "" {
		return filepath.Join(filepath.Dir(cfgPath), "vision-synthetic.json"), nil
	}
	dir, err := os.MkdirTemp("", "dartcade-synthetic-")
	if err != nil {
		return "", err
	}
	context.AfterFunc(ctx, func() { os.RemoveAll(dir) })
	path := filepath.Join(dir, "vision.json")
	return path, cal.Save(path)
}
