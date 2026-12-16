# Bridge release channels

Since the bridge has its own releases (`bridge-vX.Y.Z`, design `2026-12-04-bridge-releases-design.md`),
every board is offered the newest signed, compatible bridge release. A new bridge reaches every board
at once. This design adds a second channel, early access, so we and the players who opt in can run a
bridge release before everybody else gets it. A board that never changes its channel sees exactly
what it sees today.

## Decisions

### 1. Channels and naming

There are two channels.

- **Stable**, the default. It offers what the server offers today: published bridge releases that
  are not marked pre-release.
- **Early access**. It also offers bridge releases marked **pre-release** on GitHub.

A channel is a property of the **GitHub release**, not of its tag or version. An early access
release is a normal `bridge-vX.Y.Z` tag with a plain version, published with GitHub's pre-release
flag. **Promoting** it to stable is `gh release edit bridge-vX.Y.Z --prerelease=false`. Stable then
gets the very binaries early access tested, with the same signature. Nothing is rebuilt.

We use no `-early.N` or `-rc.N` suffix. The installed bridges can't take one. `update.ParseTag`
accepts only `vX.Y.Z`. A bridge running `v0.3.0-early.1` calls itself a dev build and never
updates again (`bridge/cmd/bridge/main.go`). A server offering it a suffixed version is refused
(`updater.go`). Supporting a suffix would change the bridge and still strand every bridge installed
before that change. With plain versions every level 2 bridge can join early access today, and
no bridge code changes.

Because of this, a version is spent once it is cut. If early access `v0.3.0` turns out broken, the
fix is `v0.3.1`, also early access. `v0.3.0` is never promoted. Stable skips from the last stable
release to the first promoted one.

No third nightly or dev channel. The release workflow's `dry_run` already builds any branch, and
early access releases are cheap to cut (section 4). Add one only if early access proves too slow.

### 2. What each board is offered

`pickBridgeReleases` returns offers per channel:

```ts
type BridgeChannel = 'stable' | 'early'
type BridgeOffers = {
  level1: BridgeOffer | null                       // unchanged: legacy vX.Y.Z app releases, never pre-release
  level2: Record<BridgeChannel, BridgeOffer | null>
  early: ReadonlySet<string>                       // versions that are still pre-release, for the UI
}
```

- Stable: the newest signed, compatible release that is neither a draft nor a pre-release (today's rule).
- Early access: the newest signed, compatible release of stable plus the `bridge-v*` pre-releases. Only
  `bridge-v*` tags count as pre-releases. An app release marked pre-release is never offered.
- The protocol level check (`bridge-compat.json` against `ADBRIDGE_LEVEL`) applies to both, unchanged.
- Level 1 bridges have no channel. They get `level1` as today.

`bridgeUpdateFor(bridge, offers, channel)` picks `offers.level2[channel]` and offers it only when it is
newer than the running version, as today.

**Switching back is forward only.** A board moved from early access to stable keeps its bridge. It is
offered the next stable release once that release is newer than what runs. The server never offers an
older version, so nothing downgrades a running bridge. Who wants stable at once reinstalls with the
install command, which fetches the newest stable release.

### 3. Per board

- Migration `095_bridge_channel.sql`: `boards.bridge_channel TEXT NOT NULL DEFAULT 'stable' CHECK
  (bridge_channel IN ('stable', 'early'))`. Existing boards are stable.
- `PATCH /api/boards/{id}/bridge-channel` `{ channel }`, owner only, like the other per-board switches
  (`share-training-images`, `telemetry`). Each switch has its own route today; `PATCH /api/boards/{id}`
  renames.
- `Board.bridgeChannel` in `GET /api/boards` (`schema/api-v1.yaml`, `npm run gen:api`), and
  `bridgeUpdate` gains `earlyAccess: boolean`: the running version is a release still marked pre-release.
- `POST /api/boards/{id}/bridge-update` and the board list's `available` use the board's effective channel.

**Flag.** A new flag `bridge.channels.enabled`, admins by default. Not `boards.vision.enabled`: channels
matter as much to Autodarts boards. The board's effective channel is its stored one while its owner has
the flag, else stable. Turning the flag off moves every board back to stable offers at once, without
touching stored rows. Opening it to everyone is one override at `#/admin/flags`.

**UI** (Boards page, bridge row, behind the flag): a Stable / Early access choice beside Update bridge.
The Update button keeps showing the offered version. Early access shows one line of copy:

> Early access gets new bridge versions before everybody else. They may break dart detection. You can
> switch back to Stable at any time; your bridge then stays on its version until Stable catches up, or
> reinstall the bridge to get the newest Stable at once.

A bridge running an early access build shows "Early access build" next to its version.

The Install page does not get a channel choice. A new board has no channel yet: it starts on stable and
can switch after pairing. The install scripts get `--channel early` for testers (section 4).

### 4. Cutting releases ("the way for us")

After the first bridge release is published (worker dartcade-271):

- `release-bridge.yml` creates every draft as a pre-release: a pushed tag can't carry an input, and a
  forgotten flag should reach early access testers, never every board. A manual run takes `channel:
  early | stable` (default early). Publishing, `gh release edit … --draft=false --latest=false`, keeps
  the flag; `--prerelease=false` promotes it.
- One signing key, `BRIDGE_SIGNING_KEY`, for both channels. The binaries are the same kind.
- `DEVELOPMENT.md`, a section "Cutting a bridge release (stable and early access)": tag a commit on any
  branch (`git tag bridge-vX.Y.Z <sha> && git push origin bridge-vX.Y.Z`), run the workflow with
  `channel=early`, publish as pre-release, check it, promote with `--prerelease=false`.
- `scripts/check-bridge-release.sh <tag>`: verifies a published release has every platform asset,
  `bridge-compat.json`, a `SHA256SUMS` whose signature checks against `bridge/internal/update/release.pub`,
  and the pre-release flag the operator expects.
- `install-bridge.sh` and `.ps1`: today's "newest bridge release" must skip pre-releases (the `.sh` greps
  tag names only and would pick one). `--channel early` / `-Channel early` takes the newest of both.

Order: the `.sh` pre-release skip must be on `main` before the first early access release is published,
because the install command fetches the script from `main`.

### 5. Tests

- `bridgeRelease.test.ts`: stable never sees a pre-release; early sees both and the newest wins; drafts
  skipped; unsigned or missing `bridge-compat.json` skipped; a too-new `min_server_level` skipped in both
  channels; an app pre-release never offered; level 1 unchanged; forward only (stable board on a newer
  early build gets nothing).
- API: the update route and the board list follow the channel and the flag; the PATCH route is owner only
  and validates the value; the migration's default.
- Frontend DOM: the channel choice, the warning copy, the early access marker.
- Bridge: no Go change; its update tests stay green.
- Screenshots `docs/bridge-channels/`.

## Delivery

1. PR 1, app side: migration, picker, routes, flag, UI, tests, screenshots, and the install scripts'
   pre-release skip (so no early release can reach a fresh install by accident).
2. PR 2, after the first bridge release is published: workflow input, `--channel early` in the install
   scripts, check script, docs.
