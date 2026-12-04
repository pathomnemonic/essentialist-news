"""The coverage alert (fleet brief, 2026-12-04): a run whose scored
events are mostly extractive guesses must say so loudly instead of
passing green. The alert changes no scoring; it only reports."""

import json
import urllib.request

from src.pipeline import run as run_mod


def test_no_alert_at_or_under_threshold():
    assert run_mod.coverage_alert_message(
        {"scored_llm": 75, "scored_extractive": 25}
    ) is None
    assert run_mod.coverage_alert_message(
        {"scored_llm": 99, "scored_extractive": 1}
    ) is None


def test_no_alert_when_nothing_scored():
    assert run_mod.coverage_alert_message(
        {"scored_llm": 0, "scored_extractive": 0}
    ) is None
    assert run_mod.coverage_alert_message({}) is None


def test_alert_over_threshold_carries_the_numbers():
    msg = run_mod.coverage_alert_message(
        {"scored_llm": 74, "scored_extractive": 26}
    )
    assert msg is not None
    assert "26 of 100" in msg
    assert "26%" in msg
    assert "25%" in msg


def test_emit_writes_annotation_and_summary(tmp_path, monkeypatch, capsys):
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    monkeypatch.delenv("ALERT_WEBHOOK", raising=False)
    run_mod._emit_coverage_alert("share too high")
    out = capsys.readouterr().out
    assert "::warning title=Extractive coverage::share too high" in out
    assert "Coverage alert" in summary.read_text(encoding="utf-8")
    assert "share too high" in summary.read_text(encoding="utf-8")


def test_webhook_ntfy_gets_plain_text_and_title(monkeypatch):
    seen = {}

    class _Resp:
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    def fake_urlopen(req, timeout=None):
        seen["url"] = req.full_url
        seen["data"] = req.data
        seen["title"] = req.headers.get("Title")
        return _Resp()

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    run_mod._post_alert_webhook("https://ntfy.sh/example-topic", "T", "hello body")
    assert seen["url"] == "https://ntfy.sh/example-topic"
    assert seen["data"] == b"hello body"
    assert seen["title"] == "T"


def test_webhook_other_hosts_get_json(monkeypatch):
    seen = {}

    class _Resp:
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    def fake_urlopen(req, timeout=None):
        seen["data"] = req.data
        seen["title"] = req.headers.get("Title")
        return _Resp()

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    run_mod._post_alert_webhook("https://example.com/hook", "T", "hello body")
    body = json.loads(seen["data"].decode("utf-8"))
    assert body == {"text": "hello body", "content": "hello body"}
    assert seen["title"] is None
