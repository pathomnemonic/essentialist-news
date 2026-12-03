"""Side feeds (2026-12-01): the gates and rankings the design
stands on.

- The yearly snapshot gate: a snapshot regenerates only when the
  last one is at least a year old.
- ZIP to region: known metro prefixes land on their metro, other
  prefixes on their state, and every real prefix resolves.
- Resonance prefers a relative breakout over a big creator's
  average post.
- The local lane never borrows the global composite: its score is
  coverage inside the locality times proximity.
"""

from datetime import datetime, timedelta, timezone

from pipeline.regions import (
    ALL_REGIONS,
    region_for_zip,
    state_for_prefix,
)
from pipeline.sidefeeds import (
    SNAPSHOT_INTERVAL_DAYS,
    ideas_lane_score,
    local_lane_score,
    resonance_score,
    snapshot_due,
)

NOW = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)


def test_snapshot_gate_first_run_and_yearly_rhythm():
    assert snapshot_due({}, NOW) is True
    fresh = {"snapshot": {"generated_at": NOW.isoformat()}}
    assert snapshot_due(fresh, NOW) is False
    almost = {"snapshot": {"generated_at": (
        NOW - timedelta(days=SNAPSHOT_INTERVAL_DAYS - 1)).isoformat()}}
    assert snapshot_due(almost, NOW) is False
    due = {"snapshot": {"generated_at": (
        NOW - timedelta(days=SNAPSHOT_INTERVAL_DAYS)).isoformat()}}
    assert snapshot_due(due, NOW) is True
    garbage = {"snapshot": {"generated_at": "not a date"}}
    assert snapshot_due(garbage, NOW) is True


def test_zip_known_metro_prefixes():
    assert region_for_zip("85719").id == "tucson-az"      # the owner's own
    assert region_for_zip("85719-1234").id == "tucson-az"
    assert region_for_zip("10001").id == "new-york-ny"
    assert region_for_zip("60601").id == "chicago-il"
    assert region_for_zip("90012").id == "los-angeles-ca"
    assert region_for_zip("02108").id == "boston-ma"
    assert region_for_zip("99501").id == "anchorage-ak"


def test_zip_falls_back_to_state_region():
    region = region_for_zip("86403")  # Lake Havasu City: no metro
    assert region.id == "az"
    assert region.kind == "state"
    region = region_for_zip("04901")  # Waterville, Maine
    assert region.id == "me"


def test_every_prefix_resolves_to_a_region():
    for prefix in range(0, 1000):
        assert state_for_prefix(prefix) is not None, prefix
        assert region_for_zip(f"{prefix:03d}00") is not None, prefix


def test_region_ids_unique_and_filesafe():
    ids = [r.id for r in ALL_REGIONS]
    assert len(ids) == len(set(ids))
    for rid in ids:
        assert rid == rid.lower()
        assert all(c.isalnum() or c == "-" for c in rid)


def test_resonance_prefers_relative_breakout():
    # A big creator's ordinary post: 400 points against a norm of
    # 380 is no breakout at all.
    big_average = resonance_score(points=400, baseline=380, pickups=0)
    # A small blog's breakout: 120 points against a norm of 6.
    small_breakout = resonance_score(points=120, baseline=6, pickups=0)
    assert small_breakout > big_average
    # And the lane score keeps the ordering after the bar.
    assert ideas_lane_score(6.0, 120, 6, 0) > ideas_lane_score(6.0, 400, 380, 0)


def test_resonance_ignores_raw_attention_alone():
    # Zero points is zero resonance however famous the source is;
    # pickups (independent carriage) still count.
    assert resonance_score(points=0, baseline=500, pickups=0) == 0.0
    assert resonance_score(points=0, baseline=500, pickups=2) > 0.0


def test_local_lane_score_is_coverage_times_proximity():
    from pipeline.regions import REGIONS_BY_ID

    tucson = REGIONS_BY_ID["tucson-az"]
    one = local_lane_score(1, "New bakery opens on Fourth", "", ["KOLD News"], tucson)
    many = local_lane_score(
        9, "Council approves water plan", "The city council voted",
        ["Arizona Daily Star", "KOLD News"], tucson,
    )
    assert many > one
    assert 0 < one <= 3.0
    assert many <= 9.5
    # Civic machinery bumps a thinly covered story a little.
    civic = local_lane_score(1, "School board sets budget", "", ["KOLD"], tucson)
    plain = local_lane_score(1, "New bakery opens", "", ["KOLD"], tucson)
    assert civic > plain


def test_ideas_live_regenerates_every_run(tmp_path):
    """Every lane's live file regenerates each run (2026-12-02).

    Ideas live used to sit behind a once-a-Pacific-day state gate.
    The Dec 2 run landed at 22:07 Pacific on Dec 1, the state
    already said Dec 1, and the lane was skipped: Local refreshed
    and ideas-live.json stayed at its Dec 1 build. The gate is
    gone; a state entry saying "already built today" must not stop
    the rebuild.
    """
    import json

    from pipeline.sidefeeds import run_side_feeds

    now = datetime(2026, 12, 2, 6, 7, tzinfo=timezone.utc)  # 22:07 PT, Dec 1
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True)
    (data_dir / "ideas-live.json").write_text(
        json.dumps({
            "lane": "ideas",
            "generated_at": "2026-12-01T17:34:00+00:00",
            "items": [],
        }),
        encoding="utf-8",
    )
    state_path = tmp_path / "state.json"
    state_path.write_text(
        json.dumps({
            "ideas_live": {
                "date": "2026-12-01",
                "generated_at": "2026-12-01T17:34:00+00:00",
            },
            "snapshot": {"generated_at": now.isoformat()},
            "baselines": {"generated_at": now.isoformat(), "by_domain": {}},
        }),
        encoding="utf-8",
    )
    report = run_side_feeds(
        data_dir=data_dir,
        state_path=state_path,
        fetcher=lambda url: "",
        json_get=lambda url: {"hits": []},
        now=now,
        regions=[],
    )
    out = json.loads((data_dir / "ideas-live.json").read_text(encoding="utf-8"))
    assert out["generated_at"] == now.isoformat()
    assert "ideas_live" in report
