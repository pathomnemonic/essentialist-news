"""Pins on the generated web fixture (web/data/fixture-feed.json).

The fixture is the demo's record of what the pipeline emits, so it must
carry the same fields and the same calibrated score shape as a live
run: every event has an extended summary (summary_long) and a primary
link, and the distribution follows the rubric base rate rather than
the pre iteration 11 pattern where 26 of 32 events cleared the bar.
Regenerate with: python3 web/tools/make_fixture.py
"""

import json
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FEED = ROOT / "web" / "data" / "fixture-feed.json"
STATS = ROOT / "web" / "data" / "stats.json"


def _events():
    return json.loads(FEED.read_text(encoding="utf-8"))["events"]


def test_every_fixture_event_has_summary_long_and_primary_link():
    events = _events()
    # 150 since the archive backfill (owner ruling, 2026-11-30):
    # the original 32 showcase events plus 118 backfilled events
    # reaching back about six months.
    assert len(events) == 150
    for event in events:
        assert event["summary_long"].strip(), event["headline"]
        assert len(event["summary_long"]) > len(event["consensus_summary"])
        assert event["primary_link"].strip(), event["headline"]


def test_fixture_distribution_is_calibrated_and_matches_stats():
    events = _events()
    composites = [e["composite"] for e in events]
    above = sum(1 for c in composites if c >= 5.5)
    # Most scored events sit below the bar; the median does too; the
    # high band holds at most a couple and nothing reaches 8.5.
    assert above < len(composites) - above
    assert statistics.median(composites) < 5.5
    assert max(composites) < 8.5
    # web/data/stats.json describes the fixture only while the published
    # feed is still fixture stamped. Once the live pipeline commits real
    # data it rewrites stats.json (and feed.json, which then has no fixture
    # stamp), so pinning it to the fixture would fail the pipeline's own
    # test gate on every run after the first live one.
    published = json.loads((ROOT / "web" / "data" / "feed.json").read_text(encoding="utf-8"))
    if published.get("fixture"):
        stats = json.loads(STATS.read_text(encoding="utf-8"))
        assert stats["totals"]["above_bar"] == above
        assert stats["totals"]["events_published"] == len(events)
