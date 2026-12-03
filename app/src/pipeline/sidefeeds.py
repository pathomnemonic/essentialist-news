"""The two side feeds: Local and Ideas (owner design, 2026-12-01).

Both feeds are Pro features with a free taste, and the taste is the
anti gaming core of the design:

- The free set is a BAKED SNAPSHOT: the top 10 of the past year,
  produced here by the pipeline and shipped as static data files.
  It regenerates at most once a year (SNAPSHOT_INTERVAL_DAYS). No
  code path, client or server, scores or fetches fresh side feed
  content on demand for a free reader; the web client only ever
  fetches the live files when the reader's own Pro state says so,
  and the free reader's filters never see more than the snapshot.
- Pro readers get the live files: Local and Ideas both rebuilt on
  every pipeline run (the normal six hour cycle). Ideas was once a
  day until the daily gate left its live file stale (2026-12-02).

LOCAL. Ingest is Google News RSS per region (free, no key): the
region query for current stories, and the same query with a
``when:1y`` window for the yearly snapshot harvest. Items cluster
with the main pipeline's clustering, so one event carried by six
regional outlets is one story. The lane score is its own, never
the global Scale composite: significance inside the locality
(coverage breadth among the region's outlets, plus a small civic
signal bump) times proximity (how plainly the coverage is the
region's own). Region pools are built once per region here and
shared by every reader of that region; nothing is scored per
reader.

IDEAS. Ingest is a curated list of blog and essay feeds plus
Hacker News as a breakout signal. Discovery ranks by resonance
RELATIVE to the source: a post's Hacker News points against its
own blog's median (its norm), plus independent pickups (the same
essay carried or discussed by other curated feeds, found by
clustering). Raw attention never ranks: a big creator's average
post loses to a small blog's breakout by construction. Gemini
applies only the final bar, a Permanence judgment on the
resonance shortlist, capped per day; with no key the bar is a
labeled deterministic estimate, the same fallback shape the main
pipeline uses.

Everything external is injectable (fetcher, json_get, bar
provider), so tests run offline. Failures per region or per feed
are recorded in the run report and never fail the build: a region
whose harvest failed keeps its previous file.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import statistics
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .cluster import cluster_items
from .feeds import Feed
from .ingest import dedup_items, default_fetcher, fetch_feed
from .regions import ALL_REGIONS, Region
from .score import _PERMANENCE_SIGNALS
from .textutil import keywords

APP_DIR = Path(__file__).resolve().parents[2]
STATE_FILE = APP_DIR / "side-state.json"

SNAPSHOT_INTERVAL_DAYS = 365
SNAPSHOT_SIZE = 10
LOCAL_LIVE_SIZE = 15
IDEAS_LIVE_SIZE = 12
IDEAS_SHORTLIST = 20
IDEAS_BAR_DAILY_CAP = 15
BASELINE_MAX_AGE_DAYS = 7

GNEWS_BASE = "https://news.google.com/rss/search"
ALGOLIA_BASE = "https://hn.algolia.com/api/v1"

# Civic life signals for the local lane: a story naming the
# machinery of a place (its council, schools, water, transit)
# matters to that place beyond its coverage count.
_CIVIC_SIGNALS = {
    "council", "mayor", "county", "school", "board", "transit",
    "water", "zoning", "housing", "hospital", "university",
    "election", "voters", "budget", "police", "fire", "library",
    "park", "road", "bridge", "airport", "port", "utility",
    "utilities", "district", "commission", "supervisors",
}

_COVERAGE_BASE = {0: 0.0, 1: 3.0, 2: 4.5, 3: 5.5, 4: 6.5, 5: 7.0,
                  6: 7.5, 7: 8.0, 8: 8.5}


def local_significance(outlet_count: int, title: str, summary: str) -> float:
    """How much a story matters inside its locality, 0 to 9.5.

    Coverage breadth among the region's own outlets is the spine:
    one outlet is a note, nine is the region's story of the day.
    Civic signals add a half point: the machinery of a place
    matters to the people who live under it.
    """
    if outlet_count >= 9:
        base = 9.0
    else:
        base = _COVERAGE_BASE.get(outlet_count, 3.0)
    words = keywords(f"{title} {summary}")
    if words & _CIVIC_SIGNALS:
        base += 0.5
    return min(base, 9.5)


def local_proximity(source_names: list[str], region: Region) -> float:
    """1.0 when a carrying outlet names the region itself (the
    Arizona Daily Star carrying a Tucson story), else 0.9: the
    story arrived through the region's own query either way."""
    tokens = {region.name.split()[0].lower(), region.state.lower()}
    for name in source_names:
        low = name.lower()
        if any(tok and tok in low for tok in tokens):
            return 1.0
    return 0.9


