package vision

import (
	"errors"
	"math"
)

// Homography maps one plane onto another: (x, y) → (h0·x + h1·y + h2, h3·x + h4·y + h5) / (h6·x + h7·y + h8).
// A camera's calibration is the homography from the board plane (board units) to its image (pixels).
type Homography [9]float64

var errDegenerate = errors.New("vision: degenerate points (three in a line, or repeated)")

// Apply maps p through h.
func (h Homography) Apply(p Point) Point {
	w := h[6]*p.X + h[7]*p.Y + h[8]
	return Point{(h[0]*p.X + h[1]*p.Y + h[2]) / w, (h[3]*p.X + h[4]*p.Y + h[5]) / w}
}

// Inverse is the homography mapping back.
func (h Homography) Inverse() (Homography, error) {
	a, b, c, d, e, f, g, k, l := h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], h[8]
	inv := Homography{e*l - f*k, c*k - b*l, b*f - c*e, f*g - d*l, a*l - c*g, c*d - a*f, d*k - e*g, b*g - a*k, a*e - b*d}
	det := a*inv[0] + b*inv[3] + c*inv[6]
	if math.Abs(det) < 1e-15 {
		return Homography{}, errDegenerate
	}
	for i := range inv {
		inv[i] /= det
	}
	return inv, nil
}

// FitHomography is the least-squares homography taking each src point to its dst point (four or
// more pairs): the direct linear transform with both point sets normalised first (Hartley), the
// textbook way to keep it well conditioned for pixel coordinates. Solving the 8×8 normal equations
// with h8 = 1 is enough here: h8 is never near 0 for a camera that sees the board's centre.
func FitHomography(src, dst []Point) (Homography, error) {
	if len(src) != len(dst) || len(src) < 4 {
		return Homography{}, errors.New("vision: a homography needs four or more point pairs")
	}
	ns, ts := normalise(src)
	nd, td := normalise(dst)
	var ata [8][9]float64 // AᵀA | Aᵀb
	for i := range ns {
		x, y, u, v := ns[i].X, ns[i].Y, nd[i].X, nd[i].Y
		for _, row := range [2][9]float64{
			{x, y, 1, 0, 0, 0, -u * x, -u * y, u},
			{0, 0, 0, x, y, 1, -v * x, -v * y, v},
		} {
			for r := 0; r < 8; r++ {
				for c := 0; c < 9; c++ {
					ata[r][c] += row[r] * row[c]
				}
			}
		}
	}
	sol, err := solve8(ata)
	if err != nil {
		return Homography{}, err
	}
	hn := Homography{sol[0], sol[1], sol[2], sol[3], sol[4], sol[5], sol[6], sol[7], 1}
	tdInv, err := td.Inverse()
	if err != nil {
		return Homography{}, err
	}
	h := mul(tdInv, mul(hn, ts))
	for i := range h {
		h[i] /= h[8]
	}
	return h, nil
}

// ReprojectionError is the root mean square distance, in dst units, between h(src) and dst.
func ReprojectionError(h Homography, src, dst []Point) float64 {
	var sum float64
	for i := range src {
		p := h.Apply(src[i])
		sum += (p.X-dst[i].X)*(p.X-dst[i].X) + (p.Y-dst[i].Y)*(p.Y-dst[i].Y)
	}
	return math.Sqrt(sum / float64(len(src)))
}

// normalise moves the points' centroid to the origin and scales their mean distance to √2.
func normalise(ps []Point) ([]Point, Homography) {
	var cx, cy, d float64
	for _, p := range ps {
		cx, cy = cx+p.X, cy+p.Y
	}
	n := float64(len(ps))
	cx, cy = cx/n, cy/n
	for _, p := range ps {
		d += math.Hypot(p.X-cx, p.Y-cy)
	}
	s := math.Sqrt2 / math.Max(d/n, 1e-12)
	t := Homography{s, 0, -s * cx, 0, s, -s * cy, 0, 0, 1}
	out := make([]Point, len(ps))
	for i, p := range ps {
		out[i] = t.Apply(p)
	}
	return out, t
}

func mul(a, b Homography) Homography {
	var m Homography
	for r := 0; r < 3; r++ {
		for c := 0; c < 3; c++ {
			for k := 0; k < 3; k++ {
				m[3*r+c] += a[3*r+k] * b[3*k+c]
			}
		}
	}
	return m
}

// solve8 solves the augmented 8×9 system by Gaussian elimination with partial pivoting.
func solve8(m [8][9]float64) ([8]float64, error) {
	for col := 0; col < 8; col++ {
		p := col
		for r := col + 1; r < 8; r++ {
			if math.Abs(m[r][col]) > math.Abs(m[p][col]) {
				p = r
			}
		}
		if math.Abs(m[p][col]) < 1e-12 {
			return [8]float64{}, errDegenerate
		}
		m[col], m[p] = m[p], m[col]
		for r := col + 1; r < 8; r++ {
			f := m[r][col] / m[col][col]
			for c := col; c < 9; c++ {
				m[r][c] -= f * m[col][c]
			}
		}
	}
	var x [8]float64
	for r := 7; r >= 0; r-- {
		s := m[r][8]
		for c := r + 1; c < 8; c++ {
			s -= m[r][c] * x[c]
		}
		x[r] = s / m[r][r]
	}
	return x, nil
}
