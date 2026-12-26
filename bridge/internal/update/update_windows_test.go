package update

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

// The test binary stands in for the bridge and dartcade-vision: it reports fakeVersion's value
// for `version`, and with fakeSleep set it just runs, as an installed bridge does.
const (
	fakeVersion = "DARTCADE_UPDATE_TEST_VERSION"
	fakeSleep   = "DARTCADE_UPDATE_TEST_SLEEP"
)

func TestMain(m *testing.M) {
	if os.Getenv(fakeSleep) != "" {
		time.Sleep(time.Minute)
		os.Exit(0)
	}
	if v := os.Getenv(fakeVersion); v != "" && len(os.Args) > 1 && os.Args[1] == "version" {
		fmt.Println(v)
		os.Exit(0)
	}
	os.Exit(m.Run())
}

// Windows can't replace a running executable: Apply moves the running bridge and dartcade-vision
// aside and Cleanup removes them on the next start. Both installs on Windows (the service's copy in
// ProgramData, the session's in AppData) update this way.
func TestApplyReplacesTheRunningBridgeAndVision(t *testing.T) {
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	bin, err := os.ReadFile(self)
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv(fakeVersion, "v0.9.2")
	releaseOf(t, "v0.9.2", bin, bin)
	dir := filepath.Join(t.TempDir(), "update")
	if err := Stage(context.Background(), dir, "v0.9.2", tag("v0.9.0"), tag("v0.9.2"), func(Phase) {}); err != nil {
		t.Fatal(err)
	}

	// The running copies: the release's binary with a marker after it (a PE runs with an overlay)
	old := append(bytes.Clone(bin), "OLD"...)
	target := filepath.Join(t.TempDir(), "dartcade-bridge.exe")
	for _, path := range []string{target, VisionPath(target)} {
		if err := os.WriteFile(path, old, 0o755); err != nil {
			t.Fatal(err)
		}
		cmd := exec.Command(path)
		cmd.Env = append(os.Environ(), fakeSleep+"=1")
		if err := cmd.Start(); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { cmd.Process.Kill(); cmd.Wait() })
	}
	if err := os.Remove(target); err == nil {
		t.Fatal("the bridge must be running: Windows refuses to delete it then")
	}

	if err := Apply(dir, target, tag("v0.9.0")); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{target, VisionPath(target)} {
		if b, _ := os.ReadFile(path); !bytes.Equal(b, bin) {
			t.Errorf("%s is not the new release", filepath.Base(path))
		}
		if b, _ := os.ReadFile(path + ".old"); !bytes.Equal(b, old) {
			t.Errorf("the running %s must stay as .old until it stops", filepath.Base(path))
		}
	}
	out, err := exec.Command(target, "version").Output()
	if err != nil || string(bytes.TrimSpace(out)) != "v0.9.2" {
		t.Fatalf("the new bridge reports %q, %v", out, err)
	}
}

// Cleanup, at the next start, removes what the running copies left once they stopped.
func TestCleanupRemovesTheOldCopies(t *testing.T) {
	target := filepath.Join(t.TempDir(), "dartcade-bridge.exe")
	for _, p := range []string{target + ".old", VisionPath(target) + ".old"} {
		os.WriteFile(p, []byte("old"), 0o644)
	}
	Cleanup(target)
	for _, p := range []string{target + ".old", VisionPath(target) + ".old"} {
		if _, err := os.Stat(p); !os.IsNotExist(err) {
			t.Errorf("%s is still there", p)
		}
	}
}
