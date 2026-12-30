# One-click switch between Board Manager and Dartcade Vision

Status: design, 2026-12-30. Slices follow in separate PRs.

The owner wants one control in the Boards UI that moves a board between Autodarts' Board Manager and Dartcade
Vision. On Linux it should also stop Board Manager before Vision opens the cameras, and start it again on the way
back. Both programs want the same cameras, so only one of them can run at a time. Today a switch to Vision needs SSH
work on the board's machine.

## What exists today

The source switch is already in place (`docs/superpowers/specs/2026-12-12-board-source-and-calibration-design.md`).

1. The Dart source card (`lib/components/boards/SourceCard.svelte`, behind `boards.vision.enabled`) shows two radio
   cards, Board Manager and Bridge cameras. A click sends `PUT /api/boards/{id}/source`.
2. The route (`backend/src/api/boardVision.ts`) checks the caller owns the board (`findOwnBoard`; friends a board is
   shared with are refused) and that its bridge is at adbridge level 3 or above. It then sends `bridge.source
   {id, source}` and waits up to 30 s for `bridge.source.result {id, error?}`. An error is a 409, and a missing answer
   is a 503.
3. The bridge (`bridge/cmd/bridge/source.go`) refuses a source pinned by `--source` or `DARTCADE_SOURCE`. It checks
   the new source runs here (`sourceRuns`), writes `source` to `bridge.toml`, answers, and restarts its run in
   process. The backend learns the new source from the next `bridge.hello.source`, which it keeps in
   `boards.bridge_source`. The backend stores no source of its own, so the bridge's `bridge.toml` is already the one
   place the choice lives. The card waits until `detectionSource` changes.

What it does not do:

- It never stops Board Manager. A switch to cameras passes `sourceRuns`, because listing the cameras works while
  Board Manager holds them. Then opening them fails, and `openCameraSource` ends in `log.Fatal`. Under systemd the
  bridge then restarts in a loop until someone stops Autodarts by hand.
- It never starts Board Manager. A switch back is refused ("the Board Manager at … doesn't answer") when Autodarts
  was stopped to free the cameras.
- The service can't do either. The unit (`systemdUnit` in `service.go`) runs as a `DynamicUser` with
  `NoNewPrivileges=yes` and `ProtectSystem=strict`. Only its `ExecStopPost=+… apply-update` runs as root.

The design canvas has no artboard for this. The UI builds on the existing Dart source card and the Boards page's
cards.

### How Autodarts runs on Linux

The official installer (`bash <(curl -sL get.autodarts.io)`) installs a system unit, `autodarts.service`, that runs
`~/.local/share/autodarts/autodarts run` as the installing user. Its docs control it with `sudo systemctl
start|stop autodarts`. It also installs `autodartsupdater.service`, which updates Autodarts on every boot and may
start it again. `-n` skips the unit, and then Autodarts runs by hand or from a desktop autostart. Older community
guides write the unit by hand under the same name. Sources: docs.autodarts.io (Getting started, Installation). I
checked no real machine: this task stays off the Pi.

So there are three layouts to handle:

| Layout                                          | How common                 | v1 handles it                        |
| ----------------------------------------------- | -------------------------- | ------------------------------------ |
| System unit `autodarts*.service`                | Official installer default | Managed: stop and start from the app |
| User unit (`systemctl --user`, lingering)       | The owner's Raspberry Pi   | Managed, through that user's manager |
| Process started by hand or by desktop autostart | `-n` installs              | Manual                               |

The owner's Pi (Raspberry Pi OS, aarch64) runs Autodarts as `autodarts.service` in the `systemd --user` manager of the
desktop user, with `loginctl` lingering on, and has no system unit. So v1 manages a user unit too.

## The permission: options

The bridge must stop and start exactly one unit without broad root.

| Option                                                                                                | Least privilege                                                                                                | Works under the unit's hardening                                              | Pi OS bullseye, Debian 11, Ubuntu 22.04                                                                             | User units                                    | Survives reboot                   |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | --------------------------------- |
| (a) polkit rule for `org.freedesktop.systemd1.manage-units`, matching `unit` and `verb`               | Good on polkit 0.106+                                                                                          | Yes (D-Bus)                                                                   | **No**: polkit 0.105 has only `.pkla` files, which can't match on the unit name, so the rule would allow every unit | No: the user manager ignores polkit           | Needs extra work                  |
| (b) root helper unit, triggered by a path unit, converging Board Manager to one bit the bridge writes | Best: the unit name is fixed in a root-owned file, and the bridge's only input is "cameras" or "board-manager" | Yes: the bridge writes a file in its own state dir                            | Yes: plain systemd                                                                                                  | Possible later: root can reach a user manager | Yes: the same helper runs at boot |
| (c) sudoers drop-in for `systemctl stop/start <unit>`                                                 | Good                                                                                                           | **No**: `NoNewPrivileges=yes` blocks sudo                                     | n/a                                                                                                                 | No                                            | n/a                               |
| (d) user service in the desktop user's session                                                        | Only for user units                                                                                            | Would need a second bridge in the session (the #947 session install on Linux) | Yes                                                                                                                 | Yes                                           | Needs linger                      |

