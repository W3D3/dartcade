#!/usr/bin/env sh
# Copies the screenshots the docs show from the repo's docs/<feature>/ into static/img/ as WebP,
# at most 1600 px wide. Run it from docs-site/ after a feature PR refreshed its screenshots.
# Needs cwebp; without it on the PATH: nix shell nixpkgs#libwebp -c scripts/images.sh
set -eu
cd "$(dirname "$0")/.."
DOCS=../docs
OUT=static/img
mkdir -p "$OUT"

# A PNG's width, from its IHDR chunk
width() { od -An -tu1 -j16 -N4 "$1" | awk '{ print $1 * 16777216 + $2 * 65536 + $3 * 256 + $4 }'; }

# <source under docs/> <name in static/img/, without .webp>
while read -r src name; do
  [ -n "$src" ] || continue
  w=$(width "$DOCS/$src")
  [ "$w" -gt 1600 ] && w=1600
  cwebp -quiet -q 80 -m 6 -resize "$w" 0 "$DOCS/$src" -o "$OUT/$name.webp"
done <<'LIST'
home/home-desktop.png home
seasons/progress-after-desktop.png seasons-progress
lobby/lobby-host-desktop.png lobby-host
lobby/join-phone.png lobby-join-phone
teams/match-2v2-desktop.png teams-match
teams/lobby-host-desktop.png teams-lobby
board-pairing/02-ready.png pairing-code
boards/desktop.png boards
bridge-update/available-desktop.png bridge-update
bridge-channels/dropdown-desktop.png bridge-channels
board-source/uncalibrated-desktop.png vision-source
calibration-flow/camera-desktop.png vision-calibrate
calibration-flow/check-desktop.png vision-check
camera-settings/card-desktop.png vision-camera-settings
bots/edit-bot-desktop.png bots
caller/settings-desktop.png caller
stats/stats-desktop.png stats
coach/leg-desktop.png coach
tournaments/browse-desktop.png tournaments
matchmaking/matchmaking-desktop.png ranked
friends/friends-desktop.png friends
chat/drawer-open-desktop.png chat
win-sounds/settings-desktop.png win-sounds
big-screen/x01-checkout.png big-screen
profile/profile-self-desktop.png profile
missions/builder-desktop.png missions-builder
admin-hub/admin-desktop.png admin-hub
admin-flags/after-desktop.png admin-flags
soccer/match-played-desktop.png mode-soccer
webhooks/list-desktop.png webhooks-list
webhooks/request-desktop.png webhooks-request
LIST
