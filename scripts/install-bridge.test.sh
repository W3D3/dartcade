#!/usr/bin/env sh
# Runs install-bridge.sh --service against stubs (curl, uname, id, journalctl) and a fake bridge that
# records what it was asked, so the flags the script passes to `dartcade-bridge install` are checked
# without a download, root or a real service. Run from the repo root: sh scripts/install-bridge.test.sh
set -eu

root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/stubs" "$work/bin"

# curl hands out the fake bridge for its own download and fails dartcade-vision's (an old release)
cat > "$work/stubs/curl" <<STUB
#!/bin/sh
out=""; url=""
while [ \$# -gt 0 ]; do case "\$1" in -o) out="\$2"; shift ;; -*) ;; *) url="\$1" ;; esac; shift; done
case "\$url" in
  *dartcade-bridge_*) printf '#!/bin/sh\necho "\$*" >> "$work/calls"\n' > "\$out" ;;
  *) exit 22 ;;
esac
STUB
# shellcheck disable=SC2016 # the stub reads its own $1
printf '#!/bin/sh\ncase "$1" in -m) echo x86_64 ;; *) echo Linux ;; esac\n' > "$work/stubs/uname"
printf '#!/bin/sh\necho 0\n' > "$work/stubs/id"
printf '#!/bin/sh\n' > "$work/stubs/journalctl"
chmod +x "$work/stubs/"*

run() {
  : > "$work/calls"
  PATH="$work/stubs:$PATH" DARTCADE_INSTALL_DIR="$work/bin" DARTCADE_BRIDGE_VERSION=bridge-v0.0.0 \
    sh "$root/scripts/install-bridge.sh" --service --token t "$@" > "$work/out" 2>&1 || {
    cat "$work/out"
    echo "FAIL: install-bridge.sh $* exited non-zero"
    exit 1
  }
  cat "$work/calls"
}

expect() {
  case "$2" in
    *"$3"*) ;;
    *) echo "FAIL: $1: the bridge got '$2', want '$3'"; exit 1 ;;
  esac
}
refuse() {
  case "$2" in
    *"$3"*) echo "FAIL: $1: the bridge got '$2', which must not contain '$3'"; exit 1 ;;
  esac
}

# The script checks for systemd itself; a CI runner without it fails rather than passing a skipped test
if [ ! -d /run/systemd/system ]; then
  [ -z "${CI:-}" ] || { echo "FAIL: CI ran this without systemd"; exit 1; }
  echo "skip: needs a systemd machine"
  exit 0
fi

got="$(run)"
expect "default" "$got" "install --board-url http://localhost:3180 --token t"
refuse "default" "$got" "--board-manager-unit" # the bridge's install finds the unit itself

got="$(run --board-manager-unit autodarts.service)"
expect "a unit" "$got" "--board-manager-unit autodarts.service"

got="$(run --board-manager-unit autodarts.service --board-manager-user pi)"
expect "a user unit" "$got" "--board-manager-unit autodarts.service --board-manager-user pi"

got="$(run --board-manager-unit none)"
expect "turned off" "$got" "--board-manager-unit none"

got="$(DARTCADE_BOARD_MANAGER_UNIT=my-bm.service run)"
expect "from the environment" "$got" "--board-manager-unit my-bm.service"

if PATH="$work/stubs:$PATH" DARTCADE_INSTALL_DIR="$work/bin" sh "$root/scripts/install-bridge.sh" --service --board-manager-unit "a b" > /dev/null 2>&1; then
  echo "FAIL: a unit with a space was taken"
  exit 1
fi

echo "ok: install-bridge.sh passes --board-manager-unit and --board-manager-user to the bridge's install"
