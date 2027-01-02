package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"runtime/debug"
	"slices"
	"sync"
	"sync/atomic"
	"time"

	"dartcade/bridge/internal/bigscreen"
	"dartcade/bridge/internal/bm"
	"dartcade/bridge/internal/camera"
	"dartcade/bridge/internal/diag"
	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
	"dartcade/bridge/internal/telemetry"
	"dartcade/bridge/internal/transport"
	"dartcade/bridge/internal/update"
	"dartcade/bridge/internal/wled"
	"github.com/charmbracelet/log"
	"github.com/kardianos/service"
	"github.com/oklog/ulid/v2"
)

// version is stamped at build time via -ldflags "-X main.version=vX.Y.Z".
var version = "dev"

// commit is optionally stamped via -ldflags "-X main.commit=<sha>[-dirty]" for
// builds that can't see .git (e.g. Docker). Otherwise Go's embedded VCS info is used.
var commit = ""

// buildVersion is the version the bridge reports: the stamped tag for releases,
// or "dev+<sha>[-dirty]" for untagged builds so they can be told apart.
func buildVersion() string {
	if version != "dev" {
		return version
	}
	rev := commit
	if rev == "" {
		rev = vcsRevision()
	}
	if rev == "" {
		return version
	}
	return version + "+" + rev
}

