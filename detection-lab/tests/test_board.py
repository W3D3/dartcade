import json
from pathlib import Path

from lab.board import normalise, segment_at, to_board, to_pixel

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "board.json").read_text())


def test_segment_at_matches_board_ts():
    wrong = [(x, y, name) for x, y, name in FIXTURE if segment_at(x, y) != normalise(name)]
    assert not wrong, wrong[:5]
    assert {segment_at(x, y) for x, y, _ in FIXTURE} >= {"T20", "D3", "S11", "25", "Bull", "Miss"}


def test_normalise_board_manager_names():
    assert [normalise(n) for n in ["T20", "D25", "25", "Bull", "M5", "S0", "Miss"]] == ["T20", "Bull", "25", "Bull", "Miss", "Miss", "Miss"]


def test_pixel_round_trip_and_spec_example():
    # The spec's example: the outer double wire at r ≈ 333 px on a 1000 px still, 20 at the top
    assert to_pixel(0, 1, 1000) == (500, 500 - 1000 / 3)
    assert to_board(*to_pixel(0.3, -0.7, 600), 600) == (0.3, -0.7)
