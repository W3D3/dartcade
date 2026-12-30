package transport

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"runtime"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"dartcade/bridge/internal/backoff"
	"dartcade/bridge/internal/camera"
	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
	"github.com/charmbracelet/log"
	"github.com/coder/websocket"
)

const (
	outboxMax     = 1000
	schemaVersion = "adbridge/1.0"
	// The adbridge level this bridge implements: x-adbridge-level in schema/adbridge-v1.json (pinned by a test)
	level = 5
	// How long one write to the backend may take before the connection is dropped
	writeTimeout = 10 * time.Second
	// The largest frame write sends: a third of a second at 100 KB/s
	frameSize = 32 << 10
	// BridgeCloseCode.Unauthorized in schema/adbridge-v1.json: the backend does not know the bridge's token (pinned by a test)
	statusUnauthorized websocket.StatusCode = 4401
)

// Envelope wraps every outbound adbridge/v1 message.
type Envelope struct {
	V          int             `json:"v"`
	Schema     string          `json:"schema"`
	BridgeID   string          `json:"bridge_id"`
	BootID     string          `json:"boot_id"`
	Seq        uint64          `json:"seq"`
	BoardID    string          `json:"board_id"`
	BMVersion  string          `json:"bm_version"`
	RecvWall   string          `json:"recv_wall"`
	RecvMonoNs int64           `json:"recv_mono_ns"`
	Kind       string          `json:"kind"`
	Data       json.RawMessage `json:"data"`
}

// Config holds the transport's static configuration.
type Config struct {
	// Backend WebSocket URL, without the token
	BackendURL string
	// Bridge token, sent as a bearer token (never in the URL, which proxies log); never logged
	Token    string
	BridgeID string
	BootID   string
	BoardID  string
	// Where the darts come from, reported in bridge.hello
	Source schema.BridgeHelloDataSource
	// Board Manager version and base URL, reported in bridge.hello; empty on the cameras source
	BMVersion string
	BMUrl     string
	// Bridge build version (main.version), reported in bridge.hello
	BridgeVersion string
	// File that keeps unacked game data across restarts (see persist.go); empty: memory only
	OutboxPath string
	// The bridge can update itself (bridge.update), reported in bridge.hello
	Updatable bool
	// Whether a source switch stops and starts Board Manager, reported in bridge.hello; empty: not said
	BoardManager schema.BridgeHelloDataBoardManager
	// Whether the Board Manager's events socket is up, reported in bridge.hello (bm.link events follow each change)
	BMUp func() bool
}

// Transport manages the WSS connection to the backend.
type Transport struct {
	cfg    Config
	mu     sync.Mutex
	outbox []outboxEntry
	seq    uint64
	// Unacked game data from earlier boots (the outbox file), sent before this boot's outbox
	replay []Envelope
	// Signalled when the game data to keep in the outbox file changed
	dirty chan struct{}
	// Signalled after Send adds to the outbox, so the live connection flushes it
	wake chan struct{}
	// Camera stills to send on the live connection (never queued for a later one)
	stills    chan any
	connected atomic.Bool
	onConnect func()
	onMessage func(kind string, data json.RawMessage)
}

type outboxEntry struct {
	env       Envelope
	telemetry bool
}

// New creates a Transport.
func New(cfg Config) *Transport {
	return &Transport{
		cfg:    cfg,
		wake:   make(chan struct{}, 1),
		stills: make(chan any, 2*camera.MaxCameras+16),
		replay: loadOutbox(cfg.OutboxPath),
		dirty:  make(chan struct{}, 1),
	}
}

// OnConnect sets a hook run each time the backend connection comes up (after bridge.hello).
// It runs on the send loop, so it must not block. Set it before Start.
func (t *Transport) OnConnect(f func()) { t.onConnect = f }