def local_lane_score(outlet_count: int, title: str, summary: str,
                     source_names: list[str], region: Region) -> float:
    return round(
        local_significance(outlet_count, title, summary)
        * local_proximity(source_names, region),
        1,
    )


def resonance_score(points: float, baseline: float, pickups: int) -> float:
    """Resonance relative to the source's own norm.

    ``points`` is the post's Hacker News score, ``baseline`` the
    source's median HN score (its ordinary reach), ``pickups`` the
    number of other curated feeds that carried the same story.
    A big creator's average post (points near baseline) scores
    log1p(10) no matter how large the creator is; a small blog's
    breakout (points many times its baseline) scores far higher.
    """
    ratio = (points / max(baseline, 5.0)) if points else 0.0
    return round(math.log1p(ratio * 10.0) + 0.8 * max(0, pickups), 3)


def resonance_component(points: float, baseline: float, pickups: int) -> float:
    """The resonance half of the Ideas lane score, on 0 to 10."""
    ratio = (points / max(baseline, 5.0)) if points else 0.0
    return min(10.0, round(math.log1p(ratio * 10.0) * 2.0 + 0.8 * max(0, pickups), 1))


def ideas_lane_score(permanence: float, points: float, baseline: float,
                     pickups: int) -> float:
    """Permanence heavy by design: timelessness is the lane."""
    return round(
        0.6 * permanence + 0.4 * resonance_component(points, baseline, pickups), 1
    )


def estimate_permanence(title: str, text: str) -> float:
    """The deterministic Permanence estimate, used when no LLM
    key is present and for the yearly snapshot (whose candidates
    number in the hundreds, past any honest free budget). Always
    labeled scored_by "deterministic" in the output."""
    words = keywords(f"{title} {text}")
    hits = len(words & _PERMANENCE_SIGNALS)
    base = 4.5 + min(3.0, 0.6 * hits)
    if len(text) > 1200:
        base += 0.7
    if len(text) > 3000:
        base += 0.5
    return round(min(base, 9.0), 1)


# --- Snapshot gates -----------------------------------------------------------

def snapshot_due(state: dict, now: datetime) -> bool:
    """The yearly gate: a snapshot regenerates only when the last
    one is at least SNAPSHOT_INTERVAL_DAYS old (or never ran)."""
    raw = (state.get("snapshot") or {}).get("generated_at")
    if not raw:
        return True
    try:
        generated = datetime.fromisoformat(raw)
    except ValueError:
        return True
    return (now - generated).days >= SNAPSHOT_INTERVAL_DAYS


def ideas_live_due(state: dict, now: datetime) -> bool:
    """Whether Ideas live has already been built today (Pacific).

    Retained as a ledger query only: run_side_feeds no longer gates
    on it (2026-12-02 — every lane's live file regenerates each
    run), but the daily rhythm is still what the state records."""
    from zoneinfo import ZoneInfo

    today = now.astimezone(ZoneInfo("America/Los_Angeles")).date().isoformat()
    return (state.get("ideas_live") or {}).get("date") != today


def baselines_due(state: dict, now: datetime) -> bool:
    raw = (state.get("baselines") or {}).get("generated_at")
    if not raw:
        return True
    try:
        generated = datetime.fromisoformat(raw)
    except ValueError:
        return True
    return (now - generated).days >= BASELINE_MAX_AGE_DAYS


# --- Ingest helpers -----------------------------------------------------------

