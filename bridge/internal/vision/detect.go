package vision

import (
	"image"
	"math"
	"slices"
)

// Detector finds a new dart's tip by comparing each camera's frame before and after it landed.
// Classical, no learned model: the pixels that changed, their largest connected blob, its main
// axis, and the end where the blob is narrower (the barrel, not the flight) is the tip.
type Detector struct {
	toBoard   []Homography // image → board, per camera
	region    [][]bool     // per camera, the pixels on or near the board; built from the first frame
	Threshold uint8        // a pixel changed when it differs by more than this
	MinArea   int          // smaller blobs are noise
}

// regionR is how far round the board pixels count, in board units: past the number ring, so a
// dart's flight standing out of the board near the double is still part of its blob, but not a
// person walking past the side of the frame.
const regionR = 1.4

// Sighting is one camera's estimate of the tip.
type Sighting struct {
	Cam   int
	Tip   Point // board units
	Pixel Point // the tip in the camera's image
	Area  int   // pixels in the blob
}

// NewDetector takes each camera's calibration (board → image).
func NewDetector(cams []Homography) (*Detector, error) {
	d := &Detector{Threshold: 25, MinArea: 40}
	for _, h := range cams {
		inv, err := h.Inverse()
		if err != nil {
			return nil, err
		}
		d.toBoard = append(d.toBoard, inv)
	}
	return d, nil
}

// Changed is the share of the board's pixels that differ between a and b, over every camera.
func (d *Detector) Changed(a, b []*image.Gray) float64 {
	var n, total int
	for i := range a {
		region := d.regionOf(i, a[i])
		for j, v := range a[i].Pix {
			if region[j] {
				total++
				if absDiff(v, b[i].Pix[j]) > d.Threshold {
					n++
				}
			}
		}
	}
	if total == 0 {
		return 0
	}
	return float64(n) / float64(total)
}

func (d *Detector) regionOf(cam int, img *image.Gray) []bool {
	if d.region == nil {
		d.region = make([][]bool, len(d.toBoard))
	}
	w, h := img.Rect.Dx(), img.Rect.Dy()
	if len(d.region[cam]) != w*h {
		r := make([]bool, w*h)
		for i := range r {
			p := d.toBoard[cam].Apply(Point{float64(i%w) + 0.5, float64(i/w) + 0.5})
			r[i] = math.Hypot(p.X, p.Y) <= regionR
		}
		d.region[cam] = r
	}
	return d.region[cam]
}

// Locate is where the dart that appeared between before and after landed: the median of the
// cameras that saw it (two or more must, so one camera's mistake can't score a dart alone, unless
// the rig has just one).
func (d *Detector) Locate(before, after []*image.Gray) (Point, []Sighting, bool) {
	var seen []Sighting
	for cam := range before {
		blob := largestBlob(before[cam], after[cam], d.regionOf(cam, before[cam]), d.Threshold)
		if len(blob) < d.MinArea {
			continue
		}
		px := tipOf(blob)
		tip := d.toBoard[cam].Apply(px)
		if math.Hypot(tip.X, tip.Y) > 1.3 { // off the board: a hand or a shadow, not a tip
			continue
		}
		seen = append(seen, Sighting{Cam: cam, Tip: tip, Pixel: px, Area: len(blob)})
	}
	if len(seen) < min(2, len(d.toBoard)) { // a single-camera rig has only the one opinion
		return Point{}, seen, false
	}
	xs, ys := make([]float64, len(seen)), make([]float64, len(seen))
	for i, s := range seen {
		xs[i], ys[i] = s.Tip.X, s.Tip.Y
	}
	return Point{median(xs), median(ys)}, seen, true
}

