package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"dartcade/bridge/internal/schema"
)

// fakeSystemd stands in for systemctl, the path unit and the root helper: once bm is called, it
// runs the helper on each new request the bridge writes, as the path unit does, and the helper
// answers in its result file.
type fakeSystemd struct {
	t       *testing.T
	mu      sync.Mutex
	units   map[string]string // ActiveState
	lastReq string
	request string
	flag    string
	fail    string // "stop" or "start" fails
	calls   []string
	target  bmTarget
}

func newFakeSystemd(t *testing.T) *fakeSystemd {
	dir := t.TempDir()
	return &fakeSystemd{
		t:       t,
		target:  bmTarget{unit: "autodarts.service"},
		units:   map[string]string{"autodarts.service": "active"},
		request: filepath.Join(dir, "state", bmRequestName),
		flag:    filepath.Join(dir, "bm", "vision"),
	}
}

func (f *fakeSystemd) bm() *bmUnit {
	os.MkdirAll(filepath.Dir(f.request), 0o700)
	stop := make(chan struct{})
	done := make(chan struct{})
	f.t.Cleanup(func() { close(stop); <-done })
	go func() {
		defer close(done)
		for {
			select {
			case <-stop:
				return
			case <-time.After(time.Millisecond):
			}
			f.mu.Lock()
			if req, err := os.ReadFile(f.request); err == nil && string(req) != f.lastReq {
				f.lastReq = string(req)
				applyBoardManager(context.Background(), f.target, f.request, f.flag, f.root)
			}
			f.mu.Unlock()
		}
	}()
	return &bmUnit{unit: "autodarts.service", request: f.request, result: filepath.Join(filepath.Dir(f.flag), bmResultName), poll: time.Millisecond}
}

// root is systemctl as the helper runs it: the system's, or a user's through runuser.
func (f *fakeSystemd) root(_ context.Context, name string, args ...string) ([]byte, error) {
	call, err := managerCall(name, args)
	if err != nil {
		return nil, err
	}
	f.calls = append(f.calls, call)
	args = strings.Fields(call[strings.Index(call, "systemctl ")+len("systemctl "):])
	if args[0] == f.fail {
		return []byte("Job failed"), errors.New("exit status 1")
	}
	switch args[0] {
	case "stop":
		f.units[args[1]] = "inactive"
	case "reset-failed":
		if f.units[args[1]] == "start-limit" {
			f.units[args[1]] = "inactive"
		}
	case "start":
		if f.units[args[1]] == "start-limit" {
			return []byte("Start request repeated too quickly."), errors.New("exit status 1")
		}
		f.units[args[1]] = "active"
	}
	return nil, nil
}

// managerCall is a systemctl call as the tests read it: "systemctl <args>" for the system manager,
// "<user>: systemctl <args>" for a user's (systemctl --user, reached through runuser with that user's bus).
func managerCall(name string, args []string) (string, error) {
	if name == "systemctl" {
		return "systemctl " + strings.Join(args, " "), nil
	}
	want := []string{"-u", "pi-user", "--", "env", "XDG_RUNTIME_DIR=/run/user/1000", "DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus", "systemctl", "--user"}
	if name != "runuser" || len(args) < len(want) || !slices.Equal(args[:len(want)], want) {
		return "", fmt.Errorf("unexpected %s %q", name, args)
	}
	return "pi-user: systemctl " + strings.Join(args[len(want):], " "), nil
}

// userManager stands in for the lookup of a user's home and running user manager: pi-user's runs
// (lingering on), off-user's doesn't.
func userManager(t *testing.T) {
	prev, prevManagers, prevFiles := userDirs, userManagers, usersWithUnitFiles
	userDirs = func(name string) (string, string, error) {
		switch name {
		case "pi-user":
			return "/home/pi-user", "/run/user/1000", nil
		case "off-user":
			return "/home/off-user", "", errors.New("the systemd user manager of off-user isn't running: sudo loginctl enable-linger off-user")
		}
		return "", "", fmt.Errorf("no user %s", name)
	}
	userManagers = func() []string { return []string{"pi-user"} }
	usersWithUnitFiles = func() []string { return nil }
	t.Cleanup(func() { userDirs, userManagers, usersWithUnitFiles = prev, prevManagers, prevFiles })
}

