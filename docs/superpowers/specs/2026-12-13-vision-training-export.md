# Training data from camera boards

Status: design, 2026-12-13. Builds on the dart detection model's phase 1
(`2026-10-31-dart-detection-model-design.md`) and the camera source (`2026-12-13-vision-board-parity.md`).

## Goal

A board that scores with its own cameras (Dartcade Vision, `detectionSource: 'cameras'`) keeps the
raw camera frames of each dart, with the calibration they were scored on, when its owner shares
training data. An admin downloads them as a dataset that dartcade-vision's benchmark
(`cargo run --bin bench -- DATASET OUT`) and its station's labeller read as they are, with the
game's corrections as labels.

## What happens today

- The camera source sends `camera.still` after each event batch, as a Board Manager bridge does:
  each camera's newest frame straightened onto the board (`vision.Straighten`), a gray JPEG of
  quality 85, at most 1 MiB.
- `SampleCollector.event` keeps a dart only when the bridge's source is `board-manager`. A camera
  board's darts are dropped there, so **no sample of a camera board is stored or exported**.
- Even if they were kept, they would not serve dartcade-vision: its benchmark reads the cameras'
  own frames (not a straightened board), lossless, with each camera's homography and the board's
  rings at the time of the dart. None of that reaches the backend.

## What dartcade-vision reads

The dataset is the station's (`go/station/dataset.go` in `github.com/W3D3/dartcade-vision/go`,
read by `station.OpenDataset`; the benchmark is `src/bin/bench.rs`):

```
dataset.json              {"format": 1, "source": "...", "created": "<RFC 3339>"}
<id>/record.json          one change of the board (below)
<id>/before-<cam>.png     each camera before the dart: 8-bit gray PNG, the camera's frame
<id>/after-<cam>.png      and after it
```

`<id>` is `YYYYMMDD-HHMMSS-NNNN` (UTC, `NNNN` a running number): the benchmark sorts by it and reads
the time from it. `record.json`:

| Field          | Meaning                                                                                                                             |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `at`     | The id, and when the dart settled.                                                                                                  |
| `index`        | The dart's place in its visit, from 0.                                                                                              |
| `homographies` | Per camera, 9 numbers: board units → the frame's pixels (pixel centres at +0.5).                                                    |
| `rings`        | The board's ring radii in board units (`bull50`, `bull25`, `single`, `treble`, `outer`); absent: regulation.                        |
| `detected`     | What the detector said: `tip` (`{X, Y}` in board units), `segment`, `sightings`, `spreadMm`, `confidence`. Null: no dart.           |
| `label`        | What really happened: `kind` (`tip`, `segment`, `miss`, `nodart`, `bounce`, `takeout`), `tip`, `segment`. Absent: not labelled yet. |

The benchmark scores the records labelled `tip`, `segment`, `miss`, `nodart` or `bounce`. For each it
also needs the visit's empty board: it walks back through the records while `index` falls and less
than a minute passes, and takes the first one's `before` frames. So a visit's darts are only useful
with the visit's first dart (index 0) in the dataset.

## Gaps

| Needed                                 | Today                                   | Plan                                             |
| -------------------------------------- | --------------------------------------- | ------------------------------------------------ |
| A camera board's darts kept            | Dropped by the collector                | Keep them, as a second kind of sample            |
| The cameras' own frames, lossless gray | Straightened JPEG stills                | The tracker's before and after frames, PNG       |
| Homographies and rings per dart        | Not sent                                | Sent with the frames                             |
| The detector's answer (tip, sightings) | Only the segment, in `dart.detected`    | Sent with the frames                             |
| Labels from corrections                | The game's final dart, joined at export | Same join, mapped onto the station's label kinds |
| Frames up to ~0.5 MB a camera          | `camera.still` capped at 1 MiB          | A message of its own, one per dart               |
| Not wasting the board's uplink         | Stills always sent                      | Frames only while the backend asks for them      |

## Design

### Bridge (camera source only)

The tracker's `OnChange` already hands over the frames the detector compared: `before` (the board
after the previous change) and `after`, full resolution, gray, per camera, with the tip and the
sightings. The camera source keeps the latest change's frames; when the event batch holding its
`dart.detected` is sent (`afterBatch`, which knows the batch's seq, the `source_seq` the transport
writes into `dart.detected`), it sends one `vision.sample` per camera, each with that `source_seq`.
The frames are dropped instead when the calibration changed between the dart and its batch.

- **Cropped to the board.** Each frame is cut to the box around the board's outer edge projected
  through the camera's homography (radius 1.3 board units: the numbers and near misses stay in),
  and the homography is translated by the box's corner, so the record is exact for the crop. This
  keeps the room out of the pictures and about halves their size. dartcade-vision's README asks for
  exactly that before a dataset is shared.
- **PNG**, as the benchmark demands (8-bit gray). A 720p camera's crop is about 150–300 KB (an
  estimate: noisy or bright frames compress worse), so a three-camera dart is about 0.9–1.8 MB, and
  at 1080p (about 2.25 times the pixels) about 2–4 MB. Encoded off the tracker's goroutine; a sample
  still encoding when the next dart comes is dropped, never queued.
- **Never over the socket's limit.** A message over the backend's 2 MiB `WS_MAX_PAYLOAD` makes it
  close the bridge's socket (1009): the board would drop off line on every dart. So the bridge
  measures each camera's part and drops the whole dart when one is over 1.5 MiB of PNG, with one
  warning per run. At 1080p with a noisy camera that can happen; the board keeps playing.
