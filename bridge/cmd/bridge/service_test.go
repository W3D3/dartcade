package main

import (
	"reflect"
	"testing"
)

func TestServiceArgs(t *testing.T) {
	got := serviceArgs("/state", "http://b:3180", "", "")
	want := []string{"--config-dir", "/state", "--board-url", "http://b:3180"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	if got := serviceArgs("/s", "", "", ""); !reflect.DeepEqual(got, []string{"--config-dir", "/s"}) {
		t.Fatalf("empty values must be left out, got %v", got)
	}
}

// The unit runs apply-update with the service's own flags: it must take every one of them
func TestApplyUpdateTakesTheServiceFlags(t *testing.T) {
	// As runServiceCommand installs them, with the Board Manager unit a managed Linux install adds
	args := append(serviceArgs("/state", "http://b:3180", "wss://x/bridge", "debug"), "--board-manager-unit", "autodarts.service")
	got, err := applyUpdateStateDir(args)
	if err != nil || got != "/state" {
		t.Fatalf("got %q, %v", got, err)
	}
}

// The camera source on macOS or Windows runs in the desktop session, where no install registered a
// big-screen helper: there the bridge runs it, and the session install always runs it (it
// registers none, whatever the source). Not as a service, on Linux, or for Board Manager in a
// terminal, where an installed helper would keep replacing it.
func TestOwnsHelper(t *testing.T) {
	for _, c := range []struct {
		goos       string
		inSession  bool
		background bool
		source     string
		owns       bool
	}{
		{"darwin", true, false, sourceCameras, true},
		{"windows", true, false, sourceCameras, true},
		{"linux", true, false, sourceCameras, false},
		{"darwin", false, false, sourceCameras, false},
		{"windows", true, false, "board-manager", false},
		{"windows", true, true, "board-manager", true},
		{"darwin", true, true, sourceCameras, true},
	} {
		if got := ownsHelper(c.goos, c.inSession, c.background, c.source); got != c.owns {
			t.Errorf("%s inSession=%v background=%v %s: %v, want %v", c.goos, c.inSession, c.background, c.source, got, c.owns)
		}
	}
}

func TestCamerasAsService(t *testing.T) {
	for _, c := range []struct {
		goos        string
		interactive bool
		refused     bool
	}{{"windows", false, true}, {"darwin", false, true}, {"linux", false, false}, {"windows", true, false}, {"darwin", true, false}} {
		if err := camerasAsService(c.goos, c.interactive); (err != nil) != c.refused {
			t.Errorf("%s interactive=%v: %v", c.goos, c.interactive, err)
		}
	}
}
