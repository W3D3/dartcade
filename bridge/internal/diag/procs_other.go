//go:build !linux && !darwin && !windows

package diag

func processNames() []string { return nil }
