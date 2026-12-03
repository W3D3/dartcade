import argparse
import json
from collections import Counter
from pathlib import Path

import numpy as np

from lab import baseline, synth
from lab.board import MM_PER_UNIT
from lab.data import Archive, held_out_boards, split
from lab.metrics import evaluate, table


def cmd_synth(a):
    a.out.parent.mkdir(parents=True, exist_ok=True)
    synth.write(a.out, a.boards, a.per_board, a.seed)
    print(f"wrote {a.boards * a.per_board} samples to {a.out}")


def cmd_stats(a):
    """What the data holds, and how noisy its labels are."""
    s = Archive(a.tar).samples
    boards = Counter(x.board for x in s)
    labels = Counter(x.label for x in s)
    moved = [np.hypot(x.tip[0] - x.autodarts_tip[0], x.tip[1] - x.autodarts_tip[1]) * MM_PER_UNIT for x in s if x.label == "corrected_spot" and x.autodarts_tip]
    out = {
        "samples": len(s),
        "boards": len(boards),
        "per_board": dict(boards.most_common()),
        "labels": dict(labels),
        "corrected_share": (labels["corrected_spot"] + labels["corrected_segment"]) / len(s),
        "corrected_spot_moved_mm_median": float(np.median(moved)) if moved else None,
        "segments": dict(Counter(x.segment for x in s).most_common(10)),
    }
    if s[0].truth:
        # Synthetic only: how often the label we would train on is wrong
        out["final_wrong_vs_truth"] = float(np.mean([x.segment != x.truth_segment for x in s]))
        out["autodarts_wrong_vs_truth"] = float(np.mean([x.autodarts_segment != x.truth_segment for x in s]))
    print(json.dumps(out, indent=2))


def _report(name: str, samples, preds, out: Path | None):
    against = ["final", "truth"] if samples[0].truth else ["final"]
    results = {f"{name}/{t}": evaluate(samples, preds, t) for t in against}
    print(table(results))
    if out:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(results, indent=1))


def cmd_baseline(a):
    archive = Archive(a.tar)
    _, test = split(archive.samples, held_out_boards(archive.samples, a.test_share))
    samples = [archive.samples[i] for i in test]
    preds = [baseline.predict(archive.stack(s.id, a.size)) for s in samples]
    _report("baseline", samples, preds, a.out)


def cmd_train(a):
    from lab import model

    model.train(a.tar, a.run, a.size, a.test_share, a.epochs, a.minutes, a.init)


def cmd_evaluate(a):
    from lab import model

    samples, preds = model.predict_test(a.tar, a.run)
    _report("model", samples, preds, a.run / "eval.json")


def cmd_figure(a):
    from lab import figure

    figure.worst(a.tar, a.run, a.out, a.count)
    print(f"wrote {a.out}")


def cmd_export(a):
    from lab import model

    print(model.export(a.run))


def main():
    p = argparse.ArgumentParser(prog="lab")
    sub = p.add_subparsers(required=True)
    c = sub.add_parser("synth", help="write a synthetic tar")
    c.add_argument("out", type=Path)
    c.add_argument("--boards", type=int, default=12)
    c.add_argument("--per-board", type=int, default=250)
    c.add_argument("--seed", type=int, default=1)
    c.set_defaults(f=cmd_synth)
    c = sub.add_parser("stats", help="what a tar holds and how noisy its labels are")
    c.add_argument("tar", type=Path)
    c.set_defaults(f=cmd_stats)
    c = sub.add_parser("baseline", help="the classical baseline on the test boards")
    c.add_argument("tar", type=Path)
    c.add_argument("--test-share", type=float, default=0.25, help="hold out whole boards until this share of the samples")
    c.add_argument("--size", type=int, default=512)
    c.add_argument("--out", type=Path)
    c.set_defaults(f=cmd_baseline)
    c = sub.add_parser("train", help="train (or resume) the model on the training boards")
    c.add_argument("tar", type=Path)
    c.add_argument("run", type=Path)
    c.add_argument("--test-share", type=float, default=0.25, help="hold out whole boards until this share of the samples")
    c.add_argument("--size", type=int, default=256)
    c.add_argument("--epochs", type=int, default=40)
    c.add_argument("--minutes", type=float, default=25, help="stop (checkpointed) after this long, to free the shared lock")
    c.add_argument("--init", type=Path, help="start from this run's weights (e.g. synthetic pretraining)")
    c.set_defaults(f=cmd_train)
    c = sub.add_parser("evaluate", help="the trained model on the boards it held out")
    c.add_argument("tar", type=Path)
    c.add_argument("run", type=Path)
    c.set_defaults(f=cmd_evaluate)
    c = sub.add_parser("figure", help="the synthetic test darts the model scores wrong, as an image (green truth, blue baseline, red model)")
    c.add_argument("tar", type=Path)
    c.add_argument("run", type=Path)
    c.add_argument("out", type=Path)
    c.add_argument("--count", type=int, default=5)
    c.set_defaults(f=cmd_figure)
    c = sub.add_parser("export", help="write model.onnx and check it against PyTorch")
    c.add_argument("run", type=Path)
    c.set_defaults(f=cmd_export)
    a = p.parse_args()
    a.f(a)


if __name__ == "__main__":
    main()
