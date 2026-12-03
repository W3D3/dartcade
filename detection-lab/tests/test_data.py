import math

import numpy as np

from lab.board import to_pixel
from lab.data import Archive, crop, crop_pixel, held_out_boards, parse_label, split
from lab.synth import write


def dot_still(x: float, y: float, w: int) -> np.ndarray:
    """A w×w still with one bright pixel-sized dot at board position (x, y)."""
    img = np.zeros((w, w), np.uint8)
    px, py = to_pixel(x, y, w)
    img[int(py), int(px)] = 255
    return img


def peak(img) -> tuple[float, float]:
    i, j = np.unravel_index(np.argmax(img), img.shape)
    return j + 0.5, i + 0.5


def test_crop_puts_a_point_where_crop_pixel_says():
    for x, y in [(0, 0), (0.5, -0.3), (-0.9, 0.7)]:
        got = peak(crop(dot_still(x + 1e-4, y + 1e-4, 1200), 240))
        want = crop_pixel(x, y, 240)
        assert math.dist(got, want) <= 1.0, (x, y, got, want)


SPEC_LINE = {
    "id": "123", "boardId": "b1", "bmVersion": "2.1.0", "capturedAt": "2026-11-07T10:00:00.000Z",
    "autodarts": {"segment": "S6", "coords": {"x": 0.9, "y": 0.048}},
    "final": {"segment": "D6", "coords": {"x": 0.986, "y": 0.048}, "corrected": True},
    "label": "corrected_spot",
}


def test_parse_label_takes_the_final_dart():
    s = parse_label(SPEC_LINE)
    assert (s.label, s.segment, s.tip, s.autodarts_segment, s.truth) == ("corrected_spot", "D6", (0.986, 0.048), "S6", None)


def test_a_dart_outside_a_game_keeps_autodarts_answer():
    s = parse_label({**SPEC_LINE, "final": None, "label": "autodarts"})
    assert (s.label, s.segment, s.tip) == ("no_game", "S6", (0.9, 0.048))


def test_split_keeps_each_board_on_one_side():
    # Boards of 1 to 10 samples
    samples = [parse_label({**SPEC_LINE, "id": f"{b}-{i}", "boardId": f"b{b}"}) for b in range(1, 11) for i in range(b)]
    train, test = split(samples, held_out_boards(samples, 0.25))
    assert len(train) + len(test) == len(samples)
    assert not {samples[i].board for i in train} & {samples[i].board for i in test}
    # Enough boards to hold out a quarter, and never every board
    assert 0.25 * len(samples) <= len(test) < len(samples) - 10


def test_synthetic_tar_reads_back(tmp_path):
    write(tmp_path / "s.tar", boards=2, per_board=2, seed=5)
    archive = Archive(tmp_path / "s.tar")
    assert [s.board for s in archive.samples] == ["synth-5-0", "synth-5-0", "synth-5-1", "synth-5-1"]
    assert archive.stack("1", 64).shape == (6, 64, 64)
    assert all(s.truth is not None for s in archive.samples)
