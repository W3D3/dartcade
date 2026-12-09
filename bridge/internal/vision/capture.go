package vision

import (
	"context"
	"errors"
	"fmt"
	"image"
	"io"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Capture runs one ffmpeg per camera on every OS (v4l2 on Linux, DirectShow on Windows,
// AVFoundation on macOS): ffmpeg decodes the cameras' MJPEG with its own fast decoder and hands
// over raw grayscale frames, so the bridge stays a static, cgo-free binary. ffmpeg must be
// installed. On Linux the bridge also locks exposure and white balance (controls_linux.go).

// Device is a camera as ffmpeg opens it.
type Device struct {
	Name  string // what a person sees
	Input string // ffmpeg's -i
	// Number picks one of several DirectShow cameras with the same name (Windows); -1 elsewhere.
	Number int
	// Path is the V4L2 device node, for the camera controls (Linux); empty elsewhere.
	Path string
}

// Size is a capture mode.
type Size struct{ Width, Height, FPS int }

// ListDevices finds the cameras. Linux: the capture nodes of USB cameras by USB port, stable
// across reboots even for identical cameras with the same serial.
func ListDevices(ctx context.Context) ([]Device, error) {
	switch runtime.GOOS {
	case "linux":
		paths, _ := filepath.Glob("/dev/v4l/by-path/*usb*-video-index0")
		slices.Sort(paths)
		devs := make([]Device, len(paths))
		for i, p := range paths {
			devs[i] = Device{Name: filepath.Base(p), Input: p, Number: -1, Path: p}
		}
		return devs, nil
	case "windows":
		out, _ := exec.CommandContext(ctx, "ffmpeg", "-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy").CombinedOutput()
		return parseDshow(string(out)), nil
	case "darwin":
		out, _ := exec.CommandContext(ctx, "ffmpeg", "-hide_banner", "-f", "avfoundation", "-list_devices", "true", "-i", "").CombinedOutput()
		return parseAVFoundation(string(out)), nil
	}
	return nil, fmt.Errorf("vision: no camera support on %s", runtime.GOOS)
}

var dshowVideo = regexp.MustCompile(`"([^"]+)" \(video\)`)

func parseDshow(out string) []Device {
	var devs []Device
	seen := map[string]int{}
	for _, m := range dshowVideo.FindAllStringSubmatch(out, -1) {
		devs = append(devs, Device{Name: m[1], Input: "video=" + m[1], Number: seen[m[1]]})
		seen[m[1]]++
	}
	return devs
}

var avfDevice = regexp.MustCompile(`\[(\d+)\] (.+)`)

func parseAVFoundation(out string) []Device {
	var devs []Device
	video := false
	for _, line := range strings.Split(out, "\n") {
		switch {
		case strings.Contains(line, "video devices:"):
			video = true
		case strings.Contains(line, "audio devices:"):
			video = false
		case video:
			if m := avfDevice.FindStringSubmatch(line); m != nil && !strings.Contains(strings.ToLower(m[2]), "capture screen") {
				devs = append(devs, Device{Name: m[2], Input: m[1] + ":none", Number: -1})
			}
		}
	}
	return devs
}

// ffmpegArgs is the command line that streams dev as gray frames of size s on stdout.
func ffmpegArgs(goos string, dev Device, s Size) []string {
	mode, rate := fmt.Sprintf("%dx%d", s.Width, s.Height), strconv.Itoa(s.FPS)
	// Low delay: the newest frame, not a queue of older ones (on the owner's Pi one camera ran 0.6 s
	// behind the others at 30 shots a second)
	args := []string{"-hide_banner", "-loglevel", "error", "-nostdin", "-fflags", "nobuffer", "-flags", "low_delay"}
	switch goos {
	case "linux":
		args = append(args, "-f", "v4l2", "-input_format", "mjpeg", "-video_size", mode, "-framerate", "30")
	case "windows":
		args = append(args, "-f", "dshow", "-rtbufsize", "64M", "-vcodec", "mjpeg", "-video_size", mode, "-framerate", "30")
		if dev.Number > 0 {
			args = append(args, "-video_device_number", strconv.Itoa(dev.Number))
		}
	case "darwin":
		args = append(args, "-f", "avfoundation", "-video_size", mode, "-framerate", "30")
	case "lavfi": // ffmpeg's own test pattern, for tests
		args = append(args, "-f", "lavfi")
	}
	return append(args, "-i", dev.Input, "-an", "-vf", "fps="+rate+",scale="+fmt.Sprintf("%d:%d", s.Width, s.Height)+",format=gray", "-f", "rawvideo", "pipe:1")
}

// Camera keeps the newest frame of one running ffmpeg.
type Camera struct {
	Device Device
	Size   Size
	mu     sync.Mutex
	latest *image.Gray
	at     time.Time
	err    error
	done   chan struct{}
}

// OpenCamera starts streaming dev. The stream ends with ctx.
func OpenCamera(ctx context.Context, dev Device, s Size) (*Camera, error) {
	return openWith(ctx, runtime.GOOS, dev, s)
}

func openWith(ctx context.Context, goos string, dev Device, s Size) (*Camera, error) {
	cmd := exec.CommandContext(ctx, "ffmpeg", ffmpegArgs(goos, dev, s)...)
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	stderr := &tailBuffer{}
	cmd.Stderr = stderr
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("vision: starting ffmpeg (is it installed?): %w", err)
	}
	c := newCamera(dev, s)
	go func() {
		err := c.read(out)
		werr := cmd.Wait()
		if err == nil || errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
			err = werr
		}
		if err != nil && stderr.String() != "" {
			err = fmt.Errorf("%w: %s", err, stderr.String())
		}
		c.mu.Lock()
		c.err = err
		c.mu.Unlock()
		close(c.done)
	}()
	return c, nil
}

