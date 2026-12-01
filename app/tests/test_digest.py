from datetime import timedelta

from pipeline.digest import (
    DigestEvent,
    UserPreferences,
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
