package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"dartcade/bridge/internal/schema"
	"github.com/charmbracelet/log"
	"github.com/oklog/ulid/v2"
)

// A Linux service install stops and starts Board Manager's systemd unit for a source switch
// through a root helper (docs/superpowers/specs/2026-12-30-bm-vision-switch-design.md): the bridge
// writes the source it wants to bmRequestName in its state dir, a path unit runs bmHelperUnit as
// root, and that converges the one unit named in its own unit file (a system unit, or a user's
// unit in that user's systemd --user manager, as on a Raspberry Pi where Autodarts runs as the
// desktop user with lingering on). The bridge never names the unit to root, and never runs
// anything as root itself.
const (
	bmHelperUnit  = serviceName + "-bm.service"
	bmPathUnit    = serviceName + "-bm.path"
	bmRequestName = "board-manager"
	bmDropIn      = "50-" + serviceName + ".conf"
	// The service's state dir as root sees it: DynamicUser keeps it under /var/lib/private
	bmRequestPath = "/var/lib/private/" + serviceName + "/" + bmRequestName
	// Present while the cameras are the source: the drop-in keeps Board Manager's unit from starting
	bmFlagDir  = "/var/lib/" + serviceName + "-bm"
	bmFlagPath = bmFlagDir + "/vision"
	// The helper's answer, "<request id> ok" or "<request id> failed <why>", which the bridge reads:
	// a file, as the bridge can't ask systemd over D-Bus (a dynamic user that doesn't resolve, as on
	// Raspberry Pi OS without libnss-systemd, is dropped by dbus-daemon)
	bmResultName = "result"
)

// runCmd runs a command and returns what it printed; a fake in tests.
type runCmd func(ctx context.Context, name string, args ...string) ([]byte, error)

func execCmd(ctx context.Context, name string, args ...string) ([]byte, error) {
	return exec.CommandContext(ctx, name, args...).CombinedOutput()
}

