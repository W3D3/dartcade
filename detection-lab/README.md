# detection-lab

An offline research prototype for the dart detection epic
([spec](../docs/superpowers/specs/2026-10-31-dart-detection-model-design.md), phase 3): given the
warped before and after still of each of the three cameras, where did the dart land? Nothing here runs in the app,
and nothing in the app calls it. Results are in [`docs/detection-lab/RESULTS.md`](../docs/detection-lab/RESULTS.md).

## The data stays out of git

Real samples are players' boards: keep the tar and everything made from it **outside the repository**
(the commands below use `~/Dev/dart-samples/`), never commit an image from it, never upload it to an
outside service. Screenshots in docs and PRs are synthetic only, or approved by the owner.

Get a tar from `#/admin/dart-samples` → Download dataset (an admin's session). Its layout is
`<id>/{before,after}-{cam}.jpg` plus `labels.jsonl` (the API's `DartSample`). The lab reads it in
place and caches the decoded input beside it (`<tar>.256.u8`, about 0.4 MB per sample; delete it when
the tar changes).

## Commands

Python 3.12 and every dependency are pinned (`uv.lock`; PyTorch is the CPU build). On the shared dev
machine, run heavy commands under the lock and with at most 6 threads:

```sh
cd detection-lab
uv sync
export OMP_NUM_THREADS=6
L="flock /tmp/dartcade-heavy.lock"
D=~/Dev/dart-samples

$L uv run python -m lab synth $D/synth/synth.tar        # 3000 synthetic samples, 12 boards (~10 min, ~1 GB)
uv run python -m lab stats $D/synth/synth.tar           # what a tar holds, label mix and noise
$L uv run python -m lab baseline $D/synth/synth.tar --out $D/runs/baseline.json
$L uv run python -m lab train $D/synth/synth.tar $D/runs/unet   # stops after 25 min; run again to resume
$L uv run python -m lab evaluate $D/synth/synth.tar $D/runs/unet
$L uv run python -m lab export $D/runs/unet             # model.onnx, checked against PyTorch
$L uv run python -m lab figure $D/synth/synth.tar $D/runs/unet out.jpg   # worst test darts; refuses real data
uv run pytest
```

Training holds out whole boards until they hold a share of the samples (`--test-share`, default
0.25) and stores the held-out board ids in the run's `config.json`. `evaluate` and `figure` test on
exactly those boards, whatever tar they get, and resuming with another tar, size, share or epoch
count is refused, so no board's cameras are both trained and tested on. `baseline` takes the same
flag and, on the same tar, holds out the same boards.

## How it works

- `lab/board.py`: the board's geometry, mirrored from `backend/src/shared/board.ts`;
  `tests/test_board.py` checks it against a fixture that file wrote (`node tests/board_fixture.ts`).
  Classes are `S/D/T<n>`, `25`, `Bull`, `Miss` (the inner and outer single are one class).
- `lab/data.py`: reads the tar; the input is the board out to r = 1.2, grey, before and after per
  camera: `(6, 256, 256)`.
- `lab/synth.py`: synthetic boards and darts. A warped still maps the board plane exactly, so a point
  of the dart above the board shows where the camera's ray through it meets the plane: each camera
  smears the dart away from itself and the smears cross at the tip. Labels get Autodarts-like noise
  and corrections. It exists to build and test the pipeline, not to stand in for real data.
- `lab/baseline.py`: classical. The changed blob in each camera is the new dart's smear; fit a line
  to each and take the point nearest all of them.
- `lab/model.py`: a small U-Net (about 0.23 M weights; its first layer already halves the
  resolution, which is where a CPU spends its time) to a heatmap of the tip at half the input's resolution, trained with a Gaussian target plus soft-argmax; rotation, mirroring, camera order,
  lighting and per-camera calibration shifts as augmentation. Exports to ONNX.
- `lab/metrics.py`: segment accuracy, top 3 (from the heatmap's mass per class), the error in mm
  where a position is known, by ring, by label and by board, the commonest confusions, and Autodarts'
  own score against the same target.
