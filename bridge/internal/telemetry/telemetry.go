// Package telemetry collects what the bridge counts and the warnings it logs, and hands them to the
// backend once a minute as bridge.telemetry over the connection it already has, so troubleshooting a
// board needs no collector or credentials on the player's machine. Nothing here runs on the throw
// path: counters are read from what diag already keeps, the rest is a few locked increments, and a
// batch that can't be delivered keeps counting in bounded memory until the next one can.
package telemetry

import (
	"bytes"
	"regexp"
	"sync"
	"time"

	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
)

const (
	// Logs kept while the backend is unreachable; older ones are dropped (and counted)
	keepLogs = 100
	// Logs per batch: a burst beyond it is counted, not sent
	batchLogs   = 50
	maxMsg      = 300
	keepTakeout = 100
)

// Totals is what diag counts since the bridge started; the recorder sends the difference.
type Totals struct {
	WSFrames, PollFrames, Darts, Refused int
}

// Recorder is safe for concurrent use. Its zero value is not usable: call New.
type Recorder struct {
	mu          sync.Mutex
	since       time.Time
	counters    schema.BridgeTelemetryDataCounters
	sent        Totals
	takeouts    []int
	logs        []schema.BridgeTelemetryLog
	logsDropped int
}

func New(now time.Time) *Recorder {
	return &Recorder{since: now}
}

// Events counts what the differ reported: the Board Manager link going up or down, each takeout and
// its duration. It runs on the event consumer, after the differ, never inside it.
func (r *Recorder) Events(evs []differ.Event) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, ev := range evs {
		switch d := ev.Data.(type) {
		case *schema.BmLinkData:
			if d.Up {
				r.counters.BmConnects++
			} else {
				r.counters.BmDisconnects++
			}
		case *schema.TakeoutFinishedData:
			r.counters.Takeouts++
			r.takeouts = append(r.takeouts, d.DurationMs)
			if len(r.takeouts) > keepTakeout {
				r.takeouts = r.takeouts[len(r.takeouts)-keepTakeout:]
			}
		}
	}
}

var (
	ansi  = regexp.MustCompile(`\x1b\[[0-9;]*m`)
	level = regexp.MustCompile(`\b(WARN|ERRO|FATA)\b\s*`)
	// What a log line may carry that identifies a machine, a network or an account
	secrets = []struct {
		re   *regexp.Regexp
		with string
	}{
		{regexp.MustCompile(`([a-z][a-z0-9+.-]*://)[^\s"/]+[^\s"]*`), "${1}[host]"},
		{regexp.MustCompile(`(?i)\b(token|key|secret|password|authorization|bearer)([=: ]+)\S+`), "$1$2[redacted]"},
		{regexp.MustCompile(`[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}`), "[email]"},
		{regexp.MustCompile(`\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b`), "[ip]"},
		{regexp.MustCompile(`\[?\b[0-9a-fA-F]{0,4}(:[0-9a-fA-F]{0,4}){3,7}\b\]?(:\d+)?`), "[ip]"},
		{regexp.MustCompile(`\b[0-9a-fA-F]{2}([:-][0-9a-fA-F]{2}){5}\b`), "[mac]"},
		{regexp.MustCompile(`(/home/|/Users/|\\Users\\)[^\s/\\"]+`), "${1}[user]"},
	}
)

// Scrub takes out of a log line what could name a machine, network or person.
func Scrub(s string) string {
	for _, r := range secrets {
		s = r.re.ReplaceAllString(s, r.with)
	}
	return s
}

// Write takes the bridge's log output (charmbracelet/log writes one record per call): warnings and
// errors are kept, scrubbed and cut short; everything below warn is ignored. It never fails.
func (r *Recorder) Write(p []byte) (int, error) {
	line := ansi.ReplaceAll(bytes.TrimSpace(p), nil)
	m := level.FindSubmatchIndex(line)
	if m == nil {
		return len(p), nil
	}
	lvl := schema.BridgeTelemetryLogLevelWarn
	if string(line[m[2]:m[3]]) != "WARN" {
		lvl = schema.BridgeTelemetryLogLevelError
	}
	msg := Scrub(string(line[m[1]:]))
	if len(msg) > maxMsg {
		msg = msg[:maxMsg]
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.logs = append(r.logs, schema.BridgeTelemetryLog{At: time.Now().UTC(), Level: lvl, Msg: msg})
	if len(r.logs) > keepLogs {
		r.logsDropped += len(r.logs) - keepLogs
		r.logs = r.logs[len(r.logs)-keepLogs:]
	}
	return len(p), nil
}

// Flush sends what was counted since the last delivered batch; when send refuses it (the backend is
// unreachable) everything stays for the next try.
func (r *Recorder) Flush(now time.Time, totals Totals, outbox int, oldest time.Time, send func(v any) bool) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	c := r.counters
	c.WsFrames = totals.WSFrames - r.sent.WSFrames
	c.PollFrames = totals.PollFrames - r.sent.PollFrames
	c.Darts = totals.Darts - r.sent.Darts
	c.RefusedFrames = totals.Refused - r.sent.Refused
	logs := r.logs
	dropped := r.logsDropped
	if len(logs) > batchLogs {
		dropped += len(logs) - batchLogs
		logs = logs[len(logs)-batchLogs:]
	}
	data := schema.BridgeTelemetryData{
		SentAt:      now.UTC(),
		WindowS:     int(now.Sub(r.since).Seconds()),
		Counters:    c,
		TakeoutMs:   append([]int{}, r.takeouts...),
		Outbox:      outbox,
		Logs:        append([]schema.BridgeTelemetryLog{}, logs...),
		LogsDropped: dropped,
	}
	if !oldest.IsZero() {
		// A clock stepped back (or a replayed earlier boot) would make it negative, which the schema refuses
		lag := max(0, int(now.Sub(oldest).Milliseconds()))
		data.AckLagMs = &lag
	}
	if !send(map[string]any{"kind": "bridge.telemetry", "data": data}) {
		return false
	}
	r.since, r.sent = now, totals
	r.counters = schema.BridgeTelemetryDataCounters{}
	r.takeouts, r.logs, r.logsDropped = nil, nil, 0
	return true
}
