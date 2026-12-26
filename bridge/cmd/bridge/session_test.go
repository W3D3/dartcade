package main

import (
	"encoding/xml"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"unicode/utf16"
)

// The camera source goes to the login session on Windows and macOS, everything else to the
// service; Linux never gets the session, its unit opens the cameras.
func TestInstallModeFor(t *testing.T) {
	for _, c := range []struct {
		goos, source, mode string
		want               installMode
		fails              bool
	}{
		{"windows", sourceCameras, "", modeSession, false},
		{"darwin", sourceCameras, "", modeSession, false},
		{"linux", sourceCameras, "", modeService, false},
		{"windows", "", "", modeService, false},
		{"windows", sourceBoardManager, "", modeService, false},
		{"darwin", sourceBoardManager, "session", modeSession, false},
		{"windows", sourceCameras, "service", modeService, false},
		{"linux", "", "session", "", true},
		{"windows", "", "user", "", true},
		{"windows", "webcam", "", "", true},
	} {
		got, err := installModeFor(c.goos, c.source, c.mode)
		if (err != nil) != c.fails || got != c.want {
			t.Errorf("%s source=%q mode=%q: %q, %v", c.goos, c.source, c.mode, got, err)
		}
	}
}

func TestSessionArgsRunInTheBackground(t *testing.T) {
	got := sessionArgs(`C:\Users\Jo\AppData\Roaming\dartcade`, "http://b:3180", "", "")
	want := []string{"--config-dir", `C:\Users\Jo\AppData\Roaming\dartcade`, "--board-url", "http://b:3180", "--background"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	// apply-update shares the service's flag parsing but never sees these: only systemd runs it
	if _, err := applyUpdateStateDir(serviceArgs("/s", "", "", "")); err != nil {
		t.Fatal(err)
	}
}

type taskXML struct {
	Triggers struct {
		Logon struct {
			UserID string `xml:"UserId"`
		} `xml:"LogonTrigger"`
	}
	Principal struct {
		UserID    string `xml:"UserId"`
		LogonType string
		RunLevel  string
	} `xml:"Principals>Principal"`
	Settings struct {
		MultipleInstancesPolicy string
		ExecutionTimeLimit      string
		StopIfGoingOnBatteries  bool
		Priority                int
	}
	Exec struct {
		Command, Arguments string
	} `xml:"Actions>Exec"`
}

func TestLogonTask(t *testing.T) {
	exe := `C:\Users\Jo Doe\AppData\Roaming\dartcade\dartcade-bridge.exe`
	args := sessionArgs(`C:\Users\Jo Doe\AppData\Roaming\dartcade`, "http://localhost:3180", "wss://x/bridge?a=1&b=2", "")
	src := logonTaskXML(`PC\Jo & Co`, exe, args)
	var task taskXML
	// encoding/xml refuses the UTF-16 declaration the file carries once converted
	if err := xml.Unmarshal([]byte(strings.Replace(src, `encoding="UTF-16"`, "", 1)), &task); err != nil {
		t.Fatal(err)
	}
	if task.Triggers.Logon.UserID != `PC\Jo & Co` || task.Principal.UserID != `PC\Jo & Co` {
		t.Errorf("runs for %q at the logon of %q", task.Principal.UserID, task.Triggers.Logon.UserID)
	}
	if task.Principal.LogonType != "InteractiveToken" || task.Principal.RunLevel != "LeastPrivilege" {
		t.Errorf("must run in the user's session, not elevated: %+v", task.Principal)
	}
	// Queue: relaunchSession's /Run starts after the exit; PT0S: Task Scheduler's 72 h limit would stop the bridge
	if s := task.Settings; s.MultipleInstancesPolicy != "Queue" || s.ExecutionTimeLimit != "PT0S" || s.StopIfGoingOnBatteries || s.Priority != 4 {
		t.Errorf("settings %+v", s)
	}
	// A headless conhost: Windows Terminal would show a window nobody may close
	if task.Exec.Command != "conhost.exe" {
		t.Errorf("command %q", task.Exec.Command)
	}
	want := `--headless "` + exe + `" --config-dir "C:\Users\Jo Doe\AppData\Roaming\dartcade" --board-url http://localhost:3180 --backend-url wss://x/bridge?a=1&b=2 --background`
	if task.Exec.Arguments != want {
		t.Errorf("arguments\n got %s\nwant %s", task.Exec.Arguments, want)
	}
}

func TestUTF16File(t *testing.T) {
	b := utf16File("<ä>")
	if b[0] != 0xFF || b[1] != 0xFE {
		t.Fatalf("no little-endian BOM: % x", b[:2])
	}
	units := make([]uint16, 0, len(b)/2-1)
	for i := 2; i < len(b); i += 2 {
		units = append(units, uint16(b[i])|uint16(b[i+1])<<8)
	}
	if got := string(utf16.Decode(units)); got != "<ä>" {
		t.Fatalf("got %q", got)
	}
}

// CommandLineToArgvW's rules, as syscall.EscapeArg applies them
func TestWindowsArg(t *testing.T) {
	for in, want := range map[string]string{
		"plain":         "plain",
		"":              `""`,
		`C:\a b`:        `"C:\a b"`,
		`C:\a b\`:       `"C:\a b\\"`,
		`say "hi"`:      `"say \"hi\""`,
		`back\"slash x`: `"back\\\"slash x"`,
	} {
		if got := windowsArg(in); got != want {
			t.Errorf("%q: got %s, want %s", in, got, want)
		}
	}
}

type plistXML struct {
	Keys    []string `xml:"dict>key"`
	Strings []string `xml:"dict>string"`
	Args    []string `xml:"dict>array>string"`
}

func TestLaunchAgent(t *testing.T) {
	exe := "/Users/jo/Library/Application Support/dartcade/dartcade-bridge"
	args := sessionArgs("/Users/jo/Library/Application Support/dartcade", "http://localhost:3180", "wss://x/bridge?a=1&b=2", "")
	var p plistXML
	if err := xml.Unmarshal([]byte(launchAgentPlist(exe, args)), &p); err != nil {
		t.Fatal(err)
	}
	if want := append([]string{exe}, args...); !reflect.DeepEqual(p.Args, want) {
		t.Errorf("arguments %v, want %v", p.Args, want)
	}
	if want := []string{"Label", "ProgramArguments", "RunAtLoad", "KeepAlive", "ThrottleInterval", "ProcessType"}; !reflect.DeepEqual(p.Keys, want) {
		t.Errorf("keys %v", p.Keys)
	}
	if want := []string{serviceName, "Interactive"}; !reflect.DeepEqual(p.Strings, want) {
		t.Errorf("label and process type %v", p.Strings)
	}
}

// Switching mode keeps the board: the pairing follows unless the new mode already has one
func TestCarryPairing(t *testing.T) {
	from, to := t.TempDir(), t.TempDir()
	if err := carryPairing(from, to); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(to, "bridge.toml")); !os.IsNotExist(err) {
		t.Fatal("nothing to carry must write nothing")
	}
	os.WriteFile(filepath.Join(from, "bridge.toml"), []byte("token = \"a\"\n"), 0o600)
	if err := carryPairing(from, to); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(filepath.Join(to, "bridge.toml")); string(b) != "token = \"a\"\n" {
		t.Fatalf("got %q", b)
	}
	os.WriteFile(filepath.Join(from, "bridge.toml"), []byte("token = \"b\"\n"), 0o600)
	carryPairing(from, to)
	if b, _ := os.ReadFile(filepath.Join(to, "bridge.toml")); string(b) != "token = \"a\"\n" {
		t.Fatalf("an existing pairing must win, got %q", b)
	}
}
