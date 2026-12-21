"""The digest sender's transport boundary and pace (no network)."""

import json
from datetime import datetime, timezone

import pytest

from src.pipeline import digest_send
from src.pipeline.digest import UserPreferences

NOW = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)


class _Resp:
    def __init__(self, payload, status=200):
        self._payload = payload
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def read(self):
        return json.dumps(self._payload).encode()


def test_transport_posts_to_the_project_function(monkeypatch):
    seen = {}

    def fake_urlopen(req, timeout=0):
        seen["url"] = req.full_url
        seen["auth"] = req.get_header("Authorization")
        seen["body"] = json.loads(req.data.decode())
        return _Resp({"id": "msg-1"})

    monkeypatch.setattr(digest_send.urllib.request, "urlopen", fake_urlopen)
    transport = digest_send.SupabaseMailerTransport("service-key")
    mid = transport.send("reader@example.com", "Subject", "<p>html</p>", "text")
    assert mid == "msg-1"
    assert seen["url"].endswith("/functions/v1/digest-mailer")
    assert seen["auth"] == "Bearer service-key"
    assert seen["body"]["to"] == "reader@example.com"
    assert seen["body"]["html"] == "<p>html</p>"


def test_transport_failure_is_loud(monkeypatch):
    import urllib.error

    def fake_urlopen(req, timeout=0):
        raise urllib.error.HTTPError(
            req.full_url, 502, "bad gateway", None,
            _Body(b'{"error":"smtp not configured"}'),
        )

    class _Body:
        def __init__(self, raw):
            self._raw = raw

        def read(self):
            return self._raw

        def close(self):
            pass

    monkeypatch.setattr(digest_send.urllib.request, "urlopen", fake_urlopen)
    transport = digest_send.SupabaseMailerTransport("service-key")
    with pytest.raises(RuntimeError, match="smtp not configured"):
        transport.send("reader@example.com", "S", "h", "t")


def test_build_transport_gates_on_the_service_key(monkeypatch):
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    assert digest_send.build_transport() is None
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "k")
    assert isinstance(
        digest_send.build_transport(), digest_send.SupabaseMailerTransport
    )


def test_probe_reports_the_configured_transport(monkeypatch):
    def fake_urlopen(req, timeout=0):
        assert json.loads(req.data.decode()) == {"probe": True}
        return _Resp({"configured": True, "transport": "brevo"})

    monkeypatch.setattr(digest_send.urllib.request, "urlopen", fake_urlopen)
    transport = digest_send.SupabaseMailerTransport("service-key")
    assert transport.probe() == "brevo"


def test_probe_not_configured_is_typed_and_carries_the_reason(monkeypatch):
    import urllib.error

    class _Body:
        def read(self):
            return b'{"configured":false,"error":"no BREVO_API_KEY yet"}'

        def close(self):
            pass

    def fake_urlopen(req, timeout=0):
        raise urllib.error.HTTPError(
            req.full_url, 503, "unavailable", None, _Body())

    monkeypatch.setattr(digest_send.urllib.request, "urlopen", fake_urlopen)
    transport = digest_send.SupabaseMailerTransport("service-key")
    with pytest.raises(digest_send.NotConfiguredError,
                       match="BREVO_API_KEY"):
        transport.probe()


def test_sent_today_counts_sent_rows_from_midnight():
    class Rest:
        def get(self, table, query):
            assert table == "digest_logs"
            assert "status=eq.sent" in query
            assert "2026-12-01T00:00:00" in query.replace("%3A", ":")
            return [{"id": "1"}, {"id": "2"}]

    assert digest_send.sent_today(Rest(), NOW) == 2


def test_updates_for_hits_shape():
    hits = [{
        "follow": {"topic": "Diplomacy", "kind": "subtopic"},
        "event": {
            "headline": "A story moved",
            "consensus_summary": "The telling.",
            "links": [{"source": "BBC", "url": "https://bbc.example/x", "tier": 1}],
        },
    }]
    updates = digest_send.updates_for_hits(hits)
    assert updates[0]["title"] == "Diplomacy"
    assert updates[0]["headline"] == "A story moved"
    assert updates[0]["url"] == "https://bbc.example/x"


class _Rest:
    def __init__(self, prefs_rows, follows=None):
        self._tables = {
            "user_preferences": prefs_rows,
            "topic_follows": follows or [],
        }

    def get(self, table, query="select=*"):
        if table == "profiles":
            # Readers are profiles with is_active = true (C1 fix). By default
            # every preferences row has an active profile; a test can pass
            # its own "profiles" rows to make someone inactive.
            rows = self._tables.get("profiles") or [
                {"id": r["user_id"], "is_active": True} for r in self._tables["user_preferences"]
            ]
            if "is_active=eq.true" in query:
                rows = [r for r in rows if r.get("is_active")]
            return rows
        return self._tables[table]


def _ev(eid, composite, days_ago, domain="Geopolitics"):
    when = NOW.timestamp() - days_ago * 86400
    return {
        "id": eid, "composite": composite, "domains": [domain],
        "event_date": datetime.fromtimestamp(when, timezone.utc).isoformat(),
        "headline": f"Story {eid}", "consensus_summary": "Telling.",
        "links": [],
    }


