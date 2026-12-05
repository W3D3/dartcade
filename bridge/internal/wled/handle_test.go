package wled

import (
	"context"
	"encoding/json"
	"testing"
	"time"
)

func TestHandleDevicesThenApply(t *testing.T) {
	f := newFakeWLED(t, "aa")
	m, _ := newTestManager(t)
	ctx := context.Background()
	m.Handle(ctx, fakeBrowser{}, "wled.devices", json.RawMessage(`{"devices":[{"id":"d1","mac":"aa","host":"`+f.host()+`","max_bri":255}]}`))
	m.Handle(ctx, fakeBrowser{}, "wled.apply", json.RawMessage(`{"device_id":"d1","state":{"on":true}}`))
	recv(t, f)
}

func TestHandleIgnoresUnknownKindsAndBadData(t *testing.T) {
	f := newFakeWLED(t, "aa")
	m, _ := newTestManager(t)
	m.Handle(context.Background(), fakeBrowser{}, "wled.devices", json.RawMessage(`{"devices":[{"id":"d1","mac":"aa","host":"`+f.host()+`","max_bri":255}]}`))
	m.Handle(context.Background(), fakeBrowser{}, "wled.selfdestruct", nil)
	m.Handle(context.Background(), fakeBrowser{}, "wled.apply", json.RawMessage(`{"device_id":"d1","state":`))
	none(t, f, 200*time.Millisecond)
}

// A device the backend marks ambient goes out mid-visit; one with no role is a board light and waits.
func TestHandleDevicesReadsTheRole(t *testing.T) {
	board, ambient := newFakeWLED(t, "aa"), newFakeWLED(t, "bb")
	m, _ := newTestManager(t)
	ctx := context.Background()
	m.Handle(ctx, fakeBrowser{}, "wled.devices", json.RawMessage(`{"devices":[`+
		`{"id":"d1","mac":"aa","host":"`+board.host()+`","max_bri":255},`+
		`{"id":"d2","mac":"bb","host":"`+ambient.host()+`","max_bri":255,"role":"ambient"}]}`))
	m.Observe("visit.opened")
	m.Handle(ctx, fakeBrowser{}, "wled.apply", json.RawMessage(`{"device_id":"d1","state":{"on":true}}`))
	m.Handle(ctx, fakeBrowser{}, "wled.apply", json.RawMessage(`{"device_id":"d2","state":{"on":true}}`))
	recv(t, ambient)
	none(t, board, 200*time.Millisecond)
}
