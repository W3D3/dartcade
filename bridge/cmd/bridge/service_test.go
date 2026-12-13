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
	got, err := applyUpdateStateDir(serviceArgs("/state", "http://b:3180", "wss://x/bridge", "debug"))
	if err != nil || got != "/state" {
		t.Fatalf("got %q, %v", got, err)
	}
}

// Only a Windows or macOS service is refused the cameras; a terminal or the Linux unit opens them.
// The camera source on macOS or Windows runs in the desktop session, where no install registered a
// big-screen helper: there the bridge runs it. Not as a service, on Linux or on Board Manager, where
// an installed helper would keep replacing it.
func TestOwnsHelper(t *testing.T) {
	for _, c := range []struct {
		goos        string
		interactive bool
		source      string
		owns        bool
	}{
		{"darwin", true, sourceCameras, true},
		{"windows", true, sourceCameras, true},
		{"linux", true, sourceCameras, false},
		{"darwin", false, sourceCameras, false},
		{"windows", true, "board-manager", false},
	} {
		if got := ownsHelper(c.goos, c.interactive, c.source); got != c.owns {
			t.Errorf("%s interactive=%v %s: %v, want %v", c.goos, c.interactive, c.source, got, c.owns)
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
