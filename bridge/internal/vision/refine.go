package vision

import (
	"cmp"
	"fmt"
	"image"
	"math"
	"slices"
)

// Refine fits h (a camera's calibration, already within a few pixels) to the board's own edges in
// img, the empty board: each edge point is projected, the nearest brightness change across it
// with the direction its two sides should have (measured from the board's regions through h) is
// taken as where it really is, and h is refitted to those hundreds of points, dropping outliers.
func Refine(img *image.Gray, h Homography) (Homography, RefineStats, error) {
	shade := regionShades(img, h)
	var stats RefineStats
	for iter := range 6 {
		window := 4.0
		if iter < 3 {
			window = 8 // the first fits may start a few pixels off
		}
		var found []edgeHit
		for _, s := range boardEdges() {
			inner := shade[regionAt(Point{s.at.X - 0.012*s.normal.X, s.at.Y - 0.012*s.normal.Y})]
			outer := shade[regionAt(Point{s.at.X + 0.012*s.normal.X, s.at.Y + 0.012*s.normal.Y})]
			want := outer - inner
			if math.Abs(want) < 15 { // the two sides look alike: no edge to see
				continue
			}
			q, nx, ny, l := imageNormal(h, s)
			if l == 0 {
				continue
			}
			var profile []float64 // the brightness along the normal, every half pixel
			for t := -window - edgeReach; t <= window+edgeReach; t += 0.5 {
				v, ok := sample(img, Point{q.X + t*nx, q.Y + t*ny})
				if !ok {
					v = math.NaN()
				}
				profile = append(profile, v)
			}
			if t, ok := locateEdge(profile, window, 2*wireHalf*l/0.01, want); ok {
				found = append(found, edgeHit{s.at, Point{q.X + t*nx, q.Y + t*ny}, Point{nx, ny}})
			}
		}
		if len(found) < 60 {
			return h, stats, fmt.Errorf("vision: only %d of the board's edges found", len(found))
		}
		fit, err := fitToEdges(found)
		if err != nil {
			return h, stats, err
		}
		res := make([]float64, len(found))
		for i, e := range found {
			res[i] = e.off(fit)
		}
		cut := 2.5 * math.Max(median(res), 0.3)
		var kept []edgeHit
		for i, e := range found {
			if res[i] <= cut {
				kept = append(kept, e)
			}
		}
		if fit, err = fitToEdges(kept); err != nil {
			return h, stats, err
		}
		h = fit
		var sum float64
		for _, e := range kept {
			sum += e.off(h) * e.off(h)
		}
		stats = RefineStats{Points: len(kept), ErrorPx: math.Sqrt(sum / float64(len(kept)))}
	}
	return h, stats, nil
}

// imageNormal is where h puts the edge sample s, the direction across its edge in the image
// (perpendicular to the edge's image, not the image of its normal, which perspective slants) towards
// its outer side, and how many pixels 0.01 board units across the edge are there.
func imageNormal(h Homography, s edgeSample) (q Point, nx, ny, l float64) {
	q = h.Apply(s.at)
	along := h.Apply(Point{s.at.X - 0.01*s.normal.Y, s.at.Y + 0.01*s.normal.X})
	out := h.Apply(Point{s.at.X + 0.01*s.normal.X, s.at.Y + 0.01*s.normal.Y})
	tx, ty := along.X-q.X, along.Y-q.Y
	if math.Hypot(tx, ty) == 0 {
		return q, 0, 0, 0
	}
	nx, ny = ty/math.Hypot(tx, ty), -tx/math.Hypot(tx, ty)
	l = (out.X-q.X)*nx + (out.Y-q.Y)*ny
	if l < 0 {
		nx, ny, l = -nx, -ny, -l
	}
	return q, nx, ny, l
}

// edgeHit is a board edge's point and where in the image its edge was found, with the direction
// across the edge there: only that direction is measured, along the edge it could be anywhere.
type edgeHit struct{ board, image, normal Point }

// off is how far h puts the edge from where it was found, across the edge, in pixels.
func (e edgeHit) off(h Homography) float64 {
	p := h.Apply(e.board)
	return math.Abs((p.X-e.image.X)*e.normal.X + (p.Y-e.image.Y)*e.normal.Y)
}

// fitToEdges is the homography that puts every edge point on the line through where its edge was
// found, across the found direction, by least squares (linear in h: n·(h(p)) = n·q, times h's
// denominator), with both point sets normalised first like FitHomography.
func fitToEdges(es []edgeHit) (Homography, error) {
	src, dst := make([]Point, len(es)), make([]Point, len(es))
	for i, e := range es {
		src[i], dst[i] = e.board, e.image
	}
	ns, ts := normalise(src)
	nd, td := normalise(dst) // a scale and a shift: directions stay as they are
	ls := newLeastSquares(8)
	for i, e := range es {
		x, y, nx, ny := ns[i].X, ns[i].Y, e.normal.X, e.normal.Y
		d := nx*nd[i].X + ny*nd[i].Y
		ls.add(nx*x, nx*y, nx, ny*x, ny*y, ny, -d*x, -d*y, d)
	}
	sol, err := ls.solve()
	if err != nil {
		return Homography{}, err
	}
	tdInv, err := td.Inverse()
	if err != nil {
		return Homography{}, err
	}
	h := mul(tdInv, mul(Homography{sol[0], sol[1], sol[2], sol[3], sol[4], sol[5], sol[6], sol[7], 1}, ts))
	for i := range h {
		h[i] /= h[8]
	}
	return h, nil
}

// wireHalf is half a wire's width in board units (about 1.4 mm across).
const wireHalf = 0.004

