package vision

import (
	"errors"
	"fmt"
	"unsafe"

	"golang.org/x/sys/unix"
)

// V4L2 controls (linux/videodev2.h, linux/v4l2-controls.h).
const (
	vidiocGCtrl = 0xC008561B // _IOWR('V', 27, struct v4l2_control)
	vidiocSCtrl = 0xC008561C // _IOWR('V', 28, struct v4l2_control)

	cidAutoWhiteBalance = 0x0098090C
	cidPowerLineFreq    = 0x00980918
	cidWhiteBalanceTemp = 0x0098091A
	cidExposureAuto     = 0x009A0901 // 1: manual, 3: aperture priority (auto)
	cidExposureAbsolute = 0x009A0902
	cidExposurePriority = 0x009A0903
)

type v4l2Control struct {
	ID    uint32
	Value int32
}

func ioctlCtrl(fd int, req uintptr, c *v4l2Control) error {
	if _, _, errno := unix.Syscall(unix.SYS_IOCTL, uintptr(fd), req, uintptr(unsafe.Pointer(c))); errno != 0 {
		return errno
	}
	return nil
}

// LockSettings fixes the camera's exposure and white balance at what its automatics chose (call it
// once they have settled), and sets the power-line filter to 50 Hz. It returns a func that puts
// the automatics back, for Board Manager or the next program. Controls a camera lacks are skipped;
// the error lists them.
func LockSettings(dev Device) (restore func(), err error) {
	if dev.Path == "" {
		return func() {}, errors.New("vision: no device node to set controls on")
	}
	fd, err := unix.Open(dev.Path, unix.O_RDWR|unix.O_CLOEXEC, 0)
	if err != nil {
		return func() {}, err
	}
	get := func(id uint32) (int32, error) {
		c := v4l2Control{ID: id}
		err := ioctlCtrl(fd, vidiocGCtrl, &c)
		return c.Value, err
	}
	var failed []error
	set := func(id uint32, v int32) {
		if err := ioctlCtrl(fd, vidiocSCtrl, &v4l2Control{ID: id, Value: v}); err != nil {
			failed = append(failed, fmt.Errorf("control %#x=%d: %w", id, v, err))
		}
	}
	type saved struct {
		id uint32
		v  int32
	}
	var before []saved
	for _, id := range []uint32{cidExposureAuto, cidAutoWhiteBalance, cidExposurePriority} {
		if v, err := get(id); err == nil {
			before = append(before, saved{id, v})
		}
	}
	exposure, expErr := get(cidExposureAbsolute)
	temp, tempErr := get(cidWhiteBalanceTemp)

	set(cidExposureAuto, 1)
	set(cidExposurePriority, 0) // keep the frame rate: no longer exposures in the dark
	if expErr == nil {
		set(cidExposureAbsolute, exposure)
	}
	set(cidAutoWhiteBalance, 0)
	if tempErr == nil {
		set(cidWhiteBalanceTemp, temp)
	}
	set(cidPowerLineFreq, 1)
	restore = func() {
		for _, s := range before {
			_ = ioctlCtrl(fd, vidiocSCtrl, &v4l2Control{ID: s.id, Value: s.v})
		}
		unix.Close(fd)
	}
	return restore, errors.Join(failed...)
}
