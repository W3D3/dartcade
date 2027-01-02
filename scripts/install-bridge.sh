#!/usr/bin/env sh
# Installs the dartcade-bridge binary for this machine's OS/architecture (and dartcade-vision next to
# it, for scoring from the bridge's own cameras), and with --service also
# sets it up as a service that starts at boot and comes back after a crash or a restart (systemd on
# Linux, launchd on macOS). On Windows use install-bridge.ps1.
#
#   curl -fsSL https://raw.githubusercontent.com/W3D3/dartcade/main/scripts/install-bridge.sh | sh
#   curl -fsSL .../install-bridge.sh | sh -s -- --service --board-url http://localhost:3180
#   curl -fsSL .../install-bridge.sh | sh -s -- --uninstall [--purge]
#   curl -fsSL .../install-bridge.sh | sh -s -- --cameras   (also installs ffmpeg, for scoring from cameras)
#
# Options (--service only; run again with new values to change them, anything left out resets):
#   --service             install and start the service (systemd on Linux, launchd on macOS)
#   --board-url URL       Board Manager address (default: http://localhost:3180)
#   --backend-url URL     dartcade server (default: the hosted one)
#   --token TOKEN         bridge token (skips the pairing code)
#   --install-token TOKEN one-time token from the dashboard's install command (also pairs the bridge)
#   --uninstall           stop and remove the service (keeps its config and pairing)
#   --purge               with --uninstall: also delete the config and the pairing
#   --cameras             also install ffmpeg (apt, dnf, apk, pacman or Homebrew), which scoring from the
#                         bridge's own cameras needs; Board Manager doesn't. On macOS --service then
#                         starts the bridge at your login (a LaunchAgent), where it may use the cameras
#   --board-manager-unit UNIT
#                         Linux: the Autodarts systemd unit a switch to Dartcade Vision stops and a switch
#                         back starts (default: the autodarts*.service found, a system unit first, else a
#                         user unit); none leaves Autodarts alone
#   --board-manager-user USER
#                         Linux, with --board-manager-unit: the user whose systemd --user manager runs it
#   --channel early       install the newest early access bridge (a GitHub pre-release) when it is
#                         newer than the newest stable one; the default, stable, never installs one
#
# Env vars:
#   DARTCADE_INSTALL_DIR     where to install the binary (default: /usr/local/bin)
#   DARTCADE_BRIDGE_VERSION  a release tag, e.g. bridge-v0.20.1 or v0.19.1 (default: the newest bridge release)
#   DARTCADE_BRIDGE_CHANNEL  same as --channel
#   DARTCADE_BOARD_MANAGER_UNIT, DARTCADE_BOARD_MANAGER_USER  same as --board-manager-unit, --board-manager-user
#   DARTCADE_BOARD_URL, DARTCADE_BACKEND_URL, DARTCADE_TOKEN, DARTCADE_INSTALL_TOKEN  same as the options above
set -e

repo="W3D3/dartcade"
bin_name="dartcade-bridge"
install_dir="${DARTCADE_INSTALL_DIR:-/usr/local/bin}"
version="${DARTCADE_BRIDGE_VERSION:-latest}"
board_url="${DARTCADE_BOARD_URL:-}"
backend_url="${DARTCADE_BACKEND_URL:-}"
token="${DARTCADE_TOKEN:-}"
install_token="${DARTCADE_INSTALL_TOKEN:-}"
channel="${DARTCADE_BRIDGE_CHANNEL:-stable}"
bm_unit="${DARTCADE_BOARD_MANAGER_UNIT:-}"
bm_user="${DARTCADE_BOARD_MANAGER_USER:-}"
service=0
uninstall=0
purge=0
cameras=0


die() {
  echo "error: $*" >&2
  exit 1
}

# Values end up in a service definition, so keep them free of characters that need escaping.
need_value() {
  [ $# -ge 2 ] && [ -n "$2" ] || die "$1 needs a value"
  case "$2" in
    *[[:space:]\"\'\\]*) die "$1: the value must not contain spaces, quotes or backslashes" ;;
  esac
}

while [ $# -gt 0 ]; do
  case "$1" in
    --service) service=1 ;;
    --uninstall) uninstall=1 ;;
    --purge) purge=1 ;;
    --cameras) cameras=1 ;;
    --board-url) need_value "$@"; board_url="$2"; shift ;;
    --backend-url) need_value "$@"; backend_url="$2"; shift ;;
    --token) need_value "$@"; token="$2"; shift ;;
    --install-token) need_value "$@"; install_token="$2"; shift ;;
    --channel) need_value "$@"; channel="$2"; shift ;;
    --board-manager-unit) need_value "$@"; bm_unit="$2"; shift ;;
    --board-manager-user) need_value "$@"; bm_user="$2"; shift ;;
    *) die "unknown option '$1' (options are listed at the top of the script)" ;;
  esac
  shift
