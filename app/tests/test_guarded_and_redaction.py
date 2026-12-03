"""Account-side failures must not block publishing; keys must not reach logs."""

import io
import urllib.error

import pytest

from src.pipeline import llm
from src.pipeline.accounts_io import guarded_main


def _http(code, reason="Unauthorized"):
    return urllib.error.HTTPError("https://x.supabase.co/rest/v1/t", code, reason, {}, io.BytesIO(b""))


def test_guarded_main_turns_401_into_loud_noop(capsys, tmp_path, monkeypatch):
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))

    def boom(argv):
        raise _http(401)

    assert guarded_main("Personal RSS feeds", boom, []) == 0
    out = capsys.readouterr().out
    assert out.startswith("::error title=Personal RSS feeds skipped::")
    assert "SUPABASE_SERVICE_ROLE_KEY" in out
    assert "Personal RSS feeds skipped" in summary.read_text()


def test_guarded_main_covers_network_failure(capsys):
    def boom(argv):
        raise urllib.error.URLError("temporary failure in name resolution")

    assert guarded_main("Push alerts", boom, []) == 0
    assert "::error" in capsys.readouterr().out


def test_guarded_main_passes_success_through():
    assert guarded_main("x", lambda argv: 0, []) == 0
    assert guarded_main("x", lambda argv: 3, []) == 3


def test_guarded_main_still_fails_on_code_bugs():
    def bug(argv):
        raise KeyError("user_id")

    with pytest.raises(KeyError):
        guarded_main("x", bug, [])


def test_redact_secrets_blanks_query_keys():
    s = "HTTP 400 from https://g.example/v1/m:batch?key=AQ.Ab8RN6Jw_Ca2nk-DG31&alt=json"
    out = llm.redact_secrets(s)
    assert "AQ.Ab8" not in out
    assert "key=REDACTED" in out and "alt=json" in out


def test_provider_errors_never_carry_the_key(monkeypatch):
    def fake_urlopen(request, timeout=0):
        raise urllib.error.HTTPError(request.full_url, 400, "Bad Request", {}, io.BytesIO(b""))

    monkeypatch.setattr(llm.urllib.request, "urlopen", fake_urlopen)
    with pytest.raises(llm.ProviderError) as ei:
        llm._post_json("https://g.example/v1/m:gen?key=SECRETVALUE123", {}, {})
    assert "SECRETVALUE123" not in str(ei.value)

    def fake_429(request, timeout=0):
        raise urllib.error.HTTPError(request.full_url, 429, "Too Many", {}, io.BytesIO(b""))

    monkeypatch.setattr(llm.urllib.request, "urlopen", fake_429)
    with pytest.raises(llm.RateLimitError) as ei:
        llm._post_json("https://g.example/v1/m:gen?key=SECRETVALUE123", {}, {})
    assert "SECRETVALUE123" not in str(ei.value)
