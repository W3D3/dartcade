package vision

import (
	"errors"
	"fmt"
	"image"
	"math"
	"slices"
)

// AutoCalibrate finds the board in img (a camera's view of the empty board) given one click
// anywhere on the 20's bed, and returns the camera's calibration (board → image):
//
//  1. The bull: every radial wire and bed edge points at it, so each strong edge votes along its
//     line and the bull is where the votes pile up.
//  2. The board's view: the rings look alike at any rotation, so the size, squash, tilt and
//     perspective (the near side larger) that put the most ring edges under the rings are
//     searched around the bull, then polished.
//  3. The rotation: the click on the 20.
//  4. Perspective and precision: hundreds of the board's edges are fitted (Refine), each only to an
//     edge of the brightness change its two sides should have (a dark bed against a lighter ring,
//     say), so a ring a few pixels wide can't be fitted on its other side.
func AutoCalibrate(img *image.Gray, twenty Point) (Homography, RefineStats, error) {
	small := halve(img)
	bull, err := findBull(small)
	if err != nil {
		return Homography{}, RefineStats{}, err
	}
	view, err := fitRings(small, bull)
	if err != nil {
		return Homography{}, RefineStats{}, err
	}
	// The rotation that puts the 20 (the board's +y) towards the click, to a quarter degree
	want := math.Atan2(twenty.Y/2-bull.Y, twenty.X/2-bull.X)
	rho, bestDiff := 0.0, math.Inf(1)
	for r := 0.0; r < 2*math.Pi; r += math.Pi / 720 {
		q := view.Apply(Point{-0.78 * math.Sin(r), 0.78 * math.Cos(r)})
		d := math.Abs(math.Remainder(math.Atan2(q.Y-bull.Y, q.X-bull.X)-want, 2*math.Pi))
		if d < bestDiff {
			rho, bestDiff = r, d
		}
	}
	cs, sn := math.Cos(rho), math.Sin(rho)
	h0 := mul(Homography{2, 0, 0, 0, 2, 0, 0, 0, 1}, mul(view, Homography{cs, -sn, 0, sn, cs, 0, 0, 0, 1}))
	return Refine(img, h0)
}

// affine2 is a 2×2 matrix [a b; c d] taking board units to image pixels around the bull, with
// the board's y up and the image's down.
type affine2 struct{ a, b, c, d float64 }

func (m affine2) apply(p Point) Point { return Point{m.a*p.X + m.b*p.Y, m.c*p.X + m.d*p.Y} }

func (m affine2) mul(o affine2) affine2 {
	return affine2{m.a*o.a + m.b*o.c, m.a*o.b + m.b*o.d, m.c*o.a + m.d*o.c, m.c*o.b + m.d*o.d}
}

func (m affine2) inverse() (affine2, error) {
	det := m.a*m.d - m.b*m.c
	if math.Abs(det) < 1e-12 {
		return affine2{}, errDegenerate
	}
	return affine2{m.d / det, -m.b / det, -m.c / det, m.a / det}, nil
}

// ellipse is the board seen as squashed by a along the tilt theta, radius 1 at s pixels.
func ellipse(s, a, theta float64) affine2 {
	c, sn := math.Cos(theta), math.Sin(theta)
	rot, back := affine2{c, -sn, sn, c}, affine2{c, sn, -sn, c}
	return rot.mul(affine2{s, 0, 0, s * a}).mul(back).mul(affine2{1, 0, 0, -1})
}

// halve is img at half the size, each pixel the mean of four.
func halve(img *image.Gray) *image.Gray {
	w, h := img.Rect.Dx()/2, img.Rect.Dy()/2
	out := image.NewGray(image.Rect(0, 0, w, h))
	for y := range h {
		for x := range w {
			i := 2*y*img.Stride + 2*x
			sum := int(img.Pix[i]) + int(img.Pix[i+1]) + int(img.Pix[i+img.Stride]) + int(img.Pix[i+img.Stride+1])
			out.Pix[y*out.Stride+x] = uint8(sum / 4)
		}
	}
	return out
}

