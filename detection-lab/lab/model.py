"""The learned detector: a small U-Net from the six grey stills to a heatmap of the tip, at half the
input's resolution. CPU sized: a few hundred thousand weights."""

import json
import math
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

from lab.board import CLASSES, segment_at
from lab.data import CAMS, CROP_R, Sample, cached_stacks, crop_board, crop_pixel, held_out_boards, split
from lab.metrics import Prediction

torch.set_num_threads(6)
SIGMA = 1.5  # the target's spread, in heatmap pixels
STRIDE = 2  # input pixels per heatmap pixel
BATCH = 24


def block(i: int, o: int, stride: int = 1) -> nn.Sequential:
    return nn.Sequential(nn.Conv2d(i, o, 3, stride, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True),
                         nn.Conv2d(o, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True))


class Net(nn.Module):
    def __init__(self, w: tuple[int, ...] = (16, 32, 48, 64)):
        super().__init__()
        # Straight to half resolution: the heatmap is there, and full-resolution layers cost most of a CPU's time
        self.stem = block(2 * CAMS, w[0], stride=2)
        self.down = nn.ModuleList(block(a, b) for a, b in zip(w, w[1:]))
        self.up = nn.ModuleList(block(b + a, a) for a, b in zip(w[:-1][::-1], w[1:][::-1]))
        self.head = nn.Conv2d(w[0], 1, 1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        feats = [self.stem(x)]
        for d in self.down:
            feats.append(d(F.max_pool2d(feats[-1], 2)))
        y = feats[-1]
        for u, skip in zip(self.up, feats[-2::-1], strict=True):
            y = u(torch.cat([F.interpolate(y, scale_factor=2, mode="bilinear", align_corners=False), skip], 1))
        return self.head(y)[:, 0]


def augment(x: torch.Tensor, tip: torch.Tensor, gen: torch.Generator) -> tuple[torch.Tensor, torch.Tensor]:
    """Rotate and mirror the whole board, shuffle the cameras, light each camera differently and
    shift it by a pixel or two (calibration). `tip` is in board units and moves with the board."""
    n, _, s, _ = x.shape
    a = torch.rand(n, generator=gen) * 2 * math.pi
    flip = torch.where(torch.rand(n, generator=gen) < 0.5, -1.0, 1.0)
    cos, sin = torch.cos(a), torch.sin(a)
    # Output pixel → input pixel, in grid_sample's [-1, 1] frame (y down, so the rotation's sign flips)
    theta = torch.zeros(n, 2, 3)
    theta[:, 0, 0], theta[:, 0, 1] = cos * flip, sin
    theta[:, 1, 0], theta[:, 1, 1] = -sin * flip, cos
    x = F.grid_sample(x, F.affine_grid(theta, x.shape, align_corners=False), align_corners=False, padding_mode="border")
    # The tip moves to where the sampling grid takes its input position: out = M⁻¹ · in, in
    # grid_sample's frame (the crop spans ±CROP_R, y down)
    tip_n = torch.stack([tip[:, 0], -tip[:, 1]], 1) / CROP_R
    out = torch.linalg.solve(theta[:, :, :2], tip_n[:, :, None])[:, :, 0] * CROP_R
    tip = torch.stack([out[:, 0], -out[:, 1]], 1)
    perm = torch.stack([torch.randperm(CAMS, generator=gen) for _ in range(n)])
    idx = torch.stack([perm * 2, perm * 2 + 1], 2).reshape(n, -1)
    x = torch.gather(x, 1, idx[:, :, None, None].expand_as(x))
    gain = 1 + 0.25 * (torch.rand(n, CAMS, 1, 1, 1, generator=gen) - 0.5)
    x = (x.view(n, CAMS, 2, s, s) * gain).view(n, -1, s, s)
    shift = (torch.rand(n * CAMS, 2, generator=gen) - 0.5) * 4 / s
    t = torch.zeros(n * CAMS, 2, 3)
    t[:, 0, 0] = t[:, 1, 1] = 1
    t[:, :, 2] = shift
    pairs = x.view(n * CAMS, 2, s, s)
    x = F.grid_sample(pairs, F.affine_grid(t, pairs.shape, align_corners=False), align_corners=False, padding_mode="border").view(n, -1, s, s)
    return x + 0.02 * torch.randn(x.shape, generator=gen), tip


def to_input(stacks: np.ndarray) -> torch.Tensor:
    return torch.from_numpy(np.asarray(stacks, np.float32) / 255 - 0.5)


def loss_fn(logits: torch.Tensor, tip_px: torch.Tensor, weight: torch.Tensor) -> torch.Tensor:
    """Cross-entropy against a Gaussian at the tip, plus the soft-argmax's distance to it."""
    n, h, w = logits.shape
    ys, xs = torch.meshgrid(torch.arange(h) + 0.5, torch.arange(w) + 0.5, indexing="ij")
    d2 = (xs[None] - tip_px[:, 0, None, None]) ** 2 + (ys[None] - tip_px[:, 1, None, None]) ** 2
    target = torch.softmax((-d2 / (2 * SIGMA**2)).view(n, -1), 1)
    logp = torch.log_softmax(logits.view(n, -1), 1)
    ce = -(target * logp).sum(1)
    p = logp.exp().view(n, h, w)
    soft = torch.stack([(p * xs).sum((1, 2)), (p * ys).sum((1, 2))], 1)
    l1 = (soft - tip_px).abs().sum(1)
    return ((ce + 0.1 * l1) * weight).sum() / weight.sum()


def train(tar: Path, run: Path, size: int, test_share: float, epochs: int, minutes: float, init: Path | None = None) -> None:
    run.mkdir(parents=True, exist_ok=True)
    samples, stacks = cached_stacks(tar, size)
    args = {"tar": str(tar.resolve()), "size": size, "test_share": test_share, "epochs": epochs, "init": str(init.resolve()) if init else None}
    cfg_path = run / "config.json"
    if cfg_path.exists():
        # A resume continues the same run: other data or another split would test on boards it trained on
        cfg = json.loads(cfg_path.read_text())
        changed = {k: (cfg.get(k), v) for k, v in args.items() if cfg.get(k) != v}
        if changed:
            raise SystemExit(f"refusing to resume {run} with other arguments (stored, given): {changed}")
        if held_out_boards(samples, test_share) != cfg["test_boards"]:
            raise SystemExit(f"refusing to resume {run}: {tar} splits into other boards than it was trained with")
    else:
        cfg = {**args, "test_boards": held_out_boards(samples, test_share)}
        cfg_path.write_text(json.dumps(cfg, indent=1))
    train_idx, _ = split(samples, cfg["test_boards"])
    # A segment-only correction has no spot to aim the heatmap at
    train_idx = np.array([i for i in train_idx if samples[i].tip is not None])
    # Indexed by sample, so a batch read from the memmap in order finds its targets
    tips = torch.tensor([s.tip or (0.0, 0.0) for s in samples], dtype=torch.float32)
    # A spot a player chose is worth more than Autodarts' unchecked one
    weights = torch.tensor([3.0 if s.label == "corrected_spot" else 1.0 for s in samples])
    net = Net()
    opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=epochs * math.ceil(len(train_idx) / BATCH))
    gen = torch.Generator().manual_seed(0)
    epoch, log = 0, []
    ckpt = run / "last.pt"
    if ckpt.exists():
        state = torch.load(ckpt, weights_only=False)
        net.load_state_dict(state["net"]), opt.load_state_dict(state["opt"]), sched.load_state_dict(state["sched"])
        gen.set_state(state["gen"])
        epoch, log = state["epoch"], state["log"]
    elif init:
        # Start from another run's weights (synthetic pretraining), with a fresh optimiser and schedule
        net.load_state_dict(torch.load(init / "last.pt", weights_only=False)["net"])
    start = time.monotonic()
    while epoch < epochs and time.monotonic() - start < minutes * 60:
        net.train()
        order = torch.randperm(len(train_idx), generator=gen)
        total, t0 = 0.0, time.monotonic()
        for b in range(0, len(order), BATCH):
            j = np.sort(train_idx[order[b : b + BATCH].numpy()])
            x, tip = augment(to_input(stacks[j]), tips[j], gen)
            tip_px = torch.stack(crop_pixel(tip[:, 0], tip[:, 1], size), 1) / STRIDE
            loss = loss_fn(net(x), tip_px, weights[j])
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            total += loss.item() * len(j)
        epoch += 1
        log.append({"epoch": epoch, "loss": total / len(order), "seconds": time.monotonic() - t0})
        print(json.dumps(log[-1]), flush=True)
        torch.save({"net": net.state_dict(), "opt": opt.state_dict(), "sched": sched.state_dict(), "gen": gen.get_state(), "epoch": epoch, "log": log}, ckpt)
    if epoch < epochs:
        print(f"stopped at epoch {epoch}/{epochs} for the time budget: run the same command again to resume")


