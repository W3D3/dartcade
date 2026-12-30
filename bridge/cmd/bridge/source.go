package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"runtime"
	"sync"
	"time"

	"dartcade/bridge/internal/bm"
	"dartcade/bridge/internal/schema"
	"github.com/W3D3/dartcade-vision/go/vision"
	"github.com/charmbracelet/log"
	"github.com/kardianos/service"
)

// answerSourceSwitch answers the backend's bridge.source and, once the switch is kept, calls
// restart to end this run so the bridge runs again on the new source. bmu: the Board Manager unit
// the switch stops and starts, nil when the owner does that. release closes the run's cameras: a
// switch away from them frees them before Board Manager starts, and a refused one then ends the run
// too, so it opens them again on the old source.
func answerSourceSwitch(ctx context.Context, cfg Config, cfgPath string, pinned bool, bmu *bmUnit, release func(), data json.RawMessage, send func(any) bool, restart func()) {
	var req schema.BridgeSourceData
	if err := json.Unmarshal(data, &req); err != nil {
		log.Debug("bridge.source: malformed, dropped", "err", err)
		return
	}
	res := schema.BridgeSourceResultData{Id: req.Id}
	err := errors.New("another switch is under way: try again once it is done")
	released := false
	if switching.TryLock() {
		defer switching.Unlock()
		released, res.BoardManager, err = switchSource(ctx, cfg, cfgPath, pinned, bmu, release, req.Source)
	}
	if err != nil {
		log.Warn("source switch refused", "to", req.Source, "err", err)
		msg := err.Error()
		res.Error = &msg
	}
	send(map[string]any{"kind": "bridge.source.result", "data": res})
	if err != nil && released {
		afterAnswer(restart) // the cameras open again on the source the board keeps
		return
	}
	if err != nil || string(req.Source) == cfg.Source {
		return
	}
	log.Info("switching the source", "from", cfg.Source, "to", req.Source)
	camerasOff.Store(false) // a Stop was for the cameras the bridge had
	afterAnswer(restart)
}

// switching is held by the switch under way: one at a time per bridge.
var switching sync.Mutex

// A switch's time, well inside the backend's 90 s wait for its answer: the forward steps share
// switchTimeout (Board Manager stopping or starting, at most bmHelperTimeout, then the new
// source's check: the cameras opening, or Board Manager answering, up to bmStartWait), and
// putting Board Manager back after a refusal has rollbackTimeout of its own.
const (
	switchTimeout   = 55 * time.Second
	rollbackTimeout = 20 * time.Second
)

// switchSource keeps source to in bridge.toml for the next run, once it is sure it can run here,
// so a refused switch leaves the board as it was. It refuses when the source is pinned on the
// machine (--source or DARTCADE_SOURCE), as those win over bridge.toml. Away from the cameras it
// first closes them (release; released says it did), so Board Manager can open them. With bmu it
// puts Board Manager's unit where to needs it, and back when to doesn't run; bm is where the unit
// ended up, nil when the bridge didn't move it or can't say.
func switchSource(ctx context.Context, cfg Config, cfgPath string, pinned bool, bmu *bmUnit, release func(), to schema.BridgeSourceDataSource) (released bool, bm *schema.BridgeSourceResultDataBoardManager, err error) {
	switch {
	case string(to) == cfg.Source:
		return false, nil, nil
	case pinned:
		return false, nil, errors.New("the source is set on the bridge's machine (--source or DARTCADE_SOURCE): change it there")
	case cfgPath == "":
		return false, nil, errors.New("the bridge has no bridge.toml to keep the source in")
	}
	if cfg.Source == sourceCameras {
		release()
		released = true
	}
	fwd, cancel := context.WithTimeout(ctx, switchTimeout)
	defer cancel()
	err = func() error {
		if bmu != nil {
			if err := bmu.converge(fwd, string(to)); err != nil {
				return err
			}
		}
		if err := sourceRuns(fwd, cfg, to, bmu != nil); err != nil {
			return err
		}
		return setConfigKey(cfgPath, "source", string(to))
	}()
	switch {
	case bmu == nil:
	case err == nil:
		bm = bmStateFor(string(to))
	default:
		back, cancel := context.WithTimeout(context.WithoutCancel(ctx), rollbackTimeout)
		defer cancel()
		if berr := bmu.converge(back, cfg.Source); berr != nil {
			log.Error("could not put Board Manager's unit back", "source", cfg.Source, "err", berr)
		} else {
			bm = bmStateFor(cfg.Source)
		}
	}
	return released, bm, err
}

