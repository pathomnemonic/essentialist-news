"""An unjudged (extractive) event must never clear the default bar."""
from datetime import datetime, timezone

from src.pipeline import config
from src.pipeline.score import extractive_result


def test_ceiling_is_below_the_default_bar():
    assert config.EXTRACTIVE_SCORE_CEILING < config.DEFAULT_NOISE_FLOOR


def test_extractive_never_clears_bar_even_with_max_prescore(monkeypatch):
    from src.pipeline import score

    monkeypatch.setattr(score, "deterministic_pre_score", lambda c: 7.0)

    class Rep:
        title = "Headline"
        summary = "Lead sentence here. More."

    class Cluster:
        representative = Rep()

    r = extractive_result(Cluster(), None)
    assert r["composite"] < config.DEFAULT_NOISE_FLOOR
    assert r["summary_kind"] == "extractive"