done

# The channels of backend/src/shared/bridgeChannels.ts and whether each takes GitHub pre-releases
# (bridgeChannels.test.ts holds this table to that list)
case "$channel" in
  stable) prereleases=0 ;;
  early) prereleases=1 ;;
  *) die "--channel must be stable or early" ;;
esac

# Commands that write outside the user's home run through sudo unless we're root already.
sudo_cmd=""
if [ "$(id -u)" -ne 0 ]; then
  sudo_cmd="sudo"
fi

require_systemd() {
  [ "$(uname -s)" = "Linux" ] || die "this check is for Linux with systemd"
  [ -d /run/systemd/system ] || die "systemd isn't running on this machine, so there is no service to install"
  if [ -n "$sudo_cmd" ]; then
    command -v sudo >/dev/null 2>&1 || die "installing the service needs root: run as root or install sudo"
  fi
}

if [ "$uninstall" = 1 ]; then
  [ "$(uname -s)" = "Darwin" ] || require_systemd
  [ -x "${install_dir}/${bin_name}" ] || die "nothing to remove: ${install_dir}/${bin_name} doesn't exist"
  if [ "$purge" = 1 ]; then $sudo_cmd "${install_dir}/${bin_name}" uninstall --purge; else $sudo_cmd "${install_dir}/${bin_name}" uninstall; fi
  echo "The binary stays at ${install_dir}/${bin_name}."
  exit 0
fi

if [ "$service" = 1 ] && [ "$(uname -s)" != "Darwin" ]; then require_systemd; fi

os="$(uname -s)"
arch="$(uname -m)"

case "$os" in
  Linux) os_name=linux ;;
  Darwin) os_name=darwin ;;
  *) die "unsupported OS '$os' — download a build from https://github.com/${repo}/releases" ;;
esac

case "$arch" in
  x86_64 | amd64) arch_name=amd64 ;;
  arm64 | aarch64) arch_name=arm64 ;;
  *) die "unsupported architecture '$arch' — download a build from https://github.com/${repo}/releases" ;;
esac

if [ "$version" = "latest" ]; then
  # The bridge has its own releases (bridge-vX.Y.Z); "latest" on GitHub is the app's. Drafts are
  # hidden from this API. Early access releases are marked pre-release: a release's "prerelease"
  # follows its "tag_name" with no nested object between, so on stable each tag is kept only when it
  # is false.
  # shortcut: reads only the first 100 releases, enough while bridge and app releases alternate
  version="$(curl -fsSL "https://api.github.com/repos/${repo}/releases?per_page=100" | tr ',' '\n' |
    awk -F'"' -v pre="$prereleases" '$2 == "tag_name" { tag = $4 } $2 == "prerelease" && (pre || /false/) { print tag }' |
    grep -E '^bridge-v[0-9]+\.[0-9]+\.[0-9]+$' | sed 's/^bridge-v//' |
    sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)"
  if [ -n "$version" ]; then version="bridge-v${version}"; fi
fi
if [ "$version" = "latest" ] || [ -z "$version" ]; then
  # Before the first bridge release the latest app release still carries the bridge
  version=latest
  base="https://github.com/${repo}/releases/latest/download"
else
  base="https://github.com/${repo}/releases/download/${version}"
fi

tmp_file="$(mktemp)"
trap 'rm -f "$tmp_file"' EXIT

# World-executable: the service runs as its own user, not as whoever ran this script.
install_bin() {
  if [ -w "$install_dir" ]; then
    install -m 0755 "$tmp_file" "${install_dir}/$1"
  else
    echo "Using sudo to install into ${install_dir}..."
    sudo install -m 0755 "$tmp_file" "${install_dir}/$1"
  fi
  echo "Installed $1 to ${install_dir}/$1"
}

