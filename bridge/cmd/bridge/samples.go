package main

import (
	"bytes"
	"encoding/base64"
	"errors"
	"image"
	"image/png"
	"math"
	"runtime/debug"
	"sync"
	"sync/atomic"
	"time"

	"github.com/W3D3/dartcade-vision/go/detect"
	"github.com/W3D3/dartcade-vision/go/vision"
	"github.com/charmbracelet/log"

	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
)

// Training data from the camera source: each dart's frames as the detector compared them, cut to
// the board, sent as vision.sample while the backend asks for them (samples.collect).
// Design: docs/superpowers/specs/2026-12-13-vision-training-export.md

// sampleR is how far out from the bull a sample's frames reach, in board units: the numbers and
// near misses stay in, the room around the board is cut away.
const sampleR = 1.3

// maxSamplePart is how much PNG, base64, one camera's part may carry: the backend closes a bridge
// socket sent more than 2 MiB in one message, which would take the board off line on every dart.
const maxSamplePart = 3 << 19 // 1.5 MiB

var errSampleTooBig = errors.New("a camera's frames are over 1.5 MiB")

// sampleCal is the calibration the tracker scores with, kept with each dart so a later
// recalibration never pairs its frames with other homographies.
type sampleCal struct {
	homs  []vision.Homography
	rings detect.Rings
	at    time.Time // when it was saved; zero: unknown
}

// sampleDart is a dart the tracker scored, waiting for the batch that sends its dart.detected.
type sampleDart struct {
	cal           sampleCal
	index         int
	at            time.Time
	before, after []*image.Gray
	tip           vision.Point
	seen          []vision.Sighting
}

type samples struct {
	collect atomic.Bool // the backend asked for samples
	busy    atomic.Bool // one is being encoded: the next dart's is dropped, never queued
	toobig  atomic.Bool // a dart was over maxSamplePart: said once a run
	mu      sync.Mutex
	last    *sampleDart
}

// changed is the tracker's OnChange: it keeps a dart that landed (its frames are never written to
// again, so no copy).
func (s *samples) changed(cal sampleCal, index int, at time.Time, before, after []*image.Gray, tip vision.Point, seen []vision.Sighting, landed bool) {
	if !s.collect.Load() || !landed {
		return
	}
	s.mu.Lock()
	s.last = &sampleDart{cal: cal, index: index, at: at, before: before, after: after, tip: tip, seen: seen}
	s.mu.Unlock()
}

func (s *samples) setCollect(on bool) {
	s.collect.Store(on)
	if !on {
		s.mu.Lock()
		s.last = nil
		s.mu.Unlock()
	}
}

// take is the kept dart if evs, a batch just sent, holds its dart.detected and no sample is being
// encoded; call done once it is sent.
func (s *samples) take(evs []differ.Event) *sampleDart {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.last == nil || !s.busy.CompareAndSwap(false, true) {
		return nil
	}
	for _, e := range evs {
		if d, ok := e.Data.(*schema.DartDetectedData); ok && e.Kind == "dart.detected" && d.Index == s.last.index && d.Dart.Bouncer == nil {
			last := s.last
			s.last = nil
			return last
		}
	}
	s.busy.Store(false)
	return nil
}

func (s *samples) done() { s.busy.Store(false) }

// sendSample sends d, the dart of the batch seq, as vision.sample.
func (c *cameraSource) sendSample(d *sampleDart, seq uint64) {
	defer c.samples.done()
	inputs := make([]string, len(c.devices))
	for i, dev := range c.devices {
		inputs[i] = dev.Device.Input
	}
	parts, err := sampleOf(d, seq, inputs)
	switch {
	case errors.Is(err, errSampleTooBig):
		if c.samples.toobig.CompareAndSwap(false, true) {
			log.Warn("camera source: training samples too big to send, skipped (try a smaller camera_size)", "err", err)
		}
		return
	case err != nil:
		log.Warn("camera source: training sample not sent", "err", err)
		return
	}
	for _, p := range parts {
		c.tr.SendMessage(map[string]any{"kind": "vision.sample", "data": p})
	}
}

// collectSamples is samples.collect: whether each dart's frames go to the backend.
func (c *cameraSource) collectSamples(on bool) {
	c.samples.setCollect(on)
}