func (f *fakeSystemd) state() (string, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	_, err := os.Stat(f.flag)
	return f.units["autodarts.service"], err == nil
}

func TestConvergeStopsAndStartsBoardManager(t *testing.T) {
	ctx := context.Background()
	f := newFakeSystemd(t)
	b := f.bm()
	if err := b.converge(ctx, sourceCameras); err != nil {
		t.Fatal(err)
	}
	if st, flagged := f.state(); st != "inactive" || !flagged {
		t.Fatalf("on the cameras: unit %s, flag %v; want inactive and the flag that keeps it down", st, flagged)
	}
	// Again (a boot on the cameras): the helper runs again and changes nothing
	if err := b.converge(ctx, sourceCameras); err != nil {
		t.Fatal(err)
	}
	if err := b.converge(ctx, sourceBoardManager); err != nil {
		t.Fatal(err)
	}
	if st, flagged := f.state(); st != "active" || flagged {
		t.Fatalf("on Board Manager: unit %s, flag %v; want active, no flag", st, flagged)
	}
	if !slices.Equal(f.calls, []string{"systemctl stop autodarts.service", "systemctl stop autodarts.service", "systemctl reset-failed autodarts.service", "systemctl start autodarts.service"}) {
		t.Errorf("helper ran %q", f.calls)
	}
}

// The owner's Raspberry Pi: Autodarts is a user unit of the desktop user, whose manager lingers.
func TestConvergeDrivesAUserUnitThroughItsUsersManager(t *testing.T) {
	userManager(t)
	ctx := context.Background()
	f := newFakeSystemd(t)
	f.target = bmTarget{"autodarts.service", "pi-user"}
	b := f.bm()
	if err := b.converge(ctx, sourceCameras); err != nil {
		t.Fatal(err)
	}
	if err := b.converge(ctx, sourceBoardManager); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(f.calls, []string{"pi-user: systemctl stop autodarts.service", "pi-user: systemctl reset-failed autodarts.service", "pi-user: systemctl start autodarts.service"}) {
		t.Errorf("helper ran %q", f.calls)
	}

	// Lingering off: the user manager isn't there, and the helper says so rather than guessing
	f.target = bmTarget{"autodarts.service", "off-user"}
	if err := b.converge(ctx, sourceCameras); err == nil {
		t.Fatal("converged without a user manager")
	}
	if err := applyBoardManager(ctx, f.target, f.request, f.flag, f.root); err == nil || !strings.Contains(err.Error(), "enable-linger off-user") {
		t.Errorf("err = %v, want the linger hint", err)
	}
}

func TestConvergeReportsAFailedHelper(t *testing.T) {
	f := newFakeSystemd(t)
	f.fail = "stop"
	err := f.bm().converge(context.Background(), sourceCameras)
	if err == nil || !strings.Contains(err.Error(), "didn't stop") || !strings.Contains(err.Error(), "Job failed") {
		t.Fatalf("err = %v, want Autodarts didn't stop, with the helper's reason", err)
	}
}

// The helper runs as root on a file the bridge's user writes: it takes one of two words, nothing else.
func TestApplyBoardManagerRefusesAnythingButTheTwoSources(t *testing.T) {
	dir := t.TempDir()
	flagPath := filepath.Join(dir, "vision")
	target := filepath.Join(dir, "target")
	os.WriteFile(target, []byte("01J cameras\n"), 0o600)
	for _, tc := range []struct {
		name, unit, user, req string
		link                  bool
	}{
		{"unknown word", "autodarts.service", "", "01J reboot\n", false},
		{"extra words", "autodarts.service", "", "01J cameras sshd.service\n", false},
		{"empty", "autodarts.service", "", "", false},
		{"too long", "autodarts.service", "", "01J cameras" + strings.Repeat(" ", maxRequest) + "\n", false},
		{"a symlink", "autodarts.service", "", "", true},
		{"not a unit", "autodarts.service; reboot", "", "01J cameras\n", false},
		{"not a user", "autodarts.service", "root; reboot", "01J cameras\n", false},
		{"a path for a unit", "../../sshd.service", "", "01J cameras\n", false},
	} {
		req := filepath.Join(dir, "req-"+strings.ReplaceAll(tc.name, " ", "-"))
		if tc.link {
			os.Symlink(target, req)
		} else {
			os.WriteFile(req, []byte(tc.req), 0o600)
		}
		var ran []string
		err := applyBoardManager(context.Background(), bmTarget{tc.unit, tc.user}, req, flagPath, func(_ context.Context, _ string, args ...string) ([]byte, error) {
			ran = append(ran, strings.Join(args, " "))
			return nil, nil
		})
		if err == nil || len(ran) > 0 {
			t.Errorf("%s: err %v, ran %q; want a refusal and no systemctl", tc.name, err, ran)
		}
		if _, err := os.Stat(flagPath); err == nil {
			t.Errorf("%s: the flag was written", tc.name)
		}
	}
}

