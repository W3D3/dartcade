import json

import pytest

from lab import model
from lab.synth import write


@pytest.fixture(scope="module")
def run(tmp_path_factory):
    d = tmp_path_factory.mktemp("run")
    write(d / "a.tar", boards=4, per_board=3, seed=7)
    model.train(d / "a.tar", d / "run", size=64, test_share=0.25, epochs=3, minutes=5)
    return d


def test_the_run_stores_its_test_boards(run):
    cfg = json.loads((run / "run" / "config.json").read_text())
    assert len(cfg["test_boards"]) == 1 and cfg["test_boards"][0].startswith("synth-7-")


def test_resuming_with_another_share_is_refused(run):
    with pytest.raises(SystemExit, match="other arguments"):
        model.train(run / "a.tar", run / "run", size=64, test_share=0.5, epochs=3, minutes=5)


def test_resuming_on_a_newer_download_is_refused(tmp_path):
    write(tmp_path / "x.tar", boards=4, per_board=3, seed=7)
    model.train(tmp_path / "x.tar", tmp_path / "run", size=64, test_share=0.25, epochs=3, minutes=0)
    # The same path, a newer download with more boards (its stale input cache deleted, as the README says)
    write(tmp_path / "x.tar", boards=8, per_board=3, seed=7)
    (tmp_path / "x.64.u8").unlink()
    with pytest.raises(SystemExit, match="other boards"):
        model.train(tmp_path / "x.tar", tmp_path / "run", size=64, test_share=0.25, epochs=3, minutes=5)


def test_a_newer_tar_is_tested_on_the_stored_boards_only(run, tmp_path):
    # The same boards and more: a fresh split of it would pick other boards
    write(tmp_path / "newer.tar", boards=8, per_board=3, seed=7)
    stored = json.loads((run / "run" / "config.json").read_text())["test_boards"]
    samples, _ = model.predict_test(tmp_path / "newer.tar", run / "run")
    assert {s.board for s in samples} == set(stored)