// sampleOf is d as vision.sample's data, one part per camera: its frames cut to the board, PNG.
func sampleOf(d *sampleDart, seq uint64, inputs []string) ([]schema.VisionSampleData, error) {
	homs, rings, calibratedAt := d.cal.homs, d.cal.rings, d.cal.at
	common := schema.VisionSampleData{
		SourceSeq: int(seq),
		Index:     d.index,
		At:        d.at.UTC(),
		Rings:     schema.VisionSampleDataRings{Bull50: rings.Bull50, Bull25: rings.Bull25, Single: rings.Single, Treble: rings.Treble, Outer: rings.Outer},
		Detected:  schema.VisionSampleDataDetected{Tip: schema.VisionXY(d.tip), Segment: vision.Rings(rings).SegmentAt(d.tip).Name},
		Versions:  schema.VisionSampleDataVersions{Bridge: buildVersion(), Vision: visionModuleVersion()},
	}
	if !calibratedAt.IsZero() {
		at := calibratedAt.UTC()
		common.CalibratedAt = &at
	}
	crops := make([]image.Rectangle, len(homs))
	for i, h := range homs {
		crops[i] = boardBox(h, d.after[i].Bounds())
	}
	for _, st := range d.seen {
		if st.Cam < 0 || st.Cam >= len(crops) {
			continue
		}
		min := crops[st.Cam].Min
		common.Detected.Sightings = append(common.Detected.Sightings, schema.VisionSampleDataDetectedSightingsElem{
			Cam:   st.Cam,
			Tip:   schema.VisionXY(st.Tip),
			Pixel: schema.VisionXY{X: st.Pixel.X - float64(min.X), Y: st.Pixel.Y - float64(min.Y)},
		})
	}
	parts := make([]schema.VisionSampleData, len(homs))
	for i, h := range homs {
		r := crops[i]
		before, err := encodePNG(d.before[i].SubImage(r))
		if err != nil {
			return nil, err
		}
		after, err := encodePNG(d.after[i].SubImage(r))
		if err != nil {
			return nil, err
		}
		if len(before)+len(after) > maxSamplePart {
			return nil, errSampleTooBig
		}
		hom := forCrop(h, r.Min)
		parts[i] = common
		parts[i].Cam, parts[i].Cameras = i, len(homs)
		parts[i].Camera = schema.VisionSampleCamera{
			Input:      inputs[i],
			Crop:       schema.VisionSampleCameraCrop{X: r.Min.X, Y: r.Min.Y, Width: r.Dx(), Height: r.Dy()},
			Homography: hom[:],
			Before:     before,
			After:      after,
		}
	}
	return parts, nil
}

// boardBox is the part of a frame (bounds) the board out to sampleR covers through h.
func boardBox(h vision.Homography, bounds image.Rectangle) image.Rectangle {
	minX, minY, maxX, maxY := math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	for k := range 72 {
		a := float64(k) * math.Pi / 36
		p := h.Apply(vision.Point{X: sampleR * math.Cos(a), Y: sampleR * math.Sin(a)})
		minX, minY, maxX, maxY = math.Min(minX, p.X), math.Min(minY, p.Y), math.Max(maxX, p.X), math.Max(maxY, p.Y)
	}
	box := image.Rect(int(math.Floor(minX)), int(math.Floor(minY)), int(math.Ceil(maxX)), int(math.Ceil(maxY)))
	if box = box.Intersect(bounds); box.Empty() {
		return bounds // the calibration puts the board off the frame: keep it whole rather than nothing
	}
	return box
}

// forCrop is h for the frame cut at min: the same board point, min fewer pixels in.
func forCrop(h vision.Homography, min image.Point) vision.Homography {
	x, y := float64(min.X), float64(min.Y)
	return vision.Homography{
		h[0] - x*h[6], h[1] - x*h[7], h[2] - x*h[8],
		h[3] - y*h[6], h[4] - y*h[7], h[5] - y*h[8],
		h[6], h[7], h[8],
	}
}

func encodePNG(img image.Image) (string, error) {
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(buf.Bytes()), nil
}

// visionModuleVersion is the dartcade-vision Go module the bridge was built with, released together
// with the binary it ships (bridge/dartcade-vision.version).
func visionModuleVersion() string {
	if info, ok := debug.ReadBuildInfo(); ok {
		for _, m := range info.Deps {
			if m.Path == "github.com/W3D3/dartcade-vision/go" {
				return m.Version
			}
		}
	}
	return "unknown"
}