def load(run: Path) -> tuple[Net, dict]:
    net = Net()
    net.load_state_dict(torch.load(run / "last.pt", weights_only=False)["net"])
    return net.eval(), json.loads((run / "config.json").read_text())


def _classes_of_heatmap(h: int, size: int) -> np.ndarray:
    """Each heatmap pixel's class index, sampled 4×4 within the pixel."""
    out = np.zeros((h, h, len(CLASSES)), np.float32)
    scale = size / h
    for i in range(h):
        for j in range(h):
            for a in range(4):
                for b in range(4):
                    x, y = crop_board((j + (b + 0.5) / 4) * scale, (i + (a + 0.5) / 4) * scale, size)
                    out[i, j, CLASSES.index(segment_at(x, y))] += 1 / 16
    return out


def decode(logits: np.ndarray, size: int, classes: np.ndarray) -> Prediction:
    """The tip (soft-argmax around the peak, for sub-pixel) and each class's share of the heatmap."""
    h = logits.shape[-1]
    p = np.exp(logits - logits.max())
    p /= p.sum()
    i, j = np.unravel_index(np.argmax(p), p.shape)
    win = p[max(0, i - 2) : i + 3, max(0, j - 2) : j + 3]
    ys, xs = np.mgrid[max(0, i - 2) : min(h, i + 3), max(0, j - 2) : min(h, j + 3)] + 0.5
    px, py = (win * xs).sum() / win.sum(), (win * ys).sum() / win.sum()
    scale = size / h
    return Prediction(crop_board(px * scale, py * scale, size), np.tensordot(p, classes, 2))


