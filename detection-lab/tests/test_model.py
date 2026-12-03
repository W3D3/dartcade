import math

import numpy as np
import torch

from lab.data import crop_pixel
from lab.model import augment


def peak(img) -> tuple[float, float]:
    i, j = np.unravel_index(np.argmax(img), img.shape)
    return j + 0.5, i + 0.5


def test_augment_moves_the_tip_with_the_board():
    size, gen = 128, torch.Generator().manual_seed(3)
    tips = torch.tensor([[0.4, 0.6], [-0.7, -0.2], [0.1, -0.9], [0.0, 0.3]])
    x = torch.zeros(len(tips), 6, size, size)
    for n, (tx, ty) in enumerate(tips.tolist()):
        px, py = crop_pixel(tx, ty, size)
        x[n, :, int(py) - 1 : int(py) + 2, int(px) - 1 : int(px) + 2] = 1
    out, moved = augment(x, tips, gen)
    for n in range(len(tips)):
        got = peak(out[n, 0].numpy())
        want = crop_pixel(*moved[n].tolist(), size)
        # The per-camera calibration shift moves the image up to 2 px, not the label
        assert math.dist(got, want) <= 3.0, (n, got, want)


def test_heatmap_is_half_the_input():
    from lab.model import Net

    assert Net()(torch.zeros(2, 6, 64, 64)).shape == (2, 32, 32)
