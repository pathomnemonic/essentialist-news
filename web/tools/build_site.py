#!/usr/bin/env python3
"""Assemble the static site data in web/data/ and the PWA manifest.

This is the only "build step": it copies a pipeline feed into place,
derives the archive files from it, and generates manifest.webmanifest
from PRODUCT_NAME (read from the pipeline config, the single source of
truth for the product name). No framework, no bundler.

Usage:
    python3 tools/build_site.py              # use the rich local fixture
    python3 tools/build_site.py --demo       # use the pipeline demo output
    python3 tools/build_site.py --feed PATH  # use any feed.json
    python3 tools/build_site.py --feed PATH --fixture
        stamp the feed as fixture data (the CI demo mode does this, so
        demonstration output is labeled as such wherever it is served)

Outputs:
    web/data/feed.json            the feed the app loads
    web/data/stats.json           the run's transparency counts, copied
                                  from the stats.json beside the feed
                                  source when one exists (the fixture
                                  generator writes it beside its feed);
                                  removed when the source has none, so
                                  the How scoring works page never shows
                                  a stale run
    web/data/events/<id>.json     the run's per event files, copied from
                                  the events folder beside the feed
                                  source when one exists; removed when
                                  the source has none, same rule as stats
    web/data/archive/index.json   [{date, story_count, file}]
    web/data/archive/<date>.json  one file per day, same event shape
    web/manifest.webmanifest      generated; never hand-edit

Live archive accumulation (--archive-base DIR, owner ruling
2026-11-30): the live archive is the full judged record, built from
real runs only. When the flag is given and the feed is not fixture
stamped, the day files already published at DIR are loaded (fixture
stamped ones are dropped), this run's events are merged into the day
the run happened (America/Phoenix date of the feed's generated_at),
and every accumulated day is written out. A day therefore carries
every event scored that day across all of that day's runs, plus its
funnel counts: items read that day, events scored, and how many
cleared the default bar. Re-running the same generated_at is a
no-op. Without the flag (or with --fixture), the archive is derived
from this feed alone, grouped by event date, exactly as before.
"""
import argparse
import json
import re
import shutil
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

WEB = Path(__file__).resolve().parent.parent
APP = WEB.parent / "app"
PHOENIX = ZoneInfo("America/Phoenix")


def default_bar() -> float:
    """The neutral reference bar for archive funnel counts, read from
    the pipeline config like the product name (DEFAULT_NOISE_FLOOR)."""
    config = (APP / "src" / "pipeline" / "config.py").read_text()
    m = re.search(r"^DEFAULT_NOISE_FLOOR\s*=\s*([0-9.]+)", config, re.M)
    return float(m.group(1)) if m else 5.5


GLANCE_MAX = 3


def site_base() -> str:
    """The published site's base URL, read from the pipeline's email
    template (SITE_BASE) so there is one place that names it."""
    src = (APP / "src" / "pipeline" / "email_template.py").read_text()
    m = re.search(r'^SITE_BASE\s*=\s*"([^"]+)"', src, re.M)
    return m.group(1) if m else ""


def glance_payload(feed: dict, bar: float, base: str = "") -> dict:
    """The watch glance: a tiny, fixed shape for wrist surfaces.

    A watch tile or complication should not parse the whole feed or
    re-implement the bar, so the pipeline publishes the answer: the
    few stories (at most GLANCE_MAX) that clear the default bar,
    strongest first. Silence is a valid output: when nothing clears
    the bar, `stories` is empty and `quiet` is true, and the wrist
    shows that and nothing else. This file is generic (the default
    bar); a signed in reader's own bar lives in their account.
    """
    events = [
        e for e in feed.get("events", [])
        if float(e.get("composite") or 0) >= bar
    ]
    events.sort(
        key=lambda e: (float(e.get("composite") or 0),
                       e.get("event_date") or ""),
        reverse=True,
    )
    stories = [
        {
            "id": str(e["id"]),
            "headline": e.get("headline") or "",
            "scale": e.get("scale"),
            "permanence": e.get("permanence"),
            "composite": e.get("composite"),
            "event_date": e.get("event_date"),
        }
        for e in events[:GLANCE_MAX]
    ]
    payload = {
        "schema": 1,
        "generated_at": feed.get("generated_at"),
        "bar": bar,
        "quiet": not stories,
        "stories": stories,
        "story_url": base + "index.html#story={id}" if base else None,
    }
    if feed.get("fixture"):
        payload["fixture"] = True
    return payload


