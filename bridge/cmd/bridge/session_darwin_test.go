package main

import (
	"os"
	"os/exec"
	"os/user"
	"strings"
	"testing"
	"time"
)

// Loads the real LaunchAgent into this user's GUI session, checks it runs and removes it. Needs a
// logged-in user (GitHub's macOS runners have one). Set DARTCADE_SESSION_IT=1.
func TestSessionAgentLifecycle(t *testing.T) {
	if os.Getenv("DARTCADE_SESSION_IT") != "1" {
		t.Skip("set DARTCADE_SESSION_IT=1 to load a real LaunchAgent")
	}
	u, err := user.Current()
	if err != nil {
		t.Fatal(err)
	}
	if err := removeSession("/bin/sleep"); err != nil {
		t.Fatal(err)
	}
	if err := registerSession("/bin/sleep", []string{"120"}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { removeSession("/bin/sleep") })
	var out []byte
	for range 20 {
		out, _ = exec.Command("launchctl", "print", "gui/"+u.Uid+"/"+serviceName).CombinedOutput()
		if strings.Contains(string(out), "state = running") {
			break
		}
		time.Sleep(500 * time.Millisecond)
	}
	if !strings.Contains(string(out), "state = running") {
		t.Fatalf("agent not running:\n%s", out)
	}
	if err := removeSession("/bin/sleep"); err != nil {
		t.Fatal(err)
	}
	if exec.Command("launchctl", "print", "gui/"+u.Uid+"/"+serviceName).Run() == nil {
		t.Fatal("the agent is still loaded")
	}
	if _, err := os.Stat(agentPath(u)); !os.IsNotExist(err) {
		t.Fatal("the plist is still there")
	}
}
