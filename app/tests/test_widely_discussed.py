import json
from datetime import datetime, timedelta, timezone

from pipeline import config
from pipeline.run import build_underrated, build_widely_discussed, run_demo

NOW = datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc)
BAR = config.DEFAULT_NOISE_FLOOR


def _event(event_id, scale, permanence, outlets, at):
    return {
        "id": event_id,
        "scale": scale,
        "permanence": permanence,
        "composite": (scale + permanence) / 2,
        "outlet_count": outlets,
        "event_date": at.isoformat(),
    }


def _wide(event_id="talked-about", at=None, outlets=95):
    # Scale clears the bar, Permanence sits below it, and the
    # composite (their average) stays below the bar.
    return _event(event_id, BAR + 2.0, BAR - 3.0, outlets, at or NOW - timedelta(hours=13))


def test_widely_discussed_lists_broad_fresh_lopsided_story_without_a_score():
    picked = build_widely_discussed([_wide()], NOW)
    assert picked == [
        {
            "id": "talked-about",
            "coverage_count": 95,
            "expires_at": (NOW + timedelta(hours=35)).isoformat(),
        }
    ]
    assert "composite" not in picked[0]


def test_widely_discussed_needs_scale_above_and_permanence_below():
    low_scale = _event("low-scale", BAR - 1.0, BAR - 3.0, 95, NOW)
    high_permanence = _event("high-perm", BAR + 3.0, BAR + 1.0, 95, NOW)
    assert build_widely_discussed([low_scale, high_permanence], NOW) == []


def test_widely_discussed_never_lists_a_story_at_or_above_the_composite_bar():
    # Scale 9.0 and Permanence 5.4 average to 7.2: already in the feed.
    in_feed = _event("in-feed", 9.0, BAR - 0.1, 120, NOW)
    assert build_widely_discussed([in_feed], NOW) == []


def test_widely_discussed_drops_out_at_48_hours():
    stale = _wide("stale", at=NOW - timedelta(hours=48))
    older = _wide("older", at=NOW - timedelta(days=3))
    assert build_widely_discussed([stale, older], NOW) == []


def test_widely_discussed_has_no_coverage_threshold():
    # The owner removed the 30 outlet criterion on 2026-12-02:
    # a narrowly carried lopsided story qualifies, and its count
    # rides along as information for the card.
    narrow = _wide("narrow", outlets=3)
    picked = build_widely_discussed([narrow], NOW)
    assert [row["id"] for row in picked] == ["narrow"]
    assert picked[0]["coverage_count"] == 3


def test_widely_discussed_order_is_widest_first_then_freshest():
    older = _wide("wide-old", at=NOW - timedelta(hours=20), outlets=90)
    newer = _wide("wide-new", at=NOW - timedelta(hours=2), outlets=90)
    widest = _wide("widest", at=NOW - timedelta(hours=30), outlets=120)
    picked = build_widely_discussed([older, newer, widest], NOW)
    assert [row["id"] for row in picked] == ["widest", "wide-new", "wide-old"]


def test_underrated_lists_the_mirror_pool_with_no_expiry():
    # Permanence clears the bar, Scale sits below it, composite
    # below the bar, and the event is far older than 48 hours:
    # no expiry applies to this pool.
    story = _event("slow-burn", BAR - 3.0, BAR + 2.0, 4, NOW - timedelta(days=20))
    assert build_underrated([story]) == [{"id": "slow-burn"}]


def test_underrated_needs_permanence_above_and_scale_below():
    low_permanence = _event("low-perm", BAR - 3.0, BAR - 1.0, 4, NOW)
    high_scale = _event("high-scale", BAR + 1.0, BAR + 3.0, 4, NOW)
    assert build_underrated([low_permanence, high_scale]) == []


def test_underrated_never_lists_a_story_at_or_above_the_composite_bar():
    in_feed = _event("in-feed", BAR - 0.1, 9.0, 4, NOW)
    assert build_underrated([in_feed]) == []


def test_malformed_events_are_skipped_not_fatal():
    assert build_widely_discussed([{"id": "broken"}], NOW) == []
    assert build_underrated([{"id": "broken"}]) == []


def test_demo_feed_carries_both_empty_pool_lists(tmp_path):
    report = run_demo(tmp_path)
    feed = json.loads((tmp_path / "feed.json").read_text(encoding="utf-8"))
    assert feed["widely_discussed"] == []
    assert feed["underrated"] == []
    assert report["widely_discussed"] == 0
    assert report["underrated"] == 0
