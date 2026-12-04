package telemetry

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
)

func batch(t *testing.T, v any) schema.BridgeTelemetryData {
	t.Helper()
	b, _ := json.Marshal(v)
	var m schema.BridgeTelemetryMessage
	if err := json.Unmarshal(b, &m); err != nil {
		t.Fatalf("batch does not match the schema: %v\n%s", err, b)
	}
	return m.Data
}

func TestScrubTakesOutAddressesAndSecrets(t *testing.T) {
	in := `BM WS connect failed err="dial tcp 192.168.1.20:3180: connect: refused" url=ws://board.local:3180/api/events token=abc123 ` +
		`peer=[fe80::1:2:3%eth0] mac=aa:bb:cc:dd:ee:ff mail=jo@example.org path=/home/jo/.config/bridge.toml at 09:30:45`
	out := Scrub(in)
	for _, leak := range []string{"192.168", "board.local", "abc123", "fe80", "aa:bb", "jo@example", "/home/jo"} {
		if strings.Contains(out, leak) {
			t.Errorf("%q left in %q", leak, out)
		}
	}
	if !strings.Contains(out, "09:30:45") || !strings.Contains(out, "BM WS connect failed") {
		t.Errorf("scrubbed too much: %q", out)
	}
}

func TestWriteKeepsWarningsAndErrorsOnly(t *testing.T) {
	r := New(time.Now())
	fmt.Fprint(r, "2026/12/04 09:30:45 INFO connected to Board Manager\n")
	fmt.Fprint(r, "2026/12/04 09:30:46 DEBU BM version version=2.2.0\n")
	fmt.Fprint(r, "\x1b[1;38;5;192mWARN\x1b[0m BM poll failed err=\"Get http://10.0.0.5:3180/api/state: timeout\"\n")
	fmt.Fprint(r, "ERRO transport stopped\n")
	var got schema.BridgeTelemetryData
	r.Flush(time.Now(), Totals{}, 0, time.Time{}, func(v any) bool { got = batch(t, v); return true })
	if len(got.Logs) != 2 || got.Logs[0].Level != "warn" || got.Logs[1].Level != "error" || got.Logs[1].Msg != "transport stopped" {
		t.Fatalf("logs = %+v", got.Logs)
	}
	if strings.Contains(got.Logs[0].Msg, "10.0.0.5") || !strings.HasPrefix(got.Logs[0].Msg, "BM poll failed") {
		t.Errorf("warn = %q", got.Logs[0].Msg)
	}
}

func TestLogsStayBoundedWhileTheBackendIsAway(t *testing.T) {
	r := New(time.Now())
	for i := range 130 {
		fmt.Fprintf(r, "WARN camera still fetch failed n=%d %s\n", i, strings.Repeat("x", 400))
	}
	refuse := func(any) bool { return false }
	if r.Flush(time.Now(), Totals{}, 0, time.Time{}, refuse) {
		t.Fatal("a refused batch counts as sent")
	}
	var got schema.BridgeTelemetryData
	r.Flush(time.Now(), Totals{}, 0, time.Time{}, func(v any) bool { got = batch(t, v); return true })
	if len(got.Logs) != batchLogs || got.LogsDropped != 80 || len(got.Logs[0].Msg) != maxMsg || !strings.Contains(got.Logs[49].Msg, "n=129") {
		t.Fatalf("logs %d dropped %d first %q", len(got.Logs), got.LogsDropped, got.Logs[0].Msg[:30])
	}
}

func TestFlushSendsDifferencesAndKeepsThemUntilDelivered(t *testing.T) {
	start := time.Date(2026, 12, 4, 9, 0, 0, 0, time.UTC)
	r := New(start)
	link := func(up bool) differ.Event { return differ.Event{Kind: "bm.link", Data: &schema.BmLinkData{Up: up}} }
	r.Events([]differ.Event{link(true), link(false), {Kind: "dart.detected", Data: &schema.DartDetectedData{}}})
	r.Events([]differ.Event{link(true), {Kind: "takeout.finished", Data: &schema.TakeoutFinishedData{DurationMs: 1200}}})
	var got schema.BridgeTelemetryData
	ok := func(v any) bool { got = batch(t, v); return true }

	// Unreachable at first: nothing is lost, the next batch covers both minutes
	r.Flush(start.Add(time.Minute), Totals{WSFrames: 10, Darts: 3}, 2, start.Add(50*time.Second), func(any) bool { return false })
	r.Flush(start.Add(2*time.Minute), Totals{WSFrames: 12, PollFrames: 30, Darts: 3, Refused: 1}, 2, start.Add(110*time.Second), ok)
	c := got.Counters
	if got.WindowS != 120 || c.BmConnects != 2 || c.BmDisconnects != 1 || c.WsFrames != 12 || c.PollFrames != 30 || c.Darts != 3 || c.RefusedFrames != 1 || c.Takeouts != 1 ||
		len(got.TakeoutMs) != 1 || got.Outbox != 2 || got.AckLagMs == nil || *got.AckLagMs != 10_000 {
		t.Fatalf("first batch = %+v", got)
	}

	r.Flush(start.Add(3*time.Minute), Totals{WSFrames: 15, PollFrames: 30, Darts: 4, Refused: 1}, 0, time.Time{}, ok)
	c = got.Counters
	if got.WindowS != 60 || c.BmConnects != 0 || c.WsFrames != 3 || c.PollFrames != 0 || c.Darts != 1 || c.Takeouts != 0 || len(got.TakeoutMs) != 0 || got.AckLagMs != nil || got.Logs == nil {
		t.Fatalf("second batch = %+v", got)
	}
}

// A clock that stepped back (the owner turned on automatic time) must not make the batch invalid.
func TestAckLagNeverNegative(t *testing.T) {
	now := time.Date(2026, 12, 4, 9, 0, 0, 0, time.UTC)
	r := New(now.Add(-time.Minute))
	var got schema.BridgeTelemetryData
	r.Flush(now, Totals{}, 3, now.Add(15*time.Minute), func(v any) bool { got = batch(t, v); return true })
	if got.AckLagMs == nil || *got.AckLagMs != 0 {
		t.Fatalf("ack_lag_ms = %v, want 0", got.AckLagMs)
	}
}
