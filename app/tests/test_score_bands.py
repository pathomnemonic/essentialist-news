"""The stats score bands (iteration 12).

The Scoring page's distribution visual draws real counts, never a
fitted curve: build_stats carries the run's scored events counted
into one point bands, [0,1) through [9,10]. These tests pin the
band arithmetic itself and the agreement between the bands and the
run's own totals.
"""

import json

from pipeline import config
from pipeline.run import build_stats, run_demo, score_bands


def _events(*composites):
    return [
        {"domains": [], "composite": c} for c in composites
    ]


def test_bands_are_ten_one_point_bands_in_order():
    bands = score_bands([])
    assert len(bands) == 10
    for i, band in enumerate(bands):
        assert band == {"min": float(i), "max": float(i + 1), "count": 0}


def test_band_boundaries_land_where_the_scale_says():
    # A composite belongs to the band that starts at its whole point:
    # 5.5 sits in [5,6), 8.5 in [8,9), and the closed last band takes
    # a composite of exactly 10.0.
    bands = score_bands(_events(0.0, 0.9, 5.5, 5.9, 8.5, 9.9, 10.0))
    counts = {b["min"]: b["count"] for b in bands}
    assert counts[0.0] == 2
    assert counts[5.0] == 2
    assert counts[8.0] == 1
    assert counts[9.0] == 2
    assert sum(counts.values()) == 7


def test_build_stats_carries_bands_that_sum_to_the_run():
    events = _events(3.2, 5.5, 5.5, 7.9, 8.0)
    stats = build_stats([], [], events, now=_now())
    assert sum(b["count"] for b in stats["score_bands"]) == len(events)
    assert stats["totals"]["events_published"] == len(events)


def test_demo_run_stats_bands_agree_with_its_feed(tmp_path):
    run_demo(tmp_path)
    stats = json.loads((tmp_path / "stats.json").read_text(encoding="utf-8"))
    feed = json.loads((tmp_path / "feed.json").read_text(encoding="utf-8"))
    assert sum(b["count"] for b in stats["score_bands"]) == len(feed["events"])
    for band in stats["score_bands"]:
        expected = sum(
            1
            for e in feed["events"]
            if band["min"] <= e["composite"] < band["max"]
            or (band["max"] == 10.0 and e["composite"] == 10.0)
        )
        assert band["count"] == expected


def _now():
    from datetime import datetime, timezone

    return datetime(2026, 11, 30, tzinfo=timezone.utc)


def test_default_bar_is_the_config_floor():
    stats = build_stats([], [], [], now=_now())
    assert stats["default_bar"] == config.DEFAULT_NOISE_FLOOR