// A managed switch stops Board Manager for the cameras, and starts it again when the switch fails.
func TestManagedSwitchStopsBoardManagerAndRollsBack(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	cfgPath := filepath.Join(dir, "bridge.toml")
	bin := filepath.Join(dir, "dartcade-vision")
	os.WriteFile(bin, []byte("#!/bin/sh\n"), 0o755)
	os.WriteFile(cfgPath, []byte("source = \"board-manager\"\nboard_url = \"http://board:3180\"\n"), 0o600)
	f := newFakeSystemd(t)
	b := f.bm()

	onBM := Config{Source: sourceBoardManager, Cameras: "synthetic", VisionBin: bin}
	_, bm, err := switchSource(ctx, onBM, cfgPath, false, b, func() {}, schema.BridgeSourceDataSourceCameras)
	if err != nil {
		t.Fatal(err)
	}
	if bm == nil || *bm != schema.BridgeSourceResultDataBoardManagerStopped {
		t.Errorf("answer's board_manager = %v, want stopped", bm)
	}
	if st, _ := f.state(); st != "inactive" || sourceIn(t, cfgPath) != sourceCameras {
		t.Fatalf("after the switch: unit %s, bridge.toml %s; want inactive, cameras", st, sourceIn(t, cfgPath))
	}

	// Back to a Board Manager that never answers: it is stopped again, the cameras stay the source
	bmStartWait, retryEvery = 20*time.Millisecond, time.Millisecond
	t.Cleanup(func() { bmStartWait, retryEvery = 45*time.Second, time.Second })
	down := httptest.NewServer(http.NotFoundHandler())
	down.Close()
	onCams := Config{Source: sourceCameras, BoardURL: down.URL}
	_, bm, err = switchSource(ctx, onCams, cfgPath, false, b, func() {}, schema.BridgeSourceDataSourceBoardManager)
	if err == nil || !strings.Contains(err.Error(), "doesn't answer") {
		t.Fatalf("err = %v, want Board Manager doesn't answer", err)
	}
	if bm == nil || *bm != schema.BridgeSourceResultDataBoardManagerStopped {
		t.Errorf("answer's board_manager after the rollback = %v, want stopped", bm)
	}
	if st, flagged := f.state(); st != "inactive" || !flagged || sourceIn(t, cfgPath) != sourceCameras {
		t.Fatalf("after the rollback: unit %s, flag %v, bridge.toml %s; want it stopped again on the cameras", st, flagged, sourceIn(t, cfgPath))
	}

	// A helper that can't stop it refuses the switch and leaves bridge.toml alone
	os.WriteFile(cfgPath, []byte("source = \"board-manager\"\nboard_url = \"http://board:3180\"\n"), 0o600)
	f2 := newFakeSystemd(t)
	f2.fail = "stop"
	if err := switchErr(ctx, onBM, cfgPath, false, f2.bm(), schema.BridgeSourceDataSourceCameras); err == nil {
		t.Fatal("switched with Board Manager still running")
	}
	if st, flagged := f2.state(); st != "active" || flagged || sourceIn(t, cfgPath) != sourceBoardManager {
		t.Fatalf("after a failed stop: unit %s, flag %v, bridge.toml %s; want it running, unflagged, on Board Manager", st, flagged, sourceIn(t, cfgPath))
	}
}

