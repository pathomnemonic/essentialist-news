from pipeline.cluster import Cluster
from pipeline.score import (
    apply_guards,
    build_scoring_prompt,
    composite,
    deterministic_pre_score,
    distribution_note,
    extractive_result,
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


def test_rescore_on_development_moves_up_a_third_down_a_half():
    # Iteration 11: the move is asymmetric. A headline event judged
    # (6, 4) re-judged against a development scored (8, 7) moves a
    # third of the way up on each axis: (6.5, 5.0).
    assert rescore_on_development(6.0, 4.0, 8.0, 7.0) == (6.5, 5.0, 5.8)


def test_rescore_on_development_can_move_down():
    assert rescore_on_development(8.0, 8.0, 4.0, 4.0) == (6.0, 6.0, 6.0)


def test_rescore_on_development_no_move_when_equal():
    assert rescore_on_development(5.0, 5.0, 5.0, 5.0) == (5.0, 5.0, 5.0)


# --- High band gate (iteration 11) --------------------------------------------

def test_high_band_gate_blocks_thin_corroboration():
    # A 9.0 claim on three independent reports, however strong the
    # pre score, is reduced to the 8.5 threshold and flagged.
    out, flags = apply_guards(_result(9.0, 9.0), source_count=3, pre_score=6.5)
    assert out["composite"] == 8.5
    assert "high_band_gate" in flags


def test_high_band_gate_blocks_a_weak_pre_score():
    # Plenty of outlets, but the cheap signals never saw much here
    # (pre score 5.9, under the 6.0 the high band demands): the clamp
    # alone would allow 8.8, so the gate is what closes it to 8.5.
    out, flags = apply_guards(_result(9.0, 9.0), source_count=6, pre_score=5.9)
    assert out["composite"] == 8.5
    assert "high_band_gate" in flags


def test_high_band_gate_opens_for_exceptional_corroboration():
    out, flags = apply_guards(_result(9.0, 9.0), source_count=5, pre_score=6.5)
    assert out["composite"] == 9.0
    assert flags == []


def test_pre_score_no_longer_pays_for_corroboration_alone():
    # Five outlets carrying a story with no rubric keyword signals and
    # no tier 1 source: corroboration by itself reaches only 5.0, and
    # no cluster pre score exceeds the 7.0 cap.
    plain = [
        make_item(f"Outlet {i}", "Council approves the annual budget",
                  "The council voted on the budget on Tuesday.",
                  f"https://x.example/p{i}", tier=2)
        for i in range(5)
    ]
    assert deterministic_pre_score(Cluster(items=plain)) == 5.0
    assert deterministic_pre_score(_cluster(12)) <= 7.0


# --- Distribution note ---------------------------------------------------------

def test_distribution_note_flags_a_hot_run():
    note = distribution_note([6.0] * 10 + [9.0] * 2)
    assert note is not None
    assert "12 of 12" in note


def test_distribution_note_quiet_on_a_normal_run():
    assert distribution_note([4.0, 5.0, 6.0, 7.0]) is None
    assert distribution_note([]) is None


# --- summary_long (iteration 11, owner ruling 6:19 PM) -------------------------

def test_scoring_prompt_asks_for_summary_long():
    prompt = build_scoring_prompt(_cluster(2), "Some extracted text.", [])
    assert '"summary_long"' in prompt


def test_extractive_result_carries_summary_long():
    cluster = _cluster(2)
    out = extractive_result(
        cluster,
        "Countries signed a treaty in Geneva on Tuesday. "
        "The text commits signatories to a phase out by 2040. "
        "A follow up protocol will handle enforcement.",
    )
    assert out["summary_long"].strip()
    assert len(out["summary_long"]) >= len(out["consensus_summary"])
