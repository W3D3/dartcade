package vision

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"io"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"time"

	"dartcade/bridge/internal/differ"
)

// Station is the prototype on a board: the cameras, the tracker and a local web page to calibrate
// the cameras and watch what it scores (`bridge vision`). Nothing leaves the machine: the page is
// served on the address given, and recordings stay in RecordDir.
type Station struct {
	Cams      []*Camera
	Locks     []string // per camera, what LockSettings said
	CalPath   string
	RecordDir string // empty: record nothing
	threshold uint8
	Out       chan<- []differ.Event // optional: where the events go

	mu      sync.Mutex
	cal     Calibration
	tracker *Tracker
	darts   []*DartLog
	log     []string
	lastErr string
}

// DartLog is a scored dart as the page shows it.
type DartLog struct {
	ID        int        `json:"id"`
	Index     int        `json:"index"` // in its visit
	Segment   string     `json:"segment"`
	Tip       Point      `json:"tip"`
	Sightings []Sighting `json:"sightings"`
	At        time.Time  `json:"at"`
	// Label is where a person says the tip really is, ErrorMM how far the dart was from it.
	Label   *Point   `json:"label,omitempty"`
	ErrorMM *float64 `json:"errorMm,omitempty"`
	dir     string
}

// NewStation loads the calibration at calPath; threshold is the detector's (0: its default).
func NewStation(cams []*Camera, calPath string, threshold uint8) (*Station, error) {
	cal, err := LoadCalibration(calPath)
	if err != nil {
		return nil, err
	}
	s := &Station{Cams: cams, CalPath: calPath, cal: cal, Locks: make([]string, len(cams)), threshold: threshold}
	s.rebuild()
	return s, nil
}

// Run takes a shot every interval and scores it until ctx ends or a camera stops.
func (s *Station) Run(ctx context.Context, interval time.Duration) error {
	live := NewLive(ctx, s.Cams, interval)
	for {
		shot, err := live.Next()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			s.mu.Lock()
			s.lastErr = err.Error()
			s.mu.Unlock()
			return err
		}
		s.mu.Lock()
		var evs []differ.Event
		if s.tracker != nil {
			evs = s.tracker.Step(shot)
		}
		for _, e := range evs {
			s.note(e.Kind)
		}
		s.mu.Unlock()
		if s.Out != nil && len(evs) > 0 {
			s.Out <- evs
		}
	}
}

// rebuild makes the tracker from the calibration, if every camera has one for its size. Under mu.
func (s *Station) rebuild() {
	s.tracker = nil
	hs := make([]Homography, len(s.Cams))
	for i, c := range s.Cams {
		cc, ok := s.cal.For(c)
		if !ok {
			return
		}
		hs[i] = cc.Board
	}
	det, err := NewDetector(hs)
	if err != nil {
		s.lastErr = err.Error()
		return
	}
	if s.threshold > 0 {
		det.Threshold = s.threshold
	}
	s.tracker = NewTracker(det)
	s.tracker.OnDart = s.onDart
}

func (s *Station) onDart(index int, before, after []*image.Gray, tip Point, seen []Sighting) {
	d := &DartLog{ID: len(s.darts) + 1, Index: index, Segment: SegmentAt(tip).Name, Tip: tip, Sightings: seen, At: time.Now()}
	s.darts = append(s.darts, d)
	if s.RecordDir != "" {
		d.dir = filepath.Join(s.RecordDir, fmt.Sprintf("%s-%03d", d.At.Format("20060102-150405"), d.ID))
		go s.record(d, before, after)
	}
}

func (s *Station) note(line string) {
	s.log = append(s.log, time.Now().Format("15:04:05.000")+" "+line)
	if len(s.log) > 50 {
		s.log = s.log[len(s.log)-50:]
	}
}

