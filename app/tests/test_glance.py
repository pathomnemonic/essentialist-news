"""The watch glance contract (web/data/glance.json): tiny, calm, silent when quiet."""

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("build_site", ROOT / "web" / "tools" / "build_site.py")
build_site = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_site)


def ev(i, composite, date="2026-12-04T00:00:00+00:00"):
    return {"id": f"e{i}", "headline": f"Headline {i}", "scale": 6.0, "permanence": 5.0,
            "composite": composite, "event_date": date, "summary_long": "x" * 500}


def test_only_stories_that_clear_the_bar_and_at_most_three():
    feed = {"generated_at": "T", "events": [ev(1, 5.4), ev(2, 5.5), ev(3, 7.0), ev(4, 6.1), ev(5, 6.9), ev(6, 8.0)]}
    g = build_site.glance_payload(feed, 5.5, "https://x/")
    assert [s["id"] for s in g["stories"]] == ["e6", "e3", "e5"]  # strongest first, capped at 3
    assert g["quiet"] is False and g["bar"] == 5.5 and g["schema"] == 1
    assert g["story_url"] == "https://x/index.html#story={id}"


def test_silence_is_a_valid_output():
    g = build_site.glance_payload({"generated_at": "T", "events": [ev(1, 2.0), ev(2, 5.4)]}, 5.5)
    assert g["stories"] == [] and g["quiet"] is True
    assert build_site.glance_payload({"events": []}, 5.5)["quiet"] is True


def test_ties_break_on_the_newer_event():
    feed = {"events": [ev(1, 6.0, "2026-12-01T00:00:00+00:00"), ev(2, 6.0, "2026-12-03T00:00:00+00:00")]}
    assert [s["id"] for s in build_site.glance_payload(feed, 5.5)["stories"]] == ["e2", "e1"]


def test_payload_stays_tiny_and_carries_no_long_text():
    feed = {"events": [ev(i, 6.0 + i / 10) for i in range(40)]}
    raw = json.dumps(build_site.glance_payload(feed, 5.5))
    assert len(raw) < 1500
    assert "summary_long" not in raw and "xxxx" not in raw


def test_fixture_data_is_marked():
    assert build_site.glance_payload({"fixture": True, "events": []}, 5.5)["fixture"] is True
    assert "fixture" not in build_site.glance_payload({"events": []}, 5.5)


def test_base_url_and_bar_come_from_the_pipeline_not_hardcoded():
    assert build_site.site_base().endswith("/essentialist-news/")
    assert 0 < build_site.default_bar() < 10


def test_glance_from_the_live_feed_is_valid():
    feed = json.loads((ROOT / "web" / "data" / "feed.json").read_text(encoding="utf-8"))
    g = build_site.glance_payload(feed, build_site.default_bar(), build_site.site_base())
    assert len(g["stories"]) <= 3
    assert all(s["composite"] >= g["bar"] for s in g["stories"])
