"""Push sender rules (Dec 2, 2026): the reader's own bar is the
filter, one alert per reader per edition is the ceiling, and the
payload is the story's headline, its sources, and its deep link.

Run with the pipeline suite: python -m pytest (from app/).
"""
from datetime import datetime, timedelta, timezone

from src.pipeline.push_send import plan_pushes, sources_line, story_url

NOW = datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc)


def _event(eid, composite, domains, days_ago=0, sources=None, arc=None):
    return {
        "id": eid,
        "headline": f"Story {eid}",
        "composite": composite,
        "domains": domains,
        "subtopics": [],
        "sources": sources if sources is not None else ["Reuters", "BBC News"],
        "story_arc_id": arc,
        "event_date": (NOW - timedelta(days=days_ago)).isoformat(),
    }


class FakeREST:
    def __init__(self, tables):
        self.tables = tables

    def get(self, table, query="select=*"):
        if table == "profiles":
            # Readers are profiles with is_active = true (C1 fix). By default
            # every preferences row has an active profile; a test can pass
            # its own "profiles" rows to make someone inactive.
            rows = self.tables.get("profiles") or [
                {"id": r["user_id"], "is_active": True} for r in self.tables.get("user_preferences", [])
            ]
            if "is_active=eq.true" in query:
                rows = [r for r in rows if r.get("is_active")]
            return rows
        return self.tables.get(table, [])


def _tables(**overrides):
    tables = {
        "user_preferences": [
            {"user_id": "u1", "push_enabled": True, "noise_floor": 5.5},
        ],
        "push_subscriptions": [
            {"id": "s1", "user_id": "u1", "subscription": {"endpoint": "https://push.example/1"}},
        ],
        "story_arcs": [],
        "arc_follows": [],
        "topic_follows": [
            {"user_id": "u1", "topic": "Geopolitics", "kind": "subject",
             "notified_event_id": None},
        ],
    }
    tables.update(overrides)
    return tables


def test_below_the_bar_is_silence_and_at_the_bar_sends():
    events = [_event("e1", 5.4, ["Geopolitics"])]
    assert plan_pushes(FakeREST(_tables()), events) == []
    events = [_event("e1", 5.5, ["Geopolitics"])]
    pushes = plan_pushes(FakeREST(_tables()), events)
    assert len(pushes) == 1
    assert pushes[0]["kind"] == "topic"


def test_the_bar_is_the_readers_own():
    tables = _tables(user_preferences=[
        {"user_id": "u1", "push_enabled": True, "noise_floor": 8.0},
    ])
    events = [_event("e1", 7.5, ["Geopolitics"])]
    assert plan_pushes(FakeREST(tables), events) == []


def test_push_off_or_no_subscription_is_silence():
    events = [_event("e1", 9.0, ["Geopolitics"])]
    off = _tables(user_preferences=[
        {"user_id": "u1", "push_enabled": False, "noise_floor": 5.5},
    ])
    assert plan_pushes(FakeREST(off), events) == []
    nosub = _tables(push_subscriptions=[])
    assert plan_pushes(FakeREST(nosub), events) == []


def test_payload_is_headline_sources_and_the_story_link():
    events = [_event("e1", 7.0, ["Geopolitics"], sources=["Reuters", "AP"])]
    push = plan_pushes(FakeREST(_tables()), events)[0]
    assert push["title"] == "Story e1"
    assert push["body"] == "Reuters · AP"
    assert push["url"].endswith("index.html#story=e1")
    assert [s["id"] for s in push["subscriptions"]] == ["s1"]


def test_one_alert_per_reader_however_much_is_due():
    tables = _tables(
        story_arcs=[
            {"id": "a1", "status": "resolved", "title": "The arc",
             "resolution_summary": "It resolved."},
        ],
        arc_follows=[
            {"user_id": "u1", "story_arc_id": "a1", "notified_at": None},
        ],
        topic_follows=[
            {"user_id": "u1", "topic": "Geopolitics", "kind": "subject",
             "notified_event_id": None},
            {"user_id": "u1", "topic": "Macroeconomics", "kind": "subject",
             "notified_event_id": None},
        ],
    )
    events = [
        _event("e1", 9.0, ["Geopolitics"], arc="a1"),
        _event("e2", 8.0, ["Macroeconomics"]),
    ]
    pushes = plan_pushes(FakeREST(tables), events)
    assert len(pushes) == 1
    # The arc resolution wins over topic stories, and its link
    # lands on the arc's newest story.
    assert pushes[0]["kind"] == "arc-resolved"
    assert pushes[0]["title"] == "The arc"
    assert pushes[0]["body"] == "It resolved."
    assert pushes[0]["url"].endswith("index.html#story=e1")


def test_two_topic_hits_send_only_the_highest_scoring():
    tables = _tables(topic_follows=[
        {"user_id": "u1", "topic": "Geopolitics", "kind": "subject",
         "notified_event_id": None},
        {"user_id": "u1", "topic": "Macroeconomics", "kind": "subject",
         "notified_event_id": None},
    ])
    events = [
        _event("e1", 6.5, ["Geopolitics"]),
        _event("e2", 8.5, ["Macroeconomics"]),
    ]
    pushes = plan_pushes(FakeREST(tables), events)
    assert len(pushes) == 1
    assert pushes[0]["hit"]["event"]["id"] == "e2"


def test_already_surfaced_story_does_not_push_again():
    tables = _tables(topic_follows=[
        {"user_id": "u1", "topic": "Geopolitics", "kind": "subject",
         "notified_event_id": "e1"},
    ])
    events = [_event("e1", 9.0, ["Geopolitics"])]
    assert plan_pushes(FakeREST(tables), events) == []


def test_story_url_and_sources_line_shapes():
    assert story_url("abc 123").endswith("index.html#story=abc%20123")
    assert sources_line({"sources": ["A", "B"]}) == "A · B"
    assert sources_line({"sources": []}) == ""
    assert sources_line({}) == ""


def test_c1_an_inactive_profile_is_never_a_push_candidate():
    events = [_event("e1", 5.5, ["Geopolitics"])]
    inactive = _tables(profiles=[{"id": "u1", "is_active": False}])
    assert plan_pushes(FakeREST(inactive), events) == []
    active = _tables(profiles=[{"id": "u1", "is_active": True}])
    assert len(plan_pushes(FakeREST(active), events)) == 1