# The camera source reads the cameras through ffmpeg: the system's own package, kept up to date with it.
install_ffmpeg() {
  if command -v ffmpeg > /dev/null; then
    echo "ffmpeg is installed."
    return
  fi
  echo "Installing ffmpeg..."
  if command -v apt-get > /dev/null; then
    $sudo_cmd apt-get update -q && $sudo_cmd apt-get install -y -q ffmpeg
  elif command -v dnf > /dev/null; then
    $sudo_cmd dnf install -y ffmpeg
  elif command -v apk > /dev/null; then
    $sudo_cmd apk add ffmpeg
  elif command -v pacman > /dev/null; then
    $sudo_cmd pacman -S --noconfirm --needed ffmpeg
  elif command -v brew > /dev/null; then
    brew install ffmpeg
  else
    echo "No package manager found to install ffmpeg: install it yourself to score from the bridge's own cameras."
    return
  fi || echo "Installing ffmpeg failed: install it yourself to score from the bridge's own cameras."
}

asset="${bin_name}_${os_name}_${arch_name}"
echo "Downloading ${asset} (${version})..."
curl -fsSL "${base}/${asset}" -o "$tmp_file"
mkdir -p "$install_dir" 2>/dev/null || true
install_bin "$bin_name"

# Releases before the camera source don't carry it; the bridge then scores from Board Manager only.
vision_asset="dartcade-vision_${os_name}_${arch_name}"
echo "Downloading ${vision_asset} (${version})..."
if curl -fsSL "${base}/${vision_asset}" -o "$tmp_file"; then
  install_bin dartcade-vision
  if [ "$cameras" = 1 ]; then
    install_ffmpeg
  elif ! command -v ffmpeg > /dev/null; then
    echo "To score from the bridge's own cameras, run this again with --cameras to install ffmpeg (Board Manager doesn't need it)."
  fi
else
  echo "This release has no dartcade-vision: the bridge can't score from its own cameras."
fi

trap - EXIT
rm -f "$tmp_file"

if [ "$service" != 1 ]; then
  echo "Run '${bin_name} --help' to see all options."
  echo "To keep it running across restarts, run this script again with --service."
  exit 0
fi

# --- service -------------------------------------------------------------------------------
# The bridge registers itself (systemd on Linux, launchd on macOS) and keeps its settings in its
# own state directory. Running this again replaces the service with the values given now.

set -- install --board-url "${board_url:-http://localhost:3180}"
[ -n "$backend_url" ] && set -- "$@" --backend-url "$backend_url"
[ -n "$token" ] && set -- "$@" --token "$token"
[ -n "$install_token" ] && set -- "$@" --install-token "$install_token"
# A LaunchDaemon can't open the cameras on macOS: the bridge installs a LaunchAgent in your session
[ "$os_name" = darwin ] && [ "$cameras" = 1 ] && set -- "$@" --source cameras
[ "$os_name" = linux ] && [ -n "$bm_unit" ] && set -- "$@" --board-manager-unit "$bm_unit"
[ "$os_name" = linux ] && [ -n "$bm_user" ] && set -- "$@" --board-manager-user "$bm_user"
$sudo_cmd "${install_dir}/${bin_name}" "$@"

if [ "$os_name" = darwin ]; then
  if [ "$cameras" = 1 ]; then
    echo "Logs: ~/Library/Application Support/dartcade/bridge.log"
  else
    echo "Logs: /var/log/${bin_name}.out.log"
  fi
  exit 0
fi

unit_name="${bin_name}.service"
state_dir="/var/lib/${bin_name}"
if [ -n "$token" ]; then
  echo "A token is configured, so there is no pairing code."
elif $sudo_cmd test -s "${state_dir}/bridge.toml" && $sudo_cmd grep -q '^token' "${state_dir}/bridge.toml"; then
  echo "This bridge is already paired."
elif [ -n "$install_token" ]; then
  echo "The install token pairs the bridge by itself; your board appears in the dashboard."
else
  # The bridge prints the code to its log; show it once it's there so the user needn't dig.
  echo "Waiting for the pairing code..."
  i=0
  while [ "$i" -lt 20 ]; do
    if code="$($sudo_cmd journalctl -u "$unit_name" --since "-1min" --no-pager -o cat 2>/dev/null | sed -n '/Pair this board/,/^$/p;/Couldn.t reach/p')" && [ -n "$code" ]; then
      printf '%s\n' "$code"
      break
    fi
    i=$((i + 1))
    sleep 1
  done
fi
echo "Logs: journalctl -u ${unit_name} -f"
