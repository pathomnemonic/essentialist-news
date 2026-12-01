"""One pipeline run, end to end.

fetch -> dedup -> pre-filter -> near-dup collapse + cluster -> deterministic
pre-score + triage -> extract top candidates -> LLM score (or extractive
fallback) -> guards -> arc match -> static JSON out.

Emits into the output folder:
  feed.json         the public feed (same for every reader): the run's
                    events plus every known story arc, lifecycle status,
                    synthesis fields, and headline score history included
  events/<id>.json  one file per event
  stats.json        the transparency counts for the How scoring works
                    page: per domain, the raw items read, the events
                    published, and how many cleared the default bar,
                    plus the active feed list for this run
  run-report.json   counts at every funnel stage + LLM calls used

Everything external is injectable (fetcher, html_fetcher, scoring service),
so the demo and the tests run fully offline with zero API keys.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from . import config
from .arcs import (
    CLOSED_STATUSES,
    Arc,
    EventText,
    apply_synthesis,
    arc_output,
    match_event,
    update_arc_status,
)
from .cluster import cluster_items, coverage_flags, rank_clusters
from .extract import fetch_and_extract
from .feeds import FEEDS, Feed
from .ingest import dedup_items, default_fetcher, fetch_feed, prefilter
from .llm import FakeProvider, GeminiProvider, GroqProvider, PendingQueue, ScoringService
from .score import (
    apply_guards,
    deterministic_pre_score,
    distribution_note,
    extractive_result,
    record_score,
    rescore_on_development,
)

APP_DIR = Path(__file__).resolve().parents[2]
FIXTURES_DIR = APP_DIR / "fixtures"


def _event_record(cluster, result, scored_by, feed_domain, arc_id, flags):
    rep = cluster.representative
    domains = result.get("domains") or ([feed_domain] if feed_domain else [])
    return {
        "id": cluster.id,
        "headline": result["headline"],
        "consensus_summary": result["consensus_summary"],
        "summary_long": result.get("summary_long") or result["consensus_summary"],
        "sources_differ": result.get("sources_differ"),
        "scale": result["scale"],
        "permanence": result["permanence"],
        "composite": result["composite"],
        "pre_score": result.get("pre_score"),
        "score_flags": result.get("score_flags", []),
        "summary_kind": result.get("summary_kind", "llm"),
        "scored_by": scored_by,
        "domains": domains,
        "source_count": cluster.source_count,
        "outlet_count": cluster.outlet_count,
        "lineage_count": cluster.lineage_count,
        "languages": cluster.languages,
        "single_source": flags["single_source"],
        "early_developing": flags["early_developing"],
        "sources": cluster.sources,
        "links": [
            {
                "source": i.source_name,
                "url": i.url,
                "title": i.title,
                # The curated feed tier (1 = the institution itself,
                # 2 = major outlet, 3 = specialist), emitted per link
                # so the frontend can label primary documents from
                # data rather than from the link's position.
                "tier": i.source_tier,
            }
            for i in sorted(cluster.items, key=lambda x: x.source_tier)
        ],
        "primary_link": rep.url,
        "story_arc_id": arc_id,
        "score_history": record_score(
            [], cluster.event_dt.isoformat(),
            result["scale"], result["permanence"], result["composite"],
        ),
        "event_date": cluster.event_dt.isoformat(),
    }


def _absorb_into_arc(arc: Arc, record: dict, result: dict, records_by_id: dict) -> None:
    """Fold one newly linked event into its arc.

    Timing first (the arc's last event moves to this event), then the arc
    synthesis from the same LLM call that scored the event, then the
    headline rescore: a new development is fresh evidence about the
    story, so the arc's headline event is re-judged and the change is
    appended to its score history.
    """
    event_at = datetime.fromisoformat(record["event_date"])
    if arc.last_event_at is None or event_at > arc.last_event_at:
        arc.last_event_at = event_at
    if arc.created_at is None or event_at < arc.created_at:
        arc.created_at = event_at
    if not arc.domains:
        arc.domains = list(record["domains"])
    apply_synthesis(
        arc,
        result.get("arc_synthesis"),
        event_at,
        resolution_summary=result["consensus_summary"],
    )
    if arc.headline_event_id is None:
        arc.headline_event_id = record["id"]
        arc.headline_scale = record["scale"]
        arc.headline_permanence = record["permanence"]
        arc.score_history = [dict(e) for e in record["score_history"]]
        return
    scale, permanence, comp = rescore_on_development(
        arc.headline_scale,
        arc.headline_permanence,
        record["scale"],
        record["permanence"],
    )
    arc.headline_scale, arc.headline_permanence = scale, permanence
    arc.score_history = record_score(
        arc.score_history, record["event_date"], scale, permanence, comp
    )
    headline = records_by_id.get(arc.headline_event_id)
    if headline is not None:
        headline["scale"] = scale
        headline["permanence"] = permanence
        headline["composite"] = comp
        headline["score_history"] = [dict(e) for e in arc.score_history]


def score_bands(events) -> list:
    """The run's scored events counted into one point score bands.

    The honest form of the distribution visual the owner asked for
    (2026-11-30): our unit is clustered events, not raw articles, so
    a fitted curve would overstate the data; the stats carry real
    counts per band and the Scoring page draws exactly those. Bands
    are [0,1), [1,2), ..., [9,10]: the last band closes the scale,
    so a composite of exactly 10.0 still lands inside it.
    """
    counts = [0] * 10
    for e in events:
        idx = int(e["composite"])
        if idx < 0:
            idx = 0
        elif idx > 9:
            idx = 9
        counts[idx] += 1
    return [
        {"min": float(i), "max": float(i + 1), "count": counts[i]}
        for i in range(10)
    ]


def build_stats(feeds, raw_items, events, now) -> dict:
    """The run's transparency counts, for the How scoring works page.

    Everything here comes from data the run already holds: the feeds it
    read, the raw items they carried, and the events it published. An
    event counts once in each domain it carries, which is how the feed
    itself files it, so the per domain published counts can add up to
    more than the number of events. The totals count each event once.
    Above the bar means a composite at or above the default noise floor
    in config, the bar a new reader starts with.
    """
    feed_domain = {f.id: f.domain for f in feeds}
    bar = config.DEFAULT_NOISE_FLOOR
    domains = []
    for domain in config.DOMAINS:
        published = [e for e in events if domain in e["domains"]]
        domains.append(
            {
                "domain": domain,
                "raw_items": sum(
                    1
                    for item in raw_items
                    if feed_domain.get(item.source_feed) == domain
                ),
                "events_published": len(published),
                "above_bar": sum(
                    1 for e in published if e["composite"] >= bar
                ),
            }
        )
    return {
        "product": config.PRODUCT_NAME,
        "generated_at": now.isoformat(),
        "default_bar": bar,
        "domains": domains,
        "totals": {
            "raw_items": len(raw_items),
            "events_published": len(events),
            "above_bar": sum(1 for e in events if e["composite"] >= bar),
        },
        "score_bands": score_bands(events),
        "feeds": [
            {
                "name": feed.name,
                "domain": feed.domain,
                "language": feed.language,
            }
            for feed in feeds
        ],
    }


def run_pipeline(
    *,
    feeds: list[Feed],
    fetcher,
    html_fetcher,
    service: ScoringService,
    out_dir: Path,
    arcs: list[Arc] | None = None,
    now: datetime | None = None,
) -> dict:
    now = now or datetime.now(timezone.utc)
    arcs = arcs or []
    feed_domain = {f.id: f.domain for f in feeds}
    report: dict = {"started_at": now.isoformat()}

    raw_items = []
    failed_feeds = 0
    for feed in feeds:
        try:
            raw_items.extend(fetch_feed(feed, fetcher))
        except Exception:
            failed_feeds += 1
    report["feeds"] = len(feeds)
    report["feeds_failed"] = failed_feeds
    report["raw_items"] = len(raw_items)

    items, dropped = dedup_items(raw_items)
    report["after_dedup"] = len(items)
    report["dropped_dedup"] = dropped

    items, dropped = prefilter(items)
    report["after_prefilter"] = len(items)
    report["dropped_prefilter"] = dropped

    clusters = cluster_items(items, reference=now)
    report["clusters"] = len(clusters)
    # Single source is counted by lineage, not masthead: a cluster carried
    # by several outlets running the same wire copy is single source too.
    report["single_source_clusters"] = sum(1 for c in clusters if c.lineage_count < 2)

    prescores = {c.id: deterministic_pre_score(c) for c in clusters}
    ranked = rank_clusters(clusters, prescores)
    candidates = [
        c
        for c in ranked
        if c.source_count >= config.MIN_SOURCES_TO_SCORE
        or prescores[c.id] >= config.MIN_PRESCORE_TO_SCORE
    ][: config.EXTRACTION_LIMIT]
    report["candidates"] = len(candidates)

    open_arc_payload = [
        {"id": a.id, "title": a.title}
        for a in arcs
        if a.status not in CLOSED_STATUSES
    ]
    arcs_by_id = {a.id: a for a in arcs}
    events = []
    records_by_id: dict[str, dict] = {}
    n_llm = n_extractive = n_pending = 0
    for cluster in candidates:
        rep = cluster.representative
        extracted = fetch_and_extract(rep.url, html_fetcher)
        payload = {
            "cluster": cluster,
            "extracted_text": extracted,
            "open_arcs": open_arc_payload,
            "feed_domain": feed_domain.get(rep.source_feed),
        }
        scored = service.score(payload)
        if scored is None:
            n_pending += 1
            continue
        result, provider_name = scored
        if provider_name == "extractive":
            n_extractive += 1
        else:
            n_llm += 1
        # The scoring guards bound corroboration by independent reports
        # (lineages), not mastheads: wire copies add no verification.
        result, _flags = apply_guards(result, cluster.lineage_count, prescores[cluster.id])
        arc = match_event(
            EventText(result["headline"], result["consensus_summary"]),
            cluster.event_dt,
            arcs,
            llm_arc_id=result.get("arc_match", {}).get("arc_id"),
            llm_confidence=float(result.get("arc_match", {}).get("confidence", 0.0)),
        )
        record = _event_record(
            cluster, result, provider_name,
            feed_domain.get(rep.source_feed), arc["arc_id"],
            coverage_flags(cluster, result["composite"], now),
        )
        events.append(record)
        records_by_id[record["id"]] = record
        if arc["arc_id"]:
            _absorb_into_arc(
                arcs_by_id[arc["arc_id"]], record, result, records_by_id
            )

    # Lifecycle statuses are recomputed for every known arc, including
    # arcs that gained nothing this run: silence moves them too.
    for arc in arcs:
        update_arc_status(arc, now)

    report["scored_llm"] = n_llm
    report["scored_extractive"] = n_extractive
    report["queued_pending"] = n_pending
    report["llm_calls"] = service.calls_used
    report["events_published"] = len(events)
    report["story_arcs"] = len(arcs)
    # The distribution flag ARCHITECTURE §3 rule 2 promises: a run whose
    # scores run wildly hotter than the rubric base rate is named in the
    # report for human review instead of passing silently.
    note = distribution_note([e["composite"] for e in events])
    report["score_distribution_note"] = note

    events.sort(key=lambda e: (-e["composite"], e["event_date"]))
    out_dir = Path(out_dir)
    (out_dir / "events").mkdir(parents=True, exist_ok=True)
    feed_doc = {
        "product": config.PRODUCT_NAME,
        "generated_at": now.isoformat(),
        "events": events,
        "story_arcs": [arc_output(a) for a in arcs],
    }
    (out_dir / "feed.json").write_text(json.dumps(feed_doc, indent=1), encoding="utf-8")
    for event in events:
        (out_dir / "events" / f"{event['id']}.json").write_text(
            json.dumps(event, indent=1), encoding="utf-8"
        )
    stats = build_stats(feeds, raw_items, events, now)
    (out_dir / "stats.json").write_text(
        json.dumps(stats, indent=1), encoding="utf-8"
    )
    (out_dir / "run-report.json").write_text(
        json.dumps(report, indent=1), encoding="utf-8"
    )
    return report


class _ExtractiveFallbackService:
    """Wraps a ScoringService: on None (all providers down / budget gone but
    the cluster was attempted), produce the labeled extractive fallback
    instead of dropping the event. Budget-exhausted clusters still queue."""

    def __init__(self, inner: ScoringService):
        self.inner = inner
        self.calls_used = 0

    def score(self, payload):
        before = self.inner.calls_used
        scored = self.inner.score(payload)
        self.calls_used = self.inner.calls_used
        if scored is not None:
            return scored
        if self.inner.calls_used == before:
            return None  # budget exhausted before any attempt: stays queued
        return extractive_result(payload["cluster"], payload.get("extracted_text")), "extractive"


def _demo_setup():
    manifest = json.loads((FIXTURES_DIR / "demo.json").read_text(encoding="utf-8"))
    feeds = [Feed(**f) for f in manifest["feeds"]]
    xml_by_url = {
        f.url: (FIXTURES_DIR / name).read_text(encoding="utf-8")
        for f, name in zip(feeds, manifest["feed_files"])
    }
    html_by_url = {
        url: (FIXTURES_DIR / name).read_text(encoding="utf-8")
        for url, name in manifest["articles"].items()
    }
    return feeds, xml_by_url, html_by_url


def run_demo(out_dir: Path) -> dict:
    feeds, xml_by_url, html_by_url = _demo_setup()
    queue = PendingQueue(Path(out_dir) / "pending")
    service = ScoringService(
        [FakeProvider()], budget=config.LLM_CALLS_PER_RUN_BUDGET,
        queue=queue, sleeper=lambda _s: None, min_interval=0,
    )
    return run_pipeline(
        feeds=feeds,
        fetcher=lambda url: xml_by_url[url],
        html_fetcher=lambda url: html_by_url[url],
        service=_ExtractiveFallbackService(service),
        out_dir=Path(out_dir),
        now=datetime(2026, 11, 30, 12, 0, tzinfo=timezone.utc),
    )


def run_live(out_dir: Path) -> dict:
    providers = []
    if os.environ.get("GEMINI_API_KEY"):
        providers.append(GeminiProvider(os.environ["GEMINI_API_KEY"]))
    if os.environ.get("GROQ_API_KEY"):
        providers.append(GroqProvider(os.environ["GROQ_API_KEY"]))
    if not providers:
        raise SystemExit(
            "no LLM provider keys found: set GEMINI_API_KEY and/or GROQ_API_KEY"
        )
    queue = PendingQueue(Path(out_dir) / "pending")
    service = ScoringService(providers, queue=queue)
    return run_pipeline(
        feeds=FEEDS,
        fetcher=default_fetcher,
        html_fetcher=default_fetcher,
        service=_ExtractiveFallbackService(service),
        out_dir=Path(out_dir),
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="pipeline.run")
    parser.add_argument("--demo", action="store_true", help="run against bundled fixtures")
    parser.add_argument("--live", action="store_true", help="run against the real feed list")
    parser.add_argument("--out", default=str(APP_DIR / "output" / "demo"))
    args = parser.parse_args(argv)
    if args.demo:
        report = run_demo(Path(args.out))
    elif args.live:
        report = run_live(Path(args.out))
    else:
        parser.error("choose --demo or --live")
    print(json.dumps(report, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
