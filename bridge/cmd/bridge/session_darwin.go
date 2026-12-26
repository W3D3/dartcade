package main

import (
	"fmt"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"strconv"

	"dartcade/bridge/internal/bigscreen"
)

// agentPath is the session install's LaunchAgent, in the desktop user's home.
func agentPath(u *user.User) string {
	return filepath.Join(u.HomeDir, "Library", "LaunchAgents", serviceName+".plist")
}

// registerSession writes the LaunchAgent and loads it into the user's GUI session, which starts
// it. Under sudo the file is the user's and root bootstraps it into their domain.
func registerSession(exe string, args []string) error {
	u, err := bigscreen.InvokingUser()
	if err != nil {
		return err
	}
	path := agentPath(u)
	owned := []string{path}
	// A new account has no LaunchAgents folder: one sudo creates must be the user's too
	if _, err := os.Stat(filepath.Dir(path)); os.IsNotExist(err) {
		owned = append(owned, filepath.Dir(path))
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(path, []byte(launchAgentPlist(exe, args)), 0o644); err != nil {
		return err
	}
	if err := giveToUser(owned...); err != nil {
		return err
	}
	_ = launchctl("bootout", "gui/"+u.Uid+"/"+serviceName)
	return launchctl("bootstrap", "gui/"+u.Uid, path)
}

// removeSession unloads and deletes the LaunchAgent; nil when there is none, or no desktop user
// (root without sudo) to have one.
func removeSession(string) error {
	u, err := bigscreen.InvokingUser()
	if err != nil {
		return nil
	}
	path := agentPath(u)
	if _, err := os.Stat(path); os.IsNotExist(err) {
		return nil
	}
	_ = launchctl("bootout", "gui/"+u.Uid+"/"+serviceName)
	return os.Remove(path)
}

// relaunchSession is unused on macOS: launchd's KeepAlive starts the agent again.
func relaunchSession(bool) {}

// giveToUser hands what a sudo install wrote for the session to the user who ran sudo, so the
// agent can write its config and replace its binary in an update.
func giveToUser(paths ...string) error {
	if os.Geteuid() != 0 {
		return nil
	}
	u, err := bigscreen.InvokingUser()
	if err != nil {
		return err
	}
	uid, _ := strconv.Atoi(u.Uid)
	gid, _ := strconv.Atoi(u.Gid)
	for _, p := range paths {
		if err := os.Chown(p, uid, gid); err != nil && !os.IsNotExist(err) {
			return err
		}
	}
	return nil
}

func launchctl(args ...string) error {
	if out, err := exec.Command("launchctl", args...).CombinedOutput(); err != nil {
		return fmt.Errorf("launchctl %s: %w: %s", args[0], err, out)
	}
	return nil
}