// findBull is where the lines along the image's strongest edges meet most.
func findBull(img *image.Gray) (Point, error) {
	w, h := img.Rect.Dx(), img.Rect.Dy()
	at := func(x, y int) float64 { return float64(img.Pix[y*img.Stride+x]) }
	type edge struct{ x, y, dx, dy, m float64 }
	var edges []edge
	for y := 1; y < h-1; y++ {
		for x := 1; x < w-1; x++ {
			gx := at(x+1, y-1) + 2*at(x+1, y) + at(x+1, y+1) - at(x-1, y-1) - 2*at(x-1, y) - at(x-1, y+1)
			gy := at(x-1, y+1) + 2*at(x, y+1) + at(x+1, y+1) - at(x-1, y-1) - 2*at(x, y-1) - at(x+1, y-1)
			if m := math.Hypot(gx, gy); m > 0 {
				edges = append(edges, edge{float64(x), float64(y), -gy / m, gx / m, m})
			}
		}
	}
	if len(edges) < 100 {
		return Point{}, errors.New("vision: no board in the image")
	}
	slices.SortFunc(edges, func(a, b edge) int { return int(math.Copysign(1, b.m-a.m)) })
	edges = edges[:len(edges)/25] // the strongest 4 %
	votes := make([]float64, w*h)
	reach := 0.6 * float64(min(w, h))
	for _, e := range edges {
		for t := -reach; t <= reach; t++ {
			x, y := int(e.x+t*e.dx), int(e.y+t*e.dy)
			if x >= 0 && x < w && y >= 0 && y < h {
				votes[y*w+x]++
			}
		}
	}
	// The densest 9×9 spot, then its centre of votes
	best, bx, by := -1.0, 0, 0
	for y := 4; y < h-4; y++ {
		for x := 4; x < w-4; x++ {
			var sum float64
			for yy := y - 4; yy <= y+4; yy++ {
				for xx := x - 4; xx <= x+4; xx++ {
					sum += votes[yy*w+xx]
				}
			}
			if sum > best {
				best, bx, by = sum, x, y
			}
		}
	}
	var sx, sy, n float64
	for yy := by - 4; yy <= by+4; yy++ {
		for xx := bx - 4; xx <= bx+4; xx++ {
			v := votes[yy*w+xx]
			sx, sy, n = sx+v*(float64(xx)+0.5), sy+v*(float64(yy)+0.5), n+v
		}
	}
	return Point{sx / n, sy / n}, nil
}

// fitRings is the board's view around the bull, without its rotation (the 20 is wherever).
// Along any ray from the bull the brightness changes only at the rings (a bed keeps its colour along
// the ray), so each ray is matched to the treble and double rings' radii, stretched by perspective
// along it; the double ring's outer edge found on every ray gives the board's outer circle as the
// camera sees it (an ellipse), which with the bull fixes the view.
func fitRings(img *image.Gray, bull Point) (Homography, error) {
	h := float64(img.Rect.Dy())
	var outer []Point
	for k := range 180 {
		a := float64(k) * 2 * math.Pi / 180
		dx, dy := math.Cos(a), math.Sin(a)
		// The brightness change along the ray, a pixel apart
		maxT := int(0.7 * h)
		change := make([]float64, maxT)
		for t := 2; t < maxT-1; t++ {
			p, okP := sample(img, Point{bull.X + float64(t+1)*dx, bull.Y + float64(t+1)*dy})
			q, okQ := sample(img, Point{bull.X + float64(t-1)*dx, bull.Y + float64(t-1)*dy})
			if okP && okQ {
				change[t] = math.Abs(p - q)
			}
		}
		at := func(t float64) float64 {
			i := int(t)
			if i < 1 || i+1 >= len(change) {
				return 0
			}
			return math.Max(change[i], change[i+1]) // a ring's edge to the pixel
		}
		// t(r) = alpha·r / (1 + beta·r): a line through the bull, seen in perspective
		best, bestOuter := 0.0, 0.0
		for alpha := 0.08 * h; alpha <= 0.8*h; alpha += 0.5 {
			for beta := -0.6; beta <= 0.6001; beta += 0.02 {
				t := func(r float64) float64 { return alpha * r / (1 + beta*r) }
				v := at(t(rSingle)) + at(t(rTreble)) + at(t(rOuter)) + at(t(rDouble))
				if v > best {
					best, bestOuter = v, t(rDouble)
				}
			}
		}
		if best > 60 && bestOuter > 0 {
			outer = append(outer, Point{bull.X + bestOuter*dx, bull.Y + bestOuter*dy})
		}
	}
	conic, err := fitEllipseRANSAC(outer, bull)
	if err != nil {
		return Homography{}, err
	}
	return viewFromCircle(conic, bull)
}

// conic is ax² + bxy + cy² + dx + ey + f = 0.
type conic [6]float64

func (q conic) at(p Point) float64 {
	return q[0]*p.X*p.X + q[1]*p.X*p.Y + q[2]*p.Y*p.Y + q[3]*p.X + q[4]*p.Y + q[5]
}

// distance is roughly how far p is from the conic, in pixels: its value over its gradient's size.
func (q conic) distance(p Point) float64 {
	gx, gy := 2*q[0]*p.X+q[1]*p.Y+q[3], q[1]*p.X+2*q[2]*p.Y+q[4]
	return math.Abs(q.at(p)) / math.Max(math.Hypot(gx, gy), 1e-9)
}