// record writes a dart's frames and result (frames are never written to again, so no copy).
func (s *Station) record(d *DartLog, before, after []*image.Gray) {
	if err := os.MkdirAll(d.dir, 0o755); err != nil {
		s.fail(err)
		return
	}
	for phase, views := range map[string][]*image.Gray{"before": before, "after": after} {
		for i, v := range views {
			if err := writePNGFile(filepath.Join(d.dir, fmt.Sprintf("%s-%d.png", phase, i)), v); err != nil {
				s.fail(err)
			}
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.writeDart(d)
}

// writeDart saves the dart's result next to its frames. Under mu.
func (s *Station) writeDart(d *DartLog) {
	if d.dir == "" {
		return
	}
	raw, _ := json.MarshalIndent(d, "", "  ")
	if err := os.WriteFile(filepath.Join(d.dir, "dart.json"), raw, 0o644); err != nil {
		s.lastErr = err.Error()
	}
}

func (s *Station) fail(err error) {
	s.mu.Lock()
	s.lastErr = err.Error()
	s.mu.Unlock()
}

func writePNGFile(path string, img image.Image) error {
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	if err := png.Encode(f, img); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

//go:embed station.html
var stationPage []byte

// Handler is the page and its API.
func (s *Station) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(stationPage)
	})
	mux.HandleFunc("GET /cam/{i}", func(w http.ResponseWriter, r *http.Request) {
		cam, ok := s.camera(r.PathValue("i"))
		if !ok {
			http.NotFound(w, r)
			return
		}
		img, _ := cam.Latest()
		if img == nil {
			http.Error(w, "no frame yet", http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "image/jpeg")
		w.Header().Set("Cache-Control", "no-store")
		jpeg.Encode(w, img, &jpeg.Options{Quality: 80})
	})
	mux.HandleFunc("GET /api/state", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, s.state())
	})
	mux.HandleFunc("POST /api/calibrate", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Cam    int     `json:"cam"`
			Clicks []Point `json:"clicks"`
		}
		if !readJSON(w, r, &body) {
			return
		}
		if body.Cam < 0 || body.Cam >= len(s.Cams) {
			http.Error(w, "no such camera", http.StatusBadRequest)
			return
		}
		cam := s.Cams[body.Cam]
		cc, err := Calibrate(cam.Device.Input, body.Clicks)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		cal := s.cal.With(cc, cam.Size)
		if err := cal.Save(s.CalPath); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		s.cal = cal
		s.rebuild()
		s.note(fmt.Sprintf("camera %d calibrated: %.1f px, %.1f mm", body.Cam, cc.ErrorPx, cc.ErrorMM))
		writeJSON(w, cc)
	})
	mux.HandleFunc("POST /api/reset", func(w http.ResponseWriter, _ *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.tracker != nil {
			s.tracker.Reset()
		}
		s.note("reset: waiting for the empty board")
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /api/label", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Dart  int   `json:"dart"`
			Cam   int   `json:"cam"`
			Pixel Point `json:"pixel"`
		}
		if !readJSON(w, r, &body) {
			return
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		if body.Dart < 1 || body.Dart > len(s.darts) || body.Cam < 0 || body.Cam >= len(s.Cams) {
			http.Error(w, "no such dart or camera", http.StatusBadRequest)
			return
		}
		cc, ok := s.cal.For(s.Cams[body.Cam])
		inv, err := cc.Board.Inverse()
		if !ok || err != nil {
			http.Error(w, "camera not calibrated", http.StatusBadRequest)
			return
		}
		d := s.darts[body.Dart-1]
		p := inv.Apply(body.Pixel)
		mm := math.Hypot(p.X-d.Tip.X, p.Y-d.Tip.Y) * MMPerUnit
		d.Label, d.ErrorMM = &p, &mm
		s.writeDart(d)
		s.note(fmt.Sprintf("dart %d labelled %s: %.1f mm off", d.ID, SegmentAt(p).Name, mm))
		writeJSON(w, d)
	})
	return mux
}

func (s *Station) camera(i string) (*Camera, bool) {
	n, err := strconv.Atoi(i)
	if err != nil || n < 0 || n >= len(s.Cams) {
		return nil, false
	}
	return s.Cams[n], true
}

type camState struct {
	Name       string      `json:"name"`
	Width      int         `json:"width"`
	Height     int         `json:"height"`
	Lock       string      `json:"lock"`
	Frame      bool        `json:"frame"`
	Calibrated bool        `json:"calibrated"`
	Homography *Homography `json:"homography,omitempty"`
	ErrorPx    float64     `json:"errorPx"`
	ErrorMM    float64     `json:"errorMm"`
}

func (s *Station) state() any {
	s.mu.Lock()
	defer s.mu.Unlock()
	cams := make([]camState, len(s.Cams))
	for i, c := range s.Cams {
		img, _ := c.Latest()
		cams[i] = camState{Name: c.Device.Name, Width: c.Size.Width, Height: c.Size.Height, Lock: s.Locks[i], Frame: img != nil}
		if cc, ok := s.cal.For(c); ok {
			cams[i].Calibrated, cams[i].Homography, cams[i].ErrorPx, cams[i].ErrorMM = true, &cc.Board, cc.ErrorPx, cc.ErrorMM
		}
	}
	phase := "not calibrated: calibrate every camera"
	if s.tracker != nil {
		phase = s.tracker.Phase()
	}
	return map[string]any{
		"cams": cams, "phase": phase, "darts": s.darts, "log": s.log, "error": s.lastErr,
		"targets": CalibrationPoints(),
	}
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}

func readJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(v); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return false
	}
	return true
}