// unitNameRe is a service unit name systemd takes, nothing a shell or a path could make more of.
var unitNameRe = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9@._-]{0,200}\.service$`)

// bmUnit is Board Manager's unit as the bridge asks for it, on a managed install.
type bmUnit struct {
	unit    string // Board Manager's unit, from the service's own command line
	request string // the file the helper reads
	result  string // the file the helper answers in
	poll    time.Duration
}

// managedBM is the Board Manager unit the bridge manages, or nil: only the installed service
// (systemd's STATE_DIRECTORY) with a unit from its command line.
func managedBM(unit string) *bmUnit {
	dir := os.Getenv("STATE_DIRECTORY")
	if unit == "" || dir == "" || strings.Contains(dir, ":") {
		return nil
	}
	return &bmUnit{unit: unit, request: filepath.Join(dir, bmRequestName), result: filepath.Join(bmFlagDir, bmResultName), poll: 250 * time.Millisecond}
}

// bmHelperTimeout bounds one converge: stopping Board Manager takes about 10 s.
const bmHelperTimeout = 30 * time.Second

// converge has the helper put Board Manager's unit where source wants it (stopped for the
// cameras, running for Board Manager) and waits for it: nil once the unit is there.
func (b *bmUnit) converge(ctx context.Context, source string) error {
	ctx, cancel := context.WithTimeout(ctx, bmHelperTimeout)
	defer cancel()
	id := ulid.Make().String()
	// One write of a short line: the helper never reads half of it
	if err := os.WriteFile(b.request, []byte(id+" "+source+"\n"), 0o600); err != nil {
		return fmt.Errorf("asking for Board Manager's unit: %w", err)
	}
	for {
		select {
		case <-ctx.Done():
			return fmt.Errorf("the helper that stops and starts %s didn't answer in %s: see journalctl -u %s", b.unit, bmHelperTimeout, bmHelperUnit)
		case <-time.After(b.poll):
		}
		raw, _ := os.ReadFile(b.result) // missing until the helper's first answer
		answer, why, _ := strings.Cut(strings.TrimSpace(string(raw)), " ")
		if answer != id {
			continue // an older request's answer, or none yet
		}
		if why == "ok" {
			return nil
		}
		verb := "start"
		if source == sourceCameras {
			verb = "stop"
		}
		return fmt.Errorf("Autodarts (%s) didn't %s: %s", b.unit, verb, strings.TrimPrefix(why, "failed "))
	}
}

// bmStateFor is where a converge on source that succeeded left Board Manager's unit: the helper's
// success is the only word on it, as the bridge can't read a user's manager.
func bmStateFor(source string) *schema.BridgeSourceResultDataBoardManager {
	st := schema.BridgeSourceResultDataBoardManagerRunning
	if source == sourceCameras {
		st = schema.BridgeSourceResultDataBoardManagerStopped
	}
	return &st
}

// userNameRe is a login name, nothing a shell or a path could make more of.
var userNameRe = regexp.MustCompile(`^[a-z_][a-z0-9_-]{0,31}$`)

// bmTarget is Board Manager's unit and the manager that runs it: the system's (user ""), or the
// systemd --user manager of user.
type bmTarget struct{ unit, user string }

func (t bmTarget) String() string {
	if t.user == "" {
		return t.unit
	}
	return t.unit + " (user " + t.user + ")"
}

func (t bmTarget) check() error {
	if !unitNameRe.MatchString(t.unit) {
		return fmt.Errorf("not a service unit: %q", t.unit)
	}
	if t.user != "" && !userNameRe.MatchString(t.user) {
		return fmt.Errorf("not a user name: %q", t.user)
	}
	return nil
}

// helperArgs is how the helper's unit names the target to board-manager-apply.
func (t bmTarget) helperArgs() string {
	if t.user == "" {
		return "--unit " + t.unit
	}
	return "--unit " + t.unit + " --user " + t.user
}

// userDirs is a user's home and the runtime dir of their systemd --user manager; an error when
// that manager isn't running. A fake in tests.
var userDirs = func(name string) (home, runtime string, err error) {
	u, err := user.Lookup(name)
	if err != nil {
		return "", "", err
	}
	runtime = "/run/user/" + u.Uid
	if _, err := os.Stat(runtime + "/bus"); err != nil {
		return u.HomeDir, "", fmt.Errorf("the systemd user manager of %s isn't running, so nothing can stop or start its Autodarts: turn lingering on (sudo loginctl enable-linger %s) and run the install again", name, name)
	}
	return u.HomeDir, runtime, nil
}

// asUser runs a command as user with their user manager's bus, so `systemctl --user` reaches it
// (runuser, not systemctl -M: systemd before 248, Raspberry Pi OS bullseye, has no -M user@).
func asUser(ctx context.Context, run runCmd, name string, args ...string) ([]byte, error) {
	_, runtime, err := userDirs(name)
	if err != nil {
		return nil, err
	}
	return run(ctx, "runuser", append([]string{"-u", name, "--", "env", "XDG_RUNTIME_DIR=" + runtime, "DBUS_SESSION_BUS_ADDRESS=unix:path=" + runtime + "/bus"}, args...)...)
}

// systemctl runs systemctl args on the target's manager.
func (t bmTarget) systemctl(ctx context.Context, run runCmd, args ...string) error {
	if t.user == "" {
		return systemctl(ctx, run, args...)
	}
	out, err := asUser(ctx, run, t.user, append([]string{"systemctl", "--user"}, args...)...)
	if err != nil {
		return fmt.Errorf("systemctl --user %s as %s: %w: %s", strings.Join(args, " "), t.user, err, strings.TrimSpace(string(out)))
	}
	return nil
}

// runBoardManagerApply is `dartcade-bridge board-manager-apply --unit <unit> [--user <user>]`, the root helper.
func runBoardManagerApply(argv []string) error {
	fs := flag.NewFlagSet("board-manager-apply", flag.ExitOnError)
	unit := fs.String("unit", "", "Board Manager's systemd unit")
	usr := fs.String("user", "", "the user whose systemd --user manager runs it; empty: a system unit")
	fs.Parse(argv)
	return applyBoardManager(context.Background(), bmTarget{*unit, *usr}, bmRequestPath, bmFlagPath, execCmd)
}

// applyBoardManager converges t on the source the bridge wrote to request: for the cameras the
// flag (which keeps it from starting) and a stop, for Board Manager no flag and a start. It acts
// on t alone, and takes nothing from the request but one of the two words.
// Its answer goes to the result file beside the flag, in the helper's own directory.
func applyBoardManager(ctx context.Context, t bmTarget, request, flagPath string, run runCmd) (err error) {
	if err := t.check(); err != nil {
		return err
	}
	raw, err := readRequest(request)
	if err != nil {
		return fmt.Errorf("reading %s: %w", request, err)
	}
	fields := strings.Fields(string(raw))
	if len(fields) != 2 || !requestIDRe.MatchString(fields[0]) {
		return fmt.Errorf("refused a malformed request in %s", request)
	}
	if err := os.MkdirAll(filepath.Dir(flagPath), 0o755); err != nil {
		return err
	}
	defer func() {
		answer := fields[0] + " ok\n"
		if err != nil {
			answer = fields[0] + " failed " + strings.Join(strings.Fields(err.Error()), " ") + "\n"
		}
		if werr := writeRoot(filepath.Join(filepath.Dir(flagPath), bmResultName), answer); werr != nil && err == nil {
			err = werr
		}
	}()
	switch fields[1] {
	case sourceCameras:
		if err := os.WriteFile(flagPath, nil, 0o644); err != nil {
			return err
		}
		err = t.systemctl(ctx, run, "stop", t.unit)
	case sourceBoardManager:
		if err := os.Remove(flagPath); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		// A start that failed a moment ago (the switch's Retry after a rollback) may have left the
		// unit at its start limit (Autodarts' own unit: 5 starts in 60 s), which refuses the next start
		_ = t.systemctl(ctx, run, "reset-failed", t.unit)
		err = t.systemctl(ctx, run, "start", t.unit)
	default:
		return fmt.Errorf("refused a request for %q in %s", fields[1], request)
	}
	if err == nil {
		log.Info("board manager unit converged", "unit", t.unit, "user", t.user, "source", fields[1], "request", fields[0])
	}
	return err
}

func systemctl(ctx context.Context, run runCmd, args ...string) error {
	if out, err := run(ctx, "systemctl", args...); err != nil {
		return fmt.Errorf("systemctl %s: %w: %s", strings.Join(args, " "), err, strings.TrimSpace(string(out)))
	}
	return nil
}

// maxRequest is more than "<ulid> board-manager\n" needs.
const maxRequest = 128

// requestIDRe is a request id the bridge writes (a ULID), which the answer repeats.
var requestIDRe = regexp.MustCompile(`^[0-9A-Za-z]{1,40}$`)

// writeRoot replaces path in the helper's own directory with text, readable by the bridge: a
// temporary file renamed over it, so the bridge never reads half an answer.
func writeRoot(path, text string) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), ".result-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.WriteString(text); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Chmod(0o644); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

// --- install ----------------------------------------------------------------------------------

// bmHelperFiles is where the install puts the helper: systemd's unit dir, a root in tests.
type bmHelperFiles struct {
	unitDir string // /etc/systemd/system
	flag    string // bmFlagPath
}

var systemBMFiles = bmHelperFiles{unitDir: "/etc/systemd/system", flag: bmFlagPath}

// detectBMTarget is the Board Manager unit to manage for --board-manager-unit and
// --board-manager-user: the ones given, nothing for "none", else the one autodarts*.service there
// is, among the system's units first, then among the user units of every running user manager
// (Autodarts' installer makes autodarts.service; its updater is no Board Manager).
func detectBMTarget(ctx context.Context, unit, usr string, run runCmd) (bmTarget, error) {
	switch unit {
	case "none":
		return bmTarget{}, nil
	case "", "auto":
	default:
		t := bmTarget{unit, usr}
		if err := t.check(); err != nil {
			return bmTarget{}, fmt.Errorf("--board-manager-unit/--board-manager-user: %w", err)
		}
		if usr != "" {
			if _, _, err := userDirs(usr); err != nil {
				return bmTarget{}, err
			}
		}
		return t, nil
	}
	list := []string{"list-unit-files", "--type=service", "--no-legend", "--plain", "autodarts*.service"}
	out, err := run(ctx, "systemctl", list...)
	if err != nil {
		return bmTarget{}, nil // no systemctl to ask: nothing to manage
	}
	found := unitsIn(out, "")
	if len(found) == 0 {
		for _, name := range userManagers() {
			if out, err := asUser(ctx, run, name, append([]string{"systemctl", "--user"}, list...)...); err == nil {
				found = append(found, unitsIn(out, name)...)
			}
		}
	}
	switch len(found) {
	case 1:
		return found[0], nil
	case 0:
		// A user unit whose manager isn't running can't be listed: say what's missing
		for _, name := range usersWithUnitFiles() {
			if _, _, err := userDirs(name); err != nil {
				return bmTarget{}, err
			}
		}
		return bmTarget{}, nil
	}
	names := make([]string, len(found))
	for i, t := range found {
		names[i] = t.String()
	}
	return bmTarget{}, fmt.Errorf("found more than one Board Manager unit (%s): pass --board-manager-unit (and --board-manager-user for a user unit) with the one to manage, or --board-manager-unit none", strings.Join(names, ", "))
}

func unitsIn(out []byte, usr string) []bmTarget {
	var found []bmTarget
	for _, line := range strings.Split(string(out), "\n") {
		name, _, _ := strings.Cut(strings.TrimSpace(line), " ")
		if unitNameRe.MatchString(name) && !strings.Contains(name, "updater") {
			found = append(found, bmTarget{name, usr})
		}
	}
	return found
}

// userManagers is the users whose systemd --user manager runs (a session or lingering): each
// /run/user/<uid>. A fake in tests.
var userManagers = func() []string {
	dirs, _ := os.ReadDir("/run/user")
	var names []string
	for _, d := range dirs {
		if u, err := user.LookupId(d.Name()); err == nil && userNameRe.MatchString(u.Username) {
			names = append(names, u.Username)
		}
	}
	return names
}

// usersWithUnitFiles is the users with an autodarts*.service of their own under /home, running or
// not. A fake in tests.
var usersWithUnitFiles = func() []string {
	var names []string
	for _, pattern := range []string{"/home/*/.config/systemd/user/autodarts*.service", "/home/*/.local/share/systemd/user/autodarts*.service"} {
		paths, _ := filepath.Glob(pattern)
		for _, p := range paths {
			if name := strings.Split(strings.TrimPrefix(p, "/home/"), "/")[0]; userNameRe.MatchString(name) && !slices.Contains(names, name) {
				names = append(names, name)
			}
		}
	}
	return names
}

func bmPathUnitText() string {
	return `[Unit]
