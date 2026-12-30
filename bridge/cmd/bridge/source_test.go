package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"dartcade/bridge/internal/schema"
	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

// fakeBoardManager answers what the bridge reads of a Board Manager before it uses it.
func fakeBoardManager(t *testing.T) *httptest.Server {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/version":
			w.Write([]byte(`{"version":"1.0.7"}`))
		case "/api/config":
			w.Write([]byte(`{"auth":{"board_id":"b1"},"cams":{"cams":["a","b","c"]}}`))
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	return srv
}

func sourceIn(t *testing.T, cfgPath string) string {
	t.Helper()
	cfg, err := loadConfig(nil, cfgPath)
	if err != nil {
		t.Fatal(err)
	}
	return cfg.Source
}

// A switch is kept in bridge.toml only once the new source can run here; a refused one changes nothing.
func TestSwitchSourceKeepsOnlyASourceThatRuns(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	cfgPath := filepath.Join(dir, "bridge.toml")
	bin := filepath.Join(dir, "dartcade-vision")
	if err := os.WriteFile(bin, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	down := httptest.NewServer(http.NotFoundHandler())
	down.Close()
	if err := os.WriteFile(cfgPath, []byte("source = \"cameras\"\nboard_url = \"http://board:3180\"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	onCameras := Config{Source: sourceCameras, Cameras: "synthetic", VisionBin: bin}

	for _, tc := range []struct {
		name   string
		cfg    Config
		path   string
		pinned bool
		want   string
	}{
		{"pinned on the machine", onCameras, cfgPath, true, "--source or DARTCADE_SOURCE"},
		{"no bridge.toml", onCameras, "", false, "no bridge.toml"},
		{"no Board Manager address", onCameras, cfgPath, false, "set board_url"},
		{"Board Manager down", Config{Source: sourceCameras, BoardURL: down.URL}, cfgPath, false, "doesn't answer"},
	} {
		err := switchErr(ctx, tc.cfg, tc.path, tc.pinned, nil, schema.BridgeSourceDataSourceBoardManager)
		if err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("%s: %v, want %q", tc.name, err, tc.want)
		}
	}
	if got := sourceIn(t, cfgPath); got != sourceCameras {
		t.Fatalf("after refused switches bridge.toml says %s, want cameras", got)
	}
	if err := switchErr(ctx, onCameras, cfgPath, true, nil, schema.BridgeSourceDataSourceCameras); err != nil {
		t.Errorf("to the source it has: %v", err)
	}

	bm := fakeBoardManager(t)
	if err := switchErr(ctx, Config{Source: sourceCameras, BoardURL: bm.URL}, cfgPath, false, nil, schema.BridgeSourceDataSourceBoardManager); err != nil {
		t.Fatal(err)
	}
	if got := sourceIn(t, cfgPath); got != sourceBoardManager {
		t.Errorf("bridge.toml says %s, want board-manager", got)
	}
	if err := switchErr(ctx, Config{Source: sourceBoardManager, Cameras: "synthetic", VisionBin: bin}, cfgPath, false, nil, schema.BridgeSourceDataSourceCameras); err != nil {
		t.Fatal(err)
	}
	if got := sourceIn(t, cfgPath); got != sourceCameras {
		t.Errorf("bridge.toml says %s, want cameras", got)
	}
}

// The backend's bridge.source: the bridge answers, then its run ends to start again on the new source.
func TestRunEndsToStartAgainOnASwitchedSource(t *testing.T) {
	dir := t.TempDir()
	cfgPath := filepath.Join(dir, "bridge.toml")
	bin := filepath.Join(dir, "dartcade-vision")
	if err := os.WriteFile(bin, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	bm := fakeBoardManager(t)
	if err := os.WriteFile(cfgPath, []byte("source = \"cameras\"\nboard_url = \""+bm.URL+"\"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	results := make(chan schema.BridgeSourceResultData, 1)
	backend := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		defer c.CloseNow()
		c.SetReadLimit(1 << 24)
		ctx := r.Context()
		wsjson.Write(ctx, c, map[string]any{"kind": "bridge.source", "data": schema.BridgeSourceData{Id: "s1", Source: schema.BridgeSourceDataSourceBoardManager}})
		for {
			var m struct {
				Kind string          `json:"kind"`
				Data json.RawMessage `json:"data"`
			}
			if wsjson.Read(ctx, c, &m) != nil {
				return
			}
			var res schema.BridgeSourceResultData
			if m.Kind == "bridge.source.result" && json.Unmarshal(m.Data, &res) == nil {
				results <- res
			}
		}
	}))
	defer backend.Close()

	cfg := Config{
		Source: sourceCameras, Cameras: "synthetic", VisionBin: bin, BoardURL: bm.URL, Token: "t", BridgeID: "br",
		BackendURL: "ws" + strings.TrimPrefix(backend.URL, "http") + "/bridge",
	}
	ended := make(chan bool, 1)
	go func() {
		ended <- run(context.Background(), cfg, cfgPath, false, nil, true, newConsole(os.Stdout), "127.0.0.1:0", nil)
	}()
	select {
	case res := <-results:
		if res.Id != "s1" || res.Error != nil {
			t.Fatalf("answer %+v, want s1 without an error", res)
		}
	case <-time.After(20 * time.Second):
		t.Fatal("no answer to bridge.source")
	}
	select {
	case again := <-ended:
		if !again {
			t.Error("run ended without asking to run again")
		}
	case <-time.After(15 * time.Second):
		t.Fatal("run didn't end after the switch")
	}
	if got := sourceIn(t, cfgPath); got != sourceBoardManager {
		t.Errorf("bridge.toml says %s, want board-manager", got)
	}
}

// switchErr is switchSource without cameras to release, for the tests that look only at its refusal.
func switchErr(ctx context.Context, cfg Config, cfgPath string, pinned bool, bmu *bmUnit, to schema.BridgeSourceDataSource) error {
	_, _, err := switchSource(ctx, cfg, cfgPath, pinned, bmu, func() {}, to)
	return err
}
