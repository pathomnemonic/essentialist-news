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
    # Isolate the skip ledger: without this, _record_skip writes into the
    # job's real ledger at $RUNNER_TEMP and the end of run account_gate
    # fails the production run on this test's simulated skip.
    monkeypatch.setenv("ACCOUNT_STEP_LEDGER", str(tmp_path / "skips.txt"))

    def boom(argv):
        raise _http(401)

    assert guarded_main("Personal RSS feeds", boom, []) == 0
    out = capsys.readouterr().out
    assert out.startswith("::error title=Personal RSS feeds skipped::")
    assert "SUPABASE_SERVICE_ROLE_KEY" in out
    assert "Personal RSS feeds skipped" in summary.read_text()


def test_guarded_main_covers_network_failure(capsys, tmp_path, monkeypatch):
    # Same ledger isolation as the 401 test above: this simulated skip
    # must land in a throwaway ledger, never the job's real one.
    monkeypatch.setenv("ACCOUNT_STEP_LEDGER", str(tmp_path / "skips.txt"))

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


# ---- run level verdict: a skipped account step must turn the run red ----

from src.pipeline import account_gate  # noqa: E402


def _boom401(argv):
    raise _http(401)


def test_skip_is_recorded_in_the_ledger(tmp_path, monkeypatch):
    ledger = tmp_path / "ledger.txt"
    monkeypatch.setenv("ACCOUNT_STEP_LEDGER", str(ledger))
    guarded_main("Digest sending", _boom401, [])
    text = ledger.read_text()
    assert "Digest sending skipped" in text and "401" in text
    assert text.count("\n") == 1  # one skip, one line, no embedded newlines


def test_success_leaves_no_ledger(tmp_path, monkeypatch):
    ledger = tmp_path / "ledger.txt"
    monkeypatch.setenv("ACCOUNT_STEP_LEDGER", str(ledger))
    guarded_main("Digest sending", lambda argv: 0, [])
    assert not ledger.exists()


def test_gate_fails_when_any_step_was_skipped(tmp_path, monkeypatch, capsys):
    ledger = tmp_path / "ledger.txt"
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("ACCOUNT_STEP_LEDGER", str(ledger))
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    guarded_main("Personal RSS feeds", _boom401, [])
    guarded_main("Digest sending", _boom401, [])
    assert account_gate.main([]) == 1
    out = capsys.readouterr().out
    assert "::error title=2 account step(s) skipped::" in out
    assert "Personal RSS feeds skipped" in out and "Digest sending skipped" in out
    assert "Run failed: 2 account step(s) skipped" in summary.read_text()


def test_gate_passes_when_nothing_was_skipped(tmp_path, monkeypatch):
    monkeypatch.setenv("ACCOUNT_STEP_LEDGER", str(tmp_path / "missing.txt"))
    assert account_gate.main([]) == 0
    (tmp_path / "empty.txt").write_text("\n")
    monkeypatch.setenv("ACCOUNT_STEP_LEDGER", str(tmp_path / "empty.txt"))
    assert account_gate.main([]) == 0


def test_no_ledger_outside_ci(monkeypatch):
    monkeypatch.delenv("ACCOUNT_STEP_LEDGER", raising=False)
    monkeypatch.delenv("RUNNER_TEMP", raising=False)
    from src.pipeline.accounts_io import skip_ledger_path
    assert skip_ledger_path() is None
    guarded_main("x", _boom401, [])  # must not raise without a ledger
    assert account_gate.main([]) == 0


def test_ledger_defaults_to_runner_temp(tmp_path, monkeypatch):
    monkeypatch.delenv("ACCOUNT_STEP_LEDGER", raising=False)
    monkeypatch.setenv("RUNNER_TEMP", str(tmp_path))
    guarded_main("Push alerts", _boom401, [])
    assert (tmp_path / "account-step-skips.txt").exists()
    assert account_gate.main([]) == 1