// OnMessage receives every backend message with a kind (wled.*). It runs on the reader
// goroutine, so it must not block. Set it before Start.
func (t *Transport) OnMessage(f func(kind string, data json.RawMessage)) { t.onMessage = f }

// Connected reports whether the backend connection is up.
func (t *Transport) Connected() bool { return t.connected.Load() }

// StillMessage is the camera.still message for a still (schema/adbridge-v1.json
// CameraStillMessage): not an event, so no envelope and no seq.
func StillMessage(st camera.Still) any {
	return map[string]any{
		"kind": "camera.still",
		"data": schema.CameraStillData{
			Cam:         st.Cam,
			CapturedAt:  st.CapturedAt.UTC(),
			SourceSeq:   seqField(st.SourceSeq),
			PreviousSeq: seqField(st.PreviousSeq),
			ContentType: "image/jpeg",
			Data:        base64.StdEncoding.EncodeToString(st.JPEG),
		},
	}
}

// seqField is a still's seq as the schema has it: absent for 0.
func seqField(seq uint64) *int {
	if seq == 0 {
		return nil
	}
	n := int(seq)
	return &n
}

// SendStill sends a camera still on the live connection. Stills are never stored or
// replayed: while the backend is unreachable (or the queue is full) they are dropped.
func (t *Transport) SendStill(st camera.Still) { t.SendMessage(StillMessage(st)) }

// SendMessage queues a telemetry message (no envelope, not stored) on the live connection.
// It is dropped while the backend is unreachable, or if the queue is full; the result says
// whether it was queued.
func (t *Transport) SendMessage(v any) bool {
	if !t.connected.Load() {
		return false
	}
	select {
	case t.stills <- v:
		return true
	default:
		log.Debug("telemetry queue full, dropping")
		return false
	}
}

// Backlog is how many game events wait for the backend's ack, and when the oldest of them was seen
// (zero when none waits).
func (t *Transport) Backlog() (int, time.Time) {
	t.mu.Lock()
	defer t.mu.Unlock()
	first := t.replay
	if len(first) == 0 && len(t.outbox) > 0 {
		first = []Envelope{t.outbox[0].env}
	}
	if len(first) == 0 {
		return 0, time.Time{}
	}
	oldest, _ := time.Parse(time.RFC3339Nano, first[0].RecvWall)
	return len(t.replay) + len(t.outbox), oldest
}

// Send adds a batch of events to the outbox for delivery to the backend. It works whether
// or not the backend is connected: the outbox is replayed on the next connection. It returns
// the seq of the batch's bm.frame (its events' source_seq), or of its first event when it has
// none (the camera source, which has no frames to point at).
func (t *Transport) Send(evs []differ.Event) uint64 {
	seq := t.enqueue(evs)
	select {
	case t.wake <- struct{}{}:
	default:
	}
	return seq
}

var (
	heartbeatEvery = 20 * time.Second
	deadAfter      = 45 * time.Second // no answer from the backend (ack or pong) for this long ends the connection
)

// Start connects to the backend and runs the send loop. Blocks until ctx is cancelled.
func (t *Transport) Start(ctx context.Context) error {
	u, err := url.Parse(t.cfg.BackendURL)
	if err != nil {
		return fmt.Errorf("backend url: %w", redact(err, t.cfg.Token))
	}
	// A token in the configured URL ends up in dial errors: keep it out of logs
	token := u.Query().Get("token")
	opts := &websocket.DialOptions{}
	if t.cfg.Token != "" {
		opts.HTTPHeader = http.Header{"Authorization": {"Bearer " + t.cfg.Token}}
	}
	if t.cfg.OutboxPath != "" {
		go t.runPersist(ctx)
	}
	delay := backoff.Reconnect.Initial
	for {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		conn, _, err := websocket.Dial(ctx, t.cfg.BackendURL, opts)
		if err != nil {
			log.Warn("backend connect failed", "err", redact(err, token), "retry_in", delay)
		} else {
			log.Info("connected to backend")
			// Only a connection that stayed up resets the backoff: a backend that closes right
			// away (token rejected, database down) is redialled slower and slower too
			connectedAt := time.Now()
			t.runConn(ctx, conn)
			conn.Close(websocket.StatusNormalClosure, "")
			delay = backoff.Reconnect.Reset(delay, connectedAt)
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(delay):
		}
		delay = backoff.Reconnect.Next(delay)
	}
}