// fitEllipse is the least squares conic through ps with a + c = 1 (in coordinates around origin,
// for conditioning; the result is in the original ones).
func fitConic(ps []Point, origin Point) (conic, error) {
	var ata [5][6]float64
	for _, p := range ps {
		x, y := p.X-origin.X, p.Y-origin.Y
		row := [6]float64{x*x - y*y, x * y, x, y, 1, -y * y}
		for r := range 5 {
			for c := range 6 {
				ata[r][c] += row[r] * row[c]
			}
		}
	}
	v, err := solveN(ata)
	if err != nil {
		return conic{}, err
	}
	a, b, c, d, e, f := v[0], v[1], 1-v[0], v[2], v[3], v[4]
	// Back to the original coordinates: x → x − ox, y → y − oy
	ox, oy := origin.X, origin.Y
	return conic{
		a, b, c,
		d - 2*a*ox - b*oy,
		e - 2*c*oy - b*ox,
		f + a*ox*ox + b*ox*oy + c*oy*oy - d*ox - e*oy,
	}, nil
}

// fitEllipseRANSAC is the ellipse most of ps lie on, within 2 px, refitted to those.
func fitEllipseRANSAC(ps []Point, centre Point) (conic, error) {
	if len(ps) < 20 {
		return conic{}, fmt.Errorf("vision: the board's outer ring found on only %d rays", len(ps))
	}
	var best []Point
	for i := 0; i < 400; i++ {
		var pick []Point
		for j := range 5 {
			pick = append(pick, ps[(i*7919+j*104729+i*i*31)%len(ps)])
		}
		q, err := fitConic(pick, centre)
		if err != nil || q.at(centre)*q[0] >= 0 { // not an ellipse around the bull
			continue
		}
		var in []Point
		for _, p := range ps {
			if q.distance(p) < 2 {
				in = append(in, p)
			}
		}
		if len(in) > len(best) {
			best = in
		}
	}
	if len(best) < len(ps)/3 {
		return conic{}, errors.New("vision: the board's outer ring is no ellipse")
	}
	return fitConic(best, centre)
}

// viewFromCircle is the board's view (board units → pixels, up to a rotation) in which the unit
// circle is q and the board's centre is c. With H's columns h1, h2, c: H maps the unit circle onto q
// when h1 and h2 lie on c's polar line (the image of the line at infinity) and are conjugate with
// equal norms under q, which fixes them up to a rotation.
func viewFromCircle(q conic, c Point) (Homography, error) {
	m := [3][3]float64{{q[0], q[1] / 2, q[3] / 2}, {q[1] / 2, q[2], q[4] / 2}, {q[3] / 2, q[4] / 2, q[5]}}
	cv := [3]float64{c.X, c.Y, 1}
	form := func(a, b [3]float64) float64 {
		var s float64
		for i := range 3 {
			for j := range 3 {
				s += a[i] * m[i][j] * b[j]
			}
		}
		return s
	}
	var l [3]float64 // the polar of c
	for i := range 3 {
		for j := range 3 {
			l[i] += m[i][j] * cv[j]
		}
	}
	u := cross(l, [3]float64{0, 0, 1})
	v := cross(l, u)
	kappa := -form(cv, cv)
	// q restricted to the polar line, over kappa: must be positive definite
	a, b, d := form(u, u)/kappa, form(u, v)/kappa, form(v, v)/kappa
	if a <= 0 || a*d-b*b <= 0 {
		return Homography{}, errors.New("vision: the board's outer ring and the bull don't fit together")
	}
	// The inverse square root of [a b; b d]
	tr, det := a+d, a*d-b*b
	sq := math.Sqrt(det)
	t := math.Sqrt(tr + 2*sq)
	ra, rb, rd := (a+sq)/t, b/t, (d+sq)/t // the square root
	idet := ra*rd - rb*rb
	ia, ib, id := rd/idet, -rb/idet, ra/idet
	var h1, h2 [3]float64
	for i := range 3 {
		h1[i] = u[i]*ia + v[i]*ib
		h2[i] = u[i]*ib + v[i]*id
	}
	h := Homography{h1[0], h2[0], cv[0], h1[1], h2[1], cv[1], h1[2], h2[2], cv[2]}
	// Not mirrored: the board's +x then +y turn the other way round in the image (its y is down)
	p1, p2 := h.Apply(Point{1, 0}), h.Apply(Point{0, 1})
	if (p1.X-c.X)*(p2.Y-c.Y)-(p1.Y-c.Y)*(p2.X-c.X) > 0 {
		h = Homography{h1[0], -h2[0], cv[0], h1[1], -h2[1], cv[1], h1[2], -h2[2], cv[2]}
	}
	for i := range h {
		h[i] /= h[8]
	}
	return h, nil
}

