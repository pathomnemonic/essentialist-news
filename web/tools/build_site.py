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
"""
import argparse
import json
import re
import shutil
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent
APP = WEB.parent / "app"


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

    data_dir = WEB / "data"
    archive_dir = data_dir / "archive"
    archive_dir.mkdir(parents=True, exist_ok=True)
    for old in archive_dir.glob("*.json"):
        old.unlink()

    (data_dir / "feed.json").write_text(
        json.dumps(feed, indent=1, ensure_ascii=False) + "\n")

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
