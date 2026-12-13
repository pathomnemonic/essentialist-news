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
import urllib.request
import os
import sys
from datetime import datetime, timedelta, timezone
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
from .tags import regions_for, subtopics_for
from .extract import fetch_and_extract
from .feeds import FEEDS, Feed
from .ingest import dedup_items, default_fetcher, fetch_feed, prefilter
from .dedupe import merge_same_story
from .llm import FakeProvider, GeminiProvider, GroqProvider, PendingQueue, ScoringService
from . import rerank as plateau
from .score import (
    apply_guards,
    blend_rescore,
    deterministic_pre_score,
    distribution_note,
    extractive_result,
    record_score,
    rescore_on_development,
    translation_source_language,
)

APP_DIR = Path(__file__).resolve().parents[2]
FIXTURES_DIR = APP_DIR / "fixtures"


def _event_record(cluster, result, scored_by, feed_domain, arc_id, flags,
                  history=None):
    rep = cluster.representative
    domains = result.get("domains") or ([feed_domain] if feed_domain else [])
    return {
        "id": cluster.id,
        "headline": result["headline"],
        "consensus_summary": result["consensus_summary"],
        "summary_long": result.get("summary_long") or result["consensus_summary"],
        # The plain language version (Dec 2, 2026), from the
        # same scoring pass; null when a result predates it, and
        # the web falls back to the consensus summary then.
        "simple_summary": result.get("simple_summary") or None,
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
        # News-only corroboration (2026-12-02): how many outlets
        # REPORTED the event, and which outlets contributed opinion
        # or analysis instead. Analysis pieces are listed on the
        # event and marked per link below; they never raise these
        # counts, so a think piece cannot corroborate a news event.
        "news_source_count": cluster.news_source_count,
        "news_lineage_count": cluster.news_lineage_count,
        "analysis_sources": cluster.analysis_sources,
        # The individual stories read that clustered into this
        # event: the raw articles behind the one card. The feed's
        # status line counts these per window ("N out of X stories
        # cleared your bar"), so the denominator is the real volume
        # the filter worked on, never the event count (iteration 13).
        "item_count": len(cluster.items),
        "languages": cluster.languages,
        # The language this event was translated from (owner ruling,
        # 2026-12-01), or None for an ordinary English event. It is
        # only ever set on a model scored event: a cluster with no
        # English reporting is held rather than extractive-published
        # (see the scoring loop below), so a non-null value always
        # means the summaries are the model's English rendering of
        # foreign-language reporting, and the card can say so.
        "translated_from": translation_source_language(cluster),
        # Region and subtopic tags (app/src/pipeline/tags.py,
        # deterministic rules): the Pro subfilters filter on these.
        "regions": regions_for(
            result["headline"],
            result["consensus_summary"],
            [i.source_feed for i in cluster.items],
        ),
        "subtopics": subtopics_for(
            domains, result["headline"], result["consensus_summary"]
        ),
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
                # "news" or "analysis" (2026-12-02): the Sources
                # sheet can label opinion and analysis pieces instead
                # of presenting them as reports of the event.
                "kind": i.kind,
            }
            for i in sorted(cluster.items, key=lambda x: x.source_tier)
        ],
        "primary_link": rep.url,
        "story_arc_id": arc_id,
        "score_history": history if history is not None else record_score(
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


def build_widely_discussed(events, now, bar=None) -> list:
    """The edition's widely discussed stories, in feed data shape.

    The owner's two pool definitions (2026-12-02 refinement): a
    widely discussed story is the lopsided one everyone carried:
    Scale above the bar, Permanence below the bar, and the
    composite (their average) still below the bar, so it is not
    already in the feed, inside a hard 48 hour window ending at
    ``now`` (a small future skew is tolerated, the same hour the
    rest of the pipeline allows for clock drift). How widely the
    story was carried is no gate (the owner removed the coverage
    criterion on 2026-12-02); the count rides along as
    information for the card. The result is deliberately small: an id the web side
    resolves against the edition's own event records, the
    coverage count, and the moment the story leaves this list.
    No composite rides along: this list is not scored reading,
    and nothing in it may read as a score. Ordered by coverage,
    widest first, then freshest.

    The bar here is the default bar, the only bar an edition can
    know. The web side rechecks the same definition against the
    reader's own current bar when it builds the end of feed
    option, so the words on the button and the stories behind it
    agree for that reader.
    """
    if bar is None:
        bar = config.DEFAULT_NOISE_FLOOR
    window = timedelta(hours=config.WIDELY_DISCUSSED_WINDOW_HOURS)
    skew = timedelta(hours=1)
    picked = []
    for event in events:
        try:
            scale = float(event["scale"])
            permanence = float(event["permanence"])
            composite = float(event["composite"])
            outlets = int(event["outlet_count"])
            event_at = datetime.fromisoformat(event["event_date"])
        except (KeyError, TypeError, ValueError):
            continue
        if event_at.tzinfo is None:
            event_at = event_at.replace(tzinfo=timezone.utc)
        if not (scale > bar and permanence < bar and composite < bar):
            continue
        if event_at > now + skew or now - event_at >= window:
            continue
        picked.append(
            (
                outlets,
                event_at,
                {
                    "id": event["id"],
                    "coverage_count": outlets,
                    "expires_at": (event_at + window).isoformat(),
                },
            )
        )
    picked.sort(key=lambda row: (-row[0], -row[1].timestamp()))
    return [row[2] for row in picked]


def build_underrated(events, bar=None) -> list:
    """The edition's underrated stories, in feed data shape.

    The mirror pool (owner refinement, 2026-12-02): Permanence
    above the bar, Scale below the bar, and the composite still
    below the bar, so the story is not already in the feed. No
    48 hour expiry applies here: the pool rides the edition's
    normal story window, which the web side applies through the
    reader's current view. The result is ids only, smallest
    shape; the web side rechecks the same definition against
    the reader's own current bar, the way it does for widely
    discussed. Ordered by permanence, highest first, then
    freshest, matching how the pipeline orders its own lists.
    """
    if bar is None:
        bar = config.DEFAULT_NOISE_FLOOR
    picked = []
    for event in events:
        try:
            scale = float(event["scale"])
            permanence = float(event["permanence"])
            composite = float(event["composite"])
            event_at = datetime.fromisoformat(event["event_date"])
        except (KeyError, TypeError, ValueError):
            continue
        if event_at.tzinfo is None:
            event_at = event_at.replace(tzinfo=timezone.utc)
        if not (permanence > bar and scale < bar and composite < bar):
            continue
        picked.append((permanence, event_at, {"id": event["id"]}))
    picked.sort(key=lambda row: (-row[0], -row[1].timestamp()))
    return [row[2] for row in picked]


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


def build_stats(feeds, raw_items, events, now, funnel=None) -> dict:
    """The run's transparency counts, for the How scoring works page.

    Everything here comes from data the run already holds: the feeds it
    read, the raw items they carried, and the events it published. An
    event counts once in each domain it carries, which is how the feed
    itself files it, so the per domain published counts can add up to
    more than the number of events. The totals count each event once.
    Above the bar means a composite at or above the default noise floor
    in config, the bar a new reader starts with. The funnel, when the
    run supplies it, carries the run's stage counts (read, deduped,
    grouped, candidates, scored, published) so the Scoring page can
    walk the reduction with the run's own numbers; it is omitted
    entirely when a caller has no run report to draw from.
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
    stats_doc = {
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
    if funnel is not None:
        stats_doc["funnel"] = funnel
    return stats_doc


def select_candidates(eligible, feed_domain, limit, floor):
    """Pick the run's scoring slots: per domain floors, then global rank.

    eligible is in ranked order. Each domain first claims up to `floor`
    of its own best candidates (owner's subject depth requirement,
    2026-11-30: no domain starves because another had a louder day),
    then the remaining slots fill in ranked order. The result keeps
    ranked order, so selection stays deterministic.
    """
    if floor <= 0 or limit <= 0:
        return eligible[:limit]
    chosen: set[str] = set()
    per_domain: dict[str, int] = {}
    for cluster in eligible:
        if len(chosen) >= limit:
            break
        domain = feed_domain.get(cluster.representative.source_feed)
        if domain is None or per_domain.get(domain, 0) >= floor:
            continue
        chosen.add(cluster.id)
        per_domain[domain] = per_domain.get(domain, 0) + 1
    for cluster in eligible:
        if len(chosen) >= limit:
            break
        chosen.add(cluster.id)
    return [c for c in eligible if c.id in chosen]


def coverage_alert_message(report: dict) -> str | None:
    """The coverage alert (fleet brief, 2026-12-04): when more than a
    quarter of a run's scored events carry the extractive fallback's
    deterministic guess instead of a model's judgment, the run can be
    green while most of its scoring is made up. Returns the alert text
    when the share is breached, else None. Pure: no I/O, no scoring
    change."""
    llm = report.get("scored_llm", 0)
    extractive = report.get("scored_extractive", 0)
    total = llm + extractive
    if total <= 0:
        return None
    share = extractive / total
    if share <= config.COVERAGE_ALERT_THRESHOLD:
        return None
    return (
        f"Coverage alert: {extractive} of {total} scored events "
        f"({share:.0%}) used the extractive fallback, over the "
        f"{config.COVERAGE_ALERT_THRESHOLD:.0%} threshold. Most of this "
        "run's scores are deterministic guesses, not model judgments."
    )


def _post_alert_webhook(hook: str, title: str, message: str) -> None:
    """One POST down the scheduler legs' alert route. ntfy hosts get a
    plain-text body with a Title header (an ntfy server renders a JSON
    body as raw text); other hosts get the JSON {text, content} body
    the existing senders use."""
    if "ntfy" in hook:
        req = urllib.request.Request(
            hook,
            data=message.encode("utf-8"),
            headers={"Title": title, "Content-Type": "text/plain; charset=utf-8"},
            method="POST",
        )
    else:
        req = urllib.request.Request(
            hook,
            data=json.dumps({"text": message, "content": message}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
    with urllib.request.urlopen(req, timeout=10):
        pass


def _emit_coverage_alert(message: str) -> None:
    """Send a coverage alert down every route a run has: the workflow
    annotation and step summary (the account steps' existing route),
    plus ALERT_WEBHOOK when configured. Never raises: an alert must
    not fail the run it describes."""
    print(f"::warning title=Extractive coverage::{message}")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        try:
            with open(summary, "a", encoding="utf-8") as fh:
                fh.write(f"### Coverage alert\n{message}\n")
        except OSError:
            pass
    hook = os.environ.get("ALERT_WEBHOOK", "").strip()
    if hook:
        try:
            _post_alert_webhook(hook, "Essentialist coverage alert", message)
        except Exception:
            pass  # best effort only, like every other alert in the fleet


def run_pipeline(
    *,
    feeds: list[Feed],
    fetcher,
    html_fetcher,
    service: ScoringService,
    overflow_service=None,
    out_dir: Path,
    arcs: list[Arc] | None = None,
    now: datetime | None = None,
    extra_items: list | None = None,
    extra_feed_domains: dict | None = None,
    extra_report: dict | None = None,
    known_judged: dict | None = None,
    prior_events: dict | None = None,
    rerank=None,
) -> dict:
    now = now or datetime.now(timezone.utc)
    arcs = arcs or []
    feed_domain = {f.id: f.domain for f in feeds}
    if extra_feed_domains:
        feed_domain.update(extra_feed_domains)
    report: dict = {"started_at": now.isoformat()}
    if extra_report:
        report.update(extra_report)

    raw_items = []
    failed_feeds = 0
    for feed in feeds:
        try:
            raw_items.extend(fetch_feed(feed, fetcher))
        except Exception:
            failed_feeds += 1
    # Extra intake that does not ride the feed list (the GDELT
    # firehose in live runs) joins here, before dedup, so it meets the
    # RSS items at dedup and clustering like any other source.
    if extra_items:
        raw_items.extend(extra_items)
    report["extra_items"] = len(extra_items or [])
    report["feeds"] = len(feeds)
    report["feeds_failed"] = failed_feeds
    report["raw_items"] = len(raw_items)

    items, dropped = dedup_items(raw_items)
    report["after_dedup"] = len(items)
    report["dropped_dedup"] = dropped

    items, dropped = prefilter(items)
    report["after_prefilter"] = len(items)
    report["dropped_prefilter"] = dropped
    # Net new intake from the watched extra sources (GDELT pseudo
    # feeds, Google News feeds): how many of their items survived
    # dedup and the pre filter, i.e. were not already carried by
    # another source. This is the expansion's honest yield number.
    watched = {fid for fid in feed_domain if fid.startswith("gdelt-")}
    watched |= {f.id for f in feeds if f.google_news}
    if watched:
        report["intake_by_source"] = {
            fid: sum(1 for i in items if i.source_feed == fid)
            for fid in sorted(watched)
        }

    clusters = cluster_items(items, reference=now)
    report["clusters"] = len(clusters)
    # Single source is counted by news lineage, not masthead: a cluster
    # carried by several outlets running the same wire copy is single
    # source too, and analysis pieces never add a lineage.
    report["single_source_clusters"] = sum(
        1 for c in clusters if c.news_lineage_count < 2
    )

    prescores = {c.id: deterministic_pre_score(c) for c in clusters}
    ranked = rank_clusters(clusters, prescores)
    eligible = [
        c
        for c in ranked
        if c.news_source_count >= config.MIN_SOURCES_TO_SCORE
        or prescores[c.id] >= config.MIN_PRESCORE_TO_SCORE
    ]
    # The gate's honest width (owner ruling, 2026-11-30): how many
    # events passed the candidate test is recorded separately from
    # how many the per run limit actually took, so the Scoring
    # page can show both numbers and the gap between them.
    report["candidates_eligible"] = len(eligible)
    # Stories a model already judged in the last day (same primary
    # link) are carried over as they were instead of being judged a
    # second time: it frees the call budget for stories nobody has
    # judged yet, and a rate limited run can no longer replace a real
    # judgment with a guess.
    reused: list[dict] = []
    if known_judged:
        fresh = []
        for c in eligible:
            old_event = known_judged.get(c.representative.url)
            if old_event is not None:
                reused.append(old_event)
            else:
                fresh.append(c)
        eligible = fresh
    report["reused_judged"] = len(reused)
    candidates = select_candidates(
        eligible,
        feed_domain,
        config.EXTRACTION_LIMIT,
        config.DOMAIN_SCORING_FLOOR,
    )
    report["candidates"] = len(candidates)
    report["candidates_by_domain"] = {
        domain: sum(
            1
            for c in candidates
            if feed_domain.get(c.representative.source_feed) == domain
        )
        for domain in config.DOMAINS
    }

    open_arc_payload = [
        {"id": a.id, "title": a.title}
        for a in arcs
        if a.status not in CLOSED_STATUSES
    ]
    arcs_by_id = {a.id: a for a in arcs}
    events = []
    records_by_id: dict[str, dict] = {}
    n_llm = n_extractive = n_pending = n_held_language = n_damped = 0
    payloads = []
    for cluster in candidates:
        rep = cluster.representative
        extracted = fetch_and_extract(rep.url, html_fetcher)
        payloads.append(
            {
                "cluster": cluster,
                "extracted_text": extracted,
                "open_arcs": open_arc_payload,
                "feed_domain": feed_domain.get(rep.source_feed),
            }
        )
    # Scoring is one event per call (batching failed its fidelity
    # A/B at sizes 10, 5, and 3; see config.EXTRACTION_LIMIT). Volume
    # comes from the two phases: the first PHASE_A_EVENTS payloads go
    # to the primary service, the rest to the overflow service when
    # the caller supplies one (a second model bucket plus Groq's
    # separate quota, built in run_live). Without an overflow service
    # every payload takes the primary path, exactly as before.
    if config.BATCH_SCORING and hasattr(service, "score_batch"):
        scored_list = service.score_batch(payloads)
    elif overflow_service is not None:
        head = payloads[: config.PHASE_A_EVENTS]
        tail = payloads[config.PHASE_A_EVENTS:]
        scored_list = [service.score(p) for p in head] + [
            overflow_service.score(p) for p in tail
        ]
    else:
        scored_list = [service.score(p) for p in payloads]
    for cluster, scored in zip(candidates, scored_list):
        if scored is None:
            n_pending += 1
            continue
        result, provider_name = scored
        if provider_name == "extractive" and translation_source_language(cluster):
            # A story whose reporting carries no English must never
            # publish the extractive fallback (owner ruling,
            # 2026-12-01): the fallback is the primary source's own
            # foreign-language words, and showing them as an English
            # summary is the defect this guards. The event is held
            # instead; the fallback service normally returns None for
            # it first (leaving it in the pending queue), and this is
            # the assembly level backstop for any service that does
            # hand one back.
            n_pending += 1
            n_held_language += 1
            continue
        if provider_name == "extractive":
            n_extractive += 1
        else:
            n_llm += 1
        # Damped re-scoring: blend with the stored score of the same
        # story when the switch is on (see config.RESCORE_*). Model
        # judgments only; the guards below still bound the blend.
        prior_history = None
        if (
            prior_events
            and config.RESCORE_DAMPING_ENABLED
            and provider_name != "extractive"
        ):
            result, prior_history = _damp_with_prior(
                result, cluster, prior_events, now
            )
            if prior_history is not None:
                n_damped += 1
        # The scoring guards bound corroboration by independent news
        # reports (lineages), not mastheads: wire copies add no
        # verification, and neither do analysis pieces.
        result, _flags = apply_guards(
            result, cluster.news_lineage_count, prescores[cluster.id]
        )
        if prior_history is not None and "rescore_blended" not in result["score_flags"]:
            # apply_guards rebuilds the flag list; keep the blend's mark.
            result["score_flags"] = list(result["score_flags"]) + ["rescore_blended"]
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
            history=_extend_history(prior_history, now, result),
        )
        events.append(record)
        records_by_id[record["id"]] = record
        if arc["arc_id"]:
            _absorb_into_arc(
                arcs_by_id[arc["arc_id"]], record, result, records_by_id
            )

    seen_ids = {e["id"] for e in events}
    for old_event in reused:
        if old_event["id"] not in seen_ids:
            events.append(old_event)
            seen_ids.add(old_event["id"])

    # Lifecycle statuses are recomputed for every known arc, including
    # arcs that gained nothing this run: silence moves them too.
    for arc in arcs:
        update_arc_status(arc, now)

    report["scored_llm"] = n_llm
    report["rescore_damped"] = n_damped
    report["scored_extractive"] = n_extractive
    coverage = coverage_alert_message(report)
    if coverage is not None:
        report["coverage_alert"] = coverage
        _emit_coverage_alert(coverage)
    report["queued_pending"] = n_pending
    # Held under the language ruling: the loop's own backstop count
    # plus whatever the fallback services held before the loop could
    # see it (their None is indistinguishable from a budget hold).
    report["held_no_english"] = (
        n_held_language
        + getattr(service, "held_language", 0)
        + (
            getattr(overflow_service, "held_language", 0)
            if overflow_service is not None
            else 0
        )
    )
    report["llm_calls"] = service.calls_used
    if overflow_service is not None:
        report["llm_calls_overflow"] = overflow_service.calls_used
    report["events_published"] = len(events)
    # The plateau pass (rerank.py): once a day, on the last run, under its
    # own call cap. It is given the final merged events and returns them
    # with the crowded middle band spread out; its report rides along.
    if rerank is not None:
        # A fault in the pass must never cost the day's last publish: the
        # events keep the scores they already have and the report says why.
        try:
            events, report["plateau_pass"] = rerank(events)
        except Exception as exc:  # noqa: BLE001
            report["plateau_pass"] = {"error": f"{type(exc).__name__}: {exc}"[:200], "calls": 0}
    report["story_arcs"] = len(arcs)
    # The distribution flag ARCHITECTURE §3 rule 2 promises: a run whose
    # scores run wildly hotter than the rubric base rate is named in the
    # report for human review instead of passing silently.
    note = distribution_note([e["composite"] for e in events])
    report["score_distribution_note"] = note

    before_merge = len(events)
    events = merge_same_story(events)
    report["merged_duplicates"] = before_merge - len(events)
    report["events_published"] = len(events)
    # Ties on composite break by how many outlets carried the story (the
    # score plateau puts many stories at exactly 5.0), then by date.
    events.sort(key=lambda e: (-e["composite"], -int(e.get("outlet_count") or 0), e["event_date"]))
    # Widely discussed is selected only now, on final composites:
    # arc absorption above can move a headline event's score, and
    # a story the absorption lifted over the bar must not appear.
    widely_discussed = build_widely_discussed(events, now)
    report["widely_discussed"] = len(widely_discussed)
    underrated = build_underrated(events)
    report["underrated"] = len(underrated)
    out_dir = Path(out_dir)
    (out_dir / "events").mkdir(parents=True, exist_ok=True)
    feed_doc = {
        "product": config.PRODUCT_NAME,
        "generated_at": now.isoformat(),
        "events": events,
        "widely_discussed": widely_discussed,
        "underrated": underrated,
        "story_arcs": [arc_output(a) for a in arcs],
    }
    (out_dir / "feed.json").write_text(json.dumps(feed_doc, indent=1), encoding="utf-8")
    for event in events:
        (out_dir / "events" / f"{event['id']}.json").write_text(
            json.dumps(event, indent=1), encoding="utf-8"
        )
    funnel = {
        "feeds_read": report["feeds"],
        "items_read": report["raw_items"],
        "items_after_dedup": report["after_dedup"],
        "events_grouped": report["clusters"],
        "candidates_eligible": report["candidates_eligible"],
        "candidates_taken": report["candidates"],
        "events_scored": report["scored_llm"] + report["scored_extractive"],
        "events_published": report["events_published"],
    }
    stats = build_stats(feeds, raw_items, events, now, funnel=funnel)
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
    instead of dropping the event. Budget-exhausted clusters still queue.

    One exception (owner ruling, 2026-12-01): a cluster whose reporting
    carries no English never gets the extractive fallback, because the
    fallback is the source's own foreign-language words and the feed
    must not show them as an English summary. It returns None instead,
    which leaves the event held: the inner service has already queued
    the payload, so a later run with model capacity can still score it
    and publish it marked as translated."""

    def __init__(self, inner: ScoringService):
        self.inner = inner
        self.calls_used = 0
        # Events this wrapper held under the language ruling, counted
        # here because returning None is indistinguishable from a
        # budget hold by the time the run loop sees it; run_pipeline
        # adds this to its report.
        self.held_language = 0

    def score(self, payload):
        before = self.inner.calls_used
        scored = self.inner.score(payload)
        self.calls_used = self.inner.calls_used
        if scored is not None:
            return scored
        if self.inner.calls_used == before:
            return None  # budget exhausted before any attempt: stays queued
        if translation_source_language(payload["cluster"]):
            self.held_language += 1
            return None  # no English source: held, never extractive
        return extractive_result(payload["cluster"], payload.get("extracted_text")), "extractive"

    def score_batch(self, payloads):
        """The batch form of the same rule: an event that was attempted
        and failed gets the extractive fallback; an event the budget
        never reached stays queued (None)."""
        if not hasattr(self.inner, "score_batch"):
            return [self.score(p) for p in payloads]
        results = self.inner.score_batch(payloads)
        self.calls_used = self.inner.calls_used
        attempted = self.inner.last_batch_attempted
        out = []
        for idx, (payload, scored) in enumerate(zip(payloads, results)):
            if scored is not None:
                out.append(scored)
            elif idx in attempted and not translation_source_language(
                payload["cluster"]
            ):
                out.append(
                    (
                        extractive_result(
                            payload["cluster"], payload.get("extracted_text")
                        ),
                        "extractive",
                    )
                )
            else:
                # Never attempted (stays queued), or attempted with no
                # English source to fall back on (held, per the
                # language ruling): either way, no extractive card.
                if idx in attempted and translation_source_language(
                    payload["cluster"]
                ):
                    self.held_language += 1
                out.append(None)
        return out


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


BUDGET_STATE_FILE = APP_DIR / "llm-budget.json"
RUNS_PER_DAY = 4  # the workflow cron fires every 6 hours


def _daily_allowance(now: datetime) -> tuple[int, dict]:
    """This run's request allowance under the daily cap.

    The free tier day resets at midnight Pacific, so the ledger is
    keyed by the Pacific date. The allowance divides what is left of
    the day's budget by the runs still to come (this one included),
    so an early run can never starve the later ones and a manual
    extra run shrinks the rest of the day instead of breaking the
    cap. The ledger lives in app/llm-budget.json, committed by the
    workflow's commit step alongside the site data; a missing or
    unreadable ledger starts the day fresh rather than failing the
    run. Returns (allowance, ledger).
    """
    from zoneinfo import ZoneInfo

    today = now.astimezone(ZoneInfo("America/Los_Angeles")).date().isoformat()
    ledger = {"date": today, "calls": 0, "runs": 0, "reranked": False}
    try:
        saved = json.loads(BUDGET_STATE_FILE.read_text(encoding="utf-8"))
        if saved.get("date") == today:
            ledger = {
                "date": today,
                "calls": int(saved.get("calls", 0)),
                "runs": int(saved.get("runs", 0)),
                "reranked": bool(saved.get("reranked", False)),
            }
    except (OSError, ValueError):
        pass
    remaining_budget = max(0, config.LLM_CALLS_PER_DAY_BUDGET - ledger["calls"])
    runs_left = max(1, RUNS_PER_DAY - ledger["runs"])
    allowance = min(
        config.LLM_CALLS_PER_RUN_BUDGET,
        remaining_budget,
        -(-remaining_budget // runs_left),  # ceil
    )
    if runs_left == 1 and not ledger["reranked"]:
        # The plateau pass's calls are held back from the last run's own
        # allowance, so scoring cannot spend them first.
        allowance = max(0, allowance - plateau.MAX_CALLS_PER_DAY)
    return allowance, ledger


def _record_spend(ledger: dict, calls_used: int, reranked: bool = False) -> None:
    ledger = {**ledger, "calls": ledger["calls"] + calls_used,
              "runs": ledger["runs"] + 1,
              "reranked": bool(ledger.get("reranked")) or reranked}
    try:
        BUDGET_STATE_FILE.write_text(
            json.dumps(ledger, indent=1), encoding="utf-8"
        )
    except OSError:
        pass  # the ledger is a budgeting aid, never a reason to fail


def _damp_with_prior(result: dict, cluster, prior_events: dict, now) -> tuple:
    """Blend a fresh model judgment with the archived event it continues.

    Returns (result, prior_history); prior_history is None when no prior
    event shares a link, and the result is then untouched. When several
    prior events match, the one sharing the most links wins and the
    newest breaks ties.
    """
    shared: dict[str, int] = {}
    best = {}
    for item in cluster.items:
        prior = prior_events.get(item.url)
        if prior is None:
            continue
        shared[prior["id"]] = shared.get(prior["id"], 0) + 1
        best[prior["id"]] = prior
    if not best:
        return result, None
    prior = max(
        best.values(),
        key=lambda e: (shared[e["id"]], e.get("event_date") or ""),
    )
    grown = (
        cluster.news_lineage_count
        >= int(prior.get("news_lineage_count") or 0) + config.RESCORE_GROWTH_LINEAGES
    )
    weight = (
        config.RESCORE_WEIGHT_PRIOR_GROWN if grown else config.RESCORE_WEIGHT_PRIOR
    )
    scale, permanence, comp = blend_rescore(
        float(prior["scale"]), float(prior["permanence"]),
        float(result["scale"]), float(result["permanence"]), weight,
    )
    out = dict(result)
    out.update(scale=scale, permanence=permanence, composite=comp)
    out["score_flags"] = list(out.get("score_flags", [])) + ["rescore_blended"]
    history = list(prior.get("score_history") or [])
    if not history:
        history = record_score(
            [], prior.get("event_date") or now.isoformat(),
            float(prior["scale"]), float(prior["permanence"]),
            float(prior["composite"]),
        )
    return out, history


def _extend_history(prior_history, now, result):
    """The history to publish: the prior one plus this run's entry, or None
    (the caller then starts a fresh history, as before)."""
    if prior_history is None:
        return None
    return record_score(
        prior_history, now.isoformat(),
        result["scale"], result["permanence"], result["composite"],
    )


def load_prior_events(now: datetime, archive_dir: Path | None = None,
                      days: float | None = None) -> dict:
    """Model judged archived events from the last days, keyed by EVERY link.

    Used by damped re-scoring to recognise a story picked up again even
    when a different article became its representative link. Newest event
    wins when two share a link.
    """
    days = config.RESCORE_LOOKBACK_DAYS if days is None else days
    archive_dir = archive_dir or (APP_DIR.parent / "web" / "data" / "archive")
    out: dict = {}
    if not archive_dir.is_dir():
        return out
    keep = max(1, int(days) + 1)
    for path in sorted(archive_dir.glob("2*.json"))[-keep:]:
        try:
            day = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        for e in day.get("events", []):
            if e.get("summary_kind", "llm") != "llm" or "id" not in e:
                continue
            try:
                age = (now - datetime.fromisoformat(e["event_date"])).total_seconds() / 86400
            except (KeyError, ValueError, TypeError):
                continue
            if not 0 <= age <= days:
                continue
            urls = {e.get("primary_link")} | {l.get("url") for l in e.get("links", [])}
            for url in urls:
                if not url:
                    continue
                old = out.get(url)
                if old is None or (e.get("event_date") or "") >= (old.get("event_date") or ""):
                    out[url] = e
    return out


def load_known_judged(now: datetime, archive_dir: Path | None = None,
                      max_age_hours: float = 24.0) -> dict:
    """Model judged events from the published archive, keyed by primary link.

    Only events whose own date is within max_age_hours are reused, so a
    story that is still developing is judged again within a day.
    """
    archive_dir = archive_dir or (APP_DIR.parent / "web" / "data" / "archive")
    out: dict = {}
    if not archive_dir.is_dir():
        return out
    for path in sorted(archive_dir.glob("2*.json"))[-3:]:
        try:
            day = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        for e in day.get("events", []):
            link = e.get("primary_link")
            if not link or e.get("summary_kind", "llm") != "llm":
                continue
            try:
                age = (now - datetime.fromisoformat(e["event_date"])).total_seconds() / 3600
            except (KeyError, ValueError, TypeError):
                continue
            if 0 <= age <= max_age_hours:
                out[link] = e
    return out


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
    allowance, ledger = _daily_allowance(datetime.now(timezone.utc))
    service = ScoringService(providers, budget=allowance, queue=queue)
    # Overflow chain (2026-12-01): rate limits are per model, so a
    # second Gemini model is a second daily budget — when the project
    # may call it. Each candidate model is probed once; the ones that
    # answer join the chain ahead of Groq, whose free quota is
    # separate again (tokens, not requests). If nothing answers and
    # no Groq key exists, there is no overflow service and the run
    # simply scores its phase A share.
    overflow_providers: list = []
    probed: dict[str, bool] = {}
    if os.environ.get("GEMINI_API_KEY"):
        for model in config.OVERFLOW_GEMINI_MODELS:
            candidate = GeminiProvider(os.environ["GEMINI_API_KEY"], model=model)
            probed[model] = candidate.probe()
            if probed[model]:
                overflow_providers.append(candidate)
    if os.environ.get("GROQ_API_KEY"):
        overflow_providers.append(GroqProvider(os.environ["GROQ_API_KEY"]))
    overflow_service = (
        ScoringService(
            overflow_providers,
            budget=config.OVERFLOW_CALLS_PER_RUN_BUDGET,
            queue=queue,
        )
        if overflow_providers
        else None
    )
    # The GDELT firehose rides alongside the curated feeds (owner's
    # scale plan, 2026-11-30): six domain queries, no key, soft failure.
    from .gdelt import fetch_gdelt_items

    gdelt_errors: list[str] = []
    gdelt_items, gdelt_domains, gdelt_failed = fetch_gdelt_items(errors=gdelt_errors)
    wrapper = _ExtractiveFallbackService(service)
    overflow_wrapper = (
        _ExtractiveFallbackService(overflow_service)
        if overflow_service is not None
        else None
    )
    # The plateau pass runs once a day, on the day's last run, with the
    # calls its allowance held back. Its calls join the day's total.
    pass_state = {"calls": 0, "ran": False}
    last_run = RUNS_PER_DAY - ledger["runs"] <= 1 and not ledger["reranked"]

    def plateau_pass(events: list[dict]):
        left = config.LLM_CALLS_PER_DAY_BUDGET - ledger["calls"] - wrapper.calls_used
        cap = max(0, min(plateau.MAX_CALLS_PER_DAY, left))
        out, rep = plateau.rerank_band(
            events, providers, max_calls=cap,
            at=datetime.now(timezone.utc).isoformat(),
        )
        pass_state["calls"], pass_state["ran"] = rep["calls"], rep["calls"] > 0
        return out, rep

    report = run_pipeline(
        feeds=FEEDS,
        fetcher=default_fetcher,
        html_fetcher=default_fetcher,
        service=wrapper,
        overflow_service=overflow_wrapper,
        out_dir=Path(out_dir),
        rerank=plateau_pass if last_run else None,
        extra_items=gdelt_items,
        extra_feed_domains=gdelt_domains,
        known_judged=load_known_judged(datetime.now(timezone.utc)),
        prior_events=(
            load_prior_events(datetime.now(timezone.utc))
            if config.RESCORE_DAMPING_ENABLED else None
        ),
        extra_report={
            "gdelt_items": len(gdelt_items),
            "gdelt_queries_failed": gdelt_failed,
            "gdelt_errors": gdelt_errors[:3],
            "llm_budget_allowance": allowance,
            "llm_budget_day_before": ledger,
            "overflow_models_probed": probed,
            # One contained Batch API probe per run (see llm.py):
            # settles whether the asynchronous batch product, the
            # one volume lever with no fidelity cost, is open to
            # this project's free tier at all.
            "gemini_batch_probe": (
                GeminiProvider(os.environ["GEMINI_API_KEY"]).probe_batch_api()
                if os.environ.get("GEMINI_API_KEY")
                else "no gemini key"
            ),
        },
    )
    _record_spend(ledger, wrapper.calls_used + pass_state["calls"], pass_state["ran"])
    return report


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
