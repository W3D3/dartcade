// Package diag builds bridge.diagnostics: what the bridge, its machine and its Board Manager
// are, and what the bridge read on each Board Manager path. For troubleshooting a board without
// asking its owner; it holds counters and versions only, never a name, address, image or dart
// position.
package diag

import (
	"encoding/json"
	"os"
	"runtime"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"dartcade/bridge/internal/bm"
	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
)

// Paths counts what the bridge read on the events socket (ws) and the /api/state poll. Safe for
// concurrent use: the differ loop writes, the reporter reads.
type Paths struct {
	mu       sync.Mutex
	ws, poll schema.BmPathStats
}

// Observe counts one Board Manager frame and the events the differ made from it.
func (p *Paths) Observe(frame bm.BMFrame, evs []differ.Event) {
	if frame.BMType != "state" || (frame.Kind != "ws" && frame.Kind != "poll") {
		return
	}
	newDarts := 0
	for _, ev := range evs {
		if ev.Kind == "dart.detected" {
			newDarts++
		}
	}
	// The bed as Board Manager spelled it, before bm.BMThrow normalises it: the spelling is
	// what this counts (Board Manager 2 may camelCase it)
	var raw struct {
		Throws []struct {
			Bed     string `json:"bed"`
			Segment struct {
				Bed string `json:"bed"`
			} `json:"segment"`
		} `json:"throws"`
	}
	refused := json.Unmarshal(frame.Data, new(bm.BMStateData)) != nil || json.Unmarshal(frame.Data, &raw) != nil

	p.mu.Lock()
	defer p.mu.Unlock()
	s := &p.ws
	if frame.Kind == "poll" {
		s = &p.poll
	}
	s.Frames++
	if refused {
		s.Refused++
		return
	}
	s.Darts += newDarts
	for _, t := range raw.Throws[max(0, len(raw.Throws)-newDarts):] {
		bed := t.Bed
		if bed == "" {
			bed = t.Segment.Bed
		}
		first, _ := utf8.DecodeRuneInString(bed)
		switch {
		case unicode.IsUpper(first):
			s.BedsUpper++
		case unicode.IsLower(first):
			s.BedsCamel++
		}
		if len(bed) > 32 {
			bed = bed[:32]
		}
		s.LastBed = &bed
	}
}

// Setup is what the reporter knows about this bridge and its board.
type Setup struct {
	BridgeVersion string
	BMVersion     string
	BoardURL      string
	// Service: the service manager started the bridge, not a terminal
	Service bool
	Cameras schema.BridgeDiagnosticsDataCameras
	Started time.Time
}

// Data is the bridge.diagnostics payload now. It looks at the machine's processes, so call it
// off the throw path.
func (p *Paths) Data(s Setup) schema.BridgeDiagnosticsData {
	flavour, from := Flavour(s.BoardURL)
	runMode := schema.BridgeDiagnosticsDataRunModeForeground
	if s.Service {
		runMode = schema.BridgeDiagnosticsDataRunModeService
	}
	now := time.Now().UTC()
	return schema.BridgeDiagnosticsData{
		SentAt:        &now,
		BridgeVersion: s.BridgeVersion,
		Os:            runtime.GOOS,
		Arch:          runtime.GOARCH,
		RunMode:       runMode,
		Container:     inContainer(),
		UptimeS:       int(time.Since(s.Started).Seconds()),
		BmVersion:     s.BMVersion,
		BmFlavour:     flavour,
		BmFlavourFrom: from,
		Cameras:       s.Cameras,
		Paths:         p.Snapshot(),
	}
}

// Snapshot is a copy of the counters so far.
func (p *Paths) Snapshot() schema.BridgeDiagnosticsDataPaths {
	p.mu.Lock()
	defer p.mu.Unlock()
	return schema.BridgeDiagnosticsDataPaths{Ws: p.ws, Poll: p.poll}
}

// inContainer: Docker and Podman each leave a marker file at the root.
func inContainer() bool {
	for _, f := range []string{"/.dockerenv", "/run/.containerenv"} {
		if _, err := os.Stat(f); err == nil {
			return true
		}
	}
	return false
}
