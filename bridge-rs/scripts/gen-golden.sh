#!/usr/bin/env bash
# Writes what the Go differ emits for every recorded Board Manager session (bridge replay) to
# crates/core/tests/golden/<session>.events.jsonl. The Rust differ must emit the same events
# (crates/core/tests/differ_golden.rs). CI reruns this and fails on a diff. Visit ids are random
# ULIDs, so each is replaced by visit-<n> in the order it first appears; the Rust test does the same.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
out="$root/bridge-rs/crates/core/tests/golden"
rm -f "$out"/*.events.jsonl
bin="$(mktemp -d)/bridge"
(cd "$root/bridge" && go build -o "$bin" ./cmd/bridge)
for f in "$root"/bridge/internal/differ/testdata/*.jsonl "$root"/fixtures/*.jsonl; do
  "$bin" replay "$f" 2>/dev/null |
    perl -pe 's{"([0-9A-HJKMNP-TV-Z]{26})"}{"\"" . ($n{$1} //= "visit-" . ++$c) . "\""}ge' \
      > "$out/$(basename "$f" .jsonl).events.jsonl"
done
rm -rf "$(dirname "$bin")"
