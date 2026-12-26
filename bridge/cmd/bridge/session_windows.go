package main

import (
	"fmt"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"strings"
	"time"
	"unsafe"

	"dartcade/bridge/internal/bigscreen"
	"github.com/charmbracelet/log"
	"golang.org/x/sys/windows"
)

// registerSession replaces the logon task and starts it now. The install runs elevated, as the
// same user the task then runs as, not elevated (LeastPrivilege).
func registerSession(exe string, args []string) error {
	u, err := user.Current()
	if err != nil {
		return err
	}
	xml := filepath.Join(os.TempDir(), serviceName+"-task.xml")
	if err := os.WriteFile(xml, utf16File(logonTaskXML(u.Username, exe, args)), 0o600); err != nil {
		return err
	}
	defer os.Remove(xml)
	if err := schtasks("/Create", "/TN", serviceName, "/XML", xml, "/F"); err != nil {
		return err
	}
	return schtasks("/Run", "/TN", serviceName)
}

// removeSession stops and deletes the logon task, and stops exe, the program it ran: /End ends
// only the task's headless conhost. Nil when there is no task.
func removeSession(exe string) error {
	if exec.Command("schtasks", "/Query", "/TN", serviceName).Run() != nil {
		return nil
	}
	_ = schtasks("/End", "/TN", serviceName)
	// Deleted first, so no queued run of it (relaunchSession) starts once exe stopped
	err := schtasks("/Delete", "/TN", serviceName, "/F")
	stopRunning(exe)
	return err
}

// stopRunning terminates every other process running the executable at path: an install run from
// the session copy itself must not end itself (copyExe replaces a running binary).
func stopRunning(path string) {
	snap, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return
	}
	defer windows.CloseHandle(snap)
	e := windows.ProcessEntry32{Size: uint32(unsafe.Sizeof(windows.ProcessEntry32{}))}
	for next := windows.Process32First(snap, &e); next == nil; next = windows.Process32Next(snap, &e) {
		if e.ProcessID == windows.GetCurrentProcessId() || !strings.EqualFold(windows.UTF16ToString(e.ExeFile[:]), filepath.Base(path)) {
			continue
		}
		h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION|windows.PROCESS_TERMINATE|windows.SYNCHRONIZE, false, e.ProcessID)
		if err != nil {
			continue
		}
		buf := make([]uint16, windows.MAX_LONG_PATH)
		n := uint32(len(buf))
		if windows.QueryFullProcessImageName(h, 0, &buf[0], &n) == nil && strings.EqualFold(windows.UTF16ToString(buf[:n]), path) {
			// Waited for, so the install can replace its binary next
			if windows.TerminateProcess(h, 1) == nil {
				_, _ = windows.WaitForSingleObject(h, 5000)
			}
		}
		windows.CloseHandle(h)
	}
}

// relaunchSession starts the bridge's next run when it ended on its own (an update, or a crash
// after a pause): Task Scheduler restarts nothing, but its Queue policy starts this run of the
// task once the bridge exited, so /End still reaches it.
func relaunchSession(restarting bool) {
	if !restarting {
		time.Sleep(10 * time.Second)
	}
	if err := schtasks("/Run", "/TN", serviceName); err != nil {
		log.Warn("could not start the bridge's logon task again, starting it directly", "err", err)
		if err := bigscreen.Reexec(); err != nil {
			log.Error("could not start the bridge again", "err", err)
		}
	}
}

// giveToUser is for a macOS install under sudo; on Windows the files inherit the user's AppData ACL.
func giveToUser(...string) error { return nil }

func schtasks(args ...string) error {
	if out, err := exec.Command("schtasks", args...).CombinedOutput(); err != nil {
		return fmt.Errorf("schtasks %s: %w: %s", args[0], err, out)
	}
	return nil
}
