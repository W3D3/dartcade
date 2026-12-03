"""The board's geometry, mirrored from backend/src/shared/board.ts (tests/test_board.py checks it
against a fixture that file generated). Board units: y up, r = 1 at the outer double wire."""

import math
import re

R = {"bull50": 0.037, "bull25": 0.094, "si": 0.582, "tr": 0.629, "so": 0.953, "db": 1.0}
SEGS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]
HALF = math.pi / 20
# The outer double wire of a regulation board, for errors in millimetres
MM_PER_UNIT = 170.0

CLASSES = [f"{p}{n}" for p in "SDT" for n in range(1, 21)] + ["25", "Bull", "Miss"]


def segment_at(x: float, y: float) -> str:
    """The scoring class at a point: S/D/T<n>, 25, Bull or Miss (both singles are one class)."""
    r = math.hypot(x, y)
    if r <= R["bull50"]:
        return "Bull"
    if r <= R["bull25"]:
        return "25"
    if r > R["db"]:
        return "Miss"
    cw = (math.pi / 2 - math.atan2(y, x) + 2 * math.pi) % (2 * math.pi)
    num = SEGS[round(cw / (2 * HALF)) % 20]
    if R["si"] < r <= R["tr"]:
        return f"T{num}"
    if R["so"] < r:
        return f"D{num}"
    return f"S{num}"


def normalise(name: str) -> str:
    """A Board Manager or game segment name as one of CLASSES."""
    if name in ("Bull", "BULL", "50", "D25"):
        return "Bull"
    if name in ("25", "S25"):
        return "25"
    m = re.fullmatch(r"([SDT])(\d{1,2})", name)
    if m and 1 <= int(m[2]) <= 20:
        return name
    return "Miss"


def to_pixel(x: float, y: float, w: int) -> tuple[float, float]:
    """Board units to a warped still's pixel (the spec: px = W/2 + x·W/3, py = W/2 − y·W/3)."""
    return w / 2 + x * w / 3, w / 2 - y * w / 3


def to_board(px: float, py: float, w: int) -> tuple[float, float]:
    return (px - w / 2) * 3 / w, (w / 2 - py) * 3 / w
