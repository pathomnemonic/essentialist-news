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
