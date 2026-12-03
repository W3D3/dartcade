"""How good a detector's answers are, against the final dart (real data) or the truth (synthetic)."""

from collections import Counter
from dataclasses import dataclass

import numpy as np

from lab.board import CLASSES, MM_PER_UNIT, segment_at
from lab.data import Sample


@dataclass(frozen=True)
class Prediction:
    tip: tuple[float, float] | None  # None: the detector gave up
    probs: np.ndarray | None = None  # over CLASSES; None for a point-only detector


_OFFSETS = np.random.default_rng(0).normal(size=(256, 2))


def point_probs(tip: tuple[float, float], sigma_mm: float = 3.0) -> np.ndarray:
    """Class probabilities for a point-only answer: a Gaussian around it, so it has a top 3 too."""
    p = np.zeros(len(CLASSES))
    for dx, dy in _OFFSETS * sigma_mm / MM_PER_UNIT:
        p[CLASSES.index(segment_at(tip[0] + dx, tip[1] + dy))] += 1
    return p / p.sum()


def ring(segment: str) -> str:
    return segment.lower() if segment in ("25", "Bull", "Miss") else {"S": "single", "D": "double", "T": "treble"}[segment[0]]


def _target(s: Sample, against: str) -> tuple[str, tuple[float, float] | None]:
    return (s.truth_segment, s.truth) if against == "truth" else (s.segment, s.tip)


def evaluate(samples: list[Sample], preds: list[Prediction], against: str = "final") -> dict:
    rows = []
    for s, p in zip(samples, preds, strict=True):
        seg, tip = _target(s, against)
        got = segment_at(*p.tip) if p.tip else None
        probs = p.probs if p.probs is not None else (point_probs(p.tip) if p.tip else None)
        top3 = probs is not None and seg in [CLASSES[i] for i in np.argsort(-probs)[:3]]
        mm = float(np.hypot(p.tip[0] - tip[0], p.tip[1] - tip[1]) * MM_PER_UNIT) if p.tip and tip else None
        ad = s.autodarts_segment == seg
        rows.append(dict(board=s.board, label=s.label, ring=ring(seg), seg=seg, got=got, ok=got == seg, top3=top3, mm=mm, autodarts_ok=ad))

    def acc(rs: list[dict]) -> dict:
        mms = [r["mm"] for r in rs if r["mm"] is not None]
        return {
            "n": len(rs),
            "segment": float(np.mean([r["ok"] for r in rs])) if rs else None,
            "top3": float(np.mean([r["top3"] for r in rs])) if rs else None,
            "mm_median": float(np.median(mms)) if mms else None,
            "mm_p90": float(np.percentile(mms, 90)) if mms else None,
            "autodarts_segment": float(np.mean([r["autodarts_ok"] for r in rs])) if rs else None,
        }

    def by(key: str) -> dict:
        return {k: acc([r for r in rows if r[key] == k]) for k in sorted({r[key] for r in rows})}

    confusions = Counter((r["seg"], r["got"] or "none") for r in rows if not r["ok"])
    return {
        "against": against,
        "all": acc(rows),
        "answered": float(np.mean([r["got"] is not None for r in rows])),
        "by_ring": by("ring"),
        "by_label": by("label"),
        "by_board": by("board"),
        "confusions": [[a, b, n] for (a, b), n in confusions.most_common(15)],
    }


def table(results: dict[str, dict]) -> str:
    """Markdown: one row per detector."""
    head = "| detector | against | n | segment | top-3 | median mm | p90 mm | answered |\n|---|---|---|---|---|---|---|---|\n"
    fmt = lambda v, pct=True: "–" if v is None else (f"{100 * v:.1f}%" if pct else f"{v:.1f}")
    return head + "".join(
        f"| {name} | {r['against']} | {r['all']['n']} | {fmt(r['all']['segment'])} | {fmt(r['all']['top3'])} | {fmt(r['all']['mm_median'], False)} | {fmt(r['all']['mm_p90'], False)} | {fmt(r['answered'])} |\n"
        for name, r in results.items()
    )
