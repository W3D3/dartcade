package vision

import (
	"image"
	"math/rand/v2"
	"testing"
	"time"

	"dartcade/bridge/internal/schema"
)

// A change only one camera sees can't be scored, but it is still a change of the board: the tracker
// reports it (a dataset wants the darts the detector missed most of all), and the next dart is
// measured against the board with it in.
func TestTrackerReportsChangesItCannotScore(t *testing.T) {
	rng := rand.New(rand.NewPCG(31, 32))
	rig := SynthRig(640, 360)
	det, _ := NewDetector(calibrations(rig))
	tr := NewTracker(det)
	tr.MotionShare = 0.00005 // one camera's dart is a small share of three cameras' board

	type change struct {
		index int
		found bool
		seg   string
	}
	var got []change
	tr.OnChange = func(index int, _, _ []*image.Gray, tip Point, _ []Sighting, found bool) {
		got = append(got, change{index, found, SegmentAt(tip).Name})
	}
	hidden, t20 := SynthDart{Tip: Point{0.3, -0.3}}, SynthDart{Tip: Point{0.02, 0.6}}
	at := time.Unix(0, 0)
	var scored []string
	step := func(views []*image.Gray) {
		for range 4 {
			at = at.Add(time.Second / 15)
			for _, e := range tr.Step(Shot{At: at, View: views}) {
				if d, ok := e.Data.(*schema.DartDetectedData); ok {
					scored = append(scored, d.Dart.Segment.Name)
				}
			}
		}
	}
	step(render(rig, nil, rng))
	oneCam := render(rig, nil, rng)
	oneCam[1] = rig[1].Render([]SynthDart{hidden}, 1, 2, rng)
	step(oneCam)
	both := render(rig, []SynthDart{t20}, rng)
	both[1] = rig[1].Render([]SynthDart{hidden, t20}, 1, 2, rng)
	step(both)
	if len(got) != 2 || got[0].index != 0 || got[0].found || got[1] != (change{0, true, "T20"}) {
		t.Errorf("changes %+v", got)
	}
	if len(scored) != 1 || scored[0] != "T20" {
		t.Errorf("dart.detected for %v, want only the T20", scored)
	}
}