// Two bridge.source at once: the second is refused rather than racing the first, and says nothing
// of Board Manager, which the first is still moving (run with -race: the first writes its state).
func TestOneSwitchAtATime(t *testing.T) {
	f := newFakeSystemd(t)
	b := f.bm()
	switching.Lock()
	first := make(chan struct{})
	go func() {
		defer close(first)
		defer switching.Unlock()
		b.converge(context.Background(), sourceCameras)
	}()
	var got schema.BridgeSourceResultData
	answerSourceSwitch(context.Background(), Config{Source: sourceBoardManager}, "x", false, b, func() {},
		[]byte(`{"id":"s2","source":"cameras"}`), func(v any) bool {
			got = v.(map[string]any)["data"].(schema.BridgeSourceResultData)
			return true
		}, func() { t.Error("restarted") })
	<-first
	if got.Error == nil || !strings.Contains(*got.Error, "another switch") || got.BoardManager != nil {
		t.Fatalf("answer = %+v, want refused without board_manager", got)
	}
}

func TestDetectBMTarget(t *testing.T) {
	userManager(t)
	// listed: what `systemctl list-unit-files` shows for the system ("") and per user
	lists := func(listed map[string]string) runCmd {
		return func(_ context.Context, name string, args ...string) ([]byte, error) {
			call, err := managerCall(name, args)
			if err != nil {
				return nil, err
			}
			who, _, _ := strings.Cut(call, ": ")
			if !strings.Contains(call, ": ") {
				who = ""
			}
			return []byte(listed[who]), nil
		}
	}
	for _, tc := range []struct {
		name, unit, user string
		listed           map[string]string
		files            []string
		want             bmTarget
		fails            string
	}{
		{"the installer's system unit", "", "", map[string]string{"": "autodarts.service enabled enabled\nautodartsupdater.service enabled enabled\n"}, nil, bmTarget{"autodarts.service", ""}, ""},
		{"a system unit wins over a user's", "auto", "", map[string]string{"": "autodarts.service enabled\n", "pi-user": "autodarts.service enabled\n"}, nil, bmTarget{"autodarts.service", ""}, ""},
		{"the Pi's user unit", "", "", map[string]string{"pi-user": "autodarts.service enabled enabled\n"}, nil, bmTarget{"autodarts.service", "pi-user"}, ""},
		{"a user unit whose manager isn't running", "", "", nil, []string{"off-user"}, bmTarget{}, "enable-linger off-user"},
		{"none installed", "auto", "", nil, nil, bmTarget{}, ""},
		{"two of them", "", "", map[string]string{"": "autodarts.service enabled\nautodarts-2.service enabled\n"}, nil, bmTarget{}, "more than one"},
		{"given", "my-bm.service", "", nil, nil, bmTarget{"my-bm.service", ""}, ""},
		{"given for a user", "autodarts.service", "pi-user", nil, nil, bmTarget{"autodarts.service", "pi-user"}, ""},
		{"given for a user without a manager", "autodarts.service", "off-user", nil, nil, bmTarget{}, "enable-linger off-user"},
		{"turned off", "none", "", map[string]string{"": "autodarts.service enabled\n"}, nil, bmTarget{}, ""},
		{"not a unit name", "autodarts; rm", "", nil, nil, bmTarget{}, "not a service unit"},
		{"not a user name", "autodarts.service", "../root", nil, nil, bmTarget{}, "not a user name"},
	} {
		usersWithUnitFiles = func() []string { return tc.files }
		got, err := detectBMTarget(context.Background(), tc.unit, tc.user, lists(tc.listed))
		if got != tc.want || (err == nil) != (tc.fails == "") || (err != nil && !strings.Contains(err.Error(), tc.fails)) {
			t.Errorf("%s: %v, %v; want %v, error %q", tc.name, got, err, tc.want, tc.fails)
		}
	}
}

