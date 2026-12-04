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
import hashlib
import re
import unicodedata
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
GLANCE_SHORT_WIDTH = 40     # display columns: about two wrist lines
GLANCE_SUMMARY_CHARS = 160  # one plain sentence for the detail screen
_ABBREV = re.compile(
    r"(?:\b[A-Z]|\b(?:Mr|Mrs|Ms|Dr|St|No|Inc|Ltd|Co|Corp|vs|etc|Jr|Sr))\.$")
_TRAILING_STOP = re.compile(
    r"\s+(?:a|an|the|of|in|on|at|to|for|and|or|but|as|by|with|from|than|that)$",
    re.I)


def site_base() -> str:
    """The published site's base URL, read from the pipeline's email
    template (SITE_BASE) so there is one place that names it."""
    src = (APP / "src" / "pipeline" / "email_template.py").read_text()
    m = re.search(r'^SITE_BASE\s*=\s*"([^"]+)"', src, re.M)
    return m.group(1) if m else ""


def display_width(text: str) -> int:
    """Columns the text takes on a watch face: East Asian wide and
    fullwidth characters count 2, combining marks 0, the rest 1."""
    width = 0
    for ch in text:
        if unicodedata.combining(ch):
            continue
        width += 2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1
    return width


def _fit(text: str, limit: int) -> str:
    """The longest prefix of text within limit columns."""
    out, width = [], 0
    for ch in text:
        w = display_width(ch)
        if width + w > limit:
            break
        out.append(ch)
        width += w
    return "".join(out)


