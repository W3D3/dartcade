"""Pictures of test darts for the docs. Synthetic only: real stills are players' boards."""

from pathlib import Path

import cv2
import numpy as np

from lab import baseline, model
from lab.board import segment_at
from lab.data import Archive, crop_pixel

SIZE = 384
MARKERS = [("truth", (60, 200, 60)), ("baseline", (230, 140, 40)), ("model", (40, 40, 230))]  # BGR: green, blue, red


def worst(tar: Path, run: Path, out: Path, count: int) -> None:
    """The held-out darts whose segment the model gets wrong, largest error first: each camera's after
    still with the truth, the baseline and the model marked."""
    samples, preds = model.predict_test(tar, run)
    if not all(s.truth for s in samples):
        raise SystemExit("refusing: this tar has real stills, which stay out of docs and PRs")
    wrong = [i for i, (s, p) in enumerate(zip(samples, preds)) if segment_at(*p.tip) != s.truth_segment]
    wrong.sort(key=lambda i: -np.hypot(preds[i].tip[0] - samples[i].truth[0], preds[i].tip[1] - samples[i].truth[1]))
    archive = Archive(tar)
    rows = []
    for i in wrong[:count]:
        s, p = samples[i], preds[i]
        stack = archive.stack(s.id, SIZE)
        tips = {"truth": s.truth, "baseline": baseline.predict(stack).tip, "model": p.tip}
        panels = []
        for cam in range(3):
            img = cv2.cvtColor(stack[2 * cam + 1], cv2.COLOR_GRAY2BGR)
            for name, colour in MARKERS:
                if tips[name]:
                    cv2.drawMarker(img, tuple(round(v) for v in crop_pixel(*tips[name], SIZE)), colour, cv2.MARKER_CROSS, 18, 2)
            panels.append(img)
        row = np.hstack(panels)
        caption = "  ".join(f"{name} {segment_at(*tips[name]) if tips[name] else '-'}" for name, _ in MARKERS)
        cv2.putText(row, caption, (8, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
        rows.append(row)
    out.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), cv2.resize(np.vstack(rows), None, fx=0.6, fy=0.6, interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 80])