// redact returns err with the token taken out of its message (dial errors carry the
// full URL).
func redact(err error, token string) error {
	if token == "" {
		return err
	}
	msg := err.Error()
	for _, s := range []string{url.QueryEscape(token), url.PathEscape(token), token} {
		msg = strings.ReplaceAll(msg, s, "REDACTED")
	}
	return errors.New(msg)
}

var errHeartbeat = errors.New("no ack or pong from the backend in time")

// runConn runs one backend connection until it drops. A drop is logged once, with why, how long the
// connection was up and when the backend last sent a frame: on a stalled link that is the only trace.
func (t *Transport) runConn(ctx context.Context, conn *websocket.Conn) (err error) {
	up := time.Now()
	// When the backend last sent a frame (unix nanoseconds); 0 while it sent none
	var lastFrame atomic.Int64
	defer func() {
		if err != nil && ctx.Err() == nil {
			log.Warn("backend connection dropped", dropFields(err, up, lastFrame.Load(), time.Now())...)
		}
	}()

	// Send bridge.hello on every connect (not seq-numbered, not in outbox).
	lvl := level
	data := schema.BridgeHelloData{
		BridgeVersion: t.cfg.BridgeVersion,
		Schema:        schemaVersion,
		Os:            runtime.GOOS,
		Arch:          runtime.GOARCH,
		Source:        &t.cfg.Source,
		Updatable:     &t.cfg.Updatable,
		Level:         &lvl,
	}
	if t.cfg.BMVersion != "" {
		data.BmVersion = &t.cfg.BMVersion
	}
	if t.cfg.BMUrl != "" {
		data.BmUrl = &t.cfg.BMUrl
	}
	if t.cfg.BoardManager != "" {
		data.BoardManager = &t.cfg.BoardManager
	}
	if t.cfg.BMUp != nil {
		up := t.cfg.BMUp()
		data.BmUp = &up
	}
	hello := map[string]any{"kind": "bridge.hello", "data": data}
	if err := write(ctx, conn, hello); err != nil {
		return err
	}
	// Stills queued for the previous connection are stale now
	for drained := false; !drained; {
		select {
		case <-t.stills:
		default:
			drained = true
		}
	}
	t.connected.Store(true)
	defer t.connected.Store(false)
	if t.onConnect != nil {
		t.onConnect()
	}

	// Replay unacknowledged entries: earlier boots' first, in the order they happened, then
	// this boot's outbox. Advance sentUpTo so the first wake signal after replay doesn't
	// re-deliver the whole outbox.
	t.mu.Lock()
	snapshot := slices.Clone(t.replay)
	for _, e := range t.outbox {
		snapshot = append(snapshot, e.env)
	}
	var sentUpTo uint64
	if len(t.outbox) > 0 {
		sentUpTo = t.outbox[len(t.outbox)-1].env.Seq
	}
	t.mu.Unlock()

	for _, e := range snapshot {
		if err := write(ctx, conn, e); err != nil {
			return err
		}
	}

	heartbeat := time.NewTicker(heartbeatEvery)
	deadline := time.NewTimer(deadAfter)
	defer heartbeat.Stop()
	defer deadline.Stop()

	// The reader handles each message itself: acks and command queueing never block, so
	// nothing the backend sends is dropped and the send loop never waits on it
	readErr := make(chan error, 1)
	go func() {
		for {
			_, msg, err := conn.Read(ctx)
			if err != nil {
				readErr <- err
				return
			}
			lastFrame.Store(time.Now().UnixNano())
			if t.handleMessage(msg) {
				deadline.Reset(deadAfter)
			}
		}
	}()

	// flush sends the outbox entries not sent on this connection yet
	flush := func() error {
		t.mu.Lock()
		var toSend []Envelope
		for _, e := range t.outbox {
			if e.env.Seq > sentUpTo {
				toSend = append(toSend, e.env)
			}
		}
		if len(t.outbox) > 0 {
			sentUpTo = t.outbox[len(t.outbox)-1].env.Seq
		}
		t.mu.Unlock()
		for _, e := range toSend {
			if err := write(ctx, conn, e); err != nil {
				return err
			}
		}
		return nil
	}

	for {
		select {
		case <-ctx.Done():
			return nil
		case err := <-readErr:
			if websocket.CloseStatus(err) == statusUnauthorized {
				log.Error("backend rejected the bridge token (board removed or token changed): delete token from bridge.toml " +
					"(or drop --token / DARTCADE_TOKEN) and restart the bridge to pair it again")
				return nil
			}
			return fmt.Errorf("read: %w", err)
		case <-deadline.C:
			return errHeartbeat
		case <-heartbeat.C:
			if err := write(ctx, conn, map[string]string{"ping": "1"}); err != nil {
				return err
			}
		case st := <-t.stills:
			// Events first: a dart waiting in the outbox never queues behind a picture
			if err := flush(); err != nil {
				return err
			}
			if err := write(ctx, conn, st); err != nil {
				return err
			}
		case <-t.wake:
			if err := flush(); err != nil {
				return err
			}
		}
	}
}

