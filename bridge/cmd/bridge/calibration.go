package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"time"

	"dartcade/bridge/internal/schema"
	"github.com/W3D3/dartcade-vision/go/vision"
	"github.com/charmbracelet/log"
)

// vision answers a backend vision.request off the reader goroutine.
func (c *cameraSource) vision(_ context.Context, req schema.VisionRequestData, send func(any) bool) {
	go func() {
		res := c.answer(req)
		if res.Error != nil {
			log.Warn("calibration request failed", "op", req.Op, "status", res.Status, "err", *res.Error)
		}
		send(map[string]any{"kind": "vision.response", "data": res})
	}()
}

// answer is the vision.response to req. Each op is one fixed route of dartcade-vision-station on
// these cameras, so the backend can't reach the station's other routes (labels, reset).
func (c *cameraSource) answer(req schema.VisionRequestData) schema.VisionResponseData {
	res := schema.VisionResponseData{Id: req.Id, Status: http.StatusOK}
	fail := func(status int, msg string) schema.VisionResponseData {
		res.Status, res.Error = status, &msg
		return res
	}
	cam := -1
	if req.Cam != nil {
		cam = *req.Cam
	}
	switch req.Op {
	case schema.VisionRequestDataOpState:
	case schema.VisionRequestDataOpFrame:
		got := c.call(http.MethodGet, fmt.Sprintf("/cam/%d", cam), nil)
		if got.Code != http.StatusOK {
			return fail(got.Code, errorOf(got))
		}
		img := base64.StdEncoding.EncodeToString(got.Body.Bytes())
		res.Image = &img
		return res
	case schema.VisionRequestDataOpCalibrate:
		if req.Twenty == nil {
			return fail(http.StatusBadRequest, "calibrate needs the click on the 20")
		}
		got := c.call(http.MethodPost, "/api/autocalibrate", map[string]any{"cam": cam, "twenty": vision.Point{X: req.Twenty.X, Y: req.Twenty.Y}})
		if got.Code != http.StatusOK {
			return fail(got.Code, errorOf(got))
		}
		c.pause()
	case schema.VisionRequestDataOpFit:
		if got := c.call(http.MethodPost, "/api/fit-board", nil); got.Code != http.StatusOK {
			return fail(got.Code, errorOf(got))
		}
		c.pause()
	case schema.VisionRequestDataOpDone:
		c.mu.Lock()
		c.calibrating = time.Time{}
		c.mu.Unlock()
		c.restart()
	default:
		return fail(http.StatusBadRequest, fmt.Sprintf("unknown op %q", req.Op))
	}
	st, err := c.state()
	if err != nil {
		return fail(http.StatusInternalServerError, err.Error())
	}
	res.State = &st
	return res
}

// pause stops scoring once a calibration was kept: a camera calibrated anew mustn't score with the
// others' old fits, and the owner's hand at the board isn't a takeout.
func (c *cameraSource) pause() {
	c.mu.Lock()
	was := !c.calibrating.IsZero()
	c.calibrating = time.Now()
	c.mu.Unlock()
	if !was {
		c.restart()
	}
}

// call is the station's answer to one request.
func (c *cameraSource) call(method, path string, body any) *httptest.ResponseRecorder {
	var buf bytes.Buffer
	if body != nil {
		json.NewEncoder(&buf).Encode(body)
	}
	rec := httptest.NewRecorder()
	c.station.ServeHTTP(rec, httptest.NewRequest(method, path, &buf))
	return rec
}

// errorOf is why the station refused: its JSON error, else its text.
func errorOf(rec *httptest.ResponseRecorder) string {
	var refused struct {
		Error string `json:"error"`
	}
	if json.Unmarshal(rec.Body.Bytes(), &refused) == nil && refused.Error != "" {
		return refused.Error
	}
	if msg := strings.TrimSpace(rec.Body.String()); msg != "" {
		return msg
	}
	return http.StatusText(rec.Code)
}

// state is each camera and its calibration in vision.json, with the board's wires in its frame.
func (c *cameraSource) state() (schema.VisionState, error) {
	cal, err := vision.LoadCalibration(c.calPath)
	if err != nil {
		return schema.VisionState{}, fmt.Errorf("reading the calibration: %w", err)
	}
	c.mu.Lock()
	st := schema.VisionState{Calibrating: !c.calibrating.IsZero(), Cameras: make([]schema.VisionCamera, len(c.devices))}
	c.mu.Unlock()
	if r := cal.Rings; r != nil {
		st.Rings = &schema.VisionStateRings{Bull50: r.Bull50, Bull25: r.Bull25, Single: r.Single, Treble: r.Treble, Outer: r.Outer}
	}
	for i, d := range c.devices {
		vc := schema.VisionCamera{Input: d.Device.Input, Width: d.Size.Width, Height: d.Size.Height}
		if cc, ok := cal.For(d); ok {
			vc.Calibrated, vc.ErrorPx, vc.ErrorMm, vc.Wires = true, &cc.ErrorPx, &cc.ErrorMM, wires(cc.Board, cal.Board())
			if cc.Edges > 0 {
				vc.Edges = &cc.Edges
			}
		}
		st.Cameras[i] = vc
	}
	return st, nil
}

// circleSteps is how many straight pieces draw a wire circle: smooth enough at 1280x720.
const circleSteps = 72

// wires is the board's wires through h (board → frame): the six circles, innermost first, then
// the twenty radial wires from the outer bull to the double, each a polyline in frame pixels.
func wires(h vision.Homography, rings vision.Rings) [][]schema.VisionPoint {
	at := func(r, deg float64) schema.VisionPoint {
		a := deg * math.Pi / 180
		p := h.Apply(vision.Point{X: r * math.Sin(a), Y: r * math.Cos(a)})
		return schema.VisionPoint{X: p.X, Y: p.Y}
	}
	var out [][]schema.VisionPoint
	for _, r := range []float64{rings.Bull50, rings.Bull25, rings.Single, rings.Treble, rings.Outer, 1} {
		circle := make([]schema.VisionPoint, circleSteps+1)
		for i := range circle {
			circle[i] = at(r, float64(i)*360/circleSteps)
		}
		out = append(out, circle)
	}
	for k := range 20 { // a segment is 18°, its wires 9° either side of its middle
		deg := 9 + 18*float64(k)
		out = append(out, []schema.VisionPoint{at(rings.Bull25, deg), at(1, deg)})
	}
	return out
}
