package main

import (
	"os"
	"os/exec"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestWindowsArgMatchesEscapeArg(t *testing.T) {
	for _, a := range []string{"plain", "", `C:\a b`, `C:\a b\`, `say "hi"`, `back\"slash x`, `C:\Users\Jo Doe\AppData\Roaming\dartcade`} {
		if got, want := windowsArg(a), syscall.EscapeArg(a); got != want {
			t.Errorf("%q: got %s, want %s", a, got, want)
		}
	}
}

// Registers the real logon task (needs an Administrator, as the install does), checks it runs,
// queues a second run the way relaunchSession does, and removes it. Set DARTCADE_SESSION_IT=1.
func TestSessionTaskLifecycle(t *testing.T) {
	if os.Getenv("DARTCADE_SESSION_IT") != "1" {
		t.Skip("set DARTCADE_SESSION_IT=1 to register a real logon task")
	}
	ping := `C:\Windows\System32\PING.EXE`
	if err := removeSession(ping); err != nil {
		t.Fatal(err)
	}
	if err := registerSession(ping, []string{"-n", "120", "127.0.0.1"}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { removeSession(ping) })
	waitStatus(t, "Running")
	if out, _ := exec.Command("tasklist", "/FI", "IMAGENAME eq PING.EXE", "/NH").CombinedOutput(); !strings.Contains(strings.ToUpper(string(out)), "PING.EXE") {
		t.Fatalf("the task runs, but not its program under conhost:\n%s", out)
	}
	if err := schtasks("/Run", "/TN", serviceName); err != nil {
		t.Fatalf("a second run must queue behind the first: %v", err)
	}
	if err := removeSession(ping); err != nil {
		t.Fatal(err)
	}
	if exec.Command("schtasks", "/Query", "/TN", serviceName).Run() == nil {
		t.Fatal("the task is still registered")
	}
	// Ending the task must end the program under its headless conhost too, not just conhost
	var out []byte
	for range 10 {
		out, _ = exec.Command("tasklist", "/FI", "IMAGENAME eq PING.EXE", "/NH").CombinedOutput()
		if !strings.Contains(strings.ToUpper(string(out)), "PING.EXE") {
			break
		}
		time.Sleep(500 * time.Millisecond)
	}
	if strings.Contains(strings.ToUpper(string(out)), "PING.EXE") {
		t.Fatalf("the task's program outlived it:\n%s", out)
	}
	if err := removeSession(ping); err != nil {
		t.Fatalf("removing no task must succeed: %v", err)
	}
}

func waitStatus(t *testing.T, want string) {
	t.Helper()
	var out []byte
	for range 20 {
		out, _ = exec.Command("schtasks", "/Query", "/TN", serviceName, "/FO", "LIST").CombinedOutput()
		if strings.Contains(string(out), want) {
			return
		}
		time.Sleep(500 * time.Millisecond)
	}
	t.Fatalf("task never %s:\n%s", want, out)
}

// An install or uninstall run from the session copy itself must survive stopping that copy
func TestSessionStopRunningSparesItself(t *testing.T) {
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	stopRunning(self)
}
