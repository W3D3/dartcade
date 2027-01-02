package main

import (
	"errors"
	"io"
	"os"
	"syscall"
)

// readRequest reads the bridge's request as root: never through a symlink, only a regular file,
// at most maxRequest bytes, since the bridge's own user can write that directory.
func readRequest(path string) ([]byte, error) {
	f, err := os.OpenFile(path, os.O_RDONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, 0)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	if fi, err := f.Stat(); err != nil || !fi.Mode().IsRegular() {
		return nil, errors.New("not a regular file")
	}
	raw, err := io.ReadAll(io.LimitReader(f, maxRequest+1))
	if err == nil && len(raw) > maxRequest {
		err = errors.New("too long")
	}
	return raw, err
}