// write sends v on conn, giving up after writeTimeout so a stalled backend can't hang the
// send loop. It goes out in frames of frameSize: a frame holds the connection's write lock until
// it is sent, and the pong to the backend's ping must get through within 5 s on a slow uplink.
func write(ctx context.Context, conn *websocket.Conn, v any) error {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	b, err := json.Marshal(v)
	if err != nil {
		return fmt.Errorf("write: %w", err)
	}
	w, err := conn.Writer(ctx, websocket.MessageText)
	if err != nil {
		return fmt.Errorf("write: %w", err)
	}
	for len(b) > 0 {
		n := min(len(b), frameSize)
		if _, err := w.Write(b[:n]); err != nil {
			return fmt.Errorf("write: %w", err)
		}
		b = b[n:]
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("write: %w", err)
	}
	return nil
}

// dropFields are the log fields of a dropped connection: the error, its close code when the
// backend sent one, how long it was up and how long since the backend's last frame.
func dropFields(err error, up time.Time, lastFrame int64, now time.Time) []any {
	fields := []any{"err", err, "up", now.Sub(up).Round(time.Second)}
	if code := websocket.CloseStatus(err); code != -1 {
		fields = append(fields, "code", int(code))
	}
	if lastFrame == 0 {
		return append(fields, "since_last_frame", "never")
	}
	return append(fields, "since_last_frame", now.Sub(time.Unix(0, lastFrame)).Round(100*time.Millisecond))
}