- **Only while asked.** The backend sends `samples.collect` `{enabled}` after the bridge's hello and
  whenever the answer changes. Until it says `enabled: true` the bridge sends nothing. Board Manager
  bridges ignore it.
- Darts only: a change the detector found no dart in has no `dart.detected` to pair with and is not
  sent (a follow-up could send them as `nodart` candidates).

`vision.sample` is not an event: like `camera.still` it has no envelope or seq, is never acked or
stored by the bridge, and is dropped while the backend is away. A dart is one message per camera,
so each stays well under the backend's 2 MiB socket limit (about 0.5 MB base64 at 720p), which
every socket shares, unauthenticated ones too, and stays as it is. Its data:

```
source_seq       the batch seq of its dart.detected
index            the dart's place in the visit
at               when the dart settled
cam, cameras     this camera's place, and how many parts the dart has
camera           input, crop {x, y, width, height} in the frame, homography (board → crop
                 pixels), before and after: base64 PNG of the cut frame
rings            the board's rings
calibrated_at    when the calibration was made
detected         tip, segment, sightings (cam, tip in board units and in crop pixels)
versions         bridge, dartcade-vision
```

Both are new adbridge messages, level 4: the backend asks only bridges at level 4 or above.

### Backend

- **Consent and flags.** A camera board collects when its owner has `boards.vision.enabled` and
  `detection.collect.enabled`, the board's own consent toggle `share_training_images` is on, and
  `DART_SAMPLES_MAX_GB` is above 0. The same check that keeps Board Manager samples, plus the vision
  flag. Turning sharing off sends `samples.collect {enabled: false}` and deletes the board's
  samples, as today.
- **Storage.** About 0.9–1.8 GB per 1000 darts at 720p with three cameras, 2–4 GB at 1080p (a
  Board Manager sample is about 0.2 GB per 1000). The default cap of 20 GB holds roughly 11,000 to
  22,000 camera darts at 720p. `bytes` counts the frames, so the cap and the 5-minute prune cover
  them unchanged: uncorrected darts go first, oldest first, whatever their source.
- **Pairing.** The collector gathers a dart's parts and pairs them with its stored `dart.detected` by
  `source_seq`, like the stills, and stores it as a sample with `source = 'cameras'`: the frames in
  `dart_sample_stills` (column `jpeg` renamed `image`, as it now holds PNG too; `cam` up to 5), the
  rest in a new `dart_samples.vision` JSON column. One migration. A dart whose parts don't all
  arrive is forgotten once three newer darts of the board are waiting, as the stills' pairing does,
  and so is everything of a board whose bridge drops.
- **Labels** are joined from the game's final dart at export, as today, so a correction made later
  in the visit, or an Undo, is in the dataset:

  | The game's dart         | `label`                           |
  | ----------------------- | --------------------------------- |
  | Corrected, with a spot  | `{kind: "tip", tip, segment}`     |
  | Corrected, a miss       | `{kind: "miss", segment: "Miss"}` |
  | Corrected, segment only | `{kind: "segment", segment}`      |
  | Not corrected           | `{kind: "unconfirmed", segment}`  |

  An uncorrected dart is probably right, but it is the detector's own answer: as a strict label it
  would grade the detector against itself. So it gets the weak kind `unconfirmed` with the game's
  segment (and the spot as `tip`, where the game has one). The benchmark scores only its strict
  kinds and skips it; a training run chooses whether to trust it, and the station's labeller can
  replace it with a real label.

- **Export.** `GET /api/admin/dart-samples/export?format=vision` streams a tar in the station's
  layout, camera samples only, settled as today (an hour). It adds `dartcade.jsonl`, one line per
  record: the sample and board ids, the visit, the game's segment and whether it was corrected, the
  cameras' inputs and crops, and the versions. One directory per board: the benchmark finds a
  visit's empty board by walking back through the records in id order, which two boards' darts
  interleaved would break. A visit whose first dart isn't in the export is left out (its empty
  board is missing). `format=jpeg` (the default) stays as it is for Board Manager samples. The
  download is an API call for now; a button on the Dart samples page is a follow-up.
- **The calibration per board** is in every record (`homographies`, `rings`), as the station writes
  it; a separate `calibration.json` per board would repeat it, so there is none.
- **Privacy text** (`legal/defaults/privacy.md`): camera boards keep each camera's picture of the
  board, cut to the board and its numbers, before and after each dart.

### Tests

- Bridge: the crop and its homography (a synthetic board's point maps to the same pixel in the crop
  as in the frame, shifted), `vision.sample` only after `samples.collect`, a large noisy frame over
  the size limit sends nothing, a recalibrated board's dart sends nothing.
- Backend: pairing, the label mapping (each row of the table), the visit rule, the cap.
- The export read by dartcade-vision's own reader, as a chain of checked-in fixtures
  (`fixtures/vision-export/`): a bridge test writes `parts.json` from its own `sampleOf`, the
  backend test pairs those parts with game darts and writes the exported `dataset/`, and a bridge
  test opens it with `station.OpenDataset` (the bridge module already requires
  `github.com/W3D3/dartcade-vision/go`). Each side fails when its output drifts from the files.

## Delivery

1. This design.
2. Bridge and protocol: `vision.sample`, `samples.collect`, level 4, the crop, the capture.
3. Backend: the migration, pairing and storage, `samples.collect`, the export, the privacy text, the
   reader test.

## Left out

- Changes with no dart (`nodart`, a hand), takeouts and the impact clips the station records.
- Darts the detector missed and the player entered by hand: no frames are tied to them.
- Sharing frames between darts (a dart's `before` is the previous change's `after`): it would halve
  the storage, at the cost of samples that can't be pruned one by one.