def predict_test(tar: Path, run: Path) -> tuple[list[Sample], list[Prediction]]:
    """The boards this run held out, as it stored them, so another tar or flag cannot test on boards it
    trained on (a newer download's extra boards are left out)."""
    net, cfg = load(run)
    size = cfg["size"]
    samples, stacks = cached_stacks(tar, size)
    _, test_idx = split(samples, cfg["test_boards"])
    assert test_idx, f"{tar} has none of the boards {run} held out"
    classes = _classes_of_heatmap(size // STRIDE, size)
    preds = []
    with torch.no_grad():
        for b in range(0, len(test_idx), BATCH):
            idx = test_idx[b : b + BATCH]
            for logits in net(to_input(stacks[idx])).numpy():
                preds.append(decode(logits, size, classes))
    return [samples[i] for i in test_idx], preds


def export(run: Path) -> str:
    """model.onnx beside the checkpoint, checked against PyTorch on a random input."""
    import onnxruntime

    net, cfg = load(run)
    x = torch.rand(1, 2 * CAMS, cfg["size"], cfg["size"]) - 0.5
    path = run / "model.onnx"
    torch.onnx.export(net, x, path, input_names=["stills"], output_names=["heatmap"], dynamic_axes={"stills": {0: "n"}, "heatmap": {0: "n"}}, opset_version=17)
    got = onnxruntime.InferenceSession(str(path)).run(None, {"stills": x.numpy()})[0]
    with torch.no_grad():
        want = net(x).numpy()
    diff = float(np.abs(got - want).max())
    assert diff < 1e-3, diff
    n = time.perf_counter()
    sess = onnxruntime.InferenceSession(str(path))
    for _ in range(20):
        sess.run(None, {"stills": x.numpy()})
    ms = (time.perf_counter() - n) / 20 * 1000
    return f"{path} ({path.stat().st_size / 1e6:.1f} MB), max |onnx − torch| = {diff:.2e}, {ms:.1f} ms per dart on this CPU"