func cross(a, b [3]float64) [3]float64 {
	return [3]float64{a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]}
}

// solveN solves the augmented n×(n+1) system by Gaussian elimination with partial pivoting.
func solveN(m [5][6]float64) ([5]float64, error) {
	const n = 5
	for col := range n {
		p := col
		for r := col + 1; r < n; r++ {
			if math.Abs(m[r][col]) > math.Abs(m[p][col]) {
				p = r
			}
		}
		if math.Abs(m[p][col]) < 1e-12 {
			return [5]float64{}, errDegenerate
		}
		m[col], m[p] = m[p], m[col]
		for r := col + 1; r < n; r++ {
			f := m[r][col] / m[col][col]
			for c := col; c <= n; c++ {
				m[r][c] -= f * m[col][c]
			}
		}
	}
	var x [5]float64
	for r := n - 1; r >= 0; r-- {
		s := m[r][n]
		for c := r + 1; c < n; c++ {
			s -= m[r][c] * x[c]
		}
		x[r] = s / m[r][r]
	}
	return x, nil
}

// Refine fits h (a camera's calibration, already within a few pixels) to the board's own edges in
// img, the empty board: each edge point is projected, the nearest brightness change across it
// with the direction its two sides should have (measured from the board's regions through h) is
// taken as where it really is, and h is refitted to those hundreds of points, dropping outliers.
func Refine(img *image.Gray, h Homography) (Homography, RefineStats, error) {
	shade := regionShades(img, h)
	var stats RefineStats
	for iter := range 10 {
		window := 4.0
		if iter < 4 {
			window = 8 // the first fits start from an ellipse without perspective
		}
		var src, dst []Point
		for _, s := range boardEdges() {
			inner := shade[regionAt(Point{s.at.X - 0.012*s.normal.X, s.at.Y - 0.012*s.normal.Y})]
			outer := shade[regionAt(Point{s.at.X + 0.012*s.normal.X, s.at.Y + 0.012*s.normal.Y})]
			want := outer - inner
			if math.Abs(want) < 15 { // the two sides look alike: no edge to see
				continue
			}
			q := h.Apply(s.at)
			q2 := h.Apply(Point{s.at.X + 0.01*s.normal.X, s.at.Y + 0.01*s.normal.Y})
			nx, ny := q2.X-q.X, q2.Y-q.Y
			l := math.Hypot(nx, ny)
			if l == 0 {
				continue
			}
			nx, ny = nx/l, ny/l
			var change []float64 // along the normal, outer side minus inner side, every half pixel
			for t := -window; t <= window; t += 0.5 {
				a, okA := sample(img, Point{q.X + (t+1)*nx, q.Y + (t+1)*ny})
				b, okB := sample(img, Point{q.X + (t-1)*nx, q.Y + (t-1)*ny})
				if !okA || !okB {
					a, b = 0, 0
				}
				change = append(change, (a-b)*math.Copysign(1, want))
			}
			bestT, found := 0.0, false
			for i := 1; i < len(change)-1; i++ {
				t := -window + 0.5*float64(i)
				peak := change[i] >= 12 && change[i] >= change[i-1] && change[i] >= change[i+1]
				if peak && (!found || math.Abs(t) < math.Abs(bestT)) {
					bestT, found = t, true
				}
			}
			if found {
				src, dst = append(src, s.at), append(dst, Point{q.X + bestT*nx, q.Y + bestT*ny})
			}
		}
		if len(src) < 60 {
			return h, stats, fmt.Errorf("vision: only %d of the board's edges found", len(src))
		}
		fit, err := FitHomography(src, dst)
		if err != nil {
			return h, stats, err
		}
		res := make([]float64, len(src))
		for i := range src {
			p := fit.Apply(src[i])
			res[i] = math.Hypot(p.X-dst[i].X, p.Y-dst[i].Y)
		}
		cut := 2.5 * math.Max(median(res), 0.3)
		var keptSrc, keptDst []Point
		for i := range src {
			if res[i] <= cut {
				keptSrc, keptDst = append(keptSrc, src[i]), append(keptDst, dst[i])
			}
		}
		if fit, err = FitHomography(keptSrc, keptDst); err != nil {
			return h, stats, err
		}
		h = fit
		stats = RefineStats{Points: len(keptSrc), ErrorPx: ReprojectionError(h, keptSrc, keptDst)}
	}
	return h, stats, nil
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
