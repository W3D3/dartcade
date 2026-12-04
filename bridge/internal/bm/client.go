package bm

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"dartcade/bridge/internal/backoff"
	"dartcade/bridge/internal/schema"

	"github.com/charmbracelet/log"
	"github.com/coder/websocket"
)

// httpTimeout bounds every HTTP call to the Board Manager, so a board that stops answering
// can't hang a poll or a command.
const httpTimeout = 10 * time.Second

var httpClient = &http.Client{Timeout: httpTimeout}

// The events socket's watchdog: a Board Manager that stops answering without closing the socket
// (a hung process, the network to it gone) would otherwise leave the bridge waiting on it for good.
var (
	dialTimeout = httpTimeout
	pingEvery   = 10 * time.Second
	pingTimeout = 5 * time.Second
)

// Client connects to Board Manager, emits BMFrames, and provides HTTP command methods.
type Client struct {
	boardURL  string
	boardID   atomic.Value // string
	bmVersion string
	cameras   atomic.Int32
	camSetup  atomic.Pointer[schema.BridgeDiagnosticsDataCameras]
	linked    atomic.Bool
	frames    chan BMFrame
	startTime time.Time

	// emitMu guards wsFrames, so pollOnce checks it and emits without a WS frame in between.
	emitMu   sync.Mutex
	wsFrames uint64
}

// NewClient creates a new BM client for the given board URL.
func NewClient(boardURL string) *Client {
	return &Client{
		boardURL:  strings.TrimRight(boardURL, "/"),
		frames:    make(chan BMFrame, 64),
		startTime: time.Now(),
	}
}

// Frames returns the channel of BMFrames emitted by the client.
func (c *Client) Frames() <-chan BMFrame { return c.frames }

// BoardID returns the board_id from /api/config (empty until startup completes).
func (c *Client) BoardID() string { v, _ := c.boardID.Load().(string); return v }

// BMVersion returns the Board Manager version string.
func (c *Client) BMVersion() string { return c.bmVersion }

// Linked reports whether the events socket to Board Manager is up.
func (c *Client) Linked() bool { return c.linked.Load() }

// CameraCount returns the number of cameras reported by /api/config.
func (c *Client) CameraCount() int { return int(c.cameras.Load()) }

// Cameras returns the camera setup /api/config reported: count, resolution and frame rate.
func (c *Client) Cameras() schema.BridgeDiagnosticsDataCameras {
	if p := c.camSetup.Load(); p != nil {
		return *p
	}
	return schema.BridgeDiagnosticsDataCameras{}
}

// Init fetches /api/version and /api/config synchronously so that BoardID
// and BMVersion are available before the transport is constructed.
// It is idempotent: a second call returns immediately if already initialised.
// Start calls Init internally, so callers that call Init first don't double-fetch.
func (c *Client) Init(ctx context.Context) error {
	if c.bmVersion != "" {
		return nil
	}
	if err := c.fetchVersion(ctx); err != nil {
		return fmt.Errorf("bm version: %w", err)
	}
	if err := c.fetchConfig(ctx); err != nil {
		return fmt.Errorf("bm config: %w", err)
	}
	return nil
}

// Start calls Init then runs the WS and poll loops. Blocks until ctx is cancelled.
// Frames is closed when Start returns: nothing emits after that, so the client is not
// reusable.
func (c *Client) Start(ctx context.Context) error {
	defer close(c.frames)
	if err := c.Init(ctx); err != nil {
		return err
	}
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		c.pollLoop(ctx)
	}()
	c.wsLoop(ctx)
	wg.Wait()
	return nil
}

// bareVersion matches a plain version string (e.g. "1.0.7"): starts with a digit, otherwise
// only the characters version numbers use. Guards against treating an HTML error page or
// other wrong-URL response as a version (see TestInitChecksBoardManagerResponses).
var bareVersion = regexp.MustCompile(`^[0-9][0-9A-Za-z.+_-]{0,31}$`)

