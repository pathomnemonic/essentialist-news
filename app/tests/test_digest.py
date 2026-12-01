from datetime import timedelta

from pipeline.digest import (
    DigestEvent,
    UserPreferences,
    cadence_due,
    closest_events,
    closest_limit,
    period_events,
    plan_daily_sends,
    qualifying_events,
    should_send_digest,
)

from conftest import utc

NOW = utc(2026, 11, 30, 12)


def _events(n, composite=7.0, domain="Geopolitics", days_ago=1):
    return [
        DigestEvent(
            id=f"e{i}", composite=composite, domains=[domain],
            event_date=NOW - timedelta(days=days_ago),
        )
        for i in range(n)
    ]


def test_no_send_below_story_threshold():
    prefs = UserPreferences(user_id="u1")  # floor 5.5, min 5 stories
    assert should_send_digest(prefs, _events(4), None, NOW) is False


def test_send_when_threshold_crossed():
    prefs = UserPreferences(user_id="u1")
    assert should_send_digest(prefs, _events(5), None, NOW) is True


def test_floor_and_domain_filters_apply():
    prefs = UserPreferences(user_id="u1", domains=["Climate & Energy"])
    events = _events(6, domain="Geopolitics")
    assert qualifying_events(events, prefs, None) == []
    assert should_send_digest(prefs, events, None, NOW) is False
    low = _events(6, composite=4.0, domain="Climate & Energy")
    assert should_send_digest(prefs, low, None, NOW) is False


def test_stories_before_last_digest_do_not_count():
    prefs = UserPreferences(user_id="u1")
    last = NOW - timedelta(days=2)
    old = _events(6, days_ago=3)
    assert should_send_digest(prefs, old, last, NOW) is False


def test_weekly_cadence_waits_a_week():
    prefs = UserPreferences(user_id="u1", cadence="weekly")
    events = _events(6)
    assert should_send_digest(prefs, events, NOW - timedelta(days=3), NOW) is False
    assert should_send_digest(prefs, events, NOW - timedelta(days=8), NOW) is True


def test_daily_send_cap_prioritizes_oldest_waiting():
    waiting = [
        ("u-new", NOW - timedelta(days=1)),
        ("u-old", NOW - timedelta(days=9)),
        ("u-never", None),
    ]
    picked = plan_daily_sends(waiting, cap=2)
    assert picked == ["u-never", "u-old"]


def test_daily_cadence_due_on_interval_not_on_threshold():
    # 2026-12-01 refinement: daily means daily. Two cleared stories
    # (below the old min 5 threshold) still make a daily reader due
    # once a day has passed; the shortfall is filled, not waited out.
    prefs = UserPreferences(user_id="u1", cadence="daily")
    events = _events(2)
    assert should_send_digest(prefs, events, None, NOW) is False
    assert cadence_due(prefs, events, NOW - timedelta(days=2), NOW) is True
    assert cadence_due(prefs, events, None, NOW) is True


def test_daily_cadence_waits_the_day():
    prefs = UserPreferences(user_id="u1", cadence="daily")
    events = _events(3)
    assert cadence_due(prefs, events, NOW - timedelta(hours=12), NOW) is False


def test_weekly_cadence_waits_the_week_even_with_stories():
    prefs = UserPreferences(user_id="u1", cadence="weekly")
    events = _events(3)
    assert cadence_due(prefs, events, NOW - timedelta(days=3), NOW) is False
    assert cadence_due(prefs, events, NOW - timedelta(days=7), NOW) is True


def test_no_send_at_all_when_nothing_scored_in_period():
    # The one silent case: nothing scored since the last digest.
    # The reader stays due and the period carries forward.
    prefs = UserPreferences(user_id="u1", cadence="daily")
    last = NOW - timedelta(days=2)
    old = _events(6, days_ago=3)
    assert period_events(old, prefs, last) == []
    assert cadence_due(prefs, old, last, NOW) is False


def test_threshold_cadence_never_uses_cadence_due():
    prefs = UserPreferences(user_id="u1", cadence="threshold")
    assert cadence_due(prefs, _events(9), None, NOW) is False


def test_closest_events_are_below_bar_best_first_and_in_period():
    prefs = UserPreferences(user_id="u1")  # floor 5.5
    last = NOW - timedelta(days=2)
    events = (
        _events(1, composite=7.0, days_ago=1)
        + [DigestEvent(id="b1", composite=5.0, domains=["Geopolitics"],
                       event_date=NOW - timedelta(days=1)),
           DigestEvent(id="b2", composite=4.0, domains=["Geopolitics"],
                       event_date=NOW - timedelta(days=1)),
           DigestEvent(id="b3", composite=5.2, domains=["Geopolitics"],
                       event_date=NOW - timedelta(days=1)),
           DigestEvent(id="old", composite=5.4, domains=["Geopolitics"],
                       event_date=NOW - timedelta(days=3))]
    )
    closest = closest_events(events, prefs, last, 2)
    assert [e.id for e in closest] == ["b3", "b1"]


def test_closest_limit_tops_up_to_min_stories_and_fills_an_empty_bar():
    prefs = UserPreferences(user_id="u1")  # min_stories 5
    assert closest_limit(prefs, 5) == 0
    assert closest_limit(prefs, 2) == 3
    assert closest_limit(prefs, 0) == 5  # FALLBACK_STORY_COUNT


def test_digest_styling_length_and_watch_words():
    from src.pipeline.digest import styled_stories, watch_word_hits

    stories = [{"id": str(i)} for i in range(8)]
    essentials = UserPreferences(user_id="u1", digest_length="essentials")
    everything = UserPreferences(user_id="u1", digest_length="everything")
    assert len(styled_stories(stories, essentials)) == 5
    assert len(styled_stories(stories, everything)) == 8

    events = [
        {"id": "a", "composite": 7.0, "headline": "A Mars mission launches",
         "consensus_summary": "Crewed flight"},
        {"id": "b", "composite": 3.0, "headline": "Mars bars recalled",
         "consensus_summary": "Chocolate"},
        {"id": "c", "composite": 8.0, "headline": "Ocean treaty signed",
         "consensus_summary": "A marsupial was not involved"},
    ]
    hits = watch_word_hits(["mars"], events, 5.5)
    assert [h["event"]["id"] for h in hits] == ["a"]
    assert hits[0]["follow"]["topic"] == "mars"
