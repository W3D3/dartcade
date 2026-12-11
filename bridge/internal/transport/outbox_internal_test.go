package transport

import (
	"encoding/json"
	"testing"
	"time"

	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
)

// A bm.frame dropped from a full outbox keeps its seq, so the dart it triggered never gets
// that seq too and points at itself as its source.
func TestDroppedFrameSeqIsNotReused(t *testing.T) {
	tr := New(Config{BridgeID: "br", BootID: "bt"})
	for range outboxMax {
		tr.enqueue([]differ.Event{{Kind: "visit.opened", Data: &schema.VisitOpenedData{VisitId: "v"}}})
	}
	tr.enqueue([]differ.Event{
		{Kind: "bm.frame", Data: &schema.BmFrameData{Source: schema.BmFrameDataSourceWs}},
		{Kind: "dart.detected", Data: &schema.DartDetectedData{VisitId: "v"}},
	})

	last := tr.outbox[len(tr.outbox)-1].env
	if last.Kind != "dart.detected" {
		t.Fatalf("last entry %s, want the dart", last.Kind)
	}
	var d struct {
		SourceSeq int `json:"source_seq"`
	}
	if err := json.Unmarshal(last.Data, &d); err != nil {
		t.Fatal(err)
	}
	if uint64(d.SourceSeq) != outboxMax+1 || last.Seq != outboxMax+2 {
		t.Errorf("dart seq %d source_seq %d, want seq %d source_seq %d (the dropped frame)",
			last.Seq, d.SourceSeq, outboxMax+2, outboxMax+1)
	}
}

// A full outbox collapses telemetry by dropping the older entry and appending the newer
// one, so the outbox stays sorted by seq and flush never re-sends or reorders entries.
func TestTelemetryCollapseKeepsSeqOrder(t *testing.T) {
	tr := New(Config{BridgeID: "br", BootID: "bt"})
	frame := differ.Event{Kind: "bm.frame", Data: &schema.BmFrameData{Source: schema.BmFrameDataSourceWs}}
	for range outboxMax {
		tr.enqueue([]differ.Event{frame})
	}
	tr.enqueue([]differ.Event{{Kind: "visit.opened", Data: &schema.VisitOpenedData{VisitId: "v"}}})
	tr.enqueue([]differ.Event{frame})

	if got, want := len(tr.outbox), outboxMax+1; got != want {
		t.Fatalf("outbox size %d, want %d", got, want)
	}
	for i := 1; i < len(tr.outbox); i++ {
		if tr.outbox[i-1].env.Seq >= tr.outbox[i].env.Seq {
			t.Fatalf("outbox not sorted at %d: seq %d then %d", i, tr.outbox[i-1].env.Seq, tr.outbox[i].env.Seq)
		}
	}
	last := tr.outbox[len(tr.outbox)-1].env
	if last.Kind != "bm.frame" || last.Seq != tr.seq {
		t.Errorf("last entry %s seq %d, want the newest bm.frame (seq %d)", last.Kind, last.Seq, tr.seq)
	}
}

// Send returns the batch's bm.frame seq, which its stills carry so the backend can tell which
// dart they show; a batch without a frame (the camera source's) is told by its first event.
func TestSendReturnsTheBatchFrameSeq(t *testing.T) {
	tr := New(Config{BridgeID: "br", BootID: "bt"})
	tr.Send([]differ.Event{{Kind: "visit.opened", Data: &schema.VisitOpenedData{VisitId: "v"}}})
	seq := tr.Send([]differ.Event{
		{Kind: "bm.frame", Data: &schema.BmFrameData{Source: schema.BmFrameDataSourceWs}},
		{Kind: "dart.detected", Data: &schema.DartDetectedData{VisitId: "v"}},
	})
	var d struct {
		SourceSeq uint64 `json:"source_seq"`
	}
	if err := json.Unmarshal(tr.outbox[len(tr.outbox)-1].env.Data, &d); err != nil {
		t.Fatal(err)
	}
	if seq != 2 || d.SourceSeq != seq {
		t.Errorf("Send returned %d, dart source_seq %d; want 2 for both", seq, d.SourceSeq)
	}
	seq = tr.Send([]differ.Event{
		{Kind: "visit.opened", Data: &schema.VisitOpenedData{VisitId: "w"}},
		{Kind: "dart.detected", Data: &schema.DartDetectedData{VisitId: "w"}},
	})
	if err := json.Unmarshal(tr.outbox[len(tr.outbox)-1].env.Data, &d); err != nil {
		t.Fatal(err)
	}
	if seq != 4 || d.SourceSeq != seq {
		t.Errorf("a batch without a frame: Send returned %d, dart source_seq %d; want 4 for both", seq, d.SourceSeq)
	}
}

// Backlog counts what waits for an ack and dates the oldest by when the bridge saw it.
func TestBacklog(t *testing.T) {
	tr := New(Config{BridgeID: "br", BootID: "bt"})
	if n, oldest := tr.Backlog(); n != 0 || !oldest.IsZero() {
		t.Fatalf("empty: %d %v", n, oldest)
	}
	seen := time.Date(2026, 12, 4, 9, 0, 0, 0, time.UTC)
	tr.enqueue([]differ.Event{{Kind: "visit.opened", Data: &schema.VisitOpenedData{VisitId: "v"}, RecvWall: seen}})
	tr.enqueue([]differ.Event{{Kind: "dart.detected", Data: &schema.DartDetectedData{VisitId: "v"}, RecvWall: seen.Add(time.Second)}})
	if n, oldest := tr.Backlog(); n != 2 || !oldest.Equal(seen) {
		t.Errorf("got %d from %v, want 2 from %v", n, oldest, seen)
	}
}