Description=Dartcade bridge: watch for a Board Manager request

[Path]
PathModified=` + bmRequestPath + `
Unit=` + bmHelperUnit + `

[Install]
WantedBy=multi-user.target
`
}

func bmHelperUnitText(exe string, t bmTarget) string {
	return `[Unit]
Description=Dartcade bridge: stop or start ` + t.String() + ` for the board's source

[Service]
Type=oneshot
ExecStart=` + exe + ` board-manager-apply ` + t.helperArgs() + `
`
}

func bmDropInText() string {
	return `# Board Manager stays stopped while the Dartcade bridge scores from its own cameras.
[Unit]
ConditionPathExists=!` + bmFlagPath + `
`
}

// installedTarget is the target the installed helper names on its command line, the root-owned
// record of what the install set up; false when there is no helper.
func installedTarget(f bmHelperFiles) (bmTarget, bool) {
	raw, err := os.ReadFile(filepath.Join(f.unitDir, bmHelperUnit))
	if err != nil {
		return bmTarget{}, false
	}
	var t bmTarget
	for _, line := range strings.Split(string(raw), "\n") {
		if cmd, ok := strings.CutPrefix(line, "ExecStart="); ok {
			fields := strings.Fields(cmd)
			for i := 0; i+1 < len(fields); i++ {
				switch fields[i] {
				case "--unit":
					t.unit = fields[i+1]
				case "--user":
					t.user = fields[i+1]
				}
			}
		}
	}
	return t, t.check() == nil
}

// The drop-in of a user unit lives in that user's own unit dir, written and removed as that user
// (root never writes into a home)
func userDropInDir(t bmTarget) (string, error) {
	home, _, err := userDirs(t.user)
	if err != nil {
		return "", err
	}
	return filepath.Join(home, ".config/systemd/user", t.unit+".d"), nil
}

func writeDropIn(ctx context.Context, f bmHelperFiles, t bmTarget, run runCmd) error {
	if t.user == "" {
		dir := filepath.Join(f.unitDir, t.unit+".d")
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
		return os.WriteFile(filepath.Join(dir, bmDropIn), []byte(bmDropInText()), 0o644)
	}
	dir, err := userDropInDir(t)
	if err != nil {
		return err
	}
	out, err := asUser(ctx, run, t.user, "sh", "-c", `mkdir -p "$1" && printf %s "$2" > "$1/$3"`, "sh", dir, bmDropInText(), bmDropIn)
	if err != nil {
		return fmt.Errorf("writing %s/%s as %s: %w: %s", dir, bmDropIn, t.user, err, strings.TrimSpace(string(out)))
	}
	return nil
}

func removeDropIn(ctx context.Context, f bmHelperFiles, t bmTarget, run runCmd) error {
	if t.user == "" {
		dir := filepath.Join(f.unitDir, t.unit+".d")
		if err := os.Remove(filepath.Join(dir, bmDropIn)); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		_ = os.Remove(dir) // only when empty
		return nil
	}
	dir, err := userDropInDir(t)
	if err != nil {
		return err
	}
	_, err = asUser(ctx, run, t.user, "sh", "-c", `rm -f "$1/$2" && rmdir "$1" 2>/dev/null; true`, "sh", dir, bmDropIn)
	return err
}

// installBMHelper sets up the helper for t (after removing any earlier one), so the service
// started with --board-manager-unit can switch it.
func installBMHelper(ctx context.Context, f bmHelperFiles, exe string, t bmTarget, run runCmd) error {
	if err := removeBMHelper(ctx, f, run, false); err != nil {
		return err
	}
	for path, text := range map[string]string{
		filepath.Join(f.unitDir, bmPathUnit):   bmPathUnitText(),
		filepath.Join(f.unitDir, bmHelperUnit): bmHelperUnitText(exe, t),
	} {
		if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
			return err
		}
	}
	if err := writeDropIn(ctx, f, t, run); err != nil {
		return err
	}
	if t.user != "" {
		if err := t.systemctl(ctx, run, "daemon-reload"); err != nil {
			return err
		}
	}
	if err := systemctl(ctx, run, "daemon-reload"); err != nil {
		return err
	}
	return systemctl(ctx, run, "enable", "--now", bmPathUnit)
}

// removeBMHelper takes the helper away, and the flag with it: a Board Manager it kept stopped
// starts again when restart (uninstall: the bridge is going away). What to remove comes from the
// installed helper's own command line.
func removeBMHelper(ctx context.Context, f bmHelperFiles, run runCmd, restart bool) error {
	t, installed := installedTarget(f)
	_, flagErr := os.Stat(f.flag)
	if !installed && flagErr != nil {
		return nil
	}
	_ = systemctl(ctx, run, "disable", "--now", bmPathUnit)
	for _, path := range []string{filepath.Join(f.unitDir, bmPathUnit), filepath.Join(f.unitDir, bmHelperUnit), f.flag, filepath.Join(filepath.Dir(f.flag), bmResultName)} {
		if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
	}
	_ = os.Remove(filepath.Dir(f.flag)) // only when empty
	if installed {
		if err := removeDropIn(ctx, f, t, run); err != nil {
			fmt.Println("Could not remove Board Manager's drop-in:", err)
		} else if t.user != "" {
			_ = t.systemctl(ctx, run, "daemon-reload")
		}
	}
	if err := systemctl(ctx, run, "daemon-reload"); err != nil {
		return err
	}
	if restart && installed && flagErr == nil {
		if err := t.systemctl(ctx, run, "start", t.unit); err != nil {
			fmt.Println("Could not start Board Manager again:", err)
		}
	}
	return nil
}