// vcsRevision returns the short commit (plus "-dirty") embedded by go build.
func vcsRevision() string {
	info, ok := debug.ReadBuildInfo()
	if !ok {
		return ""
	}
	var rev string
	var dirty bool
	for _, s := range info.Settings {
		switch s.Key {
		case "vcs.revision":
			rev = s.Value
		case "vcs.modified":
			dirty = s.Value == "true"
		}
	}
	if len(rev) > 7 {
		rev = rev[:7]
	}
	if rev != "" && dirty {
		rev += "-dirty"
	}
	return rev
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "version" {
		fmt.Println(buildVersion())
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "apply-update" {
		runApplyUpdate(os.Args[2:])
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "big-screen-helper" {
		runBigScreenHelper(os.Args[2:])
		return
	}
	if len(os.Args) > 1 && os.Args[1] == bigscreen.HelperFileCommand {
		if err := bigscreen.RunHelperFile(os.Args[2:]); err != nil {
			log.Fatal(err)
		}
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "board-manager-apply" {
		if err := runBoardManagerApply(os.Args[2:]); err != nil {
			log.Fatal(err)
		}
		return
	}
	if len(os.Args) > 1 && os.Args[1] == "replay" {
		runReplay(os.Args[2:])
		return
	}
	if len(os.Args) > 1 && (os.Args[1] == "install" || os.Args[1] == "uninstall") {
		if err := runServiceCommand(os.Args[1], os.Args[2:]); err != nil {
			log.Fatal(err)
		}
		return
	}

	fs := flag.NewFlagSet("bridge", flag.ExitOnError)
	boardURL := fs.String("board-url", "", "Board Manager base URL (e.g. http://192.168.1.10:3180)")
	backendURL := fs.String("backend-url", "", "Backend URL (e.g. wss://host; default: "+defaultBackendURL+")")
	bridgeID := fs.String("bridge-id", "", "Stable bridge identifier (auto-generated if empty)")
	logLevel := fs.String("log-level", "", "Log level: debug, info, warn, error")
	verbose := fs.Bool("verbose", false, "Verbose (debug-level) logging")
	token := fs.String("token", "", "Bridge authentication token (skips pairing if set)")
	installToken := fs.String("install-token", "", "One-time token from the dashboard's install command (also DARTCADE_INSTALL_TOKEN); the bridge pairs itself with it")
	configDir := fs.String("config-dir", "", "Directory holding bridge.toml (also DARTCADE_CONFIG_DIR; default: OS user config dir)")
	helperAddr := fs.String("helper-addr", bigscreen.DefaultAddr, "Address the big-screen helper connects to")
	source := fs.String("source", "", "Where the board's events come from: board-manager (default) or cameras, the bridge's own scored by dartcade-vision")
	cameras := fs.String("cameras", "", "With --source cameras: comma-separated cameras as dartcade-vision-station --list shows them, in scoring order (default: all)")
	cameraFPS := fs.String("camera-fps", "", "With --source cameras: shots a second per camera (default 30; 15 for a Raspberry Pi)")
	background := fs.Bool("background", false, "Run in the desktop session as the session install starts it: log to bridge.log beside bridge.toml and update itself")
	visionBin := fs.String("vision-bin", "", "With --source cameras: the dartcade-vision binary (default: next to the bridge, else on the PATH)")
	bmUnitFlag := fs.String("board-manager-unit", "", "Board Manager's systemd unit, which a source switch stops and starts (set by the service install)")
	fs.Parse(os.Args[1:])
	if *background {
		os.Setenv(update.EnvVar, "1")
	}
	// In the desktop session: started there by hand, or by the session install
	inSession := service.Interactive() || *background

	// Resolve the config path once; it's where bridge.toml is read and where
	// the token + bridge_id are persisted. Mount this dir as a volume to keep a
	// paired bridge paired across container restarts.
	cfgPath, _ := configFilePath(*configDir)

	overrides := map[string]string{
		"board_url":     *boardURL,
		"backend_url":   *backendURL,
		"bridge_id":     *bridgeID,
		"log_level":     *logLevel,
		"token":         *token,
		"install_token": *installToken,
		"source":        *source,
		"cameras":       *cameras,
		"vision_bin":    *visionBin,
		"camera_fps":    *cameraFPS,
	}
	cfg, err := loadConfig(overrides, cfgPath)
	if err != nil {
		log.Fatal("config error", "err", err)
	}
	// Only the service's command line names it (its install), never bridge.toml
	bmu := managedBM(*bmUnitFlag)

	level := cfg.LogLevel
	if *verbose {
		level = "debug"
	}
	setLogLevel(level)

	out := os.Stdout
	var logOut io.Writer = os.Stderr
	if (*background || runtime.GOOS == "windows" && !service.Interactive()) && cfgPath != "" {
		if f, err := openServiceLog(cfgPath); err == nil {
			out = f
			logOut = f
		}
	}
	// The bridge's warnings and counters go to the backend too, unless the owner turned it off
	var tel *telemetry.Recorder
	if cfg.BridgeTelemetry != "off" {
		tel = telemetry.New(time.Now())
		logOut = io.MultiWriter(logOut, tel)
	}
	log.SetOutput(logOut)
	slog.SetDefault(slog.New(log.Default())) // dartcade-vision logs with slog
	con := newConsole(out)
	con.banner(buildVersion())
	log.Debug("autodarts-bridge starting", "bridge_id", cfg.BridgeID)

	// The source the app can't change: a flag or the environment wins over bridge.toml
	pinned := *source != "" || os.Getenv("DARTCADE_SOURCE") != ""
	prog := &program{run: func(ctx context.Context) {
		if ownsHelper(runtime.GOOS, inSession, *background, cfg.Source) {
			go runHelperInProcess(ctx, *helperAddr)
		}
		for run(ctx, cfg, cfgPath, pinned, bmu, inSession, con, *helperAddr, tel) {
			// the app switched the source in bridge.toml: start again on it
			if cfg, err = loadConfig(overrides, cfgPath); err != nil {
				log.Error("config error", "err", err)
				return
			}
		}
	}}
	if *background {
		prog.relaunch = relaunchSession
	}
	svc, err := service.New(prog, serviceConfig(nil))
	if err != nil {
		log.Fatal("service error", "err", err)
	}
	if err := svc.Run(); err != nil {
		log.Fatal("service error", "err", err)
	}
}

// run is the bridge itself: it blocks until ctx is cancelled, or until the app switched the source
// (true: run again on the new one). bmu is the Board Manager unit a switch stops and starts, nil
// when the owner does. tel is nil when telemetry is off.
func run(ctx context.Context, cfg Config, cfgPath string, pinned bool, bmu *bmUnit, inSession bool, con *console, helperAddr string, tel *telemetry.Recorder) bool {
	// Ended early by an update: program.Start then exits for the service manager to start the new binary
	ctx, restart := context.WithCancel(ctx)
	defer restart()
	bootID := ulid.Make().String()
	paths := &diag.Paths{}
	if bmu != nil {
		// Only one of the two runs: a boot, a crash mid-switch or a fall back all end up here
		if err := bmu.converge(ctx, cfg.Source); err != nil {
			log.Warn("could not set Board Manager's unit for the source", "source", cfg.Source, "err", err)
		}
	}
	var src source
	if cfg.Source == sourceCameras {
		// Once, then idle until stopped: an exit would have the service manager restart it every 10 s
		if err := camerasAsService(runtime.GOOS, inSession); err != nil {
			log.Error("cannot score from the cameras", "err", err)
			<-ctx.Done()
			return false
		}
		var again bool
		if src, again = openCameraSource(ctx, cfg, cfgPath); again {
			return true
		}
	} else {
		src = openBoardManager(ctx, cfg.BoardURL, con, paths)
	}

	// A saved token wins: the install token is single-use, so once spent it is just left in the config
	if cfg.Token == "" && cfg.InstallToken != "" {
		tok, err := exchangeInstallToken(ctx, cfg)
		switch {
		case errors.Is(err, errInstallTokenRefused):
			log.Warn("the install token was already used or has expired, falling back to a pairing code; get a new command from the dashboard to skip it")
		case ctx.Err() != nil:
			return false
		case err != nil:
			log.Fatal("install token exchange failed", "err", err)
		default:
			cfg.Token = tok
			if cfgPath != "" {
				if err := persistToken(cfgPath, cfg.Token); err != nil {
					log.Warn("could not persist token — the bridge will need a new install token on restart", "path", cfgPath, "err", err)
				}
			}
			con.pairedOK()
		}
	}

	if cfg.Token == "" {
		pairedToken, err := runPairing(ctx, cfg, con)
		if ctx.Err() != nil {
			return false
		}
		if err != nil {
			log.Fatal("pairing failed", "err", err)
		}
		cfg.Token = pairedToken
		if cfgPath != "" {
			if err := persistToken(cfgPath, cfg.Token); err != nil {
				log.Warn("could not persist token — the bridge will re-pair on restart",
					"path", cfgPath, "err", err)
			}
		}
		con.pairedOK()
	}

	updater := newUpdater(cfgPath)
	setup := diag.Setup{
		BridgeVersion: buildVersion(),
		BoardURL:      cfg.BoardURL,
		Service:       !inSession,
		Started:       time.Now(),
	}
	trCfg := transport.Config{
		BackendURL:    cfg.BackendURL,
		Token:         cfg.Token,
		BridgeID:      cfg.BridgeID,
		BootID:        bootID,
		BridgeVersion: buildVersion(),
		OutboxPath:    outboxPath(cfgPath),
		Updatable:     updater.Unavailable == "",
		BoardManager:  schema.BridgeHelloDataBoardManagerManual,
	}
	if bmu != nil {
		trCfg.BoardManager = schema.BridgeHelloDataBoardManagerManaged
	}
	src.describe(&trCfg, &setup)
	tr := transport.New(trCfg)
	src.attach(ctx, tr)
	send := func(v any) { tr.SendMessage(v) }
	lights := wled.New(send)
	defer lights.Close()
	browser := wled.ZeroconfBrowser()
	lights.SetBrowser(browser) // lets a device that changed IP (a MAC mismatch or a dial error) trigger its own rescan
	updater.Send, updater.Restart = send, func() {
		restarting.Store(true)
		restart()
	}
	bigScreen := &bigscreen.Service{Addr: helperAddr, Version: buildVersion(), Send: func(kind string, data any) bool {
		return tr.SendMessage(map[string]any{"kind": kind, "data": data})
	}}
	// Waited for before run returns, so a run on a switched source can listen and connect again
	var wg sync.WaitGroup
	defer wg.Wait()
	wg.Add(2)
	go func() {
		defer wg.Done()
		if err := bigScreen.Run(ctx); err != nil {
			log.Warn("big-screen helper socket unavailable", "err", err)
		}
	}()
	var switched atomic.Bool
	// A source switch under way keeps the run (and its connection) until it answered, even when its
	// source stopped: a switch away from the cameras closes them first
	var switches sync.WaitGroup
	tr.OnMessage(func(kind string, data json.RawMessage) {
		if bigScreen.Handle(kind, data) {
			return
		}
		switch kind {
		case "bm.request":
			relayBM(ctx, src, tr.SendMessage, data, func() {
				switched.Store(true)
				restart()
			})
			return
		case "vision.request":
			var req schema.VisionRequestData
			if err := json.Unmarshal(data, &req); err != nil {
				log.Debug("vision.request: malformed, dropped", "err", err)
				return
			}
			src.vision(ctx, req, tr.SendMessage)
			return
		case "samples.collect":
			var req schema.SamplesCollectData
			if err := json.Unmarshal(data, &req); err != nil {
				log.Debug("samples.collect: malformed, dropped", "err", err)
				return
			}
			src.collectSamples(req.Enabled)
			return
		case "bridge.update":
			updater.Handle(ctx, data)
			return
		case "cameras.configure":
			go src.configureCameras(ctx, data, func() {
				switched.Store(true)
				restart()
			})
			return
		case "bridge.source":
			switches.Add(1)
			go func() {
				defer switches.Done()
				answerSourceSwitch(ctx, cfg, cfgPath, pinned, bmu, src.releaseCameras, data, tr.SendMessage, func() {
					switched.Store(true)
					restart()
				})
			}()
			return
		}
		lights.Handle(ctx, browser, kind, data)
	})

	// And on every (re)connect, so viewers see the board after a restart without waiting for a dart.
	// WLEDs are only scanned when a user asks (wled.scan), never on a timer or a connect.
	reportDiagnostics := func() {
		tr.SendMessage(map[string]any{"kind": "bridge.diagnostics", "data": paths.Data(setup)})
	}
	tr.OnConnect(func() {
		bigScreen.Announce()
		src.onConnect(ctx)
		go reportDiagnostics()
	})
	if tel != nil {
		go flushTelemetry(ctx, tel, paths, tr)
	}
	go func() {
		tick := time.NewTicker(diagnosticsEvery)
		defer tick.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
				reportDiagnostics()
			}
		}
	}()

	go func() {
		defer wg.Done()
		if err := tr.Start(ctx); err != nil && ctx.Err() == nil {
			log.Error("transport stopped", "err", err)
		}
	}()

	eventCh := make(chan []differ.Event, 256)
	go func() {
		for evs := range eventCh {
			seq := tr.Send(evs)
			if tel != nil {
				tel.Events(evs)
			}
			src.afterBatch(ctx, seq, evs)
		}
	}()

	if err := src.Run(ctx, eventCh); err != nil && ctx.Err() == nil {
		log.Error("source stopped", "source", cfg.Source, "err", err)
	}
	switches.Wait()
	restart() // a source that stopped on its own takes the rest down too
	if switched.Load() {
		log.Info("starting again on the new settings")
		return true
	}
	log.Info("shutting down")
	return false
}

// source is where the board's events come from: Board Manager or the bridge's own cameras. Run
// sends event batches on eventCh until ctx ends or the source stops. It is eventCh's only sender,
// so it closes it when it returns.
// The other methods are what else the source adds to the bridge.
type source interface {
	Run(ctx context.Context, eventCh chan<- []differ.Event) error
	// describe adds what the source knows about the board to the backend's hello and diagnostics.
	describe(trCfg *transport.Config, setup *diag.Setup)
	// attach readies the source's work on tr, before it connects.
	attach(ctx context.Context, tr *transport.Transport)
	// onConnect runs on every (re)connect to the backend, on the transport's connect callback.
	onConnect(ctx context.Context)
	// afterBatch runs once tr took a batch of events, as seq, on the event goroutine.
	afterBatch(ctx context.Context, seq uint64, evs []differ.Event)
	// collectSamples is the backend's samples.collect: the camera source sends each dart's frames.
	collectSamples(on bool)
	// releaseCameras closes the source's cameras while the run goes on (a switch away from them).
	releaseCameras()
	// relay answers a backend bm.request with send, on the transport's reader: it must not block.
	// restart runs the bridge again (the camera source's Start and Stop).
	relay(ctx context.Context, req schema.BmRequestData, send func(any) bool, restart func())
	// vision answers a backend vision.request (calibrating the cameras) with send, on the
	// transport's reader: it must not block.
	vision(ctx context.Context, req schema.VisionRequestData, send func(any) bool)
	// configureCameras answers a backend cameras.configure; restart runs the bridge again on the
	// settings it kept. Not on the transport's reader: it may list the cameras.
	configureCameras(ctx context.Context, data json.RawMessage, restart func())
}

// boardManager is the Board Manager source: its frames through the differ, and its camera stills.
type boardManager struct {
	client       *bm.Client
	boardURL     string
	resendMotion chan struct{} // the backend just connected: send the motion state again
	paths        *diag.Paths

	tr       *transport.Transport
	stills   *camera.Fetcher
	combined *camera.Compositor
}

// openBoardManager reaches the board first: fetch BM version, board_id, and camera count so we
// can confirm the board is present before asking the user to pair, and so those values are
// available in every envelope from the first connection.
func openBoardManager(ctx context.Context, boardURL string, con *console, paths *diag.Paths) *boardManager {
	client := bm.NewClient(boardURL)
	initCtx, initCancel := context.WithTimeout(ctx, 30*time.Second)
	if err := client.Init(initCtx); err != nil {
		initCancel()
		con.boardUnreachable(boardURL)
		log.Fatal("BM init failed", "err", err)
	}
	initCancel()
	con.boardFound(hostOf(boardURL), client.CameraCount())
	return &boardManager{client: client, boardURL: boardURL, resendMotion: make(chan struct{}, 1), paths: paths}
}

func (b *boardManager) describe(trCfg *transport.Config, setup *diag.Setup) {
	trCfg.Source = schema.BridgeHelloDataSourceBoardManager
	trCfg.BoardID, trCfg.BMVersion, trCfg.BMUp = b.client.BoardID(), b.client.BMVersion(), b.client.Linked
	trCfg.BMUrl = bm.Reachable(b.boardURL, trCfg.BackendURL)
	setup.BMVersion, setup.Cameras = b.client.BMVersion(), b.client.Cameras()
}

// After a dart, a correction, a takeout or a resync: a new still from each camera,
// sent on the backend connection (only while it is up)
// Each round of stills also makes the combined still (camera 3), off the event path
func (b *boardManager) attach(ctx context.Context, tr *transport.Transport) {
	b.tr = tr
	b.combined = camera.NewCompositor(b.boardURL, tr.SendStill)
	b.stills = camera.New(b.boardURL, b.client.CameraCount, func(st camera.Still) {
		tr.SendStill(st)
		b.combined.Add(ctx, st)
	})
}

func (b *boardManager) onConnect(ctx context.Context) {
	select {
	case b.resendMotion <- struct{}{}:
	default:
	}
	b.stills.Trigger(ctx, 0)
}

// collectSamples: Board Manager darts are kept from camera.still, not vision.sample.
func (b *boardManager) collectSamples(bool) {}

func (b *boardManager) releaseCameras() {}

func (b *boardManager) afterBatch(ctx context.Context, seq uint64, evs []differ.Event) {
	if calibrationChanged(evs) {
		b.combined.CalibrationChanged()
	}
	if b.tr.Connected() && triggersStills(evs) {
		b.stills.Trigger(ctx, seq)
	}
}

// configureCameras ignores cameras.configure: Board Manager has its own cameras.
func (b *boardManager) configureCameras(context.Context, json.RawMessage, func()) {}

// relay makes the Board Manager call off the reader goroutine.
func (b *boardManager) relay(ctx context.Context, req schema.BmRequestData, send func(any) bool, _ func()) {
	go func() {
		res := b.client.Relay(ctx, req)
		if res.Error != nil {
			log.Warn("Board Manager call failed", "op", req.Op, "err", *res.Error)
		}
		send(map[string]any{"kind": "bm.response", "data": res})
	}()
}

// vision says the cameras are Board Manager's here.
func (b *boardManager) vision(_ context.Context, req schema.VisionRequestData, send func(any) bool) {
	msg := "the board scores from its Board Manager, not the bridge's cameras"
	send(map[string]any{"kind": "vision.response", "data": schema.VisionResponseData{Id: req.Id, Status: http.StatusConflict, Error: &msg}})
}

func (b *boardManager) Run(ctx context.Context, eventCh chan<- []differ.Event) error {
	go func() {
		if err := b.client.Start(ctx); err != nil && ctx.Err() == nil {
			log.Error("BM client stopped", "err", err)
		}
	}()
	runDiffer(ctx, b.client.Frames(), b.resendMotion, eventCh, b.paths)
	return nil
}

// outboxPath is where the transport keeps unacked game data across restarts: next to
// bridge.toml (the volume a container keeps); none without a config path.
func outboxPath(cfgPath string) string {
	if cfgPath == "" {
		return ""
	}
	return filepath.Join(filepath.Dir(cfgPath), "outbox.json")
}

// diagnosticsEvery is how often bridge.diagnostics goes out besides each connect.
const diagnosticsEvery = 5 * time.Minute

// telemetryEvery is how often bridge.telemetry goes out while the backend is connected.
const telemetryEvery = time.Minute

// flushTelemetry sends a bridge.telemetry batch every minute until ctx ends; a batch the backend
// can't take now stays counted for the next.
func flushTelemetry(ctx context.Context, tel *telemetry.Recorder, paths *diag.Paths, tr *transport.Transport) {
	tick := time.NewTicker(telemetryEvery)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-tick.C:
			p := paths.Snapshot()
			n, oldest := tr.Backlog()
			totals := telemetry.Totals{WSFrames: p.Ws.Frames, PollFrames: p.Poll.Frames, Darts: p.Ws.Darts + p.Poll.Darts, Refused: p.Ws.Refused + p.Poll.Refused}
			tel.Flush(now, totals, n, oldest, tr.SendMessage)
		}
	}
}

