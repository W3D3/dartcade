package main

import (
	"encoding/json"
	"image"
	"os"
	"path/filepath"
	"testing"
	"time"

	"dartcade/bridge/internal/schema"

	"github.com/W3D3/dartcade-vision/go/detect"
	"github.com/W3D3/dartcade-vision/go/station"
	"github.com/W3D3/dartcade-vision/go/vision"
)

// The export's round trip, through two checked-in files (fixtures/vision-export/README.md):
// parts.json is what this bridge sends for a few darts, the backend's visionDataset.test.ts pairs
// them with their game darts into dataset/, and dartcade-vision's own reader opens that here.
// UPDATE_VISION_FIXTURE=1 rewrites parts.json; then run the backend test the same way.
var visionFixture = filepath.Join("..", "..", "..", "fixtures", "vision-export")

// fixtureCams are two small cameras looking at a small board: 8 px a board unit.
var fixtureCams = []vision.Homography{{8, 0, 16, 0, -8, 12, 0, 0, 1}, {7, 1, 15, 0.5, -8, 12, 0.002, 0.001, 1}}

func fixtureFrame(seed byte) *image.Gray {
	img := image.NewGray(image.Rect(0, 0, 32, 24))
	for i := range img.Pix {
		img.Pix[i] = byte(i*13) ^ seed
	}
	return img
}

// fixtureParts is three darts of one visit as vision.sample parts: T20, S1 and a near miss.
func fixtureParts(t *testing.T) []schema.VisionSampleData {
	tips := []vision.Point{{X: 0, Y: 0.6}, {X: 0.15, Y: 0.4}, {X: 0, Y: 1.1}}
	at := time.Date(2026, 12, 13, 20, 15, 4, 0, time.UTC)
	calibrated := time.Date(2026, 12, 12, 18, 0, 0, 0, time.UTC)
	var out []schema.VisionSampleData
	for i, tip := range tips {
		before, after := make([]*image.Gray, len(fixtureCams)), make([]*image.Gray, len(fixtureCams))
		var seen []vision.Sighting
		for c, h := range fixtureCams {
			before[c], after[c] = fixtureFrame(byte(i)), fixtureFrame(byte(i+1))
			seen = append(seen, vision.Sighting{Cam: c, Tip: tip, Pixel: h.Apply(tip)})
		}
		cal := sampleCal{homs: fixtureCams, rings: detect.Rings(vision.StandardRings), at: calibrated}
		d := &sampleDart{cal: cal, index: i, at: at.Add(time.Duration(i) * 3 * time.Second), before: before, after: after, tip: tip, seen: seen}
		parts, err := sampleOf(d, uint64(10+i), []string{"/dev/video0", "/dev/video2"})
		if err != nil {
			t.Fatal(err)
		}
		for k := range parts {
			parts[k].Versions = schema.VisionSampleDataVersions{Bridge: "0.0.0-fixture", Vision: "v0.1.1"}
		}
		out = append(out, parts...)
	}
	return out
}

func TestTheSamplePartsFixtureIsWhatTheBridgeSends(t *testing.T) {
	got, err := json.MarshalIndent(fixtureParts(t), "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	got = append(got, '\n')
	path := filepath.Join(visionFixture, "parts.json")
	if os.Getenv("UPDATE_VISION_FIXTURE") == "1" {
		if err := os.WriteFile(path, got, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Fatalf("%s is out of date: rerun with UPDATE_VISION_FIXTURE=1, then the backend's visionDataset test the same way", path)
	}
}

func TestTheExportOpensInDartcadeVisionsReader(t *testing.T) {
	dir := filepath.Join(visionFixture, "dataset", "vision-b1")
	ds, err := station.OpenDataset(dir)
	if err != nil {
		t.Fatal(err)
	}
	recs := ds.Records()
	if len(recs) != 3 {
		t.Fatalf("%d records, want the visit's 3 darts", len(recs))
	}
	want := []struct {
		kind, segment string
	}{{"tip", "T20"}, {"unconfirmed", "S1"}, {"miss", "Miss"}}
	for i, r := range recs {
		if r.Index != i || len(r.Homographies) != len(fixtureCams) || r.Detected == nil || r.Rings == nil {
			t.Fatalf("record %d: %+v", i, r)
		}
		if r.Label == nil || r.Label.Kind != want[i].kind || r.Label.Segment != want[i].segment {
			t.Errorf("record %d: label %+v, want %s %s", i, r.Label, want[i].kind, want[i].segment)
		}
		// The detector's tip lands where its sighting is, through the record's cut-frame calibration
		for _, s := range r.Detected.Sightings {
			p := r.Homographies[s.Cam].Apply(r.Detected.Tip)
			if d := (p.X-s.Pixel.X)*(p.X-s.Pixel.X) + (p.Y-s.Pixel.Y)*(p.Y-s.Pixel.Y); d > 1e-12 {
				t.Errorf("record %d cam %d: tip at %v, sighting at %v", i, s.Cam, p, s.Pixel)
			}
		}
		before, after, err := ds.Frames(r.ID)
		if err != nil {
			t.Fatal(err)
		}
		if len(before) != len(fixtureCams) || len(after) != len(fixtureCams) || before[0].Bounds().Empty() {
			t.Fatalf("record %d: frames %d/%d", i, len(before), len(after))
		}
	}
	if recs[0].Label.Tip == nil || recs[0].Label.Tip.Y != 0.61 {
		t.Errorf("the corrected spot is %+v, want the player's (0, 0.61)", recs[0].Label.Tip)
	}
}
