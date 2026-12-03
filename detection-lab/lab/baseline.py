"""The classical baseline: what changed in each camera's warp is the new dart's smear, a line
pointing away from that camera; the smears cross at the tip."""

import cv2
import numpy as np

from lab.data import CAMS, crop_board
from lab.metrics import Prediction


def smear_line(before: np.ndarray, after: np.ndarray) -> tuple[np.ndarray, np.ndarray, float] | None:
    """The largest changed blob's axis (a point on it, its direction) and its weight, or None."""
    d = cv2.absdiff(cv2.GaussianBlur(after, (5, 5), 0), cv2.GaussianBlur(before, (5, 5), 0))
    # Above the lighting flicker: the image's own noise sets the bar
    _, mask = cv2.threshold(d, max(20.0, float(d.mean() + 4 * d.std())), 255, cv2.THRESH_BINARY)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, comp, stats, _ = cv2.connectedComponentsWithStats(mask)
    if n < 2:
        return None
    best = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    area = int(stats[best, cv2.CC_STAT_AREA])
    if area < 15:
        return None
    ys, xs = np.nonzero(comp == best)
    vx, vy, x0, y0 = cv2.fitLine(np.stack([xs, ys], 1).astype(np.float32), cv2.DIST_HUBER, 0, 0.01, 0.01).ravel()
    # OpenCV's pixel i is centred on i; the crop's continuous coordinates put it at i + ½
    return np.array([x0, y0]) + 0.5, np.array([vx, vy]), float(np.sqrt(area))


def crossing(lines: list[tuple[np.ndarray, np.ndarray, float]]) -> np.ndarray | None:
    """The point nearest every line (weighted least squares), or None if they are near parallel."""
    a, b = np.zeros((2, 2)), np.zeros(2)
    for p, v, w in lines:
        m = w * (np.eye(2) - np.outer(v, v))
        a += m
        b += m @ p
    if np.linalg.cond(a) > 50:
        return None
    return np.linalg.solve(a, b)


def predict(stack: np.ndarray) -> Prediction:
    """From one sample's (6, S, S) input."""
    size = stack.shape[-1]
    lines = [l for c in range(CAMS) if (l := smear_line(stack[2 * c], stack[2 * c + 1])) is not None]
    tip = crossing(lines) if len(lines) >= 2 else None
    return Prediction(crop_board(*tip, size) if tip is not None else None)
