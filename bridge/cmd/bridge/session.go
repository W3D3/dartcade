package main

import (
	"encoding/binary"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"unicode/utf16"

	"dartcade/bridge/internal/bigscreen"
)

// installMode is how `install` registers the bridge: as the system service, or in the desktop
// user's login session (a logon task on Windows, a LaunchAgent on macOS), where the cameras are.
type installMode string

const (
	modeService installMode = "service"
	modeSession installMode = "session"
)

func (m installMode) other() installMode {
	if m == modeSession {
		return modeService
	}
	return modeSession
}

// installModeFor picks the mode: --mode when given, else the session for the camera source on
// Windows and macOS, whose services can't open the cameras (camerasAsService). Linux has no
// session mode: its unit is in the video group.
func installModeFor(goos, source, mode string) (installMode, error) {
	switch source {
	case "", sourceBoardManager, sourceCameras:
	default:
		return "", fmt.Errorf("--source must be %s or %s", sourceBoardManager, sourceCameras)
	}
	switch installMode(mode) {
	case "":
		if source == sourceCameras && goos != "linux" {
			return modeSession, nil
		}
		return modeService, nil
	case modeService:
		return modeService, nil
	case modeSession:
		if goos == "linux" {
			return "", fmt.Errorf("Linux has no session install: the service opens the cameras")
		}
		return modeSession, nil
	}
	return "", fmt.Errorf("--mode must be %s or %s", modeService, modeSession)
}

func stateDirFor(m installMode) string {
	if m == modeSession {
		return sessionStateDir()
	}
	return serviceStateDir()
}

// sessionStateDir is the desktop user's own config dir, the one a bridge started from a terminal
// uses (configFilePath), so it keeps that bridge's pairing. Under sudo, the user who ran sudo.
func sessionStateDir() string {
	if runtime.GOOS == "darwin" {
		if u, err := bigscreen.InvokingUser(); err == nil {
			return filepath.Join(u.HomeDir, "Library", "Application Support", "dartcade")
		}
	}
	dir, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "dartcade")
}

// stateExe is the copy of the bridge an install runs from its state dir, which the bridge may
// write, so it can update itself: the Windows service's, and the session install's everywhere.
func stateExe(stateDir string) string {
	if runtime.GOOS == "windows" {
		return filepath.Join(stateDir, serviceName+".exe")
	}
	return filepath.Join(stateDir, serviceName)
}

// sessionArgs are the session install's flags: the service's plus --background, which has the
// bridge log to its state dir and update itself.
func sessionArgs(stateDir, boardURL, backendURL, logLevel string) []string {
	return append(serviceArgs(stateDir, boardURL, backendURL, logLevel), "--background")
}

// carryPairing copies bridge.toml from the other mode's state dir when this one has none, so a
// switch between the service and the session keeps the board. One it can't read is left behind:
// the install token pairs again.
func carryPairing(from, to string) error {
	dst := filepath.Join(to, "bridge.toml")
	if _, err := os.Stat(dst); err == nil || from == "" || from == to {
		return nil
	}
	b, err := os.ReadFile(filepath.Join(from, "bridge.toml"))
	if err != nil {
		return nil
	}
	return os.WriteFile(dst, b, 0o600)
}

// logonTaskXML is the Task Scheduler task of a Windows session install: started at the user's
// logon in their session, never stopped (no time limit, on battery too), at normal priority (a
// task's default is below normal). Queue lets the bridge start its next run itself
// (relaunchSession): it begins once this one has exited. The console bridge runs in a headless
// conhost: no window to close (Windows Terminal, the default host, can't be hidden), and
// dartcade-vision and ffmpeg share that console instead of opening their own.
func logonTaskXML(userID, exe string, args []string) string {
	quoted := []string{"--headless", windowsArg(exe)}
	for _, a := range args {
		quoted = append(quoted, windowsArg(a))
	}
	return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Connects a dart board to Dartcade, in your login session so it can open the cameras</Description>
  </RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>` + xmlText(userID) + `</UserId>
    </LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>` + xmlText(userID) + `</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>Queue</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>false</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>4</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>conhost.exe</Command>
      <Arguments>` + xmlText(strings.Join(quoted, " ")) + `</Arguments>
    </Exec>
  </Actions>
</Task>
`
}

// utf16File is s as schtasks /XML reads it: UTF-16LE with a byte order mark.
func utf16File(s string) []byte {
	units := utf16.Encode([]rune(s))
	b := make([]byte, 2, 2+2*len(units))
	binary.LittleEndian.PutUint16(b, 0xFEFF)
	for _, u := range units {
		b = binary.LittleEndian.AppendUint16(b, u)
	}
	return b
}

// windowsArg quotes a for a Windows command line (CommandLineToArgvW's rules), as
// syscall.EscapeArg does on Windows.
func windowsArg(a string) string {
	if a != "" && !strings.ContainsAny(a, " \t\"") {
		return a
	}
	var b strings.Builder
	b.WriteByte('"')
	slashes := 0
	for _, c := range a {
		switch c {
		case '\\':
			slashes++
		case '"':
			b.WriteString(strings.Repeat(`\`, slashes+1))
			slashes = 0
		default:
			slashes = 0
		}
		b.WriteRune(c)
	}
	b.WriteString(strings.Repeat(`\`, slashes))
	b.WriteByte('"')
	return b.String()
}

// launchAgentPlist is the LaunchAgent of a macOS session install: started at the user's login in
// their session (where the camera permission prompt can show), kept alive, so a restart after an
// update or a crash comes back after ThrottleInterval.
func launchAgentPlist(exe string, args []string) string {
	var prog strings.Builder
	for _, a := range append([]string{exe}, args...) {
		prog.WriteString("\t\t<string>" + xmlText(a) + "</string>\n")
	}
	return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	<string>` + serviceName + `</string>
	<key>ProgramArguments</key>
	<array>
` + prog.String() + `	</array>
	<key>RunAtLoad</key>
	<true/>
	<key>KeepAlive</key>
	<true/>
	<key>ThrottleInterval</key>
	<integer>10</integer>
	<key>ProcessType</key>
	<string>Interactive</string>
</dict>
</plist>
`
}

func xmlText(s string) string {
	return strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;").Replace(s)
}