def short_headline(headline: str, limit: int = GLANCE_SHORT_WIDTH) -> str:
    """A wrist sized headline: whole if it fits, else cut at the last
    clause boundary that leaves a meaningful phrase, else at a word,
    never mid word and never ending on a dangling connective. A cut
    ends with an ellipsis. This is the deterministic fallback; an
    AI written watch headline would read better (see watch/SPEC.md)."""
    text = " ".join((headline or "").split())
    if display_width(text) <= limit:
        return text
    floor = max(12, limit // 2)
    best = None
    for sep in (": ", " \u2013 ", " \u2014 ", " - ", "; ", ", ",
                " as ", " after ", " while ", " amid ", " over ", " with ",
                " but ", " and ", " to "):
        i = text.rfind(sep, 0, len(text))
        while i != -1:
            left = text[:i].rstrip()
            left = _TRAILING_STOP.sub("", left)
            if floor <= display_width(left) <= limit:
                if best is None or len(left) > len(best):
                    best = left
                break
            i = text.rfind(sep, 0, i)
    if best:
        return best
    room = limit - 1  # one column for the ellipsis
    cut = _fit(text, room)
    if " " in cut and len(cut) < len(text) and text[len(cut)] != " ":
        cut = cut[: cut.rfind(" ")]
    cut = cut.rstrip(" ,;:-\u2013\u2014")
    while _TRAILING_STOP.search(cut):
        cut = _TRAILING_STOP.sub("", cut)
    return cut + "\u2026"


def first_sentence(text: str | None, limit: int = GLANCE_SUMMARY_CHARS) -> str:
    """The first sentence of a summary, at most limit characters. A
    sentence that does not fit is cut at a word and ends with an
    ellipsis."""
    text = " ".join((text or "").split())
    if not text:
        return ""
    end = len(text)
    for m in re.finditer(r"[.!?][\"\u201d\u2019)]*\s+(?=[A-Z\"\u201c])", text):
        if _ABBREV.search(text[: m.start() + 1]):
            continue
        end = m.start() + 1
        break
    sentence = text[:end].strip()
    if len(sentence) <= limit:
        return sentence
    cut = sentence[: limit - 1]
    cut = cut[: cut.rfind(" ")] if " " in cut else cut
    return cut.rstrip(" ,;:-") + "\u2026"


def domain_slug(label: str | None) -> str | None:
    """'AI & Technology' -> 'ai-technology' (the web's --dom-* names)."""
    if not label:
        return None
    return re.sub(r"[^a-z0-9]+", "-", label.lower().replace("&", " ")).strip("-")


def glance_payload(feed: dict, bar: float, base: str = "") -> dict:
    """The watch glance: a tiny, fixed shape for wrist surfaces.

    A watch tile or complication should not parse the whole feed or
    re-implement the bar, so the pipeline publishes the answer: the
    few stories (at most GLANCE_MAX) that clear the default bar,
    strongest first, each already shortened for a wrist. Silence is a
    valid output: when nothing clears the bar, `stories` is empty and
    `quiet` is true, and the wrist shows that and nothing else. This
    file is generic (the default bar); a signed in reader's own bar
    lives in their account. Contract: watch/glance.schema.json.
    """
    events = [
        e for e in feed.get("events", [])
        if float(e.get("composite") or 0) >= bar
    ]
    events.sort(
        key=lambda e: (float(e.get("composite") or 0),
                       int(e.get("outlet_count") or 0),
                       e.get("event_date") or ""),
        reverse=True,
    )
    stories = []
    for e in events[:GLANCE_MAX]:
        label = (e.get("domains") or [None])[0]
        outlets = e.get("outlet_count", e.get("source_count"))
        stories.append({
            "id": str(e["id"]),
            "headline": " ".join((e.get("headline") or "").split()),
            # An AI written watch headline (event field watch_headline)
            # wins when the pipeline provides one and it fits the face;
            # otherwise the deterministic cut stands in.
            "short": (
                " ".join(e["watch_headline"].split())
                if display_width(" ".join((e.get("watch_headline") or "").split()))
                   in range(1, GLANCE_SHORT_WIDTH + 1)
                else short_headline(e.get("headline") or "")
            ),
            # Only an AI written summary is shown on a wrist. An
            # extractive one is the lead of a source page (often site
            # boilerplate), so it is withheld and the field is empty.
            "summary": first_sentence(
                e.get("simple_summary") or e.get("consensus_summary")
            ) if e.get("summary_kind") == "llm" else "",
            "scale": e.get("scale"),
            "permanence": e.get("permanence"),
            "composite": e.get("composite"),
            "domain": domain_slug(label),
            "domain_label": label,
            "outlets": outlets,
            "reports": e.get("lineage_count"),
            "differ": bool(e.get("sources_differ")),
            "event_date": e.get("event_date"),
        })
    edition = hashlib.sha1(
        "|".join(f"{s['id']}:{s['composite']}" for s in stories).encode()
    ).hexdigest()[:12]
    payload = {
        "schema": 1,
        "generated_at": feed.get("generated_at"),
        "edition": edition,
        "bar": bar,
        "score_max": 10,
        "quiet": not stories,
        "stories": stories,
        "story_url": base + "index.html#story={id}" if base else None,
        "hints": {
            "refresh_minutes": 60,
            "stale_after_hours": 12,
            "hide_after_hours": 36,
        },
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
        key = ev.get("primary_link") or ev["id"]
        kept = by_key.get(key)
        # A model's judgment is never overwritten by a later run's
        # extractive fallback (a rate limited run would otherwise erase
        # the day's real scores with a deterministic guess).
        if (
            kept is not None
            and kept.get("summary_kind", "llm") == "llm"
            and ev.get("summary_kind", "llm") == "extractive"
        ):
            continue
        by_key[key] = ev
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


def keep_judged(feed: dict, days: dict) -> int:
    """Swap this run's extractive events for an earlier run's judged copy.

    The pipeline re-scores every candidate each run. When a run is rate
    limited it falls back to a deterministic guess for stories a model
    already judged earlier (same primary_link), which would erase real
    scores from the published feed, the glance and every alert. Returns
    how many events were swapped.
    """
    judged = {}
    for day in days.values():
        for e in day.get("events", []):
            if e.get("summary_kind", "llm") == "llm" and e.get("primary_link"):
                judged[e["primary_link"]] = e
    swapped = 0
    for i, e in enumerate(feed.get("events", [])):
        old = judged.get(e.get("primary_link"))
        if old is not None and e.get("summary_kind") == "extractive":
            feed["events"][i] = old
            swapped += 1
    return swapped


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
    if base_days and not feed.get("fixture"):
        kept = keep_judged(feed, base_days)
        if kept:
            print(f"kept {kept} judged event(s) over this run's extractive fallback")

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
        "id": ".",
        "lang": "en",
        "start_url": ".",
        "scope": ".",
        "display": "standalone",
        "orientation": "portrait",
        "categories": ["news"],
        "shortcuts": [
            {"name": "Saved", "short_name": "Saved",
             "description": "Stories you kept for later",
             "url": "saved.html"},
            {"name": "Digest", "short_name": "Digest",
             "description": "Your digest settings", "url": "digest.html"},
        ],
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
