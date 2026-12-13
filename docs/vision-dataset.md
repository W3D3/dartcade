# Camera boards' training data

A board that scores with its own cameras (Dartcade Vision) keeps each dart's camera frames when its
owner shares training data (Settings → Boards → Dart detection) and the `boards.vision.enabled` and
`detection.collect.enabled` flags are on for the owner. An admin downloads them as datasets that
[dartcade-vision](https://github.com/W3D3/dartcade-vision)'s benchmark and station read as they are.
Design: `docs/superpowers/specs/2026-12-13-vision-training-export.md`.

## Downloading

`GET /api/admin/dart-samples/export?upTo=<id>&format=vision` (admins; `after=<id>` continues an
earlier download, `upTo` is the Dart samples page's newest settled sample). Only darts at least an
hour old are included, so their visit can no longer be corrected.

```sh
tar -xf dart-samples-0-1234-vision.tar
cargo run --release --bin bench -- vision-<boardId> bench-out    # in dartcade-vision
```

## Layout

One directory per board, each a dataset of the station's format 1:

```
vision-<boardId>/dataset.json             {"format": 1, "source": ..., "created": ...}
vision-<boardId>/dartcade.jsonl           one line per record: dartcade's side of it (below)
vision-<boardId>/<id>/record.json         the station's Record
vision-<boardId>/<id>/before-<cam>.png    each camera before the dart: 8-bit gray PNG
vision-<boardId>/<id>/after-<cam>.png     and after it
```

`<id>` is `YYYYMMDD-HHMMSS-NNNN`: the dart's time (UTC) and its place in the download. A board's
records never interleave with another board's, which the benchmark needs to find a visit's empty
board (the before frames of the visit's first dart).

- **Frames** are cut to the board: the box around the board out to 1.3 board units, so the numbers
  and near misses are in it and the room is not. `homographies` in `record.json` map the board onto
  the cut frames; `dartcade.jsonl` says where each cut lies in the camera's frame.
- **`detected`** is what dartcade-vision said when the dart was thrown: its tip, segment and each
  camera's sighting (`Area` is 0: the bridge doesn't send it).
- **`label`** comes from the game, as it stands at the download:

  | The game's dart                      | `label`                                                                       |
  | ------------------------------------ | ----------------------------------------------------------------------------- |
  | Corrected by the player, with a spot | `{"kind": "tip", "tip": {"X", "Y"}, "segment"}`                               |
  | Corrected to a miss                  | `{"kind": "miss", "segment": "Miss"}`                                         |
  | Corrected, segment only              | `{"kind": "segment", "segment"}`                                              |
  | Not corrected                        | `{"kind": "unconfirmed", "segment", "tip"}` (`tip` where the game has a spot) |

  A dart nobody corrected is probably right, but it is the detector's own answer, so it gets the
  weak kind `unconfirmed`: the benchmark scores only its strict kinds and skips it, a training run
  chooses whether to trust it, and the station's labeller
  (`dartcade-vision-station label vision-<boardId>`) can replace it with a real label.

- **`dartcade.jsonl`**: `id` (the record), `sampleId`, `visitId`, `game` (`{segment, coords,
  corrected}`, null outside a game), `cameras` (`input`, `crop` per camera), `calibratedAt`,
  `versions` (`bridge`, `vision`).

Left out: a visit whose first dart isn't in the download (no empty board), changes with no dart,
bounce-outs, takeouts and darts entered by hand.

## Privacy

The frames show the board and its surround only, from boards whose owners share. Keep downloads off
public places: they are the players' data. Turning sharing off deletes a board's samples.