def phoenix_date(iso_ts: str) -> str:
    """The America/Phoenix calendar date of an ISO timestamp."""
    return datetime.fromisoformat(iso_ts).astimezone(PHOENIX).date().isoformat()


def load_base_days(base: Path) -> dict:
    """Previously published archive days, keyed by date.

    Fixture stamped days are skipped: the live archive contains only
    real runs (owner ruling, 2026-11-30), so the day the accumulation
    first runs, the fixture backfill falls away instead of mixing
    invented events into real days.
    """
    days: dict[str, dict] = {}
    if not base.is_dir():
        return days
    for path in sorted(base.glob("*.json")):
        if path.name == "index.json":
            continue
        try:
            day = json.loads(path.read_text())
        except (OSError, json.JSONDecodeError):
            continue
        if day.get("fixture"):
            continue
        if day.get("date"):
            days[day["date"]] = day
    return days


def merge_run_into_days(days: dict, feed: dict, run_items_read: int, bar: float) -> dict:
    """Fold one live run into the accumulated days (see module docstring).

    Events merge by primary_link (falling back to the event id): a
    cluster that grows between runs gets a new id, while its
    representative link usually stays stable, so the day keeps one
    copy, the newest. The run's generated_at is recorded so the same
    run never counts twice.
    """
    generated_at = feed["generated_at"]
    date = phoenix_date(generated_at)
    day = days.get(date) or {
        "product": feed.get("product"),
        "date": date,
        "fixture": False,
        "events": [],
        "runs": [],
        "funnel": {"items_read": 0, "events_scored": 0, "above_bar": 0, "bar": bar},
    }
    if generated_at in day.get("runs", []):
        days[date] = day
        return days
    by_key = {}
    for ev in day["events"]:
        by_key[ev.get("primary_link") or ev["id"]] = ev
    for ev in feed["events"]:
        by_key[ev.get("primary_link") or ev["id"]] = ev
    merged = sorted(by_key.values(), key=lambda e: (e["event_date"], e["id"]))
    funnel = day.get("funnel") or {"items_read": 0, "bar": bar}
    funnel["items_read"] = int(funnel.get("items_read", 0)) + int(run_items_read)
    funnel["events_scored"] = len(merged)
    funnel["above_bar"] = sum(1 for e in merged if e["composite"] >= bar)
    funnel["bar"] = bar
    day["events"] = merged
    day["funnel"] = funnel
    day["runs"] = sorted(day.get("runs", []) + [generated_at])
    day["fixture"] = False
    days[date] = day
    return days


def product_name() -> str:
    config = (APP / "src" / "pipeline" / "config.py").read_text()
    m = re.search(r'^PRODUCT_NAME\s*=\s*"([^"]+)"', config, re.M)
    if not m:
        sys.exit("PRODUCT_NAME not found in pipeline config.py")
    return m.group(1)


def group_by_date(events):
    by_date = {}
    for ev in events:
        by_date.setdefault(ev["event_date"][:10], []).append(ev)
    return by_date