def gnews_url(query: str, when: str | None = None) -> str:
    q = f"{query} when:{when}" if when else query
    return (
        f"{GNEWS_BASE}?q={urllib.parse.quote(q)}"
        "&hl=en-US&gl=US&ceid=US:en"
    )


def _domain_of(url: str) -> str:
    host = urllib.parse.urlparse(url).netloc.lower()
    return host[4:] if host.startswith("www.") else host


def _item_id(lane: str, url: str) -> str:
    return f"{lane}-" + hashlib.sha256(url.encode()).hexdigest()[:12]


def default_json_get(url: str) -> dict:
    req = urllib.request.Request(
        url, headers={"User-Agent": "essentialist-news-sidefeeds/1.0"}
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8", "replace"))


def _algolia(json_get, query: str, *, since: datetime | None = None,
             hits: int = 50, by_date: bool = False) -> list[dict]:
    endpoint = "search_by_date" if by_date else "search"
    params = {
        "query": query,
        "tags": "story",
        "hitsPerPage": str(hits),
    }
    if since is not None:
        params["numericFilters"] = f"created_at_i>{int(since.timestamp())}"
    url = f"{ALGOLIA_BASE}/{endpoint}?" + urllib.parse.urlencode(params)
    try:
        data = json_get(url)
    except Exception:
        return []
    return data.get("hits") or []


def hn_points_for_url(json_get, url: str) -> int:
    """The HN score of the story submitted with this exact URL."""
    best = 0
    target = url.rstrip("/")
    for hit in _algolia(json_get, url, hits=10):
        hit_url = (hit.get("url") or "").rstrip("/")
        if hit_url == target:
            best = max(best, int(hit.get("points") or 0))
    return best


def hn_points_index(json_get, domains: list[str], since: datetime) -> dict:
    """url -> HN points for every story from the given domains in
    the window, one Algolia call per domain. The live Ideas build
    looks points up in this index instead of querying per post:
    hundreds of posts, dozens of calls."""
    index: dict[str, int] = {}
    for domain in domains:
        for hit in _algolia(json_get, domain, since=since, hits=100):
            url = (hit.get("url") or "").rstrip("/")
            if url and _domain_of(url) == domain:
                index[url] = max(index.get(url, 0), int(hit.get("points") or 0))
    return index


def hn_domain_baseline(json_get, domain: str, since: datetime) -> float:
    """The source's norm: median HN points across its stories in
    the window. 0 when the source has no HN footprint at all."""
    points = []
    for hit in _algolia(json_get, domain, since=since, hits=50):
        if _domain_of(hit.get("url") or "") == domain:
            points.append(int(hit.get("points") or 0))
    if not points:
        return 0.0
    return float(statistics.median(points))


# --- Local --------------------------------------------------------------------

def _local_stories(clusters, region: Region, now: datetime) -> list[dict]:
    stories = []
    for cluster in clusters:
        rep = cluster.representative
        names = cluster.sources
        score = local_lane_score(
            cluster.outlet_count, rep.title, rep.summary, names, region
        )
        count = cluster.outlet_count
        why = (
            f"Covered by {count} outlet{'s' if count != 1 else ''} "
            f"around {region.name}"
            if count > 1
            else f"Reported by {names[0] if names else 'a local outlet'} "
                 f"in {region.name}"
        )
        stories.append({
            "id": _item_id("local", rep.url),
            "lane": "local",
            "region_id": region.id,
            "region_name": region.name,
            "headline": rep.title,
            "summary": rep.summary,
            "url": rep.url,
            "source": rep.source_name,
            "published_at": cluster.event_dt.isoformat(),
            "score": score,
            "outlet_count": count,
            "why": why,
            "sources": [
                {"source": i.source_name, "url": i.url, "title": i.title}
                for i in sorted(cluster.items, key=lambda x: x.source_tier)
            ],
        })
    stories.sort(key=lambda s: -s["score"])
    return stories


def _drop_self_published(items):
    """The local lane ranks reported coverage. Municipal .gov
    pages are a place talking about itself, not coverage of it,
    and Google News surfaces them heavily for small regions."""
    return [
        i for i in items
        if not _domain_of(i.url).endswith(".gov")
    ]


def build_local(region: Region, *, fetcher, now: datetime,
                when: str | None, limit: int) -> list[dict]:
    feed = Feed(
        id=f"gnews-local-{region.id}",
        name=f"Google News: {region.name}",
        url=gnews_url(region.query, when),
        domain="Local",
        tier=3,
        google_news=True,
    )
    items = _drop_self_published(fetch_feed(feed, fetcher))
    items, _ = dedup_items(items)
    window = 24 * 14 if when else 72
    clusters = cluster_items(items, window_hours=window, reference=now)
    return _local_stories(clusters, region, now)[:limit]


# The snapshot harvest angles: a single year window query returns
# Google's relevance ranked slice of the year, which leans recent.
# Asking the year several civic questions and clustering across
# all of them surfaces the stories that kept mattering locally,
# and a cluster's angle spread (how many of the questions it
# answered) is the year's own breadth signal.
_SNAPSHOT_ANGLES = ["", "city council", "school board", "election",
                    "development", "hospital"]


def build_local_snapshot(region: Region, *, fetcher, now: datetime,
                         limit: int = SNAPSHOT_SIZE) -> list[dict]:
    items = []
    for angle in _SNAPSHOT_ANGLES:
        query = f"{region.query} {angle}".strip()
        feed = Feed(
            id=f"gnews-snap-{region.id}-{abs(hash(angle)) % 9999}",
            name=f"Google News: {region.name}",
            url=gnews_url(query, "1y"),
            domain="Local",
            tier=3,
            google_news=True,
        )
        try:
            items.extend(fetch_feed(feed, fetcher))
        except Exception:
            continue
    items = _drop_self_published(items)
    items, _ = dedup_items(items)
    clusters = cluster_items(items, window_hours=24 * 14, reference=now)
    stories = _local_stories(clusters, region, now)
    angles_by_id: dict[str, int] = {}
    for cluster in clusters:
        angles = {i.source_feed for i in cluster.items}
        if cluster.items:
            angles_by_id[_item_id("local", cluster.representative.url)] = len(angles)
    for story in stories:
        story["angle_count"] = angles_by_id.get(story["id"], 1)
    # The year's ranking blends the two: breadth across the
    # year's questions, weighted, plus the lane score. Angle
    # spread alone would float thin stories a search happened to
    # repeat; coverage alone is just this week's ranking again.
    for story in stories:
        story["year_rank"] = round(story["angle_count"] * 2 + story["score"], 2)
    stories.sort(key=lambda s: -s["year_rank"])
    return stories[:limit]


# --- Ideas ----------------------------------------------------------------------

# The curated essay shelf. Every feed here was chosen as a place
# essays live, not news; the generator tolerates a dead feed and
# the run report names which feeds produced nothing.
BLOG_FEEDS: list[Feed] = [
    Feed("acx", "Astral Codex Ten", "https://www.astralcodexten.com/feed", "Ideas", 2),
    Feed("marginal-revolution", "Marginal Revolution", "https://marginalrevolution.com/feed", "Ideas", 2),
    Feed("not-boring", "Not Boring", "https://www.notboring.co/feed", "Ideas", 3),
    Feed("stratechery", "Stratechery", "https://stratechery.com/feed/", "Ideas", 2),
    Feed("kottke", "Kottke", "https://feeds.kottke.org/main", "Ideas", 2),
    Feed("daring-fireball", "Daring Fireball", "https://daringfireball.net/feeds/main", "Ideas", 3),
    Feed("farnam-street", "Farnam Street", "https://fs.blog/feed/", "Ideas", 3),
    Feed("james-clear", "James Clear", "https://jamesclear.com/feed", "Ideas", 3),
    Feed("mark-manson", "Mark Manson", "https://markmanson.net/feed", "Ideas", 3),
    Feed("wait-but-why", "Wait But Why", "https://waitbutwhy.com/feed", "Ideas", 3),
    Feed("marginalian", "The Marginalian", "https://www.themarginalian.org/feed", "Ideas", 2),
    Feed("ribbonfarm", "Ribbonfarm", "https://www.ribbonfarm.com/feed/", "Ideas", 3),
    Feed("lesswrong", "LessWrong", "https://www.lesswrong.com/feed.xml", "Ideas", 3),
    Feed("gwern", "Gwern", "https://gwern.substack.com/feed", "Ideas", 3),
    Feed("dan-luu", "Dan Luu", "https://danluu.com/atom.xml", "Ideas", 3),
    Feed("julia-evans", "Julia Evans", "https://jvns.ca/atom.xml", "Ideas", 3),
    Feed("simon-willison", "Simon Willison", "https://simonwillison.net/atom/everything/", "Ideas", 3),
    Feed("pluralistic", "Pluralistic", "https://pluralistic.net/feed/", "Ideas", 3),
    Feed("interfluidity", "Interfluidity", "https://www.interfluidity.com/feed", "Ideas", 3),
    Feed("noahpinion", "Noahpinion", "https://www.noahpinion.blog/feed", "Ideas", 2),
    Feed("slow-boring", "Slow Boring", "https://www.slowboring.com/feed", "Ideas", 2),
    Feed("chartbook", "Chartbook", "https://adamtooze.substack.com/feed", "Ideas", 2),
    Feed("experimental-history", "Experimental History", "https://www.experimental-history.com/feed", "Ideas", 3),
    Feed("dynomight", "Dynomight", "https://dynomight.net/feed.xml", "Ideas", 3),
    Feed("zvi", "Don't Worry About the Vase", "https://thezvi.substack.com/feed", "Ideas", 3),
    Feed("erik-hoel", "The Intrinsic Perspective", "https://erikhoel.substack.com/feed", "Ideas", 3),
    Feed("freddie-deboer", "Freddie deBoer", "https://freddiedeboer.substack.com/feed", "Ideas", 3),
    Feed("paul-krugman", "Paul Krugman", "https://paulkrugman.substack.com/feed", "Ideas", 2),
    Feed("scholars-stage", "The Scholar's Stage", "https://scholars-stage.org/feed/", "Ideas", 3),
    Feed("seth-godin", "Seth's Blog", "https://seths.blog/feed/", "Ideas", 3),
    Feed("ben-evans", "Benedict Evans", "https://www.ben-evans.com/benedictevans?format=rss", "Ideas", 3),
    Feed("quanta", "Quanta Magazine", "https://api.quantamagazine.org/feed/", "Ideas", 2),
    Feed("aeon", "Aeon", "https://aeon.co/feed.rss", "Ideas", 2),
    Feed("construction-physics", "Construction Physics", "https://constructionphysics.substack.com/feed", "Ideas", 3),
    Feed("works-in-progress", "Works in Progress", "https://worksinprogress.co/rss.xml", "Ideas", 3),
]

_BAR_PROMPT = (
    "You judge one essay for PERMANENCE only: how much will this "
    "piece still matter, and still be worth reading, in a year? "
    "Score 0 to 10 (10 = a reference people will cite for years; "
    "5 = solid but of its moment; 0 = pure ephemera). Judge the "
    "ideas, not the writing's polish and not the author's fame.\n"
    "Title: {title}\nExcerpt: {text}\n"
    'Return only this JSON object: {{"permanence": <number>}}'
)


def bar_permanence(provider, title: str, text: str) -> float | None:
    """One Gemini call: the final bar on a shortlisted essay."""
    if provider is None:
        return None
    try:
        out = provider._generate_json(
            _BAR_PROMPT.format(title=title, text=(text or "")[:1500])
        )
        value = float(out["permanence"])
    except Exception:
        return None
    return round(max(0.0, min(10.0, value)), 1)


def _ideas_story(rep, *, points, baseline, pickups, permanence, scored_by):
    ratio = (points / max(baseline, 5.0)) if points else 0.0
    if points and ratio >= 3:
        why = (
            f"Broke out at {ratio:.0f} times its blog's usual reach"
            + (f", with {points} points on Hacker News" if points else "")
        )
    elif pickups:
        why = f"Picked up by {pickups + 1} essay feeds this week"
    elif points:
        why = f"Discussed on Hacker News ({points} points)"
    else:
        why = "Stood out on the curated essay shelf this week"
    return {
        "id": _item_id("ideas", rep.url),
        "lane": "ideas",
        "headline": rep.title,
        "summary": rep.summary,
        "url": rep.url,
        "source": rep.source_name,
        "domain": _domain_of(rep.url),
        "published_at": rep.published_at,
        "score": ideas_lane_score(permanence, points, baseline, pickups),
        "permanence": permanence,
        "resonance": resonance_score(points, baseline, pickups),
        "hn_points": points,
        "reach_multiplier": round(ratio, 1) if points and ratio >= 1 else None,
        "scored_by": scored_by,
        "why": why,
        "sources": [{"source": rep.source_name, "url": rep.url,
                     "title": rep.title}],
    }


def build_ideas_live(*, fetcher, json_get, now: datetime, baselines: dict,
                     bar_provider=None, bar_budget: int = IDEAS_BAR_DAILY_CAP
                     ) -> tuple[list[dict], dict]:
    """One day of Ideas: recent essays, resonance ranked, bar applied."""
    items = []
    dead_feeds = []
    for feed in BLOG_FEEDS:
        try:
            got = fetch_feed(feed, fetcher)
        except Exception:
            dead_feeds.append(feed.id)
            continue
        if not got:
            dead_feeds.append(feed.id)
        items.extend(got)
    items, _ = dedup_items(items)
    cutoff = now - timedelta(days=14)
    items = [
        i for i in items
        if i.effective_dt(now) >= cutoff and i.effective_dt(now) <= now + timedelta(days=1)
    ]
    clusters = cluster_items(items, window_hours=24 * 10, reference=now)
    domains = sorted({_domain_of(f.url) for f in BLOG_FEEDS})
    points_index = hn_points_index(json_get, domains, cutoff)
    candidates = []
    for cluster in clusters:
        rep = cluster.representative
        domain = _domain_of(rep.url)
        points = points_index.get(rep.url.rstrip("/"), 0)
        baseline = float(baselines.get(domain, 0.0))
        pickups = max(0, cluster.source_count - 1)
        candidates.append({
            "rep": rep, "points": points, "baseline": baseline,
            "pickups": pickups,
            "resonance": resonance_score(points, baseline, pickups),
        })
    candidates.sort(key=lambda c: -c["resonance"])
    stories = []
    bar_calls = 0
    for cand in candidates[:IDEAS_SHORTLIST]:
        rep = cand["rep"]
        permanence = None
        scored_by = "deterministic"
        if bar_provider is not None and bar_calls < bar_budget:
            permanence = bar_permanence(bar_provider, rep.title, rep.summary)
            if permanence is not None:
                bar_calls += 1
                scored_by = "gemini"
        if permanence is None:
            permanence = estimate_permanence(rep.title, rep.summary)
        stories.append(_ideas_story(
            rep, points=cand["points"], baseline=cand["baseline"],
            pickups=cand["pickups"], permanence=permanence,
            scored_by=scored_by,
        ))
    stories.sort(key=lambda s: -s["score"])
    # One shelf, many voices: a prolific blog (a post a day, every
    # day) must not fill the lane. At most three per domain.
    capped: list[dict] = []
    per_domain: dict[str, int] = {}
    for story in stories:
        domain = story["domain"]
        if per_domain.get(domain, 0) >= 3:
            continue
        per_domain[domain] = per_domain.get(domain, 0) + 1
        capped.append(story)
        if len(capped) >= IDEAS_LIVE_SIZE:
            break
    return capped, {
        "dead_feeds": dead_feeds, "bar_calls": bar_calls,
        "candidates": len(candidates),
    }


def build_ideas_snapshot(*, json_get, now: datetime) -> list[dict]:
    """The year's top 10 essays: per curated domain, the past
    year's HN record, ranked by breakout relative to the domain's
    own median. Max two per domain, so no single big creator's
    shelf fills the year."""
    since = now - timedelta(days=365)
    candidates = []
    for feed in BLOG_FEEDS:
        domain = _domain_of(feed.url)
        # The blog's own host is the domain its posts live on for
        # the shelf blogs; substack customs resolve through their
        # feed host, which is the best free key available.
        hits = _algolia(json_get, domain, since=since, hits=50)
        own = [
            h for h in hits
            if _domain_of(h.get("url") or "") == domain
            and int(h.get("points") or 0) >= 20
        ]
        if not own:
            continue
        baseline = float(statistics.median(
            [int(h.get("points") or 0) for h in own]
        ))
        for hit in own:
            points = int(hit.get("points") or 0)
            candidates.append({
                "title": hit.get("title") or "",
                "url": hit.get("url") or "",
                "source": feed.name,
                "domain": domain,
                "points": points,
                "baseline": baseline,
                "published_at": hit.get("created_at"),
                "resonance": resonance_score(points, baseline, 0),
            })
    candidates.sort(key=lambda c: (-c["resonance"], -c["points"]))
    stories = []
    per_domain: dict[str, int] = {}
    seen_titles: list[set] = []
    for cand in candidates:
        if len(stories) >= SNAPSHOT_SIZE:
            break
        if per_domain.get(cand["domain"], 0) >= 2:
            continue
        words = keywords(cand["title"])
        if any(words and len(words & seen) / max(1, len(words | seen)) > 0.6
               for seen in seen_titles):
            continue  # the same essay, submitted twice
        seen_titles.append(words)
        per_domain[cand["domain"]] = per_domain.get(cand["domain"], 0) + 1
        permanence = estimate_permanence(cand["title"], "")
        ratio = cand["points"] / max(cand["baseline"], 5.0)
        stories.append({
            "id": _item_id("ideas", cand["url"]),
            "lane": "ideas",
            "headline": cand["title"],
            "summary": "",
            "url": cand["url"],
            "source": cand["source"],
            "domain": cand["domain"],
            "published_at": cand["published_at"],
            "score": ideas_lane_score(
                permanence, cand["points"], cand["baseline"], 0),
            "permanence": permanence,
            "resonance": cand["resonance"],
            "hn_points": cand["points"],
            "reach_multiplier": (
                round(ratio, 1) if cand["points"] and ratio >= 1 else None),
            "scored_by": "deterministic",
            "why": (
                f"The year's breakout on {cand['source']}: "
                f"{ratio:.0f} times its usual reach "
                f"({cand['points']} points on Hacker News)"
            ),
            "sources": [{"source": cand["source"], "url": cand["url"],
                         "title": cand["title"]}],
        })
    return stories


# --- The run --------------------------------------------------------------------

def _write(path: Path, doc: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=1), encoding="utf-8")


