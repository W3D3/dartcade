//go:build !linux

package main

import "errors"

// readRequest: the helper is for a Linux service install only.
func readRequest(string) ([]byte, error) {
	return nil, errors.New("Board Manager's unit is managed on Linux only")
}