**Pick: (b).** Polkit's per-unit rules don't exist on bullseye or Ubuntu 22.04, and a `.pkla` grant there would
cover every unit. Sudo can't run under the unit's hardening, and weakening the hardening is the opposite of the
goal. A root helper keeps privilege small. The command channel is one word, and the unit name never passes through
anything the bridge can write. The bridge already relies on the same pattern for `ExecStopPost=+… apply-update`.

## The helper

`dartcade-bridge install`, which `install-bridge.sh --service` runs as root, installs three files next to
`dartcade-bridge.service` when it finds a Board Manager unit:

```ini
# /etc/systemd/system/dartcade-bridge-bm.path
[Path]
PathModified=/var/lib/private/dartcade-bridge/board-manager
Unit=dartcade-bridge-bm.service

# /etc/systemd/system/dartcade-bridge-bm.service
[Service]
Type=oneshot
# the installed bridge binary, the path the install ran from
ExecStart=/usr/local/bin/dartcade-bridge board-manager-apply --unit autodarts.service

# /etc/systemd/system/autodarts.service.d/50-dartcade-bridge.conf
[Unit]
ConditionPathExists=!/var/lib/dartcade-bridge-bm/vision
```

- **The bridge's side** is one file, `board-manager` in its state dir. It holds one line, `<request id> cameras` or
  `<request id> board-manager`. The bridge writes it in a single write of one short line, so the helper never reads half of it.
