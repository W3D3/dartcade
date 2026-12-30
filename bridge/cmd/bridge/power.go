package main

import (
	"context"
	"encoding/json"
	"net/http"
	"sync/atomic"
	"time"

	"dartcade/bridge/internal/diag"
	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
	"dartcade/bridge/internal/transport"
	"github.com/charmbracelet/log"
)

// The camera source's state in Board Manager's words, so the app shows a camera board as it shows
// an Autodarts one.
const (
	statusRunning     = "Running"
	statusTakeout     = "Takeout in progress"
	statusCalibrating = "Calibrating"
	statusSetup       = "Setup" // a camera has no calibration yet
	statusError       = "Error" // dartcade-vision can't run on the calibration
	statusStopped     = "Stopped"
)

// camerasOff is the app's Stop on the camera source: the bridge runs without its cameras until
// Start. Kept across the bridge's in-process restarts, not across a restart of the bridge itself,
// as Board Manager starts again after a reboot.
var camerasOff atomic.Bool

// camerasStarting is the app's Start reopening the cameras: when they don't open the board stays
// stopped, rather than the bridge restarting in a loop.
var camerasStarting atomic.Bool

// answerLeaves is how long a restart waits for its answer to leave before the connection closes.
// shortcut: a fixed wait; a transport flush would say when it did.
var answerLeaves = time.Second

func afterAnswer(restart func()) {
	time.Sleep(answerLeaves)
	restart()
}

func boardAnswer(id, status string, running bool) map[string]any {
	ok := http.StatusOK
	return map[string]any{"kind": "bm.response", "data": schema.BmResponseData{Id: id, Status: &ok, State: schema.BmResponseDataState{"status": status, "running": running, "event": nil}}}
}

func boardOK(id string) map[string]any {
	ok := http.StatusOK
	return map[string]any{"kind": "bm.response", "data": schema.BmResponseData{Id: id, Status: &ok}}
}

// boardRefused answers an op the camera source has no counterpart for: Calibrate is the app's
// Calibration tab, the raw camera frame Board Manager's.
func boardRefused(id string, op schema.BmRequestDataOp) map[string]any {
	conflict := http.StatusConflict
	msg := "the camera source has no " + string(op)
	return map[string]any{"kind": "bm.response", "data": schema.BmResponseData{Id: id, Status: &conflict, Error: &msg}}
}

// stoppedCameras is the camera source after the app's Stop: connected, cameras closed, waiting
// for Start.
type stoppedCameras struct{}

func (stoppedCameras) Run(ctx context.Context, eventCh chan<- []differ.Event) error {
	defer close(eventCh)
	<-ctx.Done()
	return nil
}

func (stoppedCameras) describe(trCfg *transport.Config, _ *diag.Setup) {
	trCfg.Source = schema.BridgeHelloDataSourceCameras
}

func (stoppedCameras) attach(context.Context, *transport.Transport)              {}
func (stoppedCameras) onConnect(context.Context)                                 {}
func (stoppedCameras) afterBatch(context.Context, uint64, []differ.Event)        {}
func (stoppedCameras) collectSamples(bool)                                       {}
func (stoppedCameras) releaseCameras()                                           {}
func (stoppedCameras) configureCameras(context.Context, json.RawMessage, func()) {}

func (stoppedCameras) relay(_ context.Context, req schema.BmRequestData, send func(any) bool, restart func()) {
	switch req.Op {
	case schema.BmRequestDataOpState:
		send(boardAnswer(req.Id, statusStopped, false))
	case schema.BmRequestDataOpStart:
		camerasOff.Store(false)
		camerasStarting.Store(true)
		send(boardOK(req.Id))
		go afterAnswer(restart)
	case schema.BmRequestDataOpStop, schema.BmRequestDataOpReset:
		send(boardOK(req.Id))
	default:
		send(boardRefused(req.Id, req.Op))
	}
}

func (stoppedCameras) vision(_ context.Context, req schema.VisionRequestData, send func(any) bool) {
	msg := "the cameras are stopped: start the board first"
	send(map[string]any{"kind": "vision.response", "data": schema.VisionResponseData{Id: req.Id, Status: http.StatusConflict, Error: &msg}})
}

// openCameraSource is the camera source run will use: none of the cameras after the app's Stop,
// and when a Start can't open them (logged). again: run should start over at once (a fall back).
func openCameraSource(ctx context.Context, cfg Config, cfgPath string) (src source, again bool) {
	if camerasOff.Load() {
		log.Info("camera source: stopped from the app, the cameras stay closed until Start")
		return stoppedCameras{}, false
	}
	cameras, err := openCameras(ctx, cfg, cfgPath)
	starting := camerasStarting.Swap(false)
	switch {
	case err == nil:
		return cameras, false
	case starting:
		log.Error("camera source: the cameras didn't open on Start, the board stays stopped", "err", err)
		camerasOff.Store(true)
		return stoppedCameras{}, false
	case fallBack(cfgPath, err):
		return nil, true // on the settings from before the app's change
	}
	log.Fatal("cannot score from the cameras", "err", err)
	return nil, false
}
