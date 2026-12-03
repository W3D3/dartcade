# Dart detection lab: results

The offline prototype of the [detection spec](../superpowers/specs/2026-10-31-dart-detection-model-design.md)'s
phase 3: from the warped before and after stills of a board's three cameras, where did the dart land?
Code and commands in [`detection-lab/`](../../detection-lab/README.md). Measured 2026-12-03.

## Verdict

**Go for the next step, no-go for autocorrect.** A 0.23 M-weight model trained on 1,967 production
darts reproduces Autodarts' segment on **91.5%** of the darts of four boards it never saw (top 3:
98.8%, median 2.1 mm from Autodarts' position), where a classical baseline manages 34.1%. It runs in
about 6 ms per dart on a desktop CPU and exports to a 0.9 MB ONNX file.

That number measures **agreement with Autodarts, not accuracy**. Production has 12 corrected darts
in 30,248, so there is no ground truth to score against, and a model trained on Autodarts' answers
can at best copy them, mistakes included. Autocorrect needs the opposite: to be right where Autodarts
is wrong. Before that can even be measured we need a gold set (phase 2's tip clicks).

## Data

Production, read-only, 2026-12-03 02:35 UTC (`dart_samples` joined to its game dart exactly as
`backend/src/db/dartSamples.ts` does; boards that share; invalidated games and the last hour left
out):

|                             |                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Samples                     | 30,248 (12.7 GB of stills)                                                                                                      |
| Boards                      | 13 with samples (16 paired, all sharing)                                                                                        |
| Board Manager               | 2.1.1: 23,735 (1000 px stills), 1.0.6: 6,513 (600 px)                                                                           |
| Labels                      | `autodarts` 30,236, `corrected_spot` 4, `corrected_segment` 8                                                                   |
| Thrown in a Dartcade game   | 2,027 (6.7%, 38 games); the rest were thrown outside a game, so their label is Autodarts' answer with no chance of a correction |
| Game input but no game dart | 225 (11% of the in-game samples: undone darts, visits never committed)                                                          |

Over the 5 GB limit, so this run used 2,828 samples: all 1,802 with a game dart (the 12 corrected
included) plus the newest 100 without one per board, taken per board rather than newest overall so
the split by board has data on every board. The tar stays outside the repository.

**Label noise.** Corrections are 12 in 30,248 (0.04%), or 12 in 1,802 among darts in a game
(0.7%). The four dragged corrections moved the dart a median 42.5 mm, so when Autodarts is wrong it
is wrong by a lot, not by a wire. How often it is wrong and nobody corrected it is unknown: that is
what the gold set has to tell us.

**Board setups differ a lot.** The cameras sit at different angles per board, boards differ in make,
lighting and how much of the surround the warp shows, and darts range from white flights under an
LED ring to black ones. The split is by board for that reason.

## Setup

- **Target**: the dart's tip in board units (r = 1 at the outer double wire), the final dart's
  position (Autodarts' unless a player moved it); its scoring class `S/D/T<n>`, `25`, `Bull` or
  `Miss` follows by geometry.
- **Split**: whole boards, held out in a seeded random order until they hold 25% of the samples.
  Production: 4 test boards, 861 darts, among them both Board Manager 1.0.6 boards, which the model
  never trained on.
- **Metrics**: segment agreement, top 3 (the heatmap's mass per class; for the baseline a 3 mm
  Gaussian around its point), the distance to the target in mm (170 mm to the double wire).
- **Input**: per camera, the before and after still, grey, cropped to r ≤ 1.2 and area-averaged to
  256 px (about 1.6 mm per pixel).

## Results

Production, 861 darts on 4 held-out boards, against the final dart:

| Detector                                                            | Segment   | Top 3     | Median mm | p90 mm  |
| ------------------------------------------------------------------- | --------- | --------- | --------- | ------- |
| Classical baseline (change mask, a line per camera, their crossing) | 34.1%     | 53.8%     | 26.5      | 126.6   |
| U-Net trained on synthetic darts only                               | 20.2%     | 34.4%     | 195.2     | 292.4   |
| **U-Net trained on production**                                     | **91.5%** | **98.8%** | **2.1**   | **7.1** |
| U-Net, synthetic weights then production                            | 93.3%     | 99.0%     | 1.9       | 6.5     |

Starting from the synthetic model's weights gains 1.8 points; with 861 darts that is about two
standard errors, from one run each, so a hint rather than a result.

By ring (U-Net trained on production): singles 94.9% (n = 663), trebles 79.7% (118), doubles 74.1%
(27), misses 84.8% (46), bull and 25 7 of 7. The commonest disagreements are a ring boundary, not a
neighbouring number: T20 → S20 (12), S20 → T20 (11), T5 → S5 (3). By board: 95.0%, 95.8% (1.0.6),
90.6% (1.0.6), 86.8%.

Where a player corrected Autodarts (9 test darts, far too few for a rate, but the only ground truth
there is): the model gives the player's segment on 4 and Autodarts' wrong one on 2. On 2 more it
names a third segment but lies much closer to the player's spot than Autodarts did (4 mm against
39 mm, 20 mm against 148 mm), and 1 matches neither. So it does not just copy Autodarts' big
mistakes, which is what makes its disagreements worth looking at.

Synthetic data (3,000 darts, 12 boards, 3 held out = 750 darts), against the true position:

| Detector           | Segment | Top 3 | Median mm | p90 mm |
| ------------------ | ------- | ----- | --------- | ------ |
| Classical baseline | 77.1%   | 92.9% | 4.6       | 21.5   |
| U-Net              | 95.2%   | 99.9% | 0.9       | 2.3    |

The synthetic generator draws each dart where each camera's ray meets the board plane, the way the
warp shows it. It was useful to build and test the pipeline, and the synthetic model alone does
transfer to one production board (63% agreement, 5.3 mm median), but it fails on the rest, mostly
by putting the dart off the board. It is no stand-in for real data.

The synthetic test darts the model scores wrong, largest error first (green: truth, blue: baseline,
red: model; each camera's after still):

![Synthetic test darts the model scores wrong](synthetic-worst.jpg)

Each is a dart a millimetre or two across a wire. Real-data failures are not shown: those stills are
players' boards.

## Cost

0.23 M weights, 0.9 MB as ONNX (opset 17, matches PyTorch to 4e-6). Inference 5.6 ms per dart with
onnxruntime on a laptop CPU (Core i9-9980HK, shared with other jobs); on a Raspberry Pi 5 it is likely several times slower (a guess:
not measured). Training: 20 epochs of 1,967 darts, about an hour on 6 CPU threads.

## What more data would buy

Not volume: production already holds 10 times the darts used here, and another 30,000 Autodarts
labels would teach the model to copy Autodarts more closely. What is missing is **gold labels**:
darts whose position a person confirmed. A few hundred, spread over the boards, would measure
accuracy and how often Autodarts is wrong; to train on them as well, plan on a few thousand. Two
ways to get them: phase 2's tip clicks on the admin page, and more corrections, which needs more
darts thrown inside Dartcade games (6.7% today).

## Next steps

1. **Gold set** (phase 2): the admin page shows a sample's stills and takes a click on the tip. Start
   with every corrected sample and the darts where this model and Autodarts disagree, which are the
   cheapest way to find Autodarts' mistakes.
2. **Measure against it**: Autodarts' accuracy, this model's, and whether the model's confidence (its
   heatmap's peak) separates its right answers from its wrong ones.
3. **Shadow mode** only after that: the model's answer logged next to Autodarts' on each dart, as the
   spec describes, never changing a game.
4. **Model**: the ring boundaries are where it loses; a second stage at full resolution around the
   peak (1000 px stills give 0.5 mm per pixel) is the obvious next experiment, and colour input.
5. **Data hygiene**: the join loses 11% of in-game darts (an input with no game dart); worth checking
   which of those are undone darts and which are a join gap.
