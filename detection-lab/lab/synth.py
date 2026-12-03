"""Synthetic samples in the admin page's tar format, for building and testing the pipeline before
real data arrives. Not a substitute for it: numbers measured on these say the code works, not that
the model would.

A warped still maps the board plane exactly, so a point of the dart at height h shows where the
camera's ray through it meets the plane: each camera smears the dart away from itself, and the
smears cross at the tip. Autodarts' cameras sit a few cm in front of the board, so the smear is long.
"""

import io
import json
import math
import tarfile
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from lab.board import HALF, MM_PER_UNIT, R, SEGS, segment_at, to_pixel

MM = 1 / MM_PER_UNIT
# Along the dart's axis from the tip (mm): steel point, barrel, shaft, flight; and their widths
PARTS = [(0, 30, 2.0), (30, 80, 7.0), (80, 110, 4.5), (105, 150, 30.0)]


@dataclass
class Camera:
    x: float
    y: float
    h: float


@dataclass
class BoardLook:
    size: int
    cams: list[Camera]
    base: list[np.ndarray]  # the empty board as each camera's warp shows it (BGR)
    gain: list[np.ndarray]  # per camera's lighting over the still


def render_board(size: int, rng: np.random.Generator) -> np.ndarray:
    """A top-down board in the warp's frame (r = 1 at W/3), BGR."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) + 0.5
    x, y = (xx - size / 2) * 3 / size, (size / 2 - yy) * 3 / size
    r = np.hypot(x, y)
    cw = (math.pi / 2 - np.arctan2(y, x) + 2 * math.pi) % (2 * math.pi)
    seg = np.round(cw / (2 * HALF)).astype(int) % 20
    even = seg % 2 == 0
    tone = rng.uniform(0.8, 1.1)
    black, cream = np.array([30, 30, 32]) * tone, np.array([180, 215, 225]) * tone
    red, green = np.array([40, 40, 190]) * tone, np.array([60, 140, 40]) * tone
    wall = rng.uniform(60, 200, 3)
    img = np.empty((size, size, 3), np.float32)
    img[:] = wall
    img[r <= 1.32] = black
    single = (r > R["bull25"]) & (r <= R["db"])
    img[single & even] = black
    img[single & ~even] = cream
    rings = ((r > R["si"]) & (r <= R["tr"])) | ((r > R["so"]) & (r <= R["db"]))
    img[rings & even] = red
    img[rings & ~even] = green
    img[r <= R["bull25"]] = green
    img[r <= R["bull50"]] = red
    # Sisal's fibre texture
    img += cv2.GaussianBlur(rng.normal(0, 14, (size, size)).astype(np.float32), (0, 0), 0.8)[..., None]
    img = np.clip(img, 0, 255).astype(np.uint8)
    wire = (170, 175, 180)
    c = (size // 2, size // 2)
    lw = max(1, size // 500)
    for k in ("bull50", "bull25", "si", "tr", "so", "db"):
        cv2.circle(img, c, round(R[k] * size / 3), wire, lw, cv2.LINE_AA)
    for i in range(20):
        a = math.pi / 2 - (2 * i + 1) * HALF
        p0 = to_pixel(R["bull25"] * math.cos(a), R["bull25"] * math.sin(a), size)
        p1 = to_pixel(math.cos(a), math.sin(a), size)
        cv2.line(img, tuple(map(round, p0)), tuple(map(round, p1)), wire, lw, cv2.LINE_AA)
    for i, n in enumerate(SEGS):
        a = math.pi / 2 - 2 * i * HALF
        px, py = to_pixel(1.14 * math.cos(a), 1.14 * math.sin(a), size)
        s = size / 900
        cv2.putText(img, str(n), (round(px - 14 * s), round(py + 9 * s)), cv2.FONT_HERSHEY_SIMPLEX, s, (230, 230, 230), max(1, round(2 * s)), cv2.LINE_AA)
    return img


def make_look(rng: np.random.Generator, size: int) -> BoardLook:
    board = render_board(size, rng)
    start = rng.uniform(0, 2 * math.pi)
    cams, base, gain = [], [], []
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size - 0.5
    for i in range(3):
        a = start + i * 2 * math.pi / 3 + rng.normal(0, 0.15)
        d = rng.uniform(1.7, 2.1)
        cam = Camera(d * math.cos(a), d * math.sin(a), rng.uniform(0.3, 0.65))
        cams.append(cam)
        # Each camera's calibration is off by a pixel or two, and blurs the board a little
        shift = np.float32([[1, 0, rng.normal(0, 1.0) * size / 600], [0, 1, rng.normal(0, 1.0) * size / 600]])
        b = cv2.warpAffine(board, shift, (size, size), borderMode=cv2.BORDER_REFLECT)
        base.append(cv2.GaussianBlur(b, (0, 0), rng.uniform(0.6, 1.4) * size / 600))
        # Lighter towards the camera
        g = 1 + rng.uniform(0.1, 0.35) * (xx * math.cos(a) - yy * math.sin(a)) * 2
        gain.append((g * rng.uniform(0.75, 1.15)).astype(np.float32)[..., None])
    return BoardLook(size, cams, base, gain)


@dataclass
class Dart:
    tip: tuple[float, float]
    axis: np.ndarray  # unit vector out of the board
    colours: list[tuple[int, int, int]]


def throw(rng: np.random.Generator) -> Dart:
    aims = [(0, 0.6), (0, 0), (0, 0.98), (rng.uniform(-0.7, 0.7), rng.uniform(-0.7, 0.7))]
    ax, ay = aims[rng.integers(len(aims))]
    spread = rng.uniform(0.05, 0.2)
    tip = (ax + rng.normal(0, spread), ay + rng.normal(0, spread))
    # The tail droops: the axis leans down (−y) mostly, by up to about 30°
    tilt = abs(rng.normal(0, 0.3))
    side = rng.normal(-math.pi / 2, 0.8)
    axis = np.array([math.sin(tilt) * math.cos(side), math.sin(tilt) * math.sin(side), math.cos(tilt)])
    barrel = int(rng.integers(70, 170))
    colours = [(200, 200, 205), (barrel, barrel, barrel + 10), tuple(int(v) for v in rng.integers(0, 255, 3)), tuple(int(v) for v in rng.integers(0, 255, 3))]
    return Dart(tip, axis, colours)


def draw_dart(img: np.ndarray, dart: Dart, cam: Camera) -> None:
    """The dart as this camera's warp shows it: each point where the camera's ray through it meets the board."""
    size = img.shape[0]
    px_per_unit = size / 3
    for (s0, s1, width), colour in zip(PARTS, dart.colours):
        prev = None
        for s in np.linspace(s0, s1, 12):
            p = np.array([dart.tip[0], dart.tip[1], 0]) + dart.axis * s * MM
            if p[2] >= 0.92 * cam.h:
                break
            k = cam.h / (cam.h - p[2])
            g = (cam.x + (p[0] - cam.x) * k, cam.y + (p[1] - cam.y) * k)
            # Sub-pixel (4 fraction bits), in OpenCV's frame where pixel i is centred on i
            q = tuple(round((v - 0.5) * 16) for v in to_pixel(*g, size))
            if prev is not None:
                w = max(1, round(min(width * MM * k * px_per_unit, 0.08 * size)))
                cv2.line(img, prev, q, colour, w, cv2.LINE_AA, 4)
            if max(abs(v / 16 - size / 2) for v in q) > size:
                break
            prev = q


def still(look: BoardLook, cam: int, darts: list[Dart], rng: np.random.Generator) -> bytes:
    img = look.base[cam].copy()
    for d in darts:
        draw_dart(img, d, look.cams[cam])
    lit = img.astype(np.float32) * look.gain[cam] * rng.uniform(0.96, 1.04)
    lit += 3 * rng.standard_normal(lit.shape, dtype=np.float32)
    ok, jpg = cv2.imencode(".jpg", np.clip(lit, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(75, 92))])
    assert ok
    return jpg.tobytes()


def labels(truth: tuple[float, float], rng: np.random.Generator) -> tuple[dict, dict, str]:
    """Autodarts' answer (a little off, now and then badly), and the final dart after players corrected
    most of the bad ones."""
    ad = (truth[0] + rng.normal(0, 1.0 * MM), truth[1] + rng.normal(0, 1.0 * MM))
    if rng.random() < 0.03:
        ad = (ad[0] + rng.normal(0, 0.06), ad[1] + rng.normal(0, 0.06))
    autodarts = {"segment": segment_at(*ad), "coords": {"x": ad[0], "y": ad[1]}}
    if autodarts["segment"] != segment_at(*truth) and rng.random() < 0.7:
        if rng.random() < 0.6:
            return autodarts, {"segment": segment_at(*truth), "coords": {"x": truth[0], "y": truth[1]}, "corrected": True}, "corrected_spot"
        return autodarts, {"segment": segment_at(*truth), "coords": None, "corrected": True}, "corrected_segment"
    return autodarts, {**autodarts, "corrected": False}, "autodarts"


def write(path: Path, boards: int, per_board: int, seed: int) -> None:
    rng = np.random.default_rng(seed)
    lines = []
    with tarfile.open(path, "w") as tar:

        def add(name: str, data: bytes) -> None:
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))

        n = 0
        for b in range(boards):
            # Board Manager 1.x sends 600 px stills, 2.x 1000 px
            look = make_look(rng, 1000 if b % 4 == 3 else 600)
            in_board: list[Dart] = []
            for _ in range(per_board):
                if len(in_board) == 3:
                    in_board = []
                dart = throw(rng)
                n += 1
                for cam in range(3):
                    add(f"{n}/before-{cam}.jpg", still(look, cam, in_board, rng))
                    add(f"{n}/after-{cam}.jpg", still(look, cam, in_board + [dart], rng))
                in_board.append(dart)
                autodarts, final, label = labels(dart.tip, rng)
                lines.append({"id": str(n), "boardId": f"synth-{seed}-{b}", "bmVersion": "synthetic", "capturedAt": "2026-12-03T00:00:00.000Z",
                              "autodarts": autodarts, "final": final, "label": label, "truth": {"x": dart.tip[0], "y": dart.tip[1]}})
        add("labels.jsonl", "".join(json.dumps(l) + "\n" for l in lines).encode())
