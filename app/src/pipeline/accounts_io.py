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
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

PROJECT_URL = "https://replaqmcwynrxclunkck.supabase.co"
WEB_DATA = Path(__file__).resolve().parents[3] / "web" / "data"


def service_key() -> str | None:
    return os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or None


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