// runDiffer turns Board Manager frames into event batches on eventCh until ctx ends or
// frames is closed, counting each frame in paths. A signal on resendMotion sends the current
// motion state again (the backend just connected). It is eventCh's only sender, so it closes it
// when it returns.
func runDiffer(ctx context.Context, frames <-chan bm.BMFrame, resendMotion <-chan struct{}, eventCh chan<- []differ.Event, paths *diag.Paths) {
	defer close(eventCh)
	s := differ.State{}
	for {
		select {
		case <-ctx.Done():
			return
		case frame, ok := <-frames:
			if !ok {
				return
			}
			var evs []differ.Event
			s, evs = differ.Process(s, frame)
			paths.Observe(frame, evs)
			sendBatch(eventCh, evs)
		case <-resendMotion:
			sendBatch(eventCh, differ.ReplayMotion(s))
		}
	}
}

func sendBatch(eventCh chan<- []differ.Event, evs []differ.Event) {
	if len(evs) == 0 {
		return
	}
	select {
	case eventCh <- evs:
	default:
		log.Warn("event channel full, dropping batch", "size", len(evs))
	}
}

// relayBM answers a backend bm.request: the backend never reaches the board's network, so the
// bridge makes the Board Manager call, or the camera source answers it, through src.
func relayBM(ctx context.Context, src source, send func(any) bool, data json.RawMessage, restart func()) {
	var req schema.BmRequestData
	if err := json.Unmarshal(data, &req); err != nil {
		log.Debug("bm.request: malformed, dropped", "err", err)
		return
	}
	src.relay(ctx, req, send, restart)
}

