#!/usr/bin/env bash
# Pins the dartcade-vision release the bridge ships: its tag to bridge/dartcade-vision.version and
# its five binaries' lines from the release's SHA256SUMS to bridge/dartcade-vision.sha256, which
# CI and release.yml check every download against.
# Usage: scripts/pin-dartcade-vision.sh vX.Y.Z
set -euo pipefail
version="${1:?usage: scripts/pin-dartcade-vision.sh vX.Y.Z}"
dir="$(cd "$(dirname "$0")/../bridge" && pwd)"
sums="$(gh release download "$version" --repo W3D3/dartcade-vision --pattern SHA256SUMS --output -)"

pinned=""
for asset in linux-amd64 linux-arm64 darwin-amd64 darwin-arm64 windows-amd64.exe; do
  line="$(grep -E "^[0-9a-f]{64}  dartcade-vision-${asset//./\\.}\$" <<< "$sums")" ||
    { echo "dartcade-vision $version's SHA256SUMS has no line for dartcade-vision-$asset" >&2; exit 1; }
  pinned+="$line"$'\n'
done
printf '%s' "$pinned" > "$dir/dartcade-vision.sha256"
printf '%s\n' "$version" > "$dir/dartcade-vision.version"
echo "Pinned dartcade-vision $version"