def _prefs_row(cadence, last_days_ago, **over):
    row = {
        "user_id": "u1", "noise_floor": 5.5, "min_stories_per_digest": 5,
        "domains": [], "digest_cadence": cadence, "email_enabled": True,
        "digest_length": "everything", "digest_format": "list",
        "watch_words": [],
        "last_digest_at": (
            datetime.fromtimestamp(
                NOW.timestamp() - last_days_ago * 86400, timezone.utc
            ).isoformat() if last_days_ago is not None else None
        ),
    }
    row.update(over)
    return row


def test_plan_run_daily_reader_gets_cleared_plus_closest_fill():
    # Daily, last digest 2 days ago, only 2 cleared: due anyway,
    # and the closest fill tops the digest up to min_stories (5).
    events = [
        _ev("a", 7.0, 1), _ev("b", 6.5, 1),
        _ev("c", 5.0, 1), _ev("d", 4.5, 1), _ev("e", 4.0, 1),
        _ev("f", 3.0, 1),
    ]
    plans = digest_send.plan_run(_Rest([_prefs_row("daily", 2)]), events, NOW)
    assert len(plans) == 1
    plan = plans[0]
    assert [s["id"] for s in plan["stories"]] == ["a", "b"]
    assert [s["id"] for s in plan["closest"]] == ["c", "d", "e"]


def test_plan_run_nothing_cleared_body_is_the_top_five_below():
    events = [_ev(f"s{i}", 5.4 - i * 0.2, 1) for i in range(7)]
    plans = digest_send.plan_run(_Rest([_prefs_row("weekly", 8)]), events, NOW)
    assert len(plans) == 1
    assert plans[0]["stories"] == []
    assert len(plans[0]["closest"]) == 5
    assert plans[0]["closest"][0]["id"] == "s0"


def test_plan_run_no_send_when_nothing_scored_in_period():
    # Everything predates the last digest: no plan, no empty email,
    # and the reader's last_digest_at is untouched by plan_run.
    events = [_ev("old", 7.0, 5)]
    plans = digest_send.plan_run(_Rest([_prefs_row("daily", 2)]), events, NOW)
    assert plans == []


def test_plan_run_daily_reader_inside_the_day_is_not_due():
    events = [_ev("a", 7.0, 0)]
    plans = digest_send.plan_run(_Rest([_prefs_row("daily", 0)]), events, NOW)
    assert plans == []


def test_plan_run_threshold_reader_still_waits_for_the_threshold():
    events = [_ev("a", 7.0, 1), _ev("b", 6.5, 1), _ev("c", 5.0, 1)]
    plans = digest_send.plan_run(
        _Rest([_prefs_row("threshold", 2)]), events, NOW)
    assert plans == []


def test_background_wiring_reaches_the_template():
    # Iteration 21's Pro digest background: the stored preference
    # (user_preferences.digest_background, migration
    # 2026-12-01-personalization.sql) is read by prefs_from_row and
    # passed by render_email to the template's background input.
    prefs = digest_send.prefs_from_row({
        "user_id": "u1", "digest_background": "paper",
    })
    assert prefs.digest_background == "paper"
    stories = [{
        "id": "e1", "headline": "Big story", "consensus_summary": "Telling.",
        "sources_differ": None, "domains": ["Geopolitics"], "composite": 7.0,
        "source_count": 3, "links": [],
    }]
    _, html, _ = digest_send.render_email(prefs, stories, [], NOW)
    assert "#f7f1e3" in html  # paper's background token
    default = digest_send.prefs_from_row({"user_id": "u2"})
    assert default.digest_background == "dusk"


def test_render_email_subject_and_parts():
    prefs = UserPreferences(user_id="u1", noise_floor=5.5)
    stories = [{
        "id": "e1", "headline": "Big story", "consensus_summary": "Telling.",
        "sources_differ": None, "domains": ["Geopolitics"], "composite": 7.0,
        "source_count": 3, "links": [],
    }]
    subject, html, text = digest_send.render_email(prefs, stories, [], NOW)
    assert subject == "Essentialist News: 1 story cleared your bar"
    assert "Big story" in html and "Big story" in text


def test_c1_an_inactive_profile_is_never_a_digest_candidate():
    """The auth pool is shared: a preferences row with no active profile
    belongs to someone who never opened Essentialist (C1, 2026-12-21)."""
    events = [_ev("a", 7.0, 1), _ev("b", 6.5, 1)]
    row = _prefs_row("daily", 2)
    rest = _Rest([row])
    rest._tables["profiles"] = [{"id": row["user_id"], "is_active": False}]
    assert digest_send.plan_run(rest, events, NOW) == []
    rest._tables["profiles"] = [{"id": row["user_id"], "is_active": True}]
    assert len(digest_send.plan_run(rest, events, NOW)) == 1


def test_c1_a_failed_active_lookup_sends_nothing():
    class Boom(_Rest):
        def get(self, table, query="select=*"):
            if table == "profiles":
                raise RuntimeError("profiles unreachable")
            return super().get(table, query)
    try:
        digest_send.plan_run(Boom([_prefs_row("daily", 2)]), [_ev("a", 7.0, 1)], NOW)
    except RuntimeError:
        return
    raise AssertionError("the run must stop, not fall back to everyone")
