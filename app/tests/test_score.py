from pipeline.cluster import Cluster
from pipeline.score import (
    apply_guards,
    composite,
    deterministic_pre_score,
    record_score,
    rescore_on_development,
    snap_half,
)

from conftest import make_item


def _cluster(n_sources):
    items = [
        make_item(f"Outlet {i}", "Treaty signed in Geneva", "Countries signed a treaty.",
                  f"https://x.example/{i}", tier=1 if i == 0 else 2)
        for i in range(n_sources)
    ]
    return Cluster(items=items)


def _result(scale, permanence):
    return {
        "headline": "h", "consensus_summary": "s", "sources_differ": None,
        "scale": scale, "permanence": permanence,
        "scale_anchor": "a", "permanence_anchor": "a",
        "domains": ["Geopolitics"], "arc_match": {"arc_id": None, "confidence": 0.0},
    }


def test_composite_is_equal_weight_mean():
    assert composite(8.0, 6.0) == 7.0
    assert composite(9.0, 9.0) == 9.0
    assert snap_half(5.3) == 5.5


def test_single_source_ceiling():
    out, flags = apply_guards(_result(9.0, 9.0), source_count=1, pre_score=7.5)
    assert out["composite"] <= 6.0
    assert "single_source_ceiling" in flags


def test_multi_source_not_capped_by_ceiling():
    out, flags = apply_guards(_result(9.0, 9.0), source_count=4, pre_score=7.5)
    assert out["composite"] == 9.0
    assert flags == []


def test_prescore_clamp():
    # Pre-score 3.0 means the cheap signals see little here; an LLM claim of
    # 9/9 must be pulled back to at most 6.0 composite and flagged.
    out, flags = apply_guards(_result(9.0, 9.0), source_count=3, pre_score=3.0)
    assert out["composite"] <= 6.0
    assert "clamped_to_prescore" in flags


def test_prescore_rewards_corroboration():
    assert deterministic_pre_score(_cluster(4)) > deterministic_pre_score(_cluster(1))


# --- Score history -------------------------------------------------------------

def test_record_score_appends_and_caps_at_the_limit():
    history = []
    for day in range(1, 16):
        history = record_score(
            history, f"2026-11-{day:02d}T00:00:00+00:00", 5.0, 5.0, 5.0
        )
    assert len(history) == 12
    # The three oldest entries are gone; the newest is last.
    assert history[0]["at"] == "2026-11-04T00:00:00+00:00"
    assert history[-1]["at"] == "2026-11-15T00:00:00+00:00"


def test_record_score_computes_the_composite_when_not_given():
    history = record_score([], "2026-11-30T00:00:00+00:00", 8.0, 6.0)
    assert history == [
        {
            "at": "2026-11-30T00:00:00+00:00",
            "scale": 8.0,
            "permanence": 6.0,
            "composite": 7.0,
        }
    ]


def test_rescore_on_development_moves_each_axis_halfway():
    # A headline event judged (6, 4) is re-judged against a development
    # scored (8, 7): each axis moves halfway, to (7, 5.5).
    assert rescore_on_development(6.0, 4.0, 8.0, 7.0) == (7.0, 5.5, 6.2)


def test_rescore_on_development_can_move_down():
    assert rescore_on_development(8.0, 8.0, 4.0, 4.0) == (6.0, 6.0, 6.0)
