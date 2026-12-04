package diag

import (
	"encoding/json"
	"testing"

	"dartcade/bridge/internal/bm"
	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
)

func frame(kind, data string) bm.BMFrame {
	return bm.BMFrame{Kind: kind, BMType: "state", Data: json.RawMessage(data)}
}

func darts(n int) []differ.Event {
	evs := []differ.Event{{Kind: "bm.frame"}}
	for range n {
		evs = append(evs, differ.Event{Kind: "dart.detected"})
	}
	return evs
}

func TestObserveCountsEachPathAndTheBedSpelling(t *testing.T) {
	var p Paths
	// Board Manager 2 over the socket: a camelCase bed, then a second dart; only new darts count
	p.Observe(frame("ws", `{"throws":[{"bed":"singleInner","segmentName":"S20","segmentNumber":20,"multiplier":1}]}`), darts(1))
	p.Observe(frame("ws", `{"throws":[{"bed":"singleInner","segmentName":"S20","segmentNumber":20,"multiplier":1},{"bed":"Triple","segmentName":"T5","segmentNumber":5,"multiplier":3}]}`), darts(1))
	// Board Manager 1 over the poll: nested segment, capitalised
	p.Observe(frame("poll", `{"throws":[{"segment":{"bed":"Double","name":"D1","number":1,"multiplier":2}}]}`), darts(1))
	p.Observe(frame("poll", `{"throws":[{"segment":{"bed":"Double","name":"D1","number":1,"multiplier":2}}]}`), nil)
	p.Observe(frame("poll", `{"throws":"nope"}`), nil)
	// Not state frames: not counted
	p.Observe(bm.BMFrame{Kind: "ws", BMType: "motion_state", Data: json.RawMessage(`{}`)}, nil)
	p.Observe(bm.BMFrame{Kind: "bm_connect"}, nil)

	d := p.Data(Setup{BoardURL: "http://192.0.2.1:3180"})
	ws, poll := d.Paths.Ws, d.Paths.Poll
	if ws.Frames != 2 || ws.Darts != 2 || ws.Refused != 0 || ws.BedsCamel != 1 || ws.BedsUpper != 1 || *ws.LastBed != "Triple" {
		t.Errorf("ws = %+v", ws)
	}
	if poll.Frames != 3 || poll.Darts != 1 || poll.Refused != 1 || poll.BedsUpper != 1 || poll.BedsCamel != 0 || *poll.LastBed != "Double" {
		t.Errorf("poll = %+v", poll)
	}
}

func TestClassify(t *testing.T) {
	for _, c := range []struct {
		names []string
		want  schema.BridgeDiagnosticsDataBmFlavour
	}{
		{[]string{"/usr/bin/bash", "/home/a/.local/bin/autodarts"}, schema.BridgeDiagnosticsDataBmFlavourHeadless},
		{[]string{"autodarts.exe"}, schema.BridgeDiagnosticsDataBmFlavourHeadless},
		{[]string{"/home/a/.local/bin/autodarts-desktop.AppImage"}, schema.BridgeDiagnosticsDataBmFlavourDesktop},
		{[]string{"Autodarts Desktop.exe", "autodarts.exe"}, schema.BridgeDiagnosticsDataBmFlavourDesktop},
		{[]string{"/Applications/Autodarts Desktop.app/Contents/MacOS/Autodarts Desktop"}, schema.BridgeDiagnosticsDataBmFlavourDesktop},
		{[]string{`C:\Users\a\AppData\Local\autodarts-desktop\current\autodarts-desktop.exe`}, schema.BridgeDiagnosticsDataBmFlavourDesktop},
		{[]string{"autodarts-bridge", "/usr/local/bin/autodarts-bridge"}, schema.BridgeDiagnosticsDataBmFlavourUnknown},
		{nil, schema.BridgeDiagnosticsDataBmFlavourUnknown},
	} {
		if got := classify(c.names); got != c.want {
			t.Errorf("classify(%q) = %s, want %s", c.names, got, c.want)
		}
	}
}

func TestFlavourOfARemoteBoardIsUnknown(t *testing.T) {
	f, from := Flavour("http://192.0.2.1:3180")
	if f != schema.BridgeDiagnosticsDataBmFlavourUnknown || from != schema.BridgeDiagnosticsDataBmFlavourFromRemote {
		t.Errorf("got %s from %s", f, from)
	}
	if !isLocal("http://127.0.0.1:3180") || !isLocal("http://localhost:3180") {
		t.Error("loopback is local")
	}
}
