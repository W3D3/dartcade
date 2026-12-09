package vision

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
)

// MMPerUnit is a board unit in millimetres: the outer double wire of a regulation board is 170 mm
// from the centre.
const MMPerUnit = 170.0

// CameraCalibration is one camera's: the pixels clicked for CalibrationPoints and the homography
// fitted to them.
type CameraCalibration struct {
	Device  string     `json:"device"` // Device.Input, so a camera moved to another port is noticed
	Clicks  []Point    `json:"clicks"`
	Board   Homography `json:"homography"` // board → image
	ErrorPx float64    `json:"errorPx"`
	ErrorMM float64    `json:"errorMm"`
}

// Calibration is every camera's, in the bridge's state dir as vision.json, for frames of
// Width×Height pixels (the frame rate doesn't matter: a homography maps pixels).
type Calibration struct {
	Width   int                 `json:"width"`
	Height  int                 `json:"height"`
	Cameras []CameraCalibration `json:"cameras"`
}

func (c Calibration) fits(s Size) bool { return c.Width == s.Width && c.Height == s.Height }

// Calibrate fits a camera's homography to its clicks on CalibrationPoints.
func Calibrate(device string, clicks []Point) (CameraCalibration, error) {
	targets := CalibrationPoints()
	if len(clicks) != len(targets) {
		return CameraCalibration{}, fmt.Errorf("vision: %d clicks, want %d", len(clicks), len(targets))
	}
	h, err := FitHomography(targets, clicks)
	if err != nil {
		return CameraCalibration{}, err
	}
	inv, err := h.Inverse()
	if err != nil {
		return CameraCalibration{}, err
	}
	var mm float64
	for i, c := range clicks {
		p := inv.Apply(c)
		mm += (p.X-targets[i].X)*(p.X-targets[i].X) + (p.Y-targets[i].Y)*(p.Y-targets[i].Y)
	}
	return CameraCalibration{
		Device: device, Clicks: clicks, Board: h,
		ErrorPx: ReprojectionError(h, targets, clicks),
		ErrorMM: math.Sqrt(mm/float64(len(clicks))) * MMPerUnit,
	}, nil
}

// LoadCalibration reads path; a missing file is an empty calibration.
func LoadCalibration(path string) (Calibration, error) {
	var c Calibration
	raw, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return c, nil
	}
	if err != nil {
		return c, err
	}
	return c, json.Unmarshal(raw, &c)
}

// Save writes the calibration to path atomically.
func (c Calibration) Save(path string) error {
	raw, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".vision-*.json")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(raw); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

// For is the calibration of cam, if it has one for cam's frame size.
func (c Calibration) For(cam *Camera) (CameraCalibration, bool) {
	if !c.fits(cam.Size) {
		return CameraCalibration{}, false
	}
	for _, cc := range c.Cameras {
		if cc.Device == cam.Device.Input {
			return cc, true
		}
	}
	return CameraCalibration{}, false
}

// With is c with cam's calibration, made at frame size s, replaced or added. Calibrations made at
// another frame size no longer fit and are dropped.
func (c Calibration) With(cam CameraCalibration, s Size) Calibration {
	out := Calibration{Width: s.Width, Height: s.Height}
	if !c.fits(s) {
		out.Cameras = []CameraCalibration{cam}
		return out
	}
	for _, cc := range c.Cameras {
		if cc.Device != cam.Device {
			out.Cameras = append(out.Cameras, cc)
		}
	}
	out.Cameras = append(out.Cameras, cam)
	return out
}
