package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"runtime"
	"time"

	"dartcade/bridge/internal/bm"
	"dartcade/bridge/internal/schema"
	"github.com/W3D3/dartcade-vision/go/vision"
	"github.com/charmbracelet/log"
	"github.com/kardianos/service"
)

// answerSourceSwitch answers the backend's bridge.source and, once the switch is kept, calls
// restart to end this run so the bridge runs again on the new source.
func answerSourceSwitch(ctx context.Context, cfg Config, cfgPath string, pinned bool, data json.RawMessage, send func(any) bool, restart func()) {
	var req schema.BridgeSourceData
	if err := json.Unmarshal(data, &req); err != nil {
		log.Debug("bridge.source: malformed, dropped", "err", err)
		return
	}
	res := schema.BridgeSourceResultData{Id: req.Id}
	err := switchSource(ctx, cfg, cfgPath, pinned, req.Source)
	if err != nil {
		log.Warn("source switch refused", "to", req.Source, "err", err)
		msg := err.Error()
		res.Error = &msg
	}
	send(map[string]any{"kind": "bridge.source.result", "data": res})
	if err != nil || string(req.Source) == cfg.Source {
		return
	}
	log.Info("switching the source", "from", cfg.Source, "to", req.Source)
	// shortcut: a second for the answer to leave before the connection closes; a transport flush
	// would say when it did
	time.Sleep(time.Second)
	restart()
}

// sourceCheckTimeout bounds the check that the new source runs here.
const sourceCheckTimeout = 15 * time.Second

// switchSource keeps source to in bridge.toml for the next run, once it is sure it can run here,
// so a refused switch leaves the board as it was. It refuses when the source is pinned on the
// machine (--source or DARTCADE_SOURCE), as those win over bridge.toml.
func switchSource(ctx context.Context, cfg Config, cfgPath string, pinned bool, to schema.BridgeSourceDataSource) error {
	if string(to) == cfg.Source {
		return nil
	}
	if pinned {
		return errors.New("the source is set on the bridge's machine (--source or DARTCADE_SOURCE): change it there")
	}
	if cfgPath == "" {
		return errors.New("the bridge has no bridge.toml to keep the source in")
	}
	ctx, cancel := context.WithTimeout(ctx, sourceCheckTimeout)
	defer cancel()
	if err := sourceRuns(ctx, cfg, to); err != nil {
		return err
	}
	return setConfigKey(cfgPath, "source", string(to))
}

// sourceRuns says why source to can't run on this machine, or nil.
func sourceRuns(ctx context.Context, cfg Config, to schema.BridgeSourceDataSource) error {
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
		_, err = pickDevices(devs, cfg.Cameras)
		return err
	case schema.BridgeSourceDataSourceBoardManager:
		if cfg.BoardURL == "" {
			return errors.New("no Board Manager address: set board_url in bridge.toml")
		}
		if err := bm.NewClient(cfg.BoardURL).Init(ctx); err != nil {
			return fmt.Errorf("the Board Manager at %s doesn't answer: %w", cfg.BoardURL, err)
		}
		return nil
	}
	return fmt.Errorf("unknown source %q", to)
}
