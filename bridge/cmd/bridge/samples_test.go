package main

import (
	"bytes"
	"encoding/base64"
	"errors"
	"image"
	"image/png"
	"math"
	"math/rand"
	"testing"
	"time"

	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"

	"github.com/W3D3/dartcade-vision/go/detect"
	"github.com/W3D3/dartcade-vision/go/vision"
)

// tilted is a camera looking at the board from the side: a perspective, not just a scale.
var tilted = vision.Homography{300, 0, 640, 20, 280, 360, 0.05, 0.02, 1}

func noise(w, h int, seed byte) *image.Gray {
	img := image.NewGray(image.Rect(0, 0, w, h))
	for i := range img.Pix {
		img.Pix[i] = byte(i*7) ^ seed
	}
	return img
}

func TestASampleIsEachCamerasFrameCutToTheBoard(t *testing.T) {
	before, after := noise(1280, 720, 1), noise(1280, 720, 2)
	tip := vision.Point{X: 0, Y: 0.6} // the treble of the 20
	px := tilted.Apply(tip)
	rings := detect.Rings(vision.StandardRings)
	d := &sampleDart{cal: sampleCal{homs: []vision.Homography{tilted}, rings: rings}, index: 1, at: time.Unix(1700000000, 0),
		before: []*image.Gray{before}, after: []*image.Gray{after}, tip: tip, seen: []vision.Sighting{{Cam: 0, Tip: tip, Pixel: px}}}
	parts, err := sampleOf(d, 42, []string{"/dev/video0"})
	if err != nil {
		t.Fatal(err)
	}
	s := parts[0]
	if len(parts) != 1 || s.SourceSeq != 42 || s.Index != 1 || s.Cam != 0 || s.Cameras != 1 || s.CalibratedAt != nil || s.Detected.Segment != "T20" || s.Rings.Outer != rings.Outer {
		t.Fatalf("sample %+v", s)
	}
	cam := s.Camera
	crop := image.Rect(cam.Crop.X, cam.Crop.Y, cam.Crop.X+cam.Crop.Width, cam.Crop.Y+cam.Crop.Height)
	if !crop.In(before.Bounds()) || crop.Eq(before.Bounds()) {
		t.Fatalf("crop %v: not a part of the frame", crop)
	}
	for _, phase := range []struct {
		b64   string
		frame *image.Gray
	}{{cam.Before, before}, {cam.After, after}} {
		raw, _ := base64.StdEncoding.DecodeString(phase.b64)
		img, err := png.Decode(bytes.NewReader(raw))
		if err != nil {
			t.Fatal(err)
		}
		g, ok := img.(*image.Gray)
		if !ok || g.Bounds().Dx() != crop.Dx() || g.Bounds().Dy() != crop.Dy() {
			t.Fatalf("decoded %T %v, want an 8-bit gray %v", img, img.Bounds(), crop.Size())
		}
		if g.GrayAt(10, 20) != phase.frame.GrayAt(crop.Min.X+10, crop.Min.Y+20) {
			t.Error("the cut frame is not the frame's pixels")
		}
	}
	// The cut frame's calibration puts every board point where the frame's did, moved by the cut
	h := vision.Homography(cam.Homography)
	for _, p := range []vision.Point{{X: 0, Y: 0}, {X: 1, Y: 0}, {X: -0.7, Y: -0.7}} {
		got, want := h.Apply(p), tilted.Apply(p)
		if math.Abs(got.X-(want.X-float64(crop.Min.X))) > 1e-9 || math.Abs(got.Y-(want.Y-float64(crop.Min.Y))) > 1e-9 {
			t.Errorf("board %v: cut frame %v, frame %v, cut at %v", p, got, want, crop.Min)
		}
	}
	// The whole board and its numbers are in the cut
	for a := 0.0; a < 2*math.Pi; a += 0.1 {
		p := tilted.Apply(vision.Point{X: 1.25 * math.Cos(a), Y: 1.25 * math.Sin(a)})
		if in := image.Pt(int(p.X), int(p.Y)).In(before.Bounds()); in && !image.Pt(int(p.X), int(p.Y)).In(crop) {
			t.Fatalf("board point at %v left out of %v", p, crop)
		}
	}
	sight := s.Detected.Sightings[0]
	if sight.Pixel.X != px.X-float64(crop.Min.X) || sight.Pixel.Y != px.Y-float64(crop.Min.Y) {
		t.Errorf("sighting %v, want %v cut at %v", sight.Pixel, px, crop.Min)
	}
}

func TestADartTooBigForTheSocketIsNotSent(t *testing.T) {
	// A 1080p camera close to the board: a 1000 px crop of sensor noise barely compresses
	noisy := func(seed int64) *image.Gray {
		img := image.NewGray(image.Rect(0, 0, 1920, 1080))
		r := rand.New(rand.NewSource(seed))
		r.Read(img.Pix)
		return img
	}
	close := vision.Homography{380, 0, 960, 0, -380, 540, 0, 0, 1}
	d := &sampleDart{cal: sampleCal{homs: []vision.Homography{close}, rings: detect.Rings(vision.StandardRings)},
		before: []*image.Gray{noisy(1)}, after: []*image.Gray{noisy(2)}}
	if parts, err := sampleOf(d, 7, []string{"/dev/video0"}); !errors.Is(err, errSampleTooBig) || parts != nil {
		t.Fatalf("sent %d parts (err %v), want none: over the backend's 2 MiB a message closes the socket", len(parts), err)
	}
}

func dartBatch(index int, bounced bool) []differ.Event {
	data := &schema.DartDetectedData{Index: index}
	if bounced {
		data.Dart.Bouncer = &bounced
	}
	return []differ.Event{{Kind: "visit.opened"}, {Kind: "dart.detected", Data: data}}
}

func TestASampleIsKeptOnlyWhileCollectingAndGoesWithItsOwnDart(t *testing.T) {
	frames := []*image.Gray{noise(4, 4, 0)}
	var s samples
	s.changed(sampleCal{}, 0, time.Now(), frames, frames, vision.Point{}, nil, true)
	if s.take(dartBatch(0, false)) != nil {
		t.Fatal("kept a dart before the backend asked")
	}
	s.collect.Store(true)
	s.changed(sampleCal{}, 0, time.Now(), frames, frames, vision.Point{}, nil, false)
	if s.take(dartBatch(0, false)) != nil {
		t.Fatal("kept a change with no dart")
	}
	s.changed(sampleCal{}, 1, time.Now(), frames, frames, vision.Point{}, nil, true)
	if s.take(dartBatch(0, false)) != nil || s.take(dartBatch(1, true)) != nil {
		t.Fatal("sent with another dart's batch, or with a bounce-out")
	}
	if d := s.take(dartBatch(1, false)); d == nil || d.index != 1 {
		t.Fatalf("took %+v, want dart 1", d)
	}
	if s.take(dartBatch(1, false)) != nil {
		t.Fatal("sent twice")
	}
}
