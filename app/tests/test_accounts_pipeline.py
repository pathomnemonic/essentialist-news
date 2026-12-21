from datetime import datetime, timedelta, timezone

from src.pipeline.digest import UserPreferences, should_send_digest
from src.pipeline.digest_send import followed_hits, plan_run
from src.pipeline.push_send import plan_pushes
from src.pipeline.rss_gen import feed_xml

NOW = datetime(2026, 11, 30, 12, 0, tzinfo=timezone.utc)


def _event(eid, composite, domains, days_ago=0, subtopics=None):
    return {
        "id": eid,
        "headline": f"Story {eid}",
        "consensus_summary": "Summary.",
        "composite": composite,
        "domains": domains,
        "subtopics": subtopics or [],
        "primary_link": "https://example.org/x",
        "event_date": (NOW - timedelta(days=days_ago)).isoformat(),
    }


class FakeREST:
    def __init__(self, tables):
        self.tables = tables

    def get(self, table, query="select=*"):
        if table == "profiles":
            rows = self.tables.get("profiles") or [
                {"id": r["user_id"], "is_active": True}
                for r in self.tables.get("user_preferences", [])
            ]
            if "is_active=eq.true" in query:
                rows = [r for r in rows if r.get("is_active")]
            return rows
        return self.tables.get(table, [])


def test_daily_cadence_waits_a_day_but_still_needs_the_threshold():
    prefs = UserPreferences(
        user_id="u1", noise_floor=5.5, min_stories=2, cadence="daily"
    )
    events = []
    from src.pipeline.digest import DigestEvent

    evs = [
        DigestEvent("a", 7.0, [], NOW),
        DigestEvent("b", 8.0, [], NOW),
    ]
    assert should_send_digest(prefs, evs, NOW - timedelta(hours=25), NOW)
    assert not should_send_digest(prefs, evs, NOW - timedelta(hours=3), NOW)
    # Below the story threshold, daily does not send either.
    assert not should_send_digest(prefs, evs[:1], NOW - timedelta(days=2), NOW)
    assert events == []


def test_followed_hits_surface_once_at_the_bar():
    follows = [{"topic": "Geopolitics", "kind": "subject", "notified_event_id": None}]
    events = [_event("e1", 6.0, ["Geopolitics"]), _event("e2", 4.0, ["Geopolitics"])]
    hits = followed_hits(follows, events, 5.5)
    assert [h["event"]["id"] for h in hits] == ["e1"]
    follows[0]["notified_event_id"] = "e1"
    assert followed_hits(follows, events, 5.5) == []


def test_plan_run_triggers_on_a_followed_topic_alone():
    tables = {
        "user_preferences": [{
            "user_id": "u1", "noise_floor": 5.5, "min_stories_per_digest": 5,
            "domains": [], "digest_cadence": "threshold",
            "email_enabled": True, "last_digest_at": None,
        }],
        "topic_follows": [
            {"user_id": "u1", "topic": "Geopolitics", "kind": "subject",
             "notified_event_id": None},
        ],
    }
    plans = plan_run(FakeREST(tables), [_event("e1", 6.0, ["Geopolitics"])], NOW)
    assert len(plans) == 1
    assert plans[0]["hits"][0]["event"]["id"] == "e1"
    # And with nothing qualifying, no plan: silence is a valid output.
    assert plan_run(FakeREST(tables), [_event("e2", 3.0, ["Geopolitics"])], NOW) == []


def test_plan_pushes_only_for_resolved_followed_arcs():
    tables = {
        "user_preferences": [
            {"user_id": "u1", "push_enabled": True, "noise_floor": 5.5},
            {"user_id": "u2", "push_enabled": False, "noise_floor": 5.5},
        ],
        "push_subscriptions": [
            {"id": "s1", "user_id": "u1", "subscription": {"endpoint": "x"}},
        ],
        "story_arcs": [
            {"id": "a1", "status": "resolved", "title": "Arc", "resolution_summary": "Done."},
            {"id": "a2", "status": "open", "title": "Arc 2", "resolution_summary": None},
        ],
        "arc_follows": [
            {"user_id": "u1", "story_arc_id": "a1", "notified_at": None},
            {"user_id": "u1", "story_arc_id": "a2", "notified_at": None},
        ],
        "topic_follows": [],
    }
    pushes = plan_pushes(FakeREST(tables), [])
    assert len(pushes) == 1
    assert pushes[0]["kind"] == "arc-resolved"


def test_rss_feed_xml_respects_the_reader_bar_and_domains():
    profile = {"id": "u1", "rss_token": "tok"}
    prefs = {"noise_floor": 6.0, "domains": ["Geopolitics"]}
    events = [
        _event("e1", 7.0, ["Geopolitics"]),
        _event("e2", 5.0, ["Geopolitics"]),
        _event("e3", 9.0, ["Macroeconomics"]),
    ]
    xml = feed_xml(profile, prefs, events)
    assert "Story e1" in xml
    assert "Story e2" not in xml  # below the bar
    assert "Story e3" not in xml  # outside the domains
