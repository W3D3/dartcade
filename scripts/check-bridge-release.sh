#!/usr/bin/env bash
# Checks a bridge release on GitHub before and after publishing it (DEVELOPMENT.md, Releasing):
# whether it is a pre-release (early access only) or promoted, every platform's bridge, bridge-compat.json, and SHA256SUMS signed by the key the
# bridges embed (bridge/internal/update/release.pub), listing only files the release carries.
#
#   scripts/check-bridge-release.sh bridge-v0.22.0 pre-release   # a draft or published early access release
#   scripts/check-bridge-release.sh bridge-v0.22.0 release       # after --prerelease=false
#   scripts/check-bridge-release.sh bridge-v0.22.0 pre-release --binaries   # also check every file's sum
#
# Needs gh (signed in), openssl and sha256sum.
set -euo pipefail
cd "$(dirname "$0")/.."

tag="${1:?usage: $0 bridge-vX.Y.Z pre-release|release [--binaries]}"
kind="${2:?usage: $0 bridge-vX.Y.Z pre-release|release [--binaries]}"
binaries="${3:-}"
repo=W3D3/dartcade
platforms="darwin_amd64 darwin_arm64 linux_amd64 linux_arm64 windows_amd64.exe"

failed=0
ok() { echo "ok    $*"; }
bad() {
  echo "FAIL  $*"
  failed=1
}

[[ "$tag" =~ ^bridge-v[0-9]+\.[0-9]+\.[0-9]+$ ]] || {
  echo "$tag is not a bridge-vX.Y.Z tag (no -suffix: the bridges refuse one)" >&2
  exit 2
}
case "$kind" in pre-release | release) ;; *)
  echo "the second argument is pre-release or release" >&2
  exit 2
  ;;
esac

view() { gh release view "$tag" --repo "$repo" --json isDraft,isPrerelease,assets --jq "$1"; }
want_pre=$([ "$kind" = pre-release ] && echo true || echo false)
if [ "$(view .isPrerelease)" = "$want_pre" ]; then ok "pre-release: $want_pre"; else bad "pre-release should be $want_pre"; fi
[ "$(view .isDraft)" = true ] && echo "note  still a draft: servers don't see it yet"

assets="$(view '.assets[].name')"
has() { grep -qxF "$1" <<<"$assets"; }
for p in $platforms; do
  if has "dartcade-bridge_$p"; then ok "dartcade-bridge_$p"; else bad "dartcade-bridge_$p missing"; fi
done
for f in bridge-compat.json SHA256SUMS SHA256SUMS.sig; do has "$f" || bad "$f missing"; done

dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
gh release download "$tag" --repo "$repo" --dir "$dir" --pattern bridge-compat.json --pattern SHA256SUMS --pattern SHA256SUMS.sig

if openssl pkeyutl -verify -rawin -pubin -inkey bridge/internal/update/release.pub \
  -in "$dir/SHA256SUMS" -sigfile "$dir/SHA256SUMS.sig" >/dev/null 2>&1; then
  ok "SHA256SUMS signed by bridge/internal/update/release.pub"
else
  bad "SHA256SUMS.sig doesn't verify against bridge/internal/update/release.pub"
fi

if level="$(grep -oE '"min_server_level": *[0-9]+' "$dir/bridge-compat.json" | grep -oE '[0-9]+$')"; then
  ok "bridge-compat.json: min_server_level $level"
else
  bad "bridge-compat.json has no numeric min_server_level"
fi

while read -r _ name; do
  has "$name" || bad "SHA256SUMS lists $name, which the release doesn't carry"
done <"$dir/SHA256SUMS"
for p in $platforms; do
  grep -q " dartcade-bridge_$p\$" "$dir/SHA256SUMS" || bad "SHA256SUMS has no line for dartcade-bridge_$p"
done

if [ "$binaries" = --binaries ]; then
  gh release download "$tag" --repo "$repo" --dir "$dir" --pattern 'dartcade-*'
  if (cd "$dir" && sha256sum --check --strict --quiet SHA256SUMS); then ok "every file matches SHA256SUMS"; else bad "a file doesn't match SHA256SUMS"; fi
fi

[ "$failed" = 0 ] && echo "$tag is a good $kind" || exit 1
