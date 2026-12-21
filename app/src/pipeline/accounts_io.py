"""Shared IO for the account-side runners (digest, push, RSS).

Two data sources, kept apart on purpose:

  * Readers live in the shared Supabase project (schema slow_news),
    read and written here through the REST API with the service role
    key from the environment. The service key is never shipped to a
    client and never printed.
  * Events live where the product publishes them: the static data
    files (web/data/feed.json plus the archive day files). The
    pipeline writes files, not database rows, so the runners read
    the same records the reader's browser reads.

Nothing in this module sends anything. The runners decide; their
senders are injected at the call site, exactly like digest.py's
send boundary.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

PROJECT_URL = "https://replaqmcwynrxclunkck.supabase.co"
WEB_DATA = Path(__file__).resolve().parents[3] / "web" / "data"


def service_key() -> str | None:
    return os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or None


def guarded_main(label: str, main, argv: list[str]) -> int:
    """Run an account-side runner without letting its database fail the run.

    The RSS, digest and push runners only serve readers' accounts. If the
    account database refuses us (a wrong or rotated service key, an
    outage, a timeout), that must not block publishing the news itself,
    which is what the later pipeline steps do. So an HTTP or network
    failure here is reported loudly, as a red annotation on the run and a
    line in the job summary, and the step exits 0. Anything else, such as
    a code bug, still raises and fails the step.

    The skip is also written to a ledger so that account_gate, the last
    step of the job, can turn the run red after everything has published.
    A step that exits 0 behind an annotation must not leave a green run.
    """
    try:
        return main(argv)
    except urllib.error.HTTPError as exc:
        detail = f"HTTP {exc.code} {exc.reason} from the account database"
        hint = (
            " The SUPABASE_SERVICE_ROLE_KEY secret was rejected; check the "
            "value and that it belongs to this Supabase project."
            if exc.code in (401, 403) else ""
        )
    except (urllib.error.URLError, TimeoutError) as exc:
        detail = f"network failure reaching the account database: {exc}"
        hint = ""
    msg = f"{label} skipped: {detail}.{hint} Nothing was sent or written."
    print(f"::error title={label} skipped::{msg}")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as fh:
            fh.write(f"### {label} skipped\n{msg}\n")
    _record_skip(label, msg)
    return 0


def skip_ledger_path() -> Path | None:
    """Where skipped account steps are recorded for the end of run gate.

    ACCOUNT_STEP_LEDGER overrides; otherwise a file in the runner's temp
    directory, which is shared by every step of one job and gone after it.
    Outside CI (no RUNNER_TEMP) there is no ledger and nothing is recorded.
    """
    override = os.environ.get("ACCOUNT_STEP_LEDGER")
    if override:
        return Path(override)
    temp = os.environ.get("RUNNER_TEMP")
    return Path(temp) / "account-step-skips.txt" if temp else None


def _record_skip(label: str, msg: str) -> None:
    path = skip_ledger_path()
    if path is None:
        return
    with open(path, "a", encoding="utf-8") as fh:
        fh.write(msg.replace("\n", " ") + "\n")


class SupabaseREST:
    """The smallest honest REST client for the runners' needs."""

    def __init__(self, key: str, base: str = PROJECT_URL):
        self.key = key
        self.base = base.rstrip("/")

    def _request(self, method: str, path: str, body=None, profile="slow_news"):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(
            self.base + path, data=data, method=method
        )
        req.add_header("apikey", self.key)
        req.add_header("Authorization", "Bearer " + self.key)
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if profile:
            req.add_header("Accept-Profile", profile)
            req.add_header("Content-Profile", profile)
        req.add_header("Prefer", "return=representation")
        with urllib.request.urlopen(req, timeout=60) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else []

    def get(self, table: str, query: str = "select=*"):
        return self._request("GET", f"/rest/v1/{table}?{query}")

    def insert(self, table: str, rows):
        return self._request("POST", f"/rest/v1/{table}", body=rows)

    def patch(self, table: str, query: str, body: dict):
        return self._request("PATCH", f"/rest/v1/{table}?{query}", body=body)

    def delete(self, table: str, query: str):
        return self._request("DELETE", f"/rest/v1/{table}?{query}")

    def auth_users(self) -> list[dict]:
        """Every auth user (id + email), through the Admin API."""
        out, page = [], 1
        while True:
            batch = self._request(
                "GET", f"/auth/v1/admin/users?page={page}&per_page=1000",
                profile=None,
            )
            users = batch.get("users", []) if isinstance(batch, dict) else []
            out.extend(users)
            if len(users) < 1000:
                return out
            page += 1


def parse_dt(value) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def load_published_events(data_dir: Path = WEB_DATA) -> list[dict]:
    """Feed events plus every archive day's events, newest first,
    deduplicated by id (the feed and the archive overlap by design)."""
    by_id: dict[str, dict] = {}
    feed_path = data_dir / "feed.json"
    if feed_path.exists():
        feed = json.loads(feed_path.read_text(encoding="utf-8"))
        for ev in feed.get("events", []):
            by_id[ev["id"]] = ev
    archive_dir = data_dir / "archive"
    if archive_dir.is_dir():
        for path in sorted(archive_dir.glob("*.json")):
            if path.name == "index.json":
                continue
            try:
                day = json.loads(path.read_text(encoding="utf-8"))
            except (ValueError, OSError):
                continue
            for ev in day.get("events", []):
                by_id.setdefault(ev["id"], ev)
    return sorted(
        by_id.values(),
        key=lambda e: e.get("event_date") or "",
        reverse=True,
    )


def active_user_ids(rest) -> set[str]:
    """The ids of Essentialist readers: profiles with is_active = true.

    The one place the pipeline decides who counts as a reader (C1 fix,
    2026-12-21). The auth pool is shared with other apps, so a profile
    or preferences row alone no longer means "reader"; the web client's
    claim (account.js ensureProfile) sets is_active when a person
    actually opens Essentialist. Every script that reads profiles or
    user_preferences must filter through this, and it fails closed: if
    the lookup raises, the run stops and nothing is sent.
    """
    return {
        row["id"] for row in rest.get("profiles", "select=id&is_active=eq.true")
    }
