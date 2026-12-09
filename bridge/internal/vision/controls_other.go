//go:build !linux

package vision

import "errors"

// LockSettings is Linux only for now: ffmpeg can't set exposure or white balance through DirectShow
// or AVFoundation, so the cameras keep their automatics there.
func LockSettings(Device) (func(), error) {
	return func() {}, errors.New("vision: exposure and white balance can only be locked on Linux")
}