func newCamera(dev Device, s Size) *Camera {
	return &Camera{Device: dev, Size: s, done: make(chan struct{})}
}

// read splits the raw stream into frames.
// shortcut: a new buffer per frame (about 40 MB/s of garbage for three 720p cameras at 15 fps);
// reuse a pool if the Pi's GC shows up in profiles.
func (c *Camera) read(r io.Reader) error {
	for {
		g := image.NewGray(image.Rect(0, 0, c.Size.Width, c.Size.Height))
		if _, err := io.ReadFull(r, g.Pix); err != nil {
			return err
		}
		c.mu.Lock()
		c.latest, c.at = g, time.Now()
		c.mu.Unlock()
	}
}

// Latest is the newest frame (nil before the first) and when it arrived.
func (c *Camera) Latest() (*image.Gray, time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.latest, c.at
}

// Err is why the stream ended; nil while it runs.
func (c *Camera) Err() error {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.err
}

// Done is closed when the stream ended.
func (c *Camera) Done() <-chan struct{} { return c.done }

// Live is the cameras as Shots: at each tick, the newest frame of every camera.
type Live struct {
	Cams []*Camera
	tick *time.Ticker
	ctx  context.Context
	last []*image.Gray
}

// NewLive takes a shot every interval until ctx ends.
func NewLive(ctx context.Context, cams []*Camera, interval time.Duration) *Live {
	return &Live{Cams: cams, tick: time.NewTicker(interval), ctx: ctx}
}

// Next waits for the next tick at which every camera has a frame newer than the last shot's.
func (l *Live) Next() (Shot, error) {
	for {
		select {
		case <-l.ctx.Done():
			l.tick.Stop()
			return Shot{}, io.EOF
		case now := <-l.tick.C:
			views := make([]*image.Gray, len(l.Cams))
			fresh := true
			for i, c := range l.Cams {
				select {
				case <-c.Done():
					return Shot{}, fmt.Errorf("vision: camera %s stopped: %w", c.Device.Name, c.Err())
				default:
				}
				views[i], _ = c.Latest()
				if views[i] == nil || l.last != nil && views[i] == l.last[i] {
					fresh = false
				}
			}
			if fresh {
				l.last = views
				return Shot{At: now, View: views}, nil
			}
		}
	}
}

// tailBuffer keeps the last 2 KB written, for ffmpeg's error message.
type tailBuffer struct {
	mu  sync.Mutex
	buf []byte
}

func (t *tailBuffer) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.buf = append(t.buf, p...)
	if len(t.buf) > 2048 {
		t.buf = t.buf[len(t.buf)-2048:]
	}
	return len(p), nil
}

func (t *tailBuffer) String() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return string(t.buf)
}
