package vision

import (
	"math"
	"math/rand/v2"
	"testing"
)

// How far h puts the board from where the true camera does, in pixels, over the playing area.
func errorAgainst(h, truth Homography) float64 {
	var worst float64
	for r := 0.1; r <= 1; r += 0.1 {
		for a := 0.0; a < 2*math.Pi; a += math.Pi / 12 {
			p := Point{r * math.Cos(a), r * math.Sin(a)}
			q, want := h.Apply(p), truth.Apply(p)
			worst = math.Max(worst, math.Hypot(q.X-want.X, q.Y-want.Y))
		}
	}
	return worst
}

// Sloppy clicks (up to 4 px off) refined on the board's own edges land within a pixel or so of the
// true camera, much closer than the clicks alone.
func TestRefineFitsTheBoardsEdges(t *testing.T) {
	rng := rand.New(rand.NewPCG(61, 62))
	for _, cam := range SynthRig(1280, 720) {
		img := cam.Render(nil, 1, 2, rng)
		var clicks []Point
		for _, p := range CalibrationPoints() {
			q := cam.Board.Apply(p)
			clicks = append(clicks, Point{q.X + (rng.Float64()*2-1)*4, q.Y + (rng.Float64()*2-1)*4})
		}
		cc, err := Calibrate("cam", clicks)
		if err != nil {
			t.Fatal(err)
		}
		refined, stats, err := Refine(img, cc.Board)
		if err != nil {
			t.Fatal(err)
		}
		before, after := errorAgainst(cc.Board, cam.Board), errorAgainst(refined, cam.Board)
		t.Logf("clicks: worst %.2f px off; refined on %d edge points (fit %.2f px): worst %.2f px off", before, stats.Points, stats.ErrorPx, after)
		if after > 1.5 || after > before/2 {
			t.Errorf("refined %.2f px off, clicks alone %.2f px", after, before)
		}
	}
}

// One click near the middle of the 20's bed, 15 px off: the board found and fitted to within a
// pixel or so of the true camera, from every camera of the rig.
func TestAutoCalibrateFromAClickOnThe20(t *testing.T) {
	rng := rand.New(rand.NewPCG(71, 72))
	for _, cam := range SynthRig(1280, 720) {
		img := cam.Render(nil, 1, 2, rng)
		click := cam.Board.Apply(Point{0.03, 0.78})
		click.X, click.Y = click.X+15, click.Y-10
		h, stats, err := AutoCalibrate(img, click)
		if err != nil {
			t.Fatal(err)
		}
		off := errorAgainst(h, cam.Board)
		t.Logf("auto: %d edge points (fit %.2f px), worst %.2f px off", stats.Points, stats.ErrorPx, off)
		if off > 1.5 {
			t.Errorf("%.2f px off", off)
		}
	}
}

func TestRefineNeedsABoard(t *testing.T) {
	rng := rand.New(rand.NewPCG(63, 64))
	cam := SynthRig(640, 360)[0]
	blank := cam.Render(nil, 1, 2, rng)
	for i := range blank.Pix {
		blank.Pix[i] = 128
	}
	if _, _, err := Refine(blank, cam.Board); err == nil {
		t.Error("refined on an image with no board in it")
	}
}
