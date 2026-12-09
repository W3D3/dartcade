#!/usr/bin/env bash
# The vision detector's benchmark on a labelled dataset (bridge vision --record, or an admin sample
# export): the tallies on stdout, a JUnit report (junit.xml, one test per dart) and a page of every
# dart it got wrong (index.html: board view, camera frames, label and detector, zoom).
#
#   scripts/vision-bench.sh DATASET [OUT]
#
# DATASET may also come from $VISION_DATASET; with VISION_SYNC=host:dir it is first copied from
# there (e.g. VISION_SYNC=autodarts:vision-dataset). OUT defaults to $TMPDIR/vision-bench: the
# report holds the board's camera images, which stay out of git.
set -euo pipefail

dataset=${1:-${VISION_DATASET:?usage: scripts/vision-bench.sh DATASET [OUT] (or set VISION_DATASET)}}
out=${2:-${TMPDIR:-/tmp}/vision-bench}
if [[ -n ${VISION_SYNC:-} ]]; then
  rsync -a "$VISION_SYNC/" "$dataset/"
fi
mkdir -p "$out"
dataset=$(cd "$dataset" && pwd)
out=$(cd "$out" && pwd)
cd "$(dirname "$0")/../bridge"
go run ./cmd/bridge vision bench --junit "$out/junit.xml" --report "$out" "$dataset"
