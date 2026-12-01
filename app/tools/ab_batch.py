"""Batch scoring A/B (owner's scale plan, 2026-11-30).

Batching ships only if the scores barely move: this script takes 30
real candidates from the live intake (five per domain, via the same
floor selection the run uses), scores every one twice with the real
Gemini key, once by its own call and once inside a batch of ten, and
reports the drift between the two paths: post guard composites (what
readers would see) and the raw axes.

Ship rule, stated before the run: mean absolute composite drift at or
below 0.5, and no more than 3 of the compared events drifting by more
than 1.0. Prints one JSON block between AB_RESULT_JSON markers and
writes ab-result.json beside the working directory.
"""

from __future__ import annotations

import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from pipeline import config
from pipeline.cluster import cluster_items, rank_clusters
from pipeline.extract import fetch_and_extract
from pipeline.feeds import FEEDS
from pipeline.gdelt import fetch_gdelt_items
from pipeline.ingest import dedup_items, default_fetcher, fetch_feed, prefilter
from pipeline.llm import GeminiProvider, ScoringService
from pipeline.run import select_candidates
from pipeline.score import apply_guards, composite, deterministic_pre_score

N_EVENTS = 30
FLOOR = 5


def _fetch_all(feeds):
    def one(feed):
        try:
            return fetch_feed(feed, default_fetcher)
        except Exception:
            return []

    items = []
    with ThreadPoolExecutor(max_workers=16) as pool:
        for batch in pool.map(one, feeds):
            items.extend(batch)
    return items


def _guarded(result, cluster, prescore):
    guarded, _flags = apply_guards(result, cluster.lineage_count, prescore)
    return guarded


def main() -> int:
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        print("GEMINI_API_KEY is not set", file=sys.stderr)
        return 2
    # The batch size under test can be overridden (AB_BATCH_SIZE) so a
    # smaller batch can be A/B'd without touching the shipped config.
    if os.environ.get("AB_BATCH_SIZE"):
        config.BATCH_SIZE = int(os.environ["AB_BATCH_SIZE"])
    print(f"batch size under test: {config.BATCH_SIZE}", flush=True)
    now = datetime.now(timezone.utc)
    raw = _fetch_all(FEEDS)
    gdelt_errors: list[str] = []
    gdelt_items, gdelt_domains, gdelt_failed = fetch_gdelt_items(errors=gdelt_errors)
    for err in gdelt_errors:
        print(f"gdelt error: {err}", flush=True)
    raw.extend(gdelt_items)
    feed_domain = {f.id: f.domain for f in FEEDS}
    feed_domain.update(gdelt_domains)
    items, _ = dedup_items(raw)
    items, _ = prefilter(items)
    clusters = cluster_items(items, reference=now)
    prescores = {c.id: deterministic_pre_score(c) for c in clusters}
    ranked = rank_clusters(clusters, prescores)
    eligible = [
        c
        for c in ranked
        if c.source_count >= config.MIN_SOURCES_TO_SCORE
        or prescores[c.id] >= config.MIN_PRESCORE_TO_SCORE
    ]
    candidates = select_candidates(eligible, feed_domain, N_EVENTS, FLOOR)
    print(
        f"intake: raw={len(raw)} after_prefilter={len(items)} "
        f"clusters={len(clusters)} eligible={len(eligible)} "
        f"candidates={len(candidates)} gdelt_failed={gdelt_failed}",
        flush=True,
    )
    payloads = []
    for cluster in candidates:
        rep = cluster.representative
        payloads.append(
            {
                "cluster": cluster,
                "extracted_text": fetch_and_extract(rep.url, default_fetcher),
                "open_arcs": [],
                "feed_domain": feed_domain.get(rep.source_feed),
            }
        )

    single_service = ScoringService(
        [GeminiProvider(key)], budget=200, queue=None, min_interval=4.0
    )
    singles = []
    for payload in payloads:
        scored = single_service.score(payload)
        singles.append(scored[0] if scored else None)
    print(f"single path: calls={single_service.calls_used}", flush=True)

    batch_service = ScoringService(
        [GeminiProvider(key)], budget=200, queue=None, min_interval=4.0
    )
    batched = batch_service.score_batch(payloads)
    batched = [b[0] if b else None for b in batched]
    print(f"batch path: calls={batch_service.calls_used}", flush=True)

    rows = []
    for payload, single, batch in zip(payloads, singles, batched):
        if single is None or batch is None:
            continue
        cluster = payload["cluster"]
        pre = prescores[cluster.id]
        g_single = _guarded(single, cluster, pre)
        g_batch = _guarded(batch, cluster, pre)
        rows.append(
            {
                "cluster_id": cluster.id,
                "domain": payload["feed_domain"],
                "single_composite": composite(g_single["scale"], g_single["permanence"]),
                "batch_composite": composite(g_batch["scale"], g_batch["permanence"]),
                "d_scale": abs(float(single["scale"]) - float(batch["scale"])),
                "d_permanence": abs(
                    float(single["permanence"]) - float(batch["permanence"])
                ),
            }
        )
    for row in rows:
        row["d_composite"] = abs(row["single_composite"] - row["batch_composite"])
    n = len(rows)
    summary = {
        "compared": n,
        "single_scored": sum(1 for s in singles if s is not None),
        "batch_scored": sum(1 for b in batched if b is not None),
        "single_calls": single_service.calls_used,
        "batch_calls": batch_service.calls_used,
        "mean_abs_d_composite": round(sum(r["d_composite"] for r in rows) / n, 3) if n else None,
        "max_abs_d_composite": max((r["d_composite"] for r in rows), default=None),
        "events_over_1_0": sum(1 for r in rows if r["d_composite"] > 1.0),
        "mean_abs_d_scale": round(sum(r["d_scale"] for r in rows) / n, 3) if n else None,
        "mean_abs_d_permanence": round(sum(r["d_permanence"] for r in rows) / n, 3) if n else None,
    }
    small = (
        n >= 20
        and summary["mean_abs_d_composite"] is not None
        and summary["mean_abs_d_composite"] <= 0.5
        and summary["events_over_1_0"] <= 3
    )
    summary["verdict"] = "DRIFT SMALL: ship batching" if small else "DRIFT LARGE: do not ship batching"
    out = {"summary": summary, "rows": rows}
    Path("ab-result.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    print("AB_RESULT_JSON_BEGIN")
    print(json.dumps(out, indent=1))
    print("AB_RESULT_JSON_END")
    return 0


if __name__ == "__main__":
    sys.exit(main())