// triggersStills reports whether a batch of events changes what the cameras see.
func triggersStills(evs []differ.Event) bool {
	return slices.ContainsFunc(evs, func(e differ.Event) bool { return camera.Triggers(e.Kind) })
}

// calibrationChanged reports whether Board Manager calibrated (or started to): the combined
// still's weights come from its calibration.
func calibrationChanged(evs []differ.Event) bool {
	return slices.ContainsFunc(evs, func(e differ.Event) bool {
		st, ok := e.Data.(*schema.BoardStatusData)
		return ok && e.Kind == "board.status" && (camera.IsCalibration(st.Status) || camera.IsCalibration(st.Event))
	})
}

func setLogLevel(level string) {
	switch level {
	case "debug":
		log.SetLevel(log.DebugLevel)
	case "warn":
		log.SetLevel(log.WarnLevel)
	case "error":
		log.SetLevel(log.ErrorLevel)
	default:
		log.SetLevel(log.InfoLevel)
	}
}

// restarting is set once an update ended the bridge on purpose.
var restarting atomic.Bool

// newUpdater is the bridge's Updater, with Unavailable set unless it runs as the service its
// install command registered (which sets update.EnvVar) from a release build.
func newUpdater(cfgPath string) *update.Updater {
	u := &update.Updater{StateDir: filepath.Dir(cfgPath)}
	tag, isRelease := update.ParseTag(buildVersion())
	u.Current = tag
	switch {
	case !isRelease:
		u.Unavailable = "a development build does not update itself"
	case os.Getenv(update.EnvVar) != "1" || cfgPath == "":
		u.Unavailable = "this bridge was not installed as a service: run its install command again"
	}
	if runtime.GOOS != "linux" {
		// The macOS daemon runs as root; the Windows service runs the copy in its state dir. On
		// Linux the hardened unit can't write its binary: its ExecStopPost applies the update
		exe, err := os.Executable()
		if err == nil {
			exe, err = filepath.EvalSymlinks(exe)
		}
		if err != nil && u.Unavailable == "" {
			u.Unavailable = "cannot find the bridge's executable: " + err.Error()
		}
		u.Executable = exe
		update.Cleanup(exe)
	}
	return u
}