- **`board-manager-apply`** runs as root. It opens the file with `O_NOFOLLOW`, takes it only as a regular file of at
  most 128 bytes, and parses one of the two words. Anything else is refused and logged. Then it converges:
  - `cameras`: create the flag `/var/lib/dartcade-bridge-bm/vision` (root's own directory, mode 0755), then
    `systemctl stop <unit>`.
  - `board-manager`: remove the flag, then `systemctl start <unit>`.

  For a user unit the helper's command line also names the user (`--user <name>`), and each `systemctl` becomes
  `runuser -u <name> -- env XDG_RUNTIME_DIR=/run/user/<uid> DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/<uid>/bus
  systemctl --user …`. That uses `runuser`, not `systemctl --user -M <name>@`, because `-M` with a user needs systemd 248
  and Raspberry Pi OS bullseye has 247. When the user's manager isn't running (no `/run/user/<uid>/bus`: lingering off
  and nobody logged in), the helper fails with "turn lingering on (`sudo loginctl enable-linger <name>`)". The install
  says the same.

  It never writes into the bridge's directory. The unit name comes only from its own command line, which sits in a
  root-owned unit file. It never touches another unit, and it never kills a process.

- **The drop-in** keeps Board Manager down while the flag exists. For a system unit it is
  `/etc/systemd/system/<unit>.d/50-dartcade-bridge.conf`. For a user unit it is
  `~<user>/.config/systemd/user/<unit>.d/50-dartcade-bridge.conf`, written and removed as that user through `runuser`,
  so root never writes into a home directory, followed by a `daemon-reload` of that user's manager. The flag is
  world-readable, so the user's manager can check it. A reboot, `autodartsupdater.service` or anyone's
  `systemctl start autodarts` finds the condition false and skips the start, so only one of the two programs runs at
  boot. Removing the flag lets the unit start again as before. The flag lives in root's directory, so a bridge that
  is gone for good can't leave Autodarts blocked: uninstall removes the flag and the drop-in.
- **The helper answers in a file.** After each request it writes `<request id> ok` or `<request id> failed <why>` to
  `/var/lib/dartcade-bridge-bm/result` (its own root directory, mode 0644, a temporary file renamed over it). The bridge
  polls that file until the line carries its own request id, so an answer left from an earlier request never counts,
  and the owner sees the helper's own reason. The bridge never talks to systemd: on the owner's Pi the service's dynamic
  user doesn't resolve (Raspberry Pi OS has no `libnss-systemd`), and dbus-daemon drops such a client, so `systemctl
  show` from the bridge fails with "Transport endpoint is not connected". For the same reason it never reads the Board
  Manager unit (it couldn't read a user's manager either): the helper's answer is the word on where the unit is.
- **Converging, not toggling.** The request names the state wanted, not a verb. The bridge writes its source at
  every start of its run when the install is managed. A crash at any point, a reboot, the camera settings falling
  back, or a rollback all end in the same place by writing the file again.

The unit name and its user are never in `bridge.toml`, because the bridge can write that file. The helper's root-owned
unit file records both on its command line, and uninstall reads them back from there. The bridge's own unit gets the
unit name. To change them, run the install again with `--board-manager-unit <name>` and, for a user unit,
`--board-manager-user <user>`. `--board-manager-unit none` turns the feature off.

Detection uses `list-unit-files 'autodarts*.service'`, without the updater. It looks at the system's units first. Only
when there is none does it look at the user units of every running user manager (each `/run/user/<uid>`, which
includes lingering users), listed as each user through `runuser`. When that finds nothing but a user has an
`autodarts*.service` file under `~/.config/systemd/user` or `~/.local/share/systemd/user` and no running manager, the
install fails with the linger hint instead of silently leaving Autodarts unmanaged. More than one match means no unit
is picked, and the install says which flags to pass.

## Protocol

There is no new request. The switch stays `bridge.source`, and the bridge does the lifecycle inside it.

- `bridge.hello` gains `board_manager: "managed" | "manual"`. It is `managed` when the bridge runs under the service
  with a helper installed. Otherwise it is `manual`: Linux without the helper, a foreground run, Windows and macOS,
  where Autodarts is a desktop app. A bridge that leaves it out is older, and the UI shows "Update the bridge to
  switch with one click". The plain switch still works for such a bridge.
- `bridge.source.result` gains `board_manager?: "running" | "stopped"`, for the result line. It comes from the
  helper's outcome, never from reading the unit: `stopped` after a `cameras` request the helper finished, `running`
  after a `board-manager` one. After a refusal it is where the rollback left the unit, and it is absent when the
  rollback failed, when the bridge didn't move the unit, or in the answer to a second switch refused while one runs.
- No adbridge level. The backend's parsers (the hello's `HelloSchema` and the generated zod for the result) are
  plain `z.object`s that drop unknown fields, so an older server takes the new fields and ignores them. The bridge
  relies on nothing new from the server, so `min_server_level` stays where it is. This also keeps clear of level 6,
  which #971 (webhooks) takes.
- The route's timeout goes from 30 s to 90 s. The bridge's whole switch, rollback included, fits in 75 s (see The
  switch on the bridge), so the route only times out when the bridge is gone, never while it is still switching.

### The switch on the bridge

**Time budget.** One switch takes at most 75 s, well inside the route's 90 s. The forward steps share 55 s: the helper
stopping or starting Board Manager (at most 30 s of it), then the new source's check (the cameras opening, at most 5 s of
retries with up to 15 s for a first frame, or Board Manager answering, polled for up to 45 s), each cut short by what
is left of the 55 s. Putting Board Manager back after a refusal has 20 s of its own.

To cameras, on a managed install:

1. Refuse a pinned source or a missing `bridge.toml`, as today.
2. Write `cameras` and wait for the helper to finish (at most 30 s, within the 55 s). A `failed` helper
   refuses the switch with "Autodarts didn't stop: see `journalctl -u dartcade-bridge-bm`".
3. Open each camera once and close it again (new: `sourceRuns` only lists them today). Retry for up to 5 s, since a
   device can stay busy for a moment after its process exits.
4. If that fails, write `board-manager` again (rollback), wait for the helper, and refuse with the camera's error.
5. Keep `source = "cameras"` and answer `{board_manager: "stopped"}`. Restart in process, as today.

To Board Manager, on a managed install:

1. Close the bridge's own cameras first (`releaseCameras`) and wait until they are closed, while the run and its
   connection go on. The switch runs inside the current run, which would otherwise keep every camera open, and
   Autodarts would start without them while its HTTP server still answers `bm.Init`. The run waits for the switch
   before it ends, so the answer goes out on the same connection.
2. Write `board-manager` and wait for the helper (at most 30 s), then poll `bm.Init` for what is left of the 55 s.
3. On failure, write `cameras` again (20 s), answer the refusal, and end the run. The run starts again on the cameras,
   the source `bridge.toml` still names, so it opens them again.
4. On success, keep the source, answer `{board_manager: "running"}`, and restart on Board Manager.

On a manual install the bridge does the same without the helper: it closes its cameras before it checks Board Manager,
and a switch to the cameras gets the camera open check of step 3. Its refusal names the
fix: "Board Manager is using the cameras: stop Autodarts (`sudo systemctl stop autodarts`) or quit the Autodarts app,
then try again."

The camera open check before the source is kept is what prevents a restart onto cameras that don't open. A fall back
inside `openCameraSource` for a camera failing in the moment between the check and the restart is left out.

### Backend

`PUT /api/boards/{id}/source` stays the one route. The backend still stores nothing until the bridge confirms: the
source the board shows is the next hello's. The route logs `board command` with `{ boardId, action: 'source', to,
byOwner: true }` and the outcome, like the Start and Stop commands. `Board` gains `boardManagerControl: 'managed' |
'manual' | null` from the hello, where null means the bridge is offline or older.

### Failure and rollback

| What fails                                        | What the bridge does                                            | What the owner sees                                                                          |
| ------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Source pinned on the machine                      | Refuses, changes nothing                                        | The existing message, with the command to change it                                          |
| Helper missing or failed to stop Autodarts        | Refuses, Autodarts as it was                                    | "Autodarts didn't stop…" and Retry                                                           |
| Autodarts stopped but the cameras don't open      | Starts Autodarts again, refuses                                 | The camera's error, "Autodarts is running again", Retry                                      |
| Autodarts doesn't start or doesn't answer in time | Stops it again, starts again on the cameras (reopened), refuses | "Autodarts didn't start…", Retry                                                             |
| The bridge drops mid-switch                       | At its next start it converges on whatever `bridge.toml` says   | The switch fails with "the board's bridge didn't answer"; the board reconnects on one source |
| Bridge too old (no `board_manager` in its hello)  | n/a                                                             | The switch works as today, with "Update the bridge to switch with one click"                 |
| Manual install, Autodarts still holds the cameras | Refuses at the camera check                                     | The exact stop command, Retry                                                                |
| Two switches at once                              | The second is refused (one switch per bridge, a mutex)          | "Another switch is under way: try again once it is done"                                     |

## UI

The Dart source card becomes a two-option segmented control, "Board Manager | Dartcade Vision". Each option shows a
status line: running, stopped, or switching. The status comes from `boardStatusOf` and `boardManagerControl`.

- **Confirm** (a bits-ui Dialog). A managed install says "Stops Autodarts on this machine and starts Dartcade Vision.
  Switching back starts Autodarts again." A manual one says "Stop Autodarts first (`sudo systemctl stop autodarts`
  or quit the app), then switch. Start it again yourself when you switch back." On macOS and Windows it says "Quit
  the Autodarts app first."
- **Switching**. The control is disabled, with a spinner, and `role="status"` says "Stopping Autodarts and starting
  Dartcade Vision. This takes up to a minute."
- **Failed**. The bridge's message with `role="alert"`, plus Retry.
- **Done**. The board reconnects. When the cameras aren't calibrated, Calibrate opens, as today.
- **Older bridge**. The switch works without the lifecycle, and a line links to Update bridge.
- Only the owner sees the card, as today. On phones the two options stack. While the board's status loads, the card
  shows the skeleton.

The install and add-board flow (`BridgeInstall.svelte`) gets no new control. Its Linux camera command gains nothing,
because detection is automatic, and it says that the install takes over Autodarts' start and stop.

## Slices

1. **Protocol and bridge.** Schema fields (no adbridge level). `board-manager-apply` with a fake `systemctl` runner. The switch
   steps, rollback and the start-of-run converge. Install and uninstall of the three files, with unit detection. Go
   tests with `-race`, including a malformed or symlinked request file and a second matching unit.
2. **Backend and UI.** `boardManagerControl`, the 90 s timeout, the log line, and API tests for the level gate,
   ownership, refusal and a dropped bridge. The card's states with DOM tests, an e2e of the flow on a stubbed bridge
   answer, and screenshots under `docs/source-switch/` (desktop and phone, each state).
3. **Install script and docs.** `install-bridge.sh` passes `--board-manager-unit` through, and `--uninstall` already
   runs the bridge's uninstall. Shellcheck and a dry-run test that runs the script against a stub bridge binary. The
   docs-site Vision and Bridge pages (how to switch, what it does to Autodarts, troubleshooting), AGENTS.md and
   DEVELOPMENT.md.

The change needs a bridge release. These PRs don't cut one.

## Decisions

The owner answered the open questions on 2026-12-30:

1. **Unit name.** It stays in the helper's root-owned unit file. The override is to run the install again with
   `--board-manager-unit`.
2. **Blocking Autodarts' start.** The drop-in blocks every start of the unit while Vision is chosen, including a manual
   `systemctl start`.
3. **User units.** v1 manages them, as described under The helper. The owner's Pi needs it.
4. **Progress.** One "Switching" state.