func TestInstallAndRemoveBMHelper(t *testing.T) {
	ctx := context.Background()
	root := t.TempDir()
	f := bmHelperFiles{unitDir: filepath.Join(root, "systemd"), flag: filepath.Join(root, "bm", "vision")}
	os.MkdirAll(f.unitDir, 0o755)
	var calls []string
	run := func(_ context.Context, _ string, args ...string) ([]byte, error) {
		calls = append(calls, strings.Join(args, " "))
		return nil, nil
	}
	if err := installBMHelper(ctx, f, "/usr/local/bin/dartcade-bridge", bmTarget{"autodarts.service", ""}, run); err != nil {
		t.Fatal(err)
	}
	helper, _ := os.ReadFile(filepath.Join(f.unitDir, bmHelperUnit))
	if !strings.Contains(string(helper), "ExecStart=/usr/local/bin/dartcade-bridge board-manager-apply --unit autodarts.service\n") {
		t.Errorf("helper unit:\n%s", helper)
	}
	if _, err := os.Stat(filepath.Join(f.unitDir, "autodarts.service.d", bmDropIn)); err != nil {
		t.Error("no drop-in for autodarts.service")
	}
	// Installed again for another unit: the first one's drop-in goes
	if err := installBMHelper(ctx, f, "/usr/local/bin/dartcade-bridge", bmTarget{"other.service", ""}, run); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(f.unitDir, "autodarts.service.d")); !os.IsNotExist(err) {
		t.Error("the old drop-in stayed")
	}
	// Uninstalled while on the cameras: everything goes, and Board Manager starts again
	os.MkdirAll(filepath.Dir(f.flag), 0o755)
	os.WriteFile(f.flag, nil, 0o644)
	calls = nil
	if err := removeBMHelper(ctx, f, run, true); err != nil {
		t.Fatal(err)
	}
	left, _ := filepath.Glob(filepath.Join(f.unitDir, "*"))
	if _, err := os.Stat(f.flag); len(left) > 0 || !os.IsNotExist(err) {
		t.Errorf("left behind %q, flag %v", left, err)
	}
	if !slices.Contains(calls, "start other.service") {
		t.Errorf("calls %q, want Board Manager started again", calls)
	}
	// Nothing installed: nothing to do
	calls = nil
	if err := removeBMHelper(ctx, f, run, true); err != nil || len(calls) > 0 {
		t.Errorf("removing nothing: %v, %q", err, calls)
	}
}

// The Pi's layout: the drop-in goes into the user's own unit dir, written as that user, and the
// root-owned helper unit records the user, so uninstall finds it again.
func TestInstallAndRemoveBMHelperForAUserUnit(t *testing.T) {
	userManager(t)
	ctx := context.Background()
	root := t.TempDir()
	f := bmHelperFiles{unitDir: filepath.Join(root, "systemd"), flag: filepath.Join(root, "bm", "vision")}
	os.MkdirAll(f.unitDir, 0o755)
	var calls [][]string
	run := func(_ context.Context, name string, args ...string) ([]byte, error) {
		calls = append(calls, append([]string{name}, args...))
		return nil, nil
	}
	pi := bmTarget{"autodarts.service", "pi-user"}
	if err := installBMHelper(ctx, f, "/usr/local/bin/dartcade-bridge", pi, run); err != nil {
		t.Fatal(err)
	}
	helper, _ := os.ReadFile(filepath.Join(f.unitDir, bmHelperUnit))
	if !strings.Contains(string(helper), "board-manager-apply --unit autodarts.service --user pi-user\n") {
		t.Errorf("helper unit:\n%s", helper)
	}
	if got, ok := installedTarget(f); !ok || got != pi {
		t.Errorf("installed target %v, %v", got, ok)
	}
	if dirs, _ := filepath.Glob(filepath.Join(f.unitDir, "*.d")); len(dirs) > 0 {
		t.Errorf("a system drop-in for a user unit: %q", dirs)
	}
	asPi := func(prefix ...string) bool {
		return slices.ContainsFunc(calls, func(c []string) bool {
			want := append([]string{"runuser", "-u", "pi-user", "--", "env", "XDG_RUNTIME_DIR=/run/user/1000", "DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1000/bus"}, prefix...)
			return len(c) >= len(want) && slices.Equal(c[:len(want)], want)
		})
	}
	if !asPi("sh", "-c", `mkdir -p "$1" && printf %s "$2" > "$1/$3"`, "sh", "/home/pi-user/.config/systemd/user/autodarts.service.d", bmDropInText(), bmDropIn) {
		t.Errorf("no drop-in written as pi-user: %q", calls)
	}
	if !asPi("systemctl", "--user", "daemon-reload") {
		t.Errorf("pi-user's manager not reloaded: %q", calls)
	}

	os.MkdirAll(filepath.Dir(f.flag), 0o755)
	os.WriteFile(f.flag, nil, 0o644)
	calls = nil
	if err := removeBMHelper(ctx, f, run, true); err != nil {
		t.Fatal(err)
	}
	if !asPi("sh", "-c") || !asPi("systemctl", "--user", "start", "autodarts.service") {
		t.Errorf("uninstall didn't remove pi-user's drop-in and start its Autodarts: %q", calls)
	}
	if left, _ := filepath.Glob(filepath.Join(f.unitDir, "*")); len(left) > 0 {
		t.Errorf("left behind %q", left)
	}
}