func (c *Client) fetchVersion(ctx context.Context) error {
	raw, err := getBody(ctx, c.boardURL+"/api/version")
	if err != nil {
		return err
	}
	// Most Board Manager builds answer with a bare version string ("1.0.7"), not JSON;
	// some older ones wrap it as {"version": "1.0.7"}. Accept either.
	var v struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(raw, &v); err == nil && v.Version != "" {
		c.bmVersion = v.Version
	} else if trimmed := strings.TrimSpace(string(raw)); bareVersion.MatchString(trimmed) {
		c.bmVersion = trimmed
	} else {
		if len(trimmed) > 80 {
			trimmed = trimmed[:80] + "…"
		}
		return fmt.Errorf("decode /api/version: not JSON and not a bare version string: %q", trimmed)
	}
	log.Debug("BM version", "version", c.bmVersion)
	return nil
}

func (c *Client) fetchConfig(ctx context.Context) error {
	raw, err := getBody(ctx, c.boardURL+"/api/config")
	if err != nil {
		return err
	}
	redacted := redactSecrets(raw)

	var cfg struct {
		Auth struct {
			BoardID string `json:"board_id"`
			// Board Manager 2 camelCases its config keys
			BoardIDv2 string `json:"boardId"`
		} `json:"auth"`
		Cam struct {
			Cams   []string `json:"cams"`
			Width  *int     `json:"width"`
			Height *int     `json:"height"`
			Fps    *float64 `json:"fps"`
		} `json:"cam"`
	}
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return fmt.Errorf("decode /api/config: %w", err)
	}

	if cfg.Auth.BoardID == "" {
		cfg.Auth.BoardID = cfg.Auth.BoardIDv2
	}
	prev, _ := c.boardID.Load().(string)
	if prev != "" && prev != cfg.Auth.BoardID {
		return fmt.Errorf("board_id changed from %s to %s — restart required", prev, cfg.Auth.BoardID)
	}
	c.boardID.Store(cfg.Auth.BoardID)
	c.cameras.Store(int32(len(cfg.Cam.Cams)))
	c.camSetup.Store(&schema.BridgeDiagnosticsDataCameras{Count: len(cfg.Cam.Cams), Width: cfg.Cam.Width, Height: cfg.Cam.Height, Fps: cfg.Cam.Fps})

	c.emit(BMFrame{Kind: "startup_config", Data: redacted, RecvWall: time.Now(), RecvMonoNs: c.mono()})
	return nil
}

func (c *Client) wsLoop(ctx context.Context) {
	delay := backoff.Reconnect.Initial
	var disconnectedAt time.Time
	first := true
	for {
		if ctx.Err() != nil {
			return
		}
		dialCtx, cancelDial := context.WithTimeout(ctx, dialTimeout)
		conn, _, err := websocket.Dial(dialCtx, c.boardURL+"/api/events", nil)
		cancelDial()
		if err != nil {
			log.Warn("BM WS connect failed", "err", err, "retry_in", delay)
			select {
			case <-ctx.Done():
				return
			case <-time.After(delay):
			}
			delay = backoff.Reconnect.Next(delay)
			continue
		}
		c.linked.Store(true)
		if first {
			log.Info("connected to Board Manager")
			c.emit(BMFrame{Kind: "bm_connect", RecvWall: time.Now(), RecvMonoNs: c.mono()})
			first = false
		} else {
			gapMs := time.Since(disconnectedAt).Milliseconds()
			log.Info("reconnected to Board Manager", "after", time.Since(disconnectedAt).Round(time.Second))
			c.emit(BMFrame{Kind: "bm_reconnect", GapMs: gapMs, RecvWall: time.Now(), RecvMonoNs: c.mono()})
		}
		connectedAt := time.Now()
		connCtx, stopWatch := context.WithCancel(ctx)
		watched := make(chan struct{})
		go func() { watch(connCtx, conn); close(watched) }()
		for {
			_, msg, err := conn.Read(ctx)
			if err != nil {
				log.Warn("BM WS read error", "err", err)
				break
			}
			delay = backoff.Reconnect.Reset(delay, connectedAt)
			c.emitRawWS(msg)
		}
		stopWatch()
		<-watched
		conn.Close(websocket.StatusNormalClosure, "")
		disconnectedAt = time.Now()
		c.linked.Store(false)
		c.emit(BMFrame{Kind: "bm_disconnect", RecvWall: time.Now(), RecvMonoNs: c.mono()})
		delay = backoff.Reconnect.Next(delay)
		select {
		case <-ctx.Done():
			return
		case <-time.After(delay):
		}
	}
}