// runApplyUpdate handles "dartcade-bridge apply-update [service flags]": the Linux unit runs it
// as root after the bridge stopped, to install an update the bridge staged (update.Apply).
func runApplyUpdate(argv []string) {
	stateDir, err := applyUpdateStateDir(argv)
	if err != nil {
		log.Error("apply-update", "err", err)
		return
	}
	exe, err := os.Executable()
	if err == nil {
		exe, err = filepath.EvalSymlinks(exe)
	}
	// The unit runs the binary it is about to replace, so this is the running bridge's release
	current, isRelease := update.ParseTag(buildVersion())
	if err == nil && !isRelease {
		err = errors.New("a development build installs no updates")
	}
	if err == nil {
		err = update.Apply(update.Dir(stateDir), exe, current)
	}
	// Logged, never failed: the service restarts either way, on the old binary when this failed
	if err != nil {
		log.Error("could not install the bridge update, the old bridge starts again", "err", err)
	}
}

// applyUpdateStateDir reads --config-dir from the flags the unit passes along: the service's own
// (serviceArgs), of which only --config-dir matters here.
func applyUpdateStateDir(argv []string) (string, error) {
	fs := flag.NewFlagSet("apply-update", flag.ContinueOnError)
	stateDir := fs.String("config-dir", serviceStateDir(), "Directory holding bridge.toml")
	fs.String("board-url", "", "")
	fs.String("backend-url", "", "")
	fs.String("log-level", "", "")
	fs.String("board-manager-unit", "", "")
	err := fs.Parse(argv)
	return *stateDir, err
}