// sourceRuns says why source to can't run on this machine, or nil. managed: the switch just
// stopped or started Board Manager, so the check waits for it to answer; else the owner does.
func sourceRuns(ctx context.Context, cfg Config, to schema.BridgeSourceDataSource, managed bool) error {
	switch to {
	case schema.BridgeSourceDataSourceCameras:
		if err := camerasAsService(runtime.GOOS, service.Interactive()); err != nil {
			return err
		}
		if _, err := findVisionBin(cfg.VisionBin); err != nil {
			return err
		}
		if cfg.Cameras == "synthetic" {
			return nil
		}
		devs, err := vision.ListDevices(ctx)
		if err != nil {
			return fmt.Errorf("listing the cameras: %w", err)
		}
		if devs, err = pickDevices(devs, cfg.Cameras); err != nil {
			return err
		}
		err = camerasFree(ctx, devs)
		if err != nil && !managed {
			err = fmt.Errorf("%w: when Autodarts is using the cameras, stop it (sudo systemctl stop autodarts) or quit the Autodarts app, then try again", err)
		}
		return err
	case schema.BridgeSourceDataSourceBoardManager:
		if cfg.BoardURL == "" {
			return errors.New("no Board Manager address: set board_url in bridge.toml")
		}
		wait := time.Duration(0)
		if managed {
			wait = bmStartWait
		}
		return answers(ctx, wait, retryEvery, func(ctx context.Context) error {
			if err := bm.NewClient(cfg.BoardURL).Init(ctx); err != nil {
				return fmt.Errorf("the Board Manager at %s doesn't answer: %w", cfg.BoardURL, err)
			}
			return nil
		})
	}
	return fmt.Errorf("unknown source %q", to)
}

// bmStartWait is how long a Board Manager that was just started may take to answer.
var bmStartWait = 45 * time.Second

// camerasFreeWait is how long a camera may stay busy after the program holding it ended.
const camerasFreeWait = 5 * time.Second

// retryEvery is how often answers tries again.
var retryEvery = time.Second

// answers retries check until it passes or wait is over (no wait: once).
func answers(ctx context.Context, wait, every time.Duration, check func(context.Context) error) error {
	deadline := time.Now().Add(wait)
	for {
		err := check(ctx)
		if err == nil || !time.Now().Before(deadline) {
			return err
		}
		select {
		case <-ctx.Done():
			return err
		case <-time.After(every):
		}
	}
}

// camerasFree opens each camera until it sends a picture and closes it again: listing them works
// while another program holds them, opening doesn't.
func camerasFree(ctx context.Context, devs []vision.Device) error {
	return answers(ctx, camerasFreeWait, retryEvery, func(ctx context.Context) error {
		camCtx, closeCams := context.WithCancel(ctx)
		var cams []*vision.Camera
		defer func() { closeCams(); waitClosed(cams) }()
		for _, d := range devs {
			cam, err := vision.OpenCamera(camCtx, d, defaultSize)
			if err == nil {
				cams = append(cams, cam)
				err = awaitFrames(cams[len(cams)-1:], firstFrameWait)
			}
			if err != nil {
				return fmt.Errorf("camera %s doesn't open: %w", d.Input, err)
			}
		}
		return nil
	})
}
