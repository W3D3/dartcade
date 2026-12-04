# Separate bridge releases

Today one `v*` tag ships the server image and the bridge binaries together. A bridge fix (such as
the Board Manager 2 bed names, PR 793) can only reach the boards through a server release, and a
server fix forces a new bridge version on every board. This design gives the bridge its own
releases. The server decides which bridge release each board gets, as it does today.

## Decisions

### 1. Tags

- The app keeps `vX.Y.Z`. Its release carries the server image only.
- The bridge gets `bridge-vX.Y.Z`. Its release carries the binaries, `SHA256SUMS`,
  `SHA256SUMS.sig`, `bridge-compat.json` and the `dartcade-bridge` image.
- A bridge binary still reports plain `vX.Y.Z` (`bridge_version` in hello, `dartcade-bridge version`).
  The `bridge-` prefix exists only in the tag. The wire format and the bridge's version checks
  stay as they are.
- Bridge semver continues from the transition release (below). If that is `v0.19.2`, the first
  bridge-only release is `bridge-v0.19.3` or later. From then on the two number lines are
  independent. A bridge release must always be above the transition version, because the
  server compares bridge versions as semver.

### 2. Getting installed bridges across

An installed bridge up to v0.19.1 builds its download URL as `releases/download/<version>/<asset>`
and accepts only `vX.Y.Z`. It can never download from a `bridge-v*` tag. So the switch needs one
**transition release**: the first app release cut after PR 1 (this design and the code below) and
before PR 2 (the split workflows). The old combined workflow still attaches the bridge binaries
to it. That bridge knows the new scheme.

| Installed bridge                    | Server                         | What happens                                                                                                                                                                                                                                                                                                    |
| ----------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ≤ v0.19.1 (level 1)                 | new                            | Offered the newest signed `v*` release, the transition release, under the old rules. After that update it is level 2.                                                                                                                                                                                           |
| transition or later (level 2)       | new                            | Offered the newest signed, compatible `bridge-v*` release, or an app release that still carried the bridge if that is newer (only before the first bridge release). `bridge.update` carries the release `tag`.                                                                                                  |
| any                                 | old (self-hosted, before PR 1) | The old picker sees only `v*` tags. Once app releases stop carrying the bridge, it never offers anything above the transition release. Nothing breaks. Updates resume when the server is updated. A level-2 bridge given an old-style `bridge.update` (no `tag`) downloads from the `v<version>` tag as before. |
| started by hand, Docker, dev builds | any                            | Unchanged. They don't update themselves.                                                                                                                                                                                                                                                                        |

If PR 2 merges before a transition release is published, level-1 bridges have nothing to update
to. They keep running, and their owners must re-run the install command. That is why PR 2 waits
for the transition release.

Old app releases keep their bridge assets. Nothing is deleted or re-tagged.

### 3. Compatibility contract

One integer, the **adbridge level**, says which features of `adbridge/v1` a side implements. It
lives in `schema/adbridge-v1.json` as `x-adbridge-level`. The bridge (`transport.Level`) and the
server (`ADBRIDGE_LEVEL` in `bridgeRelease.ts`) each carry a copy, and a test on each side fails
when the copy differs from the schema.

- Level 1 is everything before this design. Hello has no `level` field.
- Level 2 adds `bridge.hello.level` and `bridge.update.tag`.

The rules:

- The bridge sends its level in `bridge.hello`. A missing level means 1.
- Each bridge release ships `bridge-compat.json` with `{ "min_server_level": N }`, taken from
  `bridge/compat.json` at the tag. It is the lowest server level that bridge works against.
  The workflow includes the file in `SHA256SUMS`.
- The server offers a level-2+ bridge the newest `bridge-v*` release that is not a draft, not a
  prerelease, has `SHA256SUMS` and `SHA256SUMS.sig`, and whose `min_server_level` is at most
  the server's level. A release without a readable `bridge-compat.json` is never offered.
- The server keeps working with every older bridge. Backend tolerance stays the rule (PR 793):
  a missing field gets a default, and an unknown message is ignored. Raising the level never
  drops support for a lower one.
- A change that adds something a bridge relies on in the server raises the level, and the bridge
  that relies on it raises `min_server_level`. A bridge that merely sends something new that
  an older server ignores raises neither.

The `APP_VERSION` cap goes away. A dev server (`APP_VERSION=dev`) still asks GitHub nothing and
offers nothing.

### 4. Workflows

- `release.yml` (tag `v*`): notes, then the server image for amd64 and arm64. The release is
  created as a draft and is the only one marked Latest.
- `release-bridge.yml` (tag `bridge-v*`): notes, binaries for linux, darwin and windows,
  signed `SHA256SUMS`, `bridge-compat.json`, then the `dartcade-bridge` image (tagged
  `X.Y.Z` and `latest`). The release is a draft created with `--latest=false`, and it is
  published with `--latest=false`, so `/releases/latest` stays the app release.
- Both take a `workflow_dispatch` with a `dry_run` input. A dry run builds everything, uploads
  it as workflow artifacts, and creates, pushes and publishes nothing.
- Notes come from git-cliff, one line per merged PR as today, with a config per component.
  The bridge notes keep commits touching `bridge/`, `schema/adbridge-v1.json` or
  `scripts/install-bridge.*`. The app notes leave out commits that touch only those paths.
  A PR that touches both appears in both. The tag patterns are anchored (`^v[0-9]`,
  `^bridge-v[0-9]`), so each config ranges over its own tags.
- CI runs the bridge tests only when `bridge/` or `schema/` changes. The release workflows run
  only on their tags.

### 5. Finding a bridge to install

`releases/latest/download/<asset>` points at the app release, which no longer has the binaries.
The install scripts (`install-bridge.sh`, `install-bridge.ps1`) ask the GitHub API for the newest
published `bridge-vX.Y.Z` release instead. Before the first bridge release exists, they fall back
to `releases/latest`. `DARTCADE_BRIDGE_VERSION` / `-Version` still take any tag, `v*` or
`bridge-v*`. The bridge's own update code takes the tag from `bridge.update`. The server builds
it from the release list. Nothing else resolves a bridge URL: the README and DEVELOPMENT.md link
to the releases page, and the e2e stack builds the bridge from source.

### 6. Versions in dev builds

The bridge already reports `dev+<sha>` outside a release (`buildVersion` in
`bridge/cmd/bridge/main.go`). The bridge workflow stamps `vX.Y.Z` (the tag without `bridge-`).
The app stamps `APP_VERSION` from its own tag. The two are never compared.

## Not done

- No check that an incompatible change to `adbridge-v1.json` raises the level. Telling a
  compatible change from an incompatible one is not cheap. The rule is in this doc and in the
  schema's description.
- The Pair a board dialog's install command does not pin the bridge version this server offers.
  A fresh install gets the newest bridge release. Until a release raises `min_server_level`
  above 2, every bridge release works with every level-2 server. When that first happens, pin
  the install command to the server's offer.
- The app notes get no "compatible bridge" line. The server picks the bridge, so the line would
  only repeat what the Boards page shows.

## Order of work

1. PR 1: this doc, the level and `tag` in the schema, the bridge reading `tag`, the server's
   per-bridge offer and its tests.
2. Cut the transition app release with the current workflow. The owner decides when.
3. PR 2: the split workflows, git-cliff configs, install scripts and release docs.
4. Cut the first `bridge-v*` release (a separate task, after the owner reads this).
