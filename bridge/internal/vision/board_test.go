package vision

import (
	"encoding/json"
	"math"
	"os"
	"testing"
)

// The fixture is board.ts's segmentAt over a 61×61 grid (detection-lab/tests/board_fixture.ts).
func TestSegmentAtMatchesBoardTS(t *testing.T) {
	raw, err := os.ReadFile("../../../detection-lab/tests/fixtures/board.json")
	if err != nil {
		t.Fatal(err)
	}
	var points [][3]any
	if err := json.Unmarshal(raw, &points); err != nil {
		t.Fatal(err)
	}
	for _, p := range points {
		got := StandardRings.SegmentAt(Point{p[0].(float64), p[1].(float64)}).Name
		if got != p[2].(string) {
			t.Errorf("StandardRings.SegmentAt(%v, %v) = %s, board.ts says %s", p[0], p[1], got, p[2])
		}
	}
}

func TestDartAt(t *testing.T) {
	d := StandardRings.DartAt(Point{0, 0.6})
	if d.Segment.Name != "T20" || d.Score != 60 || d.Segment.Bed != "Triple" {
		t.Errorf("T20: %+v", d)
	}
	if d.Polar.R != 0.6 || d.Polar.ThetaDeg != 90 {
		t.Errorf("polar: %+v", d.Polar)
	}
	if bull := StandardRings.DartAt(Point{0.01, 0}); bull.Score != 50 {
		t.Errorf("bull: %+v", bull)
	}
	if miss := StandardRings.DartAt(Point{-1.05, 0}); miss.Score != 0 || miss.Segment.Name != "M11" || miss.Polar.ThetaDeg != -180 {
		t.Errorf("miss: %+v %+v", miss.Segment, miss.Polar)
	}
}

func TestCalibrationPointsSitOnTheWires(t *testing.T) {
	ps := CalibrationPoints()
	if ps[4] != (Point{}) {
		t.Errorf("the fifth point is %v, want the bull", ps[4])
	}
	for i, want := range [][2]string{{"20", "1"}, {"6", "10"}, {"3", "19"}, {"11", "14"}} {
		p := ps[i]
		if r := math.Hypot(p.X, p.Y); math.Abs(r-1) > 1e-12 {
			t.Errorf("point %d at r=%v", i, r)
		}
		// A hair either way round the wire lands in the two segments it divides
		rot := func(a float64) Point {
			c, s := math.Cos(a), math.Sin(a)
			return Point{0.99 * (p.X*c - p.Y*s), 0.99 * (p.X*s + p.Y*c)}
		}
		if l, r := StandardRings.SegmentAt(rot(0.01)).Name, StandardRings.SegmentAt(rot(-0.01)).Name; l != "D"+want[0] || r != "D"+want[1] {
			t.Errorf("point %d divides %s|%s, want D%s|D%s", i, l, r, want[0], want[1])
		}
	}
}