// watch pings the Board Manager until ctx ends, and closes conn (ending its read) when a ping
// goes unanswered.
func watch(ctx context.Context, conn *websocket.Conn) {
	tick := time.NewTicker(pingEvery)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
		pingCtx, cancel := context.WithTimeout(ctx, pingTimeout)
		err := conn.Ping(pingCtx)
		cancel()
		if err != nil && ctx.Err() == nil {
			log.Warn("Board Manager stopped answering, reconnecting", "err", err)
			conn.CloseNow()
			return
		}
	}
}

func (c *Client) emitRawWS(msg []byte) {
	c.emitMu.Lock()
	defer c.emitMu.Unlock()
	c.wsFrames++
	var env struct {
		Type string          `json:"type"`
		Data json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(msg, &env); err != nil {
		return
	}
	if env.Type == "auth" {
		c.emit(BMFrame{
			Kind:       "ws",
			BMType:     "auth",
			Data:       json.RawMessage(`"[REDACTED]"`),
			RecvWall:   time.Now(),
			RecvMonoNs: c.mono(),
		})
		return
	}
	c.emit(BMFrame{Kind: "ws", BMType: env.Type, Data: env.Data, RecvWall: time.Now(), RecvMonoNs: c.mono()})
}

func (c *Client) pollLoop(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		case <-time.After(2 * time.Second):
		}
		c.pollOnce(ctx)
	}
}

// pollOnce GETs /api/state and emits it, unless a WS frame arrived meanwhile: that frame
// may be newer, and feeding the older poll after it would replay darts or a visit (#211).
func (c *Client) pollOnce(ctx context.Context) {
	c.emitMu.Lock()
	seen := c.wsFrames
	c.emitMu.Unlock()
	raw, err := getBody(ctx, c.boardURL+"/api/state")
	if err != nil {
		log.Warn("BM poll failed", "err", err)
		return
	}
	c.emitMu.Lock()
	defer c.emitMu.Unlock()
	if c.wsFrames != seen {
		return
	}
	c.emit(BMFrame{Kind: "poll", BMType: "state", Data: raw, RecvWall: time.Now(), RecvMonoNs: c.mono()})
}

func (c *Client) emit(f BMFrame) {
	select {
	case c.frames <- f:
	default:
		log.Warn("BM frame channel full, dropping", "kind", f.Kind)
	}
}

func (c *Client) mono() int64 { return time.Since(c.startTime).Nanoseconds() }

// getBody GETs url and returns its body, or an error if the request failed or the status
// isn't 2xx.
func getBody(ctx context.Context, url string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("GET %s: %s", req.URL.Path, resp.Status)
	}
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("GET %s: %w", req.URL.Path, err)
	}
	return raw, nil
}

// redactSecrets replaces values of sensitive keys at any depth in a JSON object.
func redactSecrets(data []byte) json.RawMessage {
	var v any
	if err := json.Unmarshal(data, &v); err != nil {
		return data
	}
	redactAny(v)
	out, _ := json.Marshal(v)
	return out
}

var secretKeys = map[string]bool{
	"api_key": true, "apikey": true, "api-key": true, "token": true,
}

func redactAny(v any) {
	switch m := v.(type) {
	case map[string]any:
		for k, val := range m {
			if secretKeys[strings.ToLower(k)] {
				m[k] = "[REDACTED]"
			} else {
				redactAny(val)
			}
		}
	case []any:
		for _, elem := range m {
			redactAny(elem)
		}
	}
}
