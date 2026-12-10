# Bridge in Rust

The owner is building a dart detector in Rust. This design ports the bridge to Rust so the detector
can be linked in as a crate. The Rust bridge must do everything the Go bridge does. A running Go bridge
should be able to update into it, but that is not a hard requirement.

The Go bridge in `bridge/` stays as it is and keeps shipping until the owner switches the release
over. Nothing in this design changes it.

## Goals

- Feature parity with the Go bridge: the same messages, CLI, config, state files and service install.
  The parity checklist below tracks each item.
- A clear place for the detector to plug in, so it slots in without touching the transport or the
  differ.
- A swap that boards don't notice. Same `bridge.toml`, same state dir, same service unit, same asset
  names. A Go bridge updates into the Rust binary with no backend or Go change.

## Non-goals

- A detector. The owner writes it. This port only defines its boundary.
- Porting the Go vision prototype ([PR 831](https://github.com/W3D3/dartcade/pull/831),
  [PR 833](https://github.com/W3D3/dartcade/pull/833)). It stays in Go, untouched.
- Protocol changes. `schema/adbridge-v1.json` stays the source of truth. The Rust bridge speaks the
  same adbridge level as the Go bridge.

## Layout

A Cargo workspace in `bridge-rs/`, next to `bridge/`.

| Crate                                      | Kind          | What it holds                                                                                                                                                                                                                                            |
| ------------------------------------------ | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `crates/schema` (`dartcade-bridge-schema`) | lib           | The adbridge/v1 types, generated from `schema/adbridge-v1.json`. Never edited by hand.                                                                                                                                                                   |
| `crates/gen-schema`                        | bin, dev tool | Writes `crates/schema/src/generated.rs` with typify. CI runs it and fails on a diff.                                                                                                                                                                     |
| `crates/core` (`dartcade-bridge-core`)     | lib           | Everything that isn't the CLI. The `EventSource` trait, the Board Manager client, the differ, the transport, the camera, WLED, big screen, diagnostics, telemetry and the updater. Modules, not crates, until something needs to build without the rest. |
| `crates/bridge` (`dartcade-bridge`)        | bin           | The thin CLI. Parses flags and config, picks the source, wires the services, installs the service.                                                                                                                                                       |

A detector lives in its own crate (for example `crates/vision`, owned by the owner). It depends on
`core` and `schema` and implements `EventSource`. The binary pulls it in behind a cargo feature, so a
build without the feature carries no detector code.

### The detector boundary

`core::source::EventSource` mirrors the Go prototype's `vision.Source` (PR 831):

```rust
pub trait EventSource: Send {
    type Error: std::error::Error + Send + Sync + 'static;
    fn run(self, out: mpsc::Sender<Vec<Event>>) -> impl Future<Output = Result<(), Self::Error>> + Send;
}
```

A source sends batches of `Event`s. One batch holds the events one input caused, in order. An
`Event` is a typed `EventData` (one variant per adbridge `kind`, carrying the generated data type)
plus when the source saw its input. The bridge stops a source by dropping the future. The Board
Manager client and differ form one source. A camera detector is another. The transport, the backend
and the games never know which one ran.

What a detector must emit is what the differ emits today: `visit.opened`, `dart.detected`,
`dart.corrected`, `dart.moved`, `takeout.started`, `takeout.finished`, `visit.cleared`,
`board.status`, `board.resync` and `motion.state`. The rules are in `schema/diff-rules.md`.
`bm.frame` and `bm.link` exist only for the Board Manager source.

### Generated types

`cargo run -p gen-schema` turns the schema's `$defs` into Rust types with typify. That gives 93 types
with serde derives, `deny_unknown_fields` where the schema says `additionalProperties: false`, and
checked string constants such as `schema: "adbridge/1.0"`. The root `oneOf` of envelopes is left out.
typify turns it into one opaque type per kind with duplicated fields. The transport models the
envelope by hand instead, and a test checks every message it encodes against the JSON Schema, as
Go's `internal/schema/validate_test.go` does. The generated file is committed, rustfmt skips it, and
CI regenerates it and fails on a diff.

## Crates

Libraries over hand-rolled code, each pinned to an exact version in the workspace `Cargo.toml`.

| Need                                                             | Crate                               | Why                                                                                                                                                                             |
| ---------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Async runtime                                                    | tokio                               | The standard; every other crate here speaks it.                                                                                                                                 |
| Backend and Board Manager sockets                                | tokio-tungstenite with rustls       | No OpenSSL, so the Linux build is static.                                                                                                                                       |
| HTTP (Board Manager API, camera stills, WLED, release downloads) | reqwest with rustls                 | Same TLS stack as the sockets. Certificates come from the system's trust store (rustls-platform-verifier), as Go uses the system pool, so a self-hoster's own CA keeps working. |
| JSON                                                             | serde, serde_json                   |                                                                                                                                                                                 |
| Schema types                                                     | typify (generator only)             | Generates from JSON Schema, like go-jsonschema does for Go.                                                                                                                     |
| Config                                                           | toml, clap                          | `bridge.toml` keeps its keys. The flags keep their names (`--config-dir`, `--board-url`, ...), so the installed unit's command line still parses.                               |
| Logs                                                             | tracing, tracing-subscriber         |                                                                                                                                                                                 |
| IDs                                                              | ulid, uuid                          | Visit IDs and `boot_id`, as in Go.                                                                                                                                              |
| mDNS (WLED discovery)                                            | mdns-sd                             | Pure Rust, no Avahi or Bonjour needed.                                                                                                                                          |
| Update signature                                                 | ed25519-dalek (pkcs8 and pem), sha2 | Verifies `SHA256SUMS.sig` against the same `release.pub`.                                                                                                                       |
| Combined camera still                                            | image (jpeg only)                   | Decodes the camera stills and encodes the composite, as `image/jpeg` does in Go.                                                                                                |
| Board Manager flavour (diagnostics)                              | sysinfo                             | Lists process names on every OS. Go shells out to `ps` on macOS and reads procfs on Linux.                                                                                      |
| Windows service runtime                                          | windows-service                     | The service control dispatcher. Install and uninstall are below.                                                                                                                |

### Service install

The Go bridge installs through kardianos/service, but with its own systemd unit (hardened,
`DynamicUser`, `ExecStopPost=+... apply-update`). The Rust bridge writes the same files itself: the
same systemd unit text, the same launchd plist and the same Windows service entry, under the same
service name and state dir. The generic crates (service-manager and others) would replace the unit
with their own, which breaks the hardening and the `apply-update` hook. A swapped binary must find
the unit it was installed with and work under it.

## Targets

The same five release assets as the Go bridge, built with the same names.

| Asset                                                           | Rust target                  | Built on                   |
| --------------------------------------------------------------- | ---------------------------- | -------------------------- |
| `dartcade-bridge_linux_amd64`                                   | `x86_64-unknown-linux-musl`  | ubuntu, cargo-zigbuild     |
| `dartcade-bridge_linux_arm64` (Raspberry Pi 4 and 5, 64-bit OS) | `aarch64-unknown-linux-musl` | ubuntu, cargo-zigbuild     |
| `dartcade-bridge_darwin_amd64`                                  | `x86_64-apple-darwin`        | macos runner               |
| `dartcade-bridge_darwin_arm64`                                  | `aarch64-apple-darwin`       | macos runner               |
| `dartcade-bridge_windows_amd64.exe`                             | `x86_64-pc-windows-msvc`     | windows runner, static CRT |

Linux builds are fully static (musl, rustls). The release profile uses LTO and strips symbols. The
bridge Docker image (`bridge/Dockerfile`, used by the dev stack) keeps the Go bridge until the
switch.

## Updating a Go bridge into the Rust bridge

### Finding

A running Go bridge can update into the Rust binary with no backend change and no Go change. This
is how the Go updater works today (`bridge/internal/update`, `backend/src/boards/bridgeRelease.ts`):

1. The backend offers the newest published release that is not a draft and not a prerelease, has
   `SHA256SUMS` and `SHA256SUMS.sig`, and (for a `bridge-v*` tag) whose `bridge-compat.json` fits
   the server's level.
2. The bridge downloads `SHA256SUMS`, its signature, and the asset named
   `dartcade-bridge_<os>_<arch>[.exe]` from that tag.
3. It checks the signature against `release.pub`, the binary against its checksum, and runs
   `<binary> version`, which must print exactly the tag's version.
4. It installs the binary over itself. On Linux the unit's `ExecStopPost` does this as root, by
   running the installed binary's `apply-update`. On macOS and Windows the bridge does it itself.

Nothing in these steps looks at what language the binary is in. A release whose assets are the Rust
binaries, under the Go asset names, signed by the same workflow, is installed like any other.

### What the Rust binary must do for that

The swap has to work for boards already in the field. So these are hard requirements, and the
parity checklist marks each one.

- Print exactly the stamped version on `version` (done, with a test).
- Implement `apply-update` with the same rules. After the first swap, the unit's `ExecStopPost` runs
  the Rust binary's `apply-update`.
- Implement `bridge.update` with the same rules (same asset names, same signature, same newer-only
  check). Otherwise the Rust bridge could never update again, not even back to Go.
- Read the same `bridge.toml` (same keys), the same `DARTCADE_*` variables and the same flags.
  Otherwise the bridge loses its `bridge_id` and token and has to be paired again.
- Read the Go bridge's outbox file, so darts not yet acked survive the swap. Failing that, it must
  start without it, as Go does when the file is unreadable. A visit open during the update would
  then lose its unacked events.
- Run under the existing unit, launchd plist and Windows service entry. The Windows service runs a
  copy in the state dir (`dartcade-bridge.exe`), which the updater replaces in place.
- Treat `DARTCADE_SELF_UPDATE=1`, which the installed service sets, as Go does. Without it the
  bridge says `updatable: false` and the Boards page offers no update.

### Channel and the switch

The Rust binaries ship as GitHub prereleases, tagged `bridge-vX.Y.Z` with the normal asset names.
The backend skips prereleases, and GitHub's `releases/latest` skips them too. So no board is offered
one, and `install-bridge.sh` without a version still installs the Go bridge. The owner tries a
prerelease on a board with the install command and a pinned version
(`DARTCADE_BRIDGE_VERSION=bridge-vX.Y.Z`, or `-Version` on Windows).

To switch, the owner publishes a Rust release as a normal release. From then on every board is
offered it, and the Go release workflow stops publishing bridge binaries. This needs the bridge
release split (`docs/superpowers/specs/2026-12-04-bridge-releases-design.md`, its PR 2, the
`bridge-v*` workflow), which is not merged yet. The Rust release job lands in that workflow, or
beside it if it is still missing then.

### Rollback

A bridge only installs a newer version, in Go and in Rust. So a rollback is a new release, built
from the Go bridge, with a higher version than the Rust one. Every Rust bridge updates into it the
same way. This works only while the Rust bridge's `bridge.update` works. If a Rust release cannot
connect to the backend at all, it can't be told to update. Those boards need the install command
run again with a Go version pinned. Two safeguards keep that unlikely:

- The prerelease runs on the owner's boards before any switch.
- The live end-to-end test (PR 5) updates a Go bridge into the Rust prerelease and back to a newer
  Go build, against an isolated backend.

There is no automatic rollback (a Rust binary that passes `version` but fails later stays installed).
The Go updater has the same gap today. Closing it would need the old binary kept and a health check
after the restart. That is a Go change, out of scope here, and noted as a follow-up.

## Parity checklist

Status is one of: done, planned (PR n). PR numbers refer to the plan below.

### CLI subcommands

| Go                                                                           | Rust                                                                   |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `version`                                                                    | done                                                                   |
| (no subcommand) run the bridge                                               | done (`version` of a dev build prints `dev`, without Go's `+<commit>`) |
| `replay <file.jsonl>`                                                        | done                                                                   |
| `replay --backend-url <url> <file.jsonl>`                                    | done (also takes `--token`)                                            |
| `install`, `uninstall [--purge]`                                             | planned (PR 5)                                                         |
| `apply-update`                                                               | planned (PR 5)                                                         |
| `big-screen-helper`, the helper file command (`bigscreen.HelperFileCommand`) | planned (PR 4)                                                         |

### Flags and config

| Go                                                                                                                                                  | Rust                                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `--board-url`, `--backend-url`, `--bridge-id`, `--config-dir`, `--log-level`, `--token`, `--install-token`, `--helper-addr`, `--verbose`, `--purge` | done, except `--helper-addr` (accepted, used in PR 4) and `--purge` (PR 5) |
| `bridge.toml` keys `board_url`, `backend_url`, `bridge_id`, `log_level`, `token`, `install_token`, `bridge_telemetry`                               | done (`bridge_telemetry` read; telemetry itself in PR 3)                   |
| Order: defaults, then `bridge.toml`, then `DARTCADE_*`, then flags                                                                                  | done                                                                       |
| Install token swapped for a token on first start, written back to `bridge.toml`                                                                     | done                                                                       |
| Pairing with a code shown in the console when there is no token, renewed when it expires                                                            | done (a failed code request is retried after 2 s; Go retries at once)      |
| Generated `bridge_id` written back to `bridge.toml`                                                                                                 | done                                                                       |

### Environment variables

| Go                                                                                           | Rust               |
| -------------------------------------------------------------------------------------------- | ------------------ |
| `DARTCADE_<key>` for every `bridge.toml` key (for example `DARTCADE_BOARD_URL`)              | done               |
| `DARTCADE_CONFIG_DIR`                                                                        | done               |
| `DARTCADE_BRIDGE_TELEMETRY=off`                                                              | planned (PR 3)     |
| `DARTCADE_WLED_ALLOW_LOOPBACK=1`                                                             | planned (PR 4)     |
| `DARTCADE_HELPER_REEXEC` (big screen helper, internal)                                       | planned (PR 4)     |
| `DARTCADE_SELF_UPDATE=1` (set by the installed service; only then is the bridge `updatable`) | planned (PR 5)     |
| `DARTCADE_BRIDGE_VERSION` (install scripts and the build stamp)                              | done (build stamp) |

### Messages the bridge sends

| Kind                                                                                                                    | Rust                                                         |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `bridge.hello` (with `level`, `updatable`, `bm_up`)                                                                     | done (`updatable` is false until PR 5)                       |
| `bm.link`, `bm.frame`, `board.status`, `board.resync`                                                                   | done                                                         |
| `visit.opened`, `dart.detected`, `dart.corrected`, `dart.moved`, `takeout.started`, `takeout.finished`, `visit.cleared` | done                                                         |
| `motion`, `motion.state` (resent on each reconnect)                                                                     | done (resent by `forward` for any source, not by the differ) |
| `camera.still` (with `source_seq`, `previous_seq`; the Combined still)                                                  | planned (PR 3)                                               |
| `bm.response`                                                                                                           | planned (PR 3)                                               |
| `bridge.diagnostics`, `bridge.telemetry`                                                                                | planned (PR 3)                                               |
| `wled.found`, `wled.status`, `wled.effects`                                                                             | planned (PR 4)                                               |
| `bigscreen.status`                                                                                                      | planned (PR 4)                                               |
| `bridge.update.status`                                                                                                  | planned (PR 5)                                               |

### Messages the bridge handles

| Kind                                                                  | Rust           |
| --------------------------------------------------------------------- | -------------- |
| `bm.request` (relay to Board Manager)                                 | planned (PR 3) |
| `wled.apply`, `wled.blink`, `wled.devices`, `wled.probe`, `wled.scan` | planned (PR 4) |
| `bigscreen.open`, `bigscreen.close`                                   | planned (PR 4) |
| `bridge.update`                                                       | planned (PR 5) |

### Behaviour

| Go                                                                                                                                     | Rust                                     |
| -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Board Manager events socket and state poll, ping watch, dial timeout, redial with backoff                                              | done                                     |
| Differ, identical events for every recorded session in `bridge/internal/differ/testdata` and `fixtures/`                               | done                                     |
| Board Manager 1 and 2 frame formats (camelCase status, event and bed; flat or nested throws)                                           | done                                     |
| Transport: seq/ack, outbox with priorities and telemetry coalescing, outbox file, reconnect with backoff, close codes, silence timeout | done (reads the Go bridge's outbox file) |
| Camera stills fetched on darts and calibration, the Combined still (camera 3)                                                          | planned (PR 3)                           |
| Diagnostics: OS, arch, service or foreground, container, Board Manager flavour, path stats, clock                                      | planned (PR 3)                           |
| Telemetry: counters, scrubbed warnings and errors, flushed once a minute, bounded                                                      | planned (PR 3)                           |
| WLED: allowlist (checked against `schema/wled-state-allowlist.json`), queue, flash and restore, mDNS discovery, loopback refusal       | planned (PR 4)                           |
| Big screen: helper socket, browser launch, kiosk adoption, registration per OS                                                         | planned (PR 4)                           |
| Service install: systemd unit (hardened), launchd, Windows service with the state dir's ACL                                            | planned (PR 5)                           |
| Self-update: stage, verify, apply, Windows `.old` cleanup                                                                              | planned (PR 5)                           |
| `bridge/compat.json` (`min_server_level`) shipped as `bridge-compat.json`                                                              | planned (PR 5)                           |

## Testing

- Golden tests for the differ. `bridge replay <file>` already prints the Go differ's events for a
  recorded session. PR 2 commits its output for every session in `bridge/internal/differ/testdata`
  and `fixtures/` as golden files. The Rust differ must produce the same events. Visit ULIDs are
  random, so both sides map them to their order of first appearance before comparing. A CI step
  regenerates the golden files with Go and fails on a diff, so a change to the Go differ can't
  drift silently.
- Every message the Rust bridge sends in the end-to-end test (`crates/bridge/tests/e2e.rs`: the
  binary between a stand-in Board Manager and a stand-in backend) is checked against
  `schema/adbridge-v1.json` as Go's `internal/schema/validate_test.go` checks: the envelope against
  `BaseEnvelope`, the data against its kind's `$defs` entry. The schema's root `oneOf` is stricter
  than what either bridge sends, and the backend accepts: it wraps `bridge.hello` in a seq-numbered
  envelope (both bridges send it bare, before any seq) and requires `raw` on `bm.frame` (neither
  sends it). A follow-up should align the schema's root with what is sent.
- Each Go test that pins a contract gets a Rust twin: the adbridge level, the close codes, the WLED
  allowlist, the update's tag and signature rules.
- A live end-to-end test in PR 5. An isolated backend stack (its own compose project, never the dev
  stack) and a recorded Board Manager session. The Rust bridge pairs, sends a visit and survives a
  restart. A Go bridge updates into a locally signed Rust release.

## Plan

Each PR targets the integration branch `rust-bridge` (see below) and is reviewed on its own. None is
stacked on another.

1. **This PR.** The design, the workspace, the generated schema types, the `EventSource` trait, the
   binary with `version`, and the CI job `test-bridge-rs` (fmt, clippy with `-D warnings`, tests,
   schema drift).
2. **Core**, in two PRs.
   - **2a.** Board Manager frames, the differ and `replay`, with the golden tests against the Go
     differ.
   - **2b.** Board Manager client, transport, config, pairing and the run loop. After this PR the
     Rust bridge can run a board without cameras, lights or big screen.
3. **Camera, relay, diagnostics, telemetry.**
4. **WLED and big screen.**
5. **Service install, self-update, release.** `install`, `uninstall`, `apply-update`,
   `bridge.update`, the release job (prereleases only), and the live end-to-end test including an
   update from Go.

## How the port lands on main

The port is built on a long-lived integration branch, `rust-bridge`, not on `main` piece by piece.
`main` gets nothing from it until the owner says go.

- `rust-bridge` was cut from `main` on 2026-12-10. Its first commit adds the branch to CI's
  triggers (`.github/workflows/ci.yml`), so every check, the Rust job included, runs on pull
  requests into it and on pushes to it.
- PRs 1 to 5 each target `rust-bridge` as a normal PR with its own review. The owner merges them.
- Nothing on the branch is released. The release workflow runs only for `v*` tags and by hand,
  never for a branch push, and nobody tags `rust-bridge`.
- Only the port's worker pushes to `rust-bridge`. It rebases the branch onto `main` before each new
  part's PR and whenever `main` changes `bridge/`, `schema/` or `.github/`, then force-pushes with
  lease. If anyone else needs to push to it, they say so first, and from then on `main` is merged
  in instead of rebased.
- Landing is one step. Once PRs 1 to 5 are merged into `rust-bridge` and every row of the parity
  checklist is done, one PR from `rust-bridge` to `main` carries the whole port. It is rebased onto
  `main`, drops the CI trigger commit (the branch is deleted after), passes CI and waits for the
  owner's go. It is merged like any other PR, by rebase and fast-forward. Landing on `main` still
  releases nothing: publishing the first Rust prerelease is a separate decision afterwards.

## Risks

- **A broken Rust release can strand boards** (see Rollback). Mitigated by the prerelease channel and
  the update test in PR 5.
- **Behaviour the golden files don't cover.** Timing (ping intervals, backoff, silence timeouts) isn't
  in a recorded session. Each gets a unit test with the Go value.
- **Platform code without a CI runner.** The big screen's kiosk adoption and the Windows ACL are hard
  to test in CI. They get the same manual check on a real machine as the Go code got.
- **Cross-compiling TLS.** reqwest's and tokio-tungstenite's rustls use aws-lc-rs, which needs a C
  toolchain per target. cargo-zigbuild brings one for Linux; macOS and Windows build natively. If
  it gets in the way, rustls can use the ring provider instead.
- **Binary size.** A static Rust binary with rustls and tokio is expected to be close to the Go one.
  This is a guess. The updater refuses binaries over 128 MB, far above either.
