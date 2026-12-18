# Bridge release channels

Since the bridge has its own releases (`bridge-vX.Y.Z`, design `2026-12-04-bridge-releases-design.md`),
every board is offered the newest signed, compatible bridge release. A new bridge reaches every board
at once. This design adds a second channel, early access, so we and the players who opt in can run a
bridge release before everybody else gets it. A board that never changes its channel sees exactly
what it sees today.

## Decisions

### 1. Channels and naming

There are two channels today (the list in section 2 makes more cheap to add).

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

**One list.** The channels are data, in `backend/src/shared/bridgeChannels.ts` (shared with the SPA):
an ordered list, most cautious first, whose first entry is the default. Each channel has an `id`, a
`label`, a one-line `description`, an optional `warning`, and its rule over GitHub's releases,
`prereleases` (whether it also offers releases marked pre-release). Everything else reads the list:

- the picker (`pickBridgeReleases`) offers each channel the newest signed, compatible release its rule
  takes;
- the API checks a channel against it (a zod enum of the ids);
- the Boards page's dropdown shows its labels, the description and the warning;
- the install scripts carry a small channel table, held to the list by `bridgeChannels.test.ts`;
- a running build is shown with the label of the first channel that offers it.

Adding a channel is one list entry, plus a row in the two script tables, which the test flags when it
is missing. A channel that needs more than the pre-release bit (say nightly builds) widens the rule
type.

```ts
type BridgeOffers = {
  level1: BridgeOffer | null                          // unchanged: legacy vX.Y.Z app releases, never pre-release
  level2: Record<BridgeChannel, BridgeOffer | null>   // one entry per channel of the list
  channelOf: ReadonlyMap<string, BridgeChannel>       // each bridge version's channel, for the UI
}
```

- Stable: the newest signed, compatible release that is neither a draft nor a pre-release (today's rule).
- Early access: the same, plus the `bridge-v*` pre-releases. An app release marked pre-release is never
  offered.
- The protocol level check (`bridge-compat.json` against `ADBRIDGE_LEVEL`) applies to every channel.
- Level 1 bridges have no channel. They get `level1` as today.

`bridgeUpdateFor(bridge, offers, channel)` picks `offers.level2[channel]` and offers it only when it is
newer than the running version, as today.

**Switching back is forward only.** A board moved from early access to stable keeps its bridge. It is
offered the next stable release once that release is newer than what runs. The server never offers an
older version, so nothing downgrades a running bridge. Who wants stable at once reinstalls with the
install command, which fetches the newest stable release.

### 3. Per board

- Migration `095_bridge_channel.sql`: `boards.bridge_channel TEXT NOT NULL DEFAULT 'stable'`, with no
  CHECK. The list in code is the check (the API refuses any other id), so a new channel needs no
  migration. A stored id that has left the list reads as the default (`bridgeChannel(id)`). Existing
  boards are stable.
- `PATCH /api/boards/{id}/bridge-channel` `{ channel }`, owner only, like the other per-board switches
  (`share-training-images`, `telemetry`). Each switch has its own route today; `PATCH /api/boards/{id}`
  renames.
- `Board.bridgeChannel` in `GET /api/boards` (`schema/api-v1.yaml`, `npm run gen:api`), and
  `bridgeUpdate` gains `channel`: the channel the running version is out on, or null for a dev build.
- `POST /api/boards/{id}/bridge-update` and the board list's `available` use the board's effective channel.

**Flag.** A new flag `bridge.channels.enabled`, admins by default. Not `boards.vision.enabled`: channels
matter as much to Autodarts boards. The board's effective channel is its stored one while its owner has
the flag, else stable. Turning the flag off moves every board back to stable offers at once, without
touching stored rows. Opening it to everyone is one override at `#/admin/flags`.

**UI** (Boards page, behind the flag): a Bridge updates card with a Release channel dropdown (the shared
`ui/select`, bits-ui) listing the channels. Under it are the picked channel's description and, when it
has one, its warning. A board switched back keeps the warning of the build it still runs. The Bridge cell
names a build that is not out on the default channel by its channel's label ("v0.22.0 early access").

The Install page does not get a channel choice. A new board has no channel yet: it starts on stable and
can switch after pairing. The install scripts get `--channel early` for testers (section 4).

### 4. Cutting releases ("the way for us")

After the first bridge release is published (worker dartcade-271):

- `release-bridge.yml` creates every draft as a pre-release: a pushed tag can't carry an input, and a
  forgotten flag should reach early access testers, never every board. It names no channel: a GitHub
  release has only the pre-release bit, and the channels are the server's reading of it. A manual run
  takes `prerelease` (default true). Publishing, `gh release edit … --draft=false --latest=false`,
  keeps the flag; `--prerelease=false` promotes it.
- One signing key, `BRIDGE_SIGNING_KEY`, for both channels. The binaries are the same kind.
- `DEVELOPMENT.md`, a section "Cutting a bridge release (stable and early access)": tag a commit on any
  branch (`git tag bridge-vX.Y.Z <sha> && git push origin bridge-vX.Y.Z`), publish as pre-release,
  check it, promote with `--prerelease=false`.
- `scripts/check-bridge-release.sh <tag> pre-release|release`: verifies a published release has every platform asset,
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
- `bridgeChannels.test.ts`: the default comes first, a retired id reads as the default, and the install
  scripts' tables equal the list.
- Frontend DOM: the dropdown for every channel of the list (label, description, warning), picking one by
  keyboard, its width on a phone, a retired id.
- Bridge: no Go change; its update tests stay green.
- Screenshots `docs/bridge-channels/`.

## Delivery

1. PR 1, app side: the channel list, migration, picker, routes, flag, UI, tests, screenshots, and the
   install scripts (the pre-release skip, so no early release reaches a fresh install by accident, and
   `--channel`).
2. PR 2, after the first bridge release is published: the workflow's pre-release drafts, the check
   script, the release docs.