// largestBlob is the changed pixels (as x, y) inside region of the largest region that changed. Changed pixels
// up to joinPx apart count as one region: where a part of the dart has the gray of the bed behind
// it, it leaves a gap that would otherwise split the dart in two.
func largestBlob(a, b *image.Gray, region []bool, threshold uint8) []image.Point {
	const joinPx = 2
	w, h := a.Rect.Dx(), a.Rect.Dy()
	changed := make([]bool, w*h)
	for i, v := range a.Pix {
		changed[i] = region[i] && absDiff(v, b.Pix[i]) > threshold
	}
	label := make([]int32, w*h) // 0: outside every region or not visited; -1: inside, not yet visited
	for i, c := range changed {
		if !c {
			continue
		}
		x, y := i%w, i/w
		for yy := max(0, y-joinPx); yy <= min(h-1, y+joinPx); yy++ {
			for xx := max(0, x-joinPx); xx <= min(w-1, x+joinPx); xx++ {
				label[yy*w+xx] = -1
			}
		}
	}
	var best, cur []image.Point
	var stack []int
	next := int32(0)
	for start, l := range label {
		if l != -1 {
			continue
		}
		next++
		cur = cur[:0]
		stack = append(stack[:0], start)
		label[start] = next
		for len(stack) > 0 {
			i := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			x, y := i%w, i/w
			if changed[i] {
				cur = append(cur, image.Pt(x, y))
			}
			for _, n := range [4][2]int{{x - 1, y}, {x + 1, y}, {x, y - 1}, {x, y + 1}} {
				if n[0] >= 0 && n[0] < w && n[1] >= 0 && n[1] < h && label[n[1]*w+n[0]] == -1 {
					label[n[1]*w+n[0]] = next
					stack = append(stack, n[1]*w+n[0])
				}
			}
		}
		if len(cur) > len(best) {
			best = slices.Clone(cur)
		}
	}
	return best
}

// tipOf is the end of the blob's main axis where it is narrower, in pixel coordinates.
func tipOf(blob []image.Point) Point {
	var mx, my float64
	for _, p := range blob {
		mx, my = mx+float64(p.X), my+float64(p.Y)
	}
	n := float64(len(blob))
	mx, my = mx/n, my/n
	var sxx, syy, sxy float64
	for _, p := range blob {
		dx, dy := float64(p.X)-mx, float64(p.Y)-my
		sxx, syy, sxy = sxx+dx*dx, syy+dy*dy, sxy+dx*dy
	}
	a := 0.5 * math.Atan2(2*sxy, sxx-syy)
	ux, uy := math.Cos(a), math.Sin(a)
	along, across := make([]float64, len(blob)), make([]float64, len(blob))
	lo, hi := math.Inf(1), math.Inf(-1)
	for i, p := range blob {
		dx, dy := float64(p.X)-mx, float64(p.Y)-my
		along[i], across[i] = dx*ux+dy*uy, -dx*uy+dy*ux
		lo, hi = math.Min(lo, along[i]), math.Max(hi, along[i])
	}
	// The width of each end's last fifth: the narrower end is the tip
	end := 0.2 * (hi - lo)
	var loEnd, hiEnd []float64
	for i, t := range along {
		if t <= lo+end {
			loEnd = append(loEnd, across[i])
		}
		if t >= hi-end {
			hiEnd = append(hiEnd, across[i])
		}
	}
	tipAt := lo
	if stddev(hiEnd) < stddev(loEnd) {
		tipAt = hi
	}
	// The pixels within a pixel of that end, at their centres
	var tx, ty, k float64
	for i, p := range blob {
		if math.Abs(along[i]-tipAt) <= 1 {
			tx, ty, k = tx+float64(p.X)+0.5, ty+float64(p.Y)+0.5, k+1
		}
	}
	return Point{tx / k, ty / k}
}

func absDiff(a, b uint8) uint8 {
	if a > b {
		return a - b
	}
	return b - a
}

func median(v []float64) float64 {
	s := slices.Sorted(slices.Values(v))
	if len(s)%2 == 1 {
		return s[len(s)/2]
	}
	return (s[len(s)/2-1] + s[len(s)/2]) / 2
}

func stddev(v []float64) float64 {
	if len(v) == 0 {
		return 0
	}
	var m, s float64
	for _, x := range v {
		m += x
	}
	m /= float64(len(v))
	for _, x := range v {
		s += (x - m) * (x - m)
	}
	return math.Sqrt(s / float64(len(v)))
}