// edgeReach is how far past the search window, in pixels, the shades an edge parts are fitted.
const edgeReach = 3.0

// locateEdge is where along profile (samples every half pixel from −window−edgeReach) the board's
// edge lies, within ±window: the centre c of the step from one shade, through a wire wide pixels wide,
// to another, the shades fitted by least squares over the whole profile (every c judged on the same
// samples: judged only near itself, a calm patch beside a soft edge would beat the edge). A wire is brighter or darker than
// both its sides, so the strongest change is at one of its sides, not its centre: fitting the wire
// is what keeps the edge from sitting half a wire off. The step must go the way want says (the
// outer side lighter or darker) by at least 12 levels, which also keeps a narrow ring's other side out (its
// step goes the other way); the fit that explains the profile best wins.
func locateEdge(profile []float64, window, wide, want float64) (float64, bool) {
	at := func(i int) float64 { return -window - edgeReach + 0.5*float64(i) }
	// how much of the 1.5 px the sample at t sees falls inside, on the wire and outside
	cover := func(t, c float64) (in, wire, out float64) {
		lo, hi := t-0.75, t+0.75
		in = math.Max(0, math.Min(hi, c-wide/2)-lo) / 1.5
		out = math.Max(0, hi-math.Max(lo, c+wide/2)) / 1.5
		return in, 1 - in - out, out
	}
	type fit struct{ c, score float64 }
	var fits []fit
	for c := -window; c <= window; c += 0.25 {
		ls := newLeastSquares(3) // the inner, wire and outer shades
		var n float64
		for i, v := range profile {
			if !math.IsNaN(v) {
				in, wire, out := cover(at(i), c)
				ls.add(in, wire, out, v)
				n++
			}
		}
		if n < 6 {
			continue
		}
		for r := range ls {
			ls[r][r] += 1e-3 // a wire too thin to see still solves
		}
		sh, err := ls.solve()
		if err != nil || (sh[2]-sh[0])*math.Copysign(1, want) < 12 {
			continue
		}
		var ssd float64
		for i, v := range profile {
			if !math.IsNaN(v) {
				in, wire, out := cover(at(i), c)
				d := v - (in*sh[0] + wire*sh[1] + out*sh[2])
				ssd += d * d
			}
		}
		fits = append(fits, fit{c, ssd / n})
	}
	if len(fits) == 0 {
		return 0, false
	}
	return slices.MinFunc(fits, func(a, b fit) int { return cmp.Compare(a.score, b.score) }).c, true
}

// RefineStats is how a fitted calibration fits the edges it found.
type RefineStats struct {
	Points  int     `json:"points"`
	ErrorPx float64 `json:"errorPx"` // root mean square distance of the edges found from the fit
}

// region is a part of the board with one colour: a single bed, a treble or double ring segment
// (both by the parity of their number, as colours alternate), the bulls, or outside.
type region struct {
	kind   string // bull, outerbull, single, ring, outside
	parity int
}

func regionAt(p Point) region {
	r := math.Hypot(p.X, p.Y)
	switch {
	case r <= rBull50:
		return region{"bull", 0}
	case r <= rBull25:
		return region{"outerbull", 0}
	case r > rDouble:
		return region{"outside", 0}
	}
	cw := math.Mod(math.Pi/2-math.Atan2(p.Y, p.X)+2*math.Pi+half, 2*math.Pi)
	parity := int(cw/(2*half)) % 2
	if r > rSingle && r <= rTreble || r > rOuter {
		return region{"ring", parity}
	}
	return region{"single", parity}
}

// regionShades is each region's mean gray in img, through h, sampled away from its edges.
func regionShades(img *image.Gray, h Homography) map[region]float64 {
	sums, counts := map[region]float64{}, map[region]float64{}
	for _, r := range []float64{0.02, 0.07, 0.3, 0.45, 0.605, 0.78, 0.976, 1.1} {
		for k := range 80 {
			a := (float64(k) + 0.25) * 2 * math.Pi / 80 // off the radial wires
			p := Point{r * math.Cos(a), r * math.Sin(a)}
			if v, ok := sample(img, h.Apply(p)); ok {
				reg := regionAt(p)
				sums[reg] += v
				counts[reg]++
			}
		}
	}
	out := map[region]float64{}
	for reg, n := range counts {
		out[reg] = sums[reg] / n
	}
	return out
}

type edgeSample struct{ at, normal Point }

// boardEdges is points on the board's edges with the direction across each: the bull's, the
// treble and double rings' circles, and the radial wires between the beds (away from the rings and
// the bull, where four colours meet).
func boardEdges() []edgeSample {
	var out []edgeSample
	for _, r := range []float64{rBull25, rSingle, rTreble, rOuter, rDouble} {
		n := 120
		if r == rBull25 {
			n = 24
		}
		for k := range n {
			a := (float64(k) + 0.5) * 2 * math.Pi / float64(n)
			c, s := math.Cos(a), math.Sin(a)
			out = append(out, edgeSample{Point{r * c, r * s}, Point{c, s}})
		}
	}
	for k := range 20 {
		a := math.Pi/2 - float64(k)*2*half - half // the wire between two segments
		c, s := math.Cos(a), math.Sin(a)
		for r := 0.16; r <= 0.55; r += 0.03 {
			out = append(out, edgeSample{Point{r * c, r * s}, Point{-s, c}})
		}
		for r := 0.66; r <= 0.93; r += 0.03 {
			out = append(out, edgeSample{Point{r * c, r * s}, Point{-s, c}})
		}
	}
	return out
}