def main():
    ap = argparse.ArgumentParser()
    group = ap.add_mutually_exclusive_group()
    group.add_argument("--demo", action="store_true",
                       help="copy app/output/demo/feed.json")
    group.add_argument("--feed", type=Path, help="copy this feed.json")
    ap.add_argument("--fixture", action="store_true",
                    help="stamp the feed as fixture (demonstration) data")
    ap.add_argument("--archive-base", type=Path,
                    help="directory holding the currently published "
                         "archive; live (non-fixture) builds accumulate "
                         "into it instead of deriving the archive from "
                         "this feed alone")
    args = ap.parse_args()

    if args.demo:
        source = APP / "output" / "demo" / "feed.json"
    elif args.feed:
        source = args.feed
    else:
        source = WEB / "data" / "fixture-feed.json"
    if not source.exists():
        sys.exit(f"feed source not found: {source}")

    feed = json.loads(source.read_text())
    name = product_name()
    feed["product"] = name
    if args.fixture:
        feed["fixture"] = True

    # Load the published archive before the wipe below: in the
    # workflow the base is a separate checkout, but loading first
    # keeps even a same directory base from being erased unread.
    base_days = load_base_days(args.archive_base) if args.archive_base else {}

    data_dir = WEB / "data"
    archive_dir = data_dir / "archive"
    archive_dir.mkdir(parents=True, exist_ok=True)
    for old in archive_dir.glob("*.json"):
        old.unlink()

    (data_dir / "feed.json").write_text(
        json.dumps(feed, indent=1, ensure_ascii=False) + "\n")
    (data_dir / "glance.json").write_text(
        json.dumps(glance_payload(feed, default_bar(), site_base()),
                   indent=1, ensure_ascii=False) + "\n")

    stats_source = source.parent / "stats.json"
    stats_target = data_dir / "stats.json"
    if stats_source.exists():
        if stats_source.resolve() != stats_target.resolve():
            stats_target.write_text(stats_source.read_text())
        print(f"stats: {stats_source} -> data/stats.json")
    elif stats_target.exists():
        stats_target.unlink()
        print("stats: no stats.json beside the feed source; "
              "data/stats.json removed")

    events_source = source.parent / "events"
    events_target = data_dir / "events"
    if events_source.is_dir() and \
            events_source.resolve() != events_target.resolve():
        events_target.mkdir(parents=True, exist_ok=True)
        for old in events_target.glob("*.json"):
            old.unlink()
        copied = 0
        for event_file in sorted(events_source.glob("*.json")):
            (events_target / event_file.name).write_text(
                event_file.read_text())
            copied += 1
        print(f"events: {copied} files -> data/events/")
    elif events_target.exists():
        shutil.rmtree(events_target)
        print("events: no events folder beside the feed source; "
              "data/events removed")

    accumulate = bool(args.archive_base) and not feed.get("fixture")
    if accumulate:
        # This run's items read come from the stats written beside the
        # feed source (the pipeline's own count for this run).
        run_items = None
        if stats_source.exists():
            try:
                run_items = json.loads(stats_source.read_text())["totals"]["raw_items"]
            except (json.JSONDecodeError, KeyError):
                run_items = None
        if run_items is None:
            run_items = sum(ev.get("item_count", 1) for ev in feed["events"])
        days = merge_run_into_days(base_days, feed, run_items, default_bar())
        index = []
        for date in sorted(days, reverse=True):
            day = days[date]
            (archive_dir / f"{date}.json").write_text(
                json.dumps(day, indent=1, ensure_ascii=False) + "\n")
            entry = {"date": date, "story_count": len(day["events"]),
                     "file": f"data/archive/{date}.json"}
            funnel = day.get("funnel") or {}
            for key in ("items_read", "events_scored", "above_bar"):
                if key in funnel:
                    entry[key] = funnel[key]
            index.append(entry)
    else:
        index = []
        for date, day_events in sorted(group_by_date(feed["events"]).items(),
                                       reverse=True):
            day = {
                "product": name,
                "date": date,
                "fixture": bool(feed.get("fixture")),
                "events": day_events,
            }
            (archive_dir / f"{date}.json").write_text(
                json.dumps(day, indent=1, ensure_ascii=False) + "\n")
            index.append({"date": date, "story_count": len(day_events),
                          "file": f"data/archive/{date}.json"})
    (archive_dir / "index.json").write_text(
        json.dumps(index, indent=1) + "\n")

    short = name if len(name) <= 12 else name.split()[0]
    manifest = {
        "name": name,
        "short_name": short,
        "description": "Only the news that matters, scored for significance.",
        "start_url": ".",
        "scope": ".",
        "display": "standalone",
        "background_color": "#edf3fa",
        "theme_color": "#0b1e3f",
        "icons": [
            {"src": "icons/icon-192.png", "sizes": "192x192",
             "type": "image/png", "purpose": "any"},
            {"src": "icons/icon-512.png", "sizes": "512x512",
             "type": "image/png", "purpose": "any"},
            {"src": "icons/icon-maskable-512.png", "sizes": "512x512",
             "type": "image/png", "purpose": "maskable"},
        ],
    }
    (WEB / "manifest.webmanifest").write_text(
        json.dumps(manifest, indent=1) + "\n")

    print(f"product: {name}")
    print(f"feed: {source} -> data/feed.json "
          f"({len(feed['events'])} events)")
    print(f"archive: {len(index)} days -> data/archive/")
    print("manifest: manifest.webmanifest regenerated")


if __name__ == "__main__":
    main()
