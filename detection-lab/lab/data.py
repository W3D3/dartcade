"""The dataset: the admin page's tar (`<id>/{before,after}-{cam}.jpg` and `labels.jsonl`), read in
place, and the model's input cached as a memmap next to it."""

import json
import tarfile
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from lab.board import normalise, segment_at

CAMS = 3
# The input covers the board out to this radius (board units), so misses just off it still show
CROP_R = 1.2


@dataclass(frozen=True)
class Sample:
    id: str
    board: str
    # autodarts, corrected_spot, corrected_segment, or no_game (a dart outside a game: autodarts' own)
    label: str
    segment: str
    tip: tuple[float, float] | None
    autodarts_segment: str
    autodarts_tip: tuple[float, float] | None
    # Only synthetic samples know where the dart really is
    truth: tuple[float, float] | None = None

    @property
    def truth_segment(self) -> str | None:
        return segment_at(*self.truth) if self.truth else None


def _xy(coords: dict | None) -> tuple[float, float] | None:
    return (coords["x"], coords["y"]) if coords else None


def parse_label(line: dict) -> Sample:
    ad, final = line["autodarts"], line["final"]
    target = final or {"segment": ad["segment"], "coords": ad["coords"]}
    return Sample(
        id=line["id"],
        board=line["boardId"],
        label=line["label"] if final else "no_game",
        segment=normalise(target["segment"]),
        tip=_xy(target["coords"]),
        autodarts_segment=normalise(ad["segment"]),
        autodarts_tip=_xy(ad["coords"]),
        truth=_xy(line.get("truth")),
    )


class Archive:
    """One downloaded tar, read without unpacking it."""

    def __init__(self, path: Path):
        self.tar = tarfile.open(path)
        self.members = {m.name: m for m in self.tar.getmembers()}
        lines = self.tar.extractfile(self.members["labels.jsonl"]).read().decode().splitlines()
        self.samples = [parse_label(json.loads(l)) for l in lines if l.strip()]

    def still(self, sample_id: str, phase: str, cam: int) -> np.ndarray:
        """A still in grey, at the size it was taken."""
        data = self.tar.extractfile(self.members[f"{sample_id}/{phase}-{cam}.jpg"]).read()
        return cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_GRAYSCALE)

    def stack(self, sample_id: str, size: int) -> np.ndarray:
        """The model's input: (6, size, size) uint8, per camera before then after, the board out to CROP_R."""
        return np.stack([crop(self.still(sample_id, p, c), size) for c in range(CAMS) for p in ("before", "after")])


def crop(still: np.ndarray, size: int) -> np.ndarray:
    """The board out to CROP_R, area-averaged down to size×size (sampling would skip thin darts)."""
    w = still.shape[1]
    # shortcut: the box is whole pixels for Board Manager's 600 and 1000 px stills, other sizes round by up to ½ px
    a = round(w / 2 - CROP_R * w / 3)
    return cv2.resize(still[a : w - a, a : w - a], (size, size), interpolation=cv2.INTER_AREA)


def crop_pixel(x: float, y: float, size: int) -> tuple[float, float]:
    """Board units to the cropped input's continuous coordinates (it spans [0, size])."""
    k = size / (2 * CROP_R)
    return size / 2 + x * k, size / 2 - y * k


def crop_board(px: float, py: float, size: int) -> tuple[float, float]:
    k = size / (2 * CROP_R)
    return (px - size / 2) / k, (size / 2 - py) / k


def cached_stacks(archive_path: Path, size: int) -> tuple[list[Sample], np.ndarray]:
    """Every sample's input, decoded once into a memmap beside the tar (decoding 6 JPEGs per sample
    per epoch would dominate a CPU run)."""
    archive = Archive(archive_path)
    path = archive_path.with_suffix(f".{size}.u8")
    shape = (len(archive.samples), 2 * CAMS, size, size)
    if not path.exists():
        tmp = path.with_suffix(".partial")
        out = np.lib.format.open_memmap(tmp, "w+", np.uint8, shape)
        for i, s in enumerate(archive.samples):
            out[i] = archive.stack(s.id, size)
        out.flush()
        del out
        tmp.rename(path)
    stacks = np.load(path, mmap_mode="r")
    assert stacks.shape == shape, f"{path} is stale, delete it"
    return archive.samples, stacks


def held_out_boards(samples: list[Sample], test_share: float, seed: int = 0) -> list[str]:
    """The boards to test on, whole, so no board's cameras leak into the test. Boards go to the test in
    a seeded random order until it holds `test_share` of the samples (boards differ a lot in size, so
    a count of boards would not say how much is held out). Depends on the tar: a run stores the result."""
    sizes = Counter(s.board for s in samples)
    order = sorted(sizes)
    np.random.default_rng(seed).shuffle(order)
    test: list[str] = []
    for board in order[:-1]:
        if sum(sizes[b] for b in test) >= test_share * len(samples):
            break
        test.append(board)
    return sorted(test)


def split(samples: list[Sample], test_boards: list[str]) -> tuple[list[int], list[int]]:
    """Train and test indices for these test boards."""
    test = set(test_boards)
    return [i for i, s in enumerate(samples) if s.board not in test], [i for i, s in enumerate(samples) if s.board in test]
