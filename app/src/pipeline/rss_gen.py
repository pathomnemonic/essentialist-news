"""Personal RSS feeds: one static file per reader, at their token.

Run:  python3 -m src.pipeline.rss_gen

For every slow_news.profiles row, writes web/rss/{rss_token}.xml
carrying the published stories at or above that reader's bar in
their domains (their user_preferences), newest first. The token URL
is the credential, exactly as ARCHITECTURE.md SS1b specifies; the
Account page shows the reader their own link. Readers who never
signed in have no token and no file.

Runs where SUPABASE_SERVICE_ROLE_KEY is available (the runners'
usual home). Without it, says so plainly and writes nothing.
"""

from __future__ import annotations

import sys
from datetime import datetime, timezone
from pathlib import Path
from xml.sax.saxutils import escape

from . import config
from .accounts_io import SupabaseREST, guarded_main, load_published_events, service_key

RSS_DIR = Path(__file__).resolve().parents[3] / "web" / "rss"
MAX_ITEMS = 50


def feed_xml(profile: dict, prefs: dict | None, events: list[dict]) -> str:
    bar = float((prefs or {}).get("noise_floor") or config.DEFAULT_NOISE_FLOOR)
    domains = list((prefs or {}).get("domains") or [])
    chosen = [
        ev for ev in events
        if float(ev["composite"]) >= bar
        and (not domains or set(ev.get("domains") or []) & set(domains))
    ][:MAX_ITEMS]
    now = datetime.now(timezone.utc).strftime("%a, %d %b %Y %H:%M:%S GMT")
    items = []
    for ev in chosen:
        date = (ev.get("event_date") or "").replace("Z", "+00:00")
        try:
            pub = datetime.fromisoformat(date).strftime(
                "%a, %d %b %Y %H:%M:%S GMT"
            )
        except ValueError:
            pub = now
        items.append(
            "    <item>"
            f"<title>{escape(ev['headline'])}</title>"
            f"<link>{escape(ev.get('primary_link') or '')}</link>"
            f"<guid isPermaLink=\"false\">{escape(str(ev['id']))}</guid>"
            f"<pubDate>{pub}</pubDate>"
            f"<description>{escape(ev['consensus_summary'])} "
            f"(Significance {float(ev['composite']):.1f} of 10.)</description>"
            "</item>"
        )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss version="2.0"><channel>'
        f"<title>{escape(config.PRODUCT_NAME)} — your feed</title>"
        "<link>/</link>"
        f"<description>Stories at or above your bar of {bar:.1f}, "
        "in your domains.</description>"
        f"<lastBuildDate>{now}</lastBuildDate>"
        + "".join(items)
        + "</channel></rss>\n"
    )


def main(argv: list[str]) -> int:
    key = service_key()
    if not key:
        print("SUPABASE_SERVICE_ROLE_KEY is not set; personal RSS feeds "
              "cannot be generated. Nothing was written.")
        return 0
    rest = SupabaseREST(key)
    prefs = {
        row["user_id"]: row for row in rest.get("user_preferences", "select=*")
    }
    events = load_published_events()
    RSS_DIR.mkdir(parents=True, exist_ok=True)
    written = 0
    live_tokens: set[str] = set()
    for profile in rest.get("profiles", "select=id,rss_token&is_active=eq.true"):
        token = profile.get("rss_token")
        if not token:
            continue
        live_tokens.add(token)
        xml = feed_xml(profile, prefs.get(profile["id"]), events)
        (RSS_DIR / f"{token}.xml").write_text(xml, encoding="utf-8")
        written += 1
    # A token that no profile carries any more (account deleted, token
    # rotated) must not leave a readable feed behind at the old address.
    removed = 0
    for stale in RSS_DIR.glob("*.xml"):
        if stale.stem not in live_tokens:
            stale.unlink()
            removed += 1
    print(f"Wrote {written} personal RSS feed(s); removed {removed} stale.")
    return 0


if __name__ == "__main__":
    sys.exit(guarded_main("Personal RSS feeds", main, sys.argv[1:]))