// Back to Board Manager from the cameras: the bridge closes its cameras before Autodarts starts, and
// when the switch is refused it ends the run, so the cameras open again on the source it keeps.
func TestSwitchAwayFromTheCamerasReleasesThemFirst(t *testing.T) {
	answerLeaves, bmStartWait, retryEvery = time.Millisecond, 20*time.Millisecond, time.Millisecond
	t.Cleanup(func() { answerLeaves, bmStartWait, retryEvery = time.Second, 45*time.Second, time.Second })
	dir := t.TempDir()
	cfgPath := filepath.Join(dir, "bridge.toml")
	os.WriteFile(cfgPath, []byte("source = \"cameras\"\nboard_url = \"http://board:3180\"\n"), 0o600)
	f := newFakeSystemd(t)
	f.units["autodarts.service"] = "inactive"
	b := f.bm()
	release := func() {
		f.mu.Lock()
		f.calls = append(f.calls, "release cameras")
		f.mu.Unlock()
	}

	answer := func(cfg Config) (schema.BridgeSourceResultData, bool) {
		var got schema.BridgeSourceResultData
		restarted := false
		answerSourceSwitch(context.Background(), cfg, cfgPath, false, b, release, []byte(`{"id":"s1","source":"board-manager"}`),
			func(v any) bool { got = v.(map[string]any)["data"].(schema.BridgeSourceResultData); return true },
			func() { restarted = true })
		return got, restarted
	}

	down := httptest.NewServer(http.NotFoundHandler())
	down.Close()
	got, restarted := answer(Config{Source: sourceCameras, BoardURL: down.URL})
	if got.Error == nil || !restarted {
		t.Fatalf("refused switch: %+v, restarted %v; want an error and the run started again on the cameras", got, restarted)
	}
	if len(f.calls) < 3 || f.calls[0] != "release cameras" || f.calls[2] != "systemctl start autodarts.service" {
		t.Errorf("calls %q: want the cameras released before Autodarts starts", f.calls)
	}

	// A switch that is refused before anything happens leaves the cameras alone
	f.calls = nil
	answerSourceSwitch(context.Background(), Config{Source: sourceCameras}, cfgPath, true, b, release, []byte(`{"id":"s2","source":"board-manager"}`),
		func(any) bool { return true }, func() { t.Error("restarted a pinned source") })
	if len(f.calls) > 0 {
		t.Errorf("a pinned source ran %q", f.calls)
	}
}

// On the Pi the bridge couldn't ask systemd at all (its dynamic user doesn't resolve without
// libnss-systemd, so dbus-daemon drops it): it reads only the helper's answer file, and only the
// answer to its own request counts, not one left from an earlier request.
func TestConvergeTakesOnlyTheAnswerToItsOwnRequest(t *testing.T) {
	f := newFakeSystemd(t)
	b := f.bm()
	os.MkdirAll(filepath.Dir(b.result), 0o755)
	os.WriteFile(b.result, []byte("01OLDREQUEST ok\n"), 0o644)
	f.mu.Lock()
	f.fail = "stop"
	f.mu.Unlock()
	if err := b.converge(context.Background(), sourceCameras); err == nil {
		t.Fatal("took an earlier request's ok for this one")
	}
	raw, _ := os.ReadFile(b.result)
	if strings.HasPrefix(string(raw), "01OLDREQUEST") || !strings.Contains(string(raw), " failed systemctl stop autodarts.service") {
		t.Errorf("result file %q, want this request's failure with its reason", raw)
	}
}

// On the Pi a start that failed had Autodarts' unit retry until its start limit (5 in 60 s); the
// switch's Retry a moment later must still start it.
func TestConvergeStartsAUnitAtItsStartLimit(t *testing.T) {
	f := newFakeSystemd(t)
	f.units["autodarts.service"] = "start-limit"
	if err := f.bm().converge(context.Background(), sourceBoardManager); err != nil {
		t.Fatal(err)
	}
	if st, _ := f.state(); st != "active" {
		t.Errorf("unit %s, want it started", st)
	}
}