def load_state(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def run_side_feeds(*, data_dir: Path, state_path: Path, fetcher,
                   json_get, now: datetime, bar_provider=None,
                   force_snapshot: bool = False,
                   regions: list[Region] = ALL_REGIONS,
                   pace=lambda: None) -> dict:
    """Build every side feed file that is due. Returns the report."""
    from .regions import public_regions_doc

    data_dir = Path(data_dir)
    state = load_state(Path(state_path))
    report: dict = {"started_at": now.isoformat()}

    _write(data_dir / "regions.json", public_regions_doc())

    # Local live: every run, every region, one shared pool each.
    local_ok, local_failed = 0, []
    for region in regions:
        try:
            stories = build_local(region, fetcher=fetcher, now=now,
                                  when=None, limit=LOCAL_LIVE_SIZE)
            _write(data_dir / "local" / f"{region.id}.live.json", {
                "lane": "local", "region": region.to_public(),
                "generated_at": now.isoformat(), "items": stories,
            })
            local_ok += 1
        except Exception:
            local_failed.append(region.id)
        pace()
    report["local_live_regions"] = local_ok
    report["local_live_failed"] = local_failed

    # HN baselines for the Ideas lane: weekly, they move slowly.
    baselines = dict((state.get("baselines") or {}).get("by_domain") or {})
    if baselines_due(state, now):
        since = now - timedelta(days=180)
        fresh = {}
        for feed in BLOG_FEEDS:
            domain = _domain_of(feed.url)
            if domain in fresh:
                continue
            fresh[domain] = hn_domain_baseline(json_get, domain, since)
            pace()
        if fresh:
            baselines = fresh
            state["baselines"] = {
                "generated_at": now.isoformat(), "by_domain": fresh,
            }
        report["baselines_refreshed"] = len(fresh)

    # Ideas live: every run, like Local. It used to sit behind a
    # once-a-Pacific-day state gate (ideas_live_due); the Dec 2 run
    # landed at 22:07 Pacific on Dec 1, read the state date as
    # "today", and skipped, so the live file stayed at Dec 1 while
    # Local refreshed — and with the scheduler unreliable, no later
    # run repaired it (2026-12-02 audit). A lane's live file
    # regenerates each run; the state entry remains as a ledger of
    # the last build, not a gate.
    try:
        stories, info = build_ideas_live(
            fetcher=fetcher, json_get=json_get, now=now,
            baselines=baselines, bar_provider=bar_provider,
        )
        _write(data_dir / "ideas-live.json", {
            "lane": "ideas", "generated_at": now.isoformat(),
            "items": stories,
        })
        from zoneinfo import ZoneInfo

        state["ideas_live"] = {
            "date": now.astimezone(
                ZoneInfo("America/Los_Angeles")).date().isoformat(),
            "generated_at": now.isoformat(),
        }
        report["ideas_live"] = info
    except Exception as exc:  # the lane failing never fails the run
        report["ideas_live_error"] = str(exc)[:200]

    # Snapshots: the yearly gate, and the free reader's whole world.
    if force_snapshot or snapshot_due(state, now):
        snap_failed = []
        try:
            ideas = build_ideas_snapshot(json_get=json_get, now=now)
            if ideas:
                _write(data_dir / "ideas-snapshot.json", {
                    "lane": "ideas", "kind": "snapshot",
                    "generated_at": now.isoformat(),
                    "window": "the past year",
                    "items": ideas[:SNAPSHOT_SIZE],
                })
        except Exception as exc:
            snap_failed.append(f"ideas: {exc}"[:120])
        for region in regions:
            try:
                stories = build_local_snapshot(
                    region, fetcher=fetcher, now=now,
                )
                if stories:
                    _write(data_dir / "local" / f"{region.id}.snapshot.json", {
                        "lane": "local", "kind": "snapshot",
                        "region": region.to_public(),
                        "generated_at": now.isoformat(),
                        "window": "the past year",
                        "items": stories[:SNAPSHOT_SIZE],
                    })
            except Exception:
                snap_failed.append(region.id)
            pace()
        state["snapshot"] = {"generated_at": now.isoformat()}
        report["snapshot_regions_failed"] = snap_failed
        report["snapshot_built"] = True

    Path(state_path).parent.mkdir(parents=True, exist_ok=True)
    Path(state_path).write_text(json.dumps(state, indent=1), encoding="utf-8")
    report["finished_at"] = datetime.now(timezone.utc).isoformat()
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="pipeline.sidefeeds")
    parser.add_argument("--live", action="store_true",
                        help="build from the real free sources")
    parser.add_argument("--force-snapshot", action="store_true",
                        help="rebuild the yearly snapshots regardless of the gate")
    parser.add_argument("--data-dir", default=str(
        APP_DIR.parent / "web" / "data" / "side"))
    parser.add_argument("--state", default=str(STATE_FILE))
    args = parser.parse_args(argv)
    if not args.live:
        parser.error("choose --live (the side feeds have no demo mode)")

    bar_provider = None
    if os.environ.get("GEMINI_API_KEY"):
        from .llm import GeminiProvider

        bar_provider = GeminiProvider(os.environ["GEMINI_API_KEY"])

    def pace():
        time.sleep(0.25)

    report = run_side_feeds(
        data_dir=Path(args.data_dir),
        state_path=Path(args.state),
        fetcher=default_fetcher,
        json_get=default_json_get,
        now=datetime.now(timezone.utc),
        bar_provider=bar_provider,
        force_snapshot=args.force_snapshot,
        pace=pace,
    )
    print(json.dumps(report, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
