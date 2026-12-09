// Package vision is the bridge's own dart detection: cameras in, the same adbridge events
// Board Manager's source gives out. Design: docs/superpowers/specs/2026-12-09-bridge-vision-design.md.
// Nothing in the running bridge uses it yet.
package vision

import (
	"fmt"
	"math"

	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
)

// Point is a position on the board plane in board units: y up, the bull at the origin, r = 1 at
// the outer double wire (backend/src/shared/board.ts).
type Point struct{ X, Y float64 }

// Ring radii and segment order, mirrored from backend/src/shared/board.ts (board_test.go checks
// it against detection-lab/tests/fixtures/board.json, which that file generated).
const (
	rBull50 = 0.037
	rBull25 = 0.094
	rSingle = 0.582 // inner single to treble
	rTreble = 0.629
	rOuter  = 0.953 // outer single to double
	rDouble = 1.0
	half    = math.Pi / 20
)

var segs = [20]int{20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5}

// SegmentAt is the segment under p, named as board.ts names it (a near miss is M<n>).
func SegmentAt(p Point) schema.Segment {
	r := math.Hypot(p.X, p.Y)
	if r <= rBull50 {
		return schema.Segment{Name: "Bull", Number: 50, Bed: schema.SegmentBedDouble, Multiplier: 1}
	}
	if r <= rBull25 {
		return schema.Segment{Name: "25", Number: 25, Bed: schema.SegmentBedSingle, Multiplier: 1}
	}
	cw := math.Mod(math.Pi/2-math.Atan2(p.Y, p.X)+2*math.Pi, 2*math.Pi)
	num := segs[int(math.Round(cw/(2*half)))%20]
	switch {
	case r > rDouble:
		return schema.Segment{Name: fmt.Sprintf("M%d", num), Number: num, Bed: schema.SegmentBedOutside, Multiplier: 0}
	case r > rOuter:
		return schema.Segment{Name: fmt.Sprintf("D%d", num), Number: num, Bed: schema.SegmentBedDouble, Multiplier: 2}
	case r > rSingle && r <= rTreble:
		return schema.Segment{Name: fmt.Sprintf("T%d", num), Number: num, Bed: schema.SegmentBedTriple, Multiplier: 3}
	default:
		return schema.Segment{Name: fmt.Sprintf("S%d", num), Number: num, Bed: schema.SegmentBedSingleOuter, Multiplier: 1}
	}
}

// DartAt is the dart that landed at p, as dart.detected carries it.
func DartAt(p Point) schema.Dart {
	seg := SegmentAt(p)
	return schema.Dart{
		Segment: seg,
		Score:   seg.Number * int(seg.Multiplier),
		Coords:  &schema.Coords{X: p.X, Y: p.Y},
		Polar:   differ.Polar(p.X, p.Y),
	}
}

// CalibrationPoints are what a person clicks on each camera view: where the outer double wire
// crosses the wires at 20|1, 6|10, 3|19 and 11|14 (about 90° apart, which fix the homography),
// then the bull's centre (one point more than needed, so the fit has an error to report).
func CalibrationPoints() []Point {
	ps := make([]Point, 0, 5)
	for _, i := range [4]int{0, 5, 10, 15} { // the board-order index of 20, 6, 3, 11
		a := math.Pi/2 - float64(i)*2*half - half
		ps = append(ps, Point{math.Cos(a), math.Sin(a)})
	}
	return append(ps, Point{})
}