// runBigScreenHelper is `bridge big-screen-helper`: it runs in the desktop user's session
// (autostart) and opens the big screen's kiosk browser for the bridge service.
func runBigScreenHelper(args []string) {
	fs := flag.NewFlagSet("big-screen-helper", flag.ExitOnError)
	addr := fs.String("helper-addr", bigscreen.DefaultAddr, "Address of the bridge service")
	fs.Parse(args)
	detachConsole()
	launch, err := helperLauncher()
	if err != nil {
		log.Fatal("no config dir for the browser profile", "err", err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	// After an update (version mismatch with the service) it closes its window and starts over as the new binary
	if err := bigscreen.RunHelperReexec(ctx, *addr, launch, buildVersion(), bigscreen.Reexec); err != nil && ctx.Err() == nil {
		log.Info("big-screen helper stopped", "err", err)
	}
}

// helperLauncher opens the big screen's kiosk browser on its own profile in the user's config dir.
func helperLauncher() (bigscreen.Launcher, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return nil, err
	}
	return bigscreen.DefaultLauncher(filepath.Join(dir, "dartcade-bridge", "big-screen-browser")), nil
}

// ownsHelper reports whether the bridge runs the big-screen helper itself: the session install
// registers none (installSession), and the camera source on macOS or Windows runs in the desktop
// session, never as the service whose install registers the helper (camerasAsService), so without
// this no helper would ever open the big screen. Nowhere else: a registered helper and this one
// would keep replacing each other.
func ownsHelper(goos string, inSession, background bool, source string) bool {
	return goos != "linux" && (background || inSession && source == sourceCameras)
}

// runHelperInProcess is the big-screen helper inside the bridge, until ctx ends: same binary, so
// it never meets another release.
func runHelperInProcess(ctx context.Context, addr string) {
	launch, err := helperLauncher()
	if err != nil {
		log.Warn("big screen: no config dir for the browser profile", "err", err)
		return
	}
	if err := bigscreen.RunHelper(ctx, addr, launch, buildVersion()); err != nil && ctx.Err() == nil {
		log.Warn("big-screen helper stopped", "err", err)
	}
}