func (t *Transport) enqueue(evs []differ.Event) uint64 {
	if len(evs) == 0 {
		return 0
	}

	t.mu.Lock()
	defer t.mu.Unlock()

	var batchSeq uint64
	for i, ev := range evs {
		// A seq is never reused, even for an event that is dropped below: source_seq
		// must keep pointing at its batch (gaps are fine, the backend only dedupes)
		t.seq++
		seq := t.seq
		if ev.Kind == "bm.frame" || i == 0 {
			batchSeq = seq
		}

		data, err := marshalData(ev, batchSeq)
		if err != nil {
			log.Error("marshal event data", "kind", ev.Kind, "err", err)
			continue
		}

		recvWall := ""
		if !ev.RecvWall.IsZero() {
			recvWall = ev.RecvWall.UTC().Format(time.RFC3339Nano)
		}

		env := Envelope{
			V:          1,
			Schema:     schemaVersion,
			BridgeID:   t.cfg.BridgeID,
			BootID:     t.cfg.BootID,
			Seq:        seq,
			BoardID:    t.cfg.BoardID,
			BMVersion:  t.cfg.BMVersion,
			RecvWall:   recvWall,
			RecvMonoNs: ev.RecvMonoNs,
			Kind:       ev.Kind,
			Data:       data,
		}

		isTelemetry := ev.Kind == "motion" || ev.Kind == "bm.frame"

		if len(t.outbox) >= outboxMax && isTelemetry {
			// Collapse: drop the last entry of the same kind and append this one, to bound
			// telemetry. The outbox must stay sorted by seq: flush and replay rely on it.
			for i := len(t.outbox) - 1; i >= 0; i-- {
				if t.outbox[i].telemetry && t.outbox[i].env.Kind == ev.Kind {
					t.outbox = append(slices.Delete(t.outbox, i, i+1), outboxEntry{env: env, telemetry: true})
					goto next
				}
			}
			// No collapsible entry found; drop to stay within bound.
			goto next
		}

		// Game-data events are never dropped (spec §8.2). The outbox grows
		// unboundedly during extended backend outages; this is intentional.
		// Log once per event to aid diagnosis; don't spam per-second.
		if len(t.outbox) >= outboxMax && !isTelemetry {
			log.Warn("outbox over capacity — game-data retained", "kind", ev.Kind, "size", len(t.outbox))
		}

		t.outbox = append(t.outbox, outboxEntry{env: env, telemetry: isTelemetry})
		if !isTelemetry {
			t.markDirty()
		}
	next:
	}
	return batchSeq
}

func marshalData(ev differ.Event, batchSeq uint64) (json.RawMessage, error) {
	if batchSeq > 0 {
		switch d := ev.Data.(type) {
		case *schema.DartDetectedData:
			d.SourceSeq = int(batchSeq)
		case *schema.DartCorrectedData:
			d.SourceSeq = int(batchSeq)
		case *schema.DartMovedData:
			d.SourceSeq = int(batchSeq)
		}
	}
	return json.Marshal(ev.Data)
}

// handleMessage handles a message from the backend: an ack, or a kinded message (wled.*).
// It must not block. True for an answer to the bridge (an ack or a pong): only those show that
// the backend still works through what the bridge sends, while its commands come regardless.
func (t *Transport) handleMessage(msg []byte) bool {
	var m struct {
		Kind string          `json:"kind"`
		Data json.RawMessage `json:"data"`
	}
	if json.Unmarshal(msg, &m) == nil && m.Kind != "" {
		if t.onMessage != nil {
			t.onMessage(m.Kind, m.Data)
		}
		return false
	}

	var ack struct {
		Ack    *uint64 `json:"ack"`
		BootID string  `json:"boot_id"`
	}
	json.Unmarshal(msg, &ack)
	if ack.Ack != nil {
		t.mu.Lock()
		defer t.mu.Unlock()
		boot := ack.BootID
		if boot == "" {
			// A backend that doesn't name the boot: it acks in the order sent, earlier boots first
			boot = t.cfg.BootID
			if len(t.replay) > 0 {
				boot = t.replay[0].BootID
			}
		}
		n := len(t.replay)
		t.replay = slices.DeleteFunc(t.replay, func(e Envelope) bool { return e.BootID == boot && e.Seq <= *ack.Ack })
		changed := len(t.replay) != n
		if boot == t.cfg.BootID {
			newBox := t.outbox[:0]
			for _, e := range t.outbox {
				if e.env.Seq > *ack.Ack {
					newBox = append(newBox, e)
				} else if !e.telemetry {
					changed = true
				}
			}
			t.outbox = newBox
		}
		if changed {
			t.markDirty()
		}
	}
	return true
}
