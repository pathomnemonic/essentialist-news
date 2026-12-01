"""Clustering: group items that describe the same real-world event.

Two deterministic stages, no LLM, no embeddings:
1. SimHash near-duplicate collapse — the same wire copy republished by
   several outlets becomes one item (its extra outlets are remembered).
2. TF-IDF cosine clustering over title + summary, restricted to a time
   window, so a burst of coverage becomes one candidate event. Merging is
   agglomerative with a coherence guard (see cluster_items): a pair at
   the similarity threshold proposes a merge, but two groups merge only
   when their mean cross similarity clears a floor, so one bridge item
   cannot chain two unrelated events into a single story.

On top of clustering sits reporting lineage: items in a cluster whose text
is near-identical are the same wire copy lightly edited by each outlet, so
they count as one independent report, not several. An event's outlet count
(mastheads) and lineage count (independent reports) are both published;
twelve copies of one wire story are one source, not twelve.

Single-source clusters are deprioritized in ranking: corroboration is the
cheapest significance signal there is.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from . import config
from .ingest import RawItem
from .textutil import hamming, jaccard, keywords, simhash64


@dataclass
class Cluster:
    items: list[RawItem]
    collapsed_sources: list[str] = field(default_factory=list)  # near-dup outlets

    @property
    def sources(self) -> list[str]:
        names = {item.source_name for item in self.items}
        names.update(self.collapsed_sources)
        return sorted(names)

    @property
    def source_count(self) -> int:
        return len(self.sources)

    @property
    def languages(self) -> list[str]:
        """The languages this event's reporting arrived in, sorted.

        Carried from the feeds through ingest; recorded on the event
        so later rounds can weigh coverage across languages. It plays
        no part in clustering or scoring today.
        """
        return sorted({item.language for item in self.items})

    @property
    def outlet_count(self) -> int:
        """Distinct mastheads carrying the event, wire copies included."""
        return self.source_count

    @property
    def lineage_groups(self) -> list[list[RawItem]]:
        """This cluster's items grouped into reporting lineages.

        A lineage is one act of reporting. Items collapsed by the SimHash
        stage never reach this list separately — each kept item already
        stands for itself plus its near-verbatim copies. Kept items whose
        title + summary keyword sets overlap at or above
        config.LINEAGE_TEXT_SIMILARITY are wire copy that an outlet lightly
        edited, so they join one lineage too. Everything else is an
        independent report.
        """
        uf = _UnionFind(len(self.items))
        words = [keywords(f"{i.title} {i.summary}") for i in self.items]
        for a in range(len(self.items)):
            for b in range(a + 1, len(self.items)):
                if jaccard(words[a], words[b]) >= config.LINEAGE_TEXT_SIMILARITY:
                    uf.union(a, b)
        groups: dict[int, list[RawItem]] = {}
        for idx, item in enumerate(self.items):
            groups.setdefault(uf.find(idx), []).append(item)
        return list(groups.values())

    @property
    def lineage_count(self) -> int:
        """Independent reports behind the event, wire copies counted once."""
        return len(self.lineage_groups)

    @property
    def single_source(self) -> bool:
        """True when every copy of the event traces to one report."""
        return self.lineage_count == 1

    @property
    def best_tier(self) -> int:
        return min((item.source_tier for item in self.items), default=3)

    @property
    def representative(self) -> RawItem:
        """The item from the highest-tier outlet, earliest first."""
        return sorted(
            self.items,
            key=lambda i: (i.source_tier, i.published_at or i.fetched_at),
        )[0]

    @property
    def event_dt(self) -> datetime:
        dts = [i.published_dt() for i in self.items if i.published_dt()]
        if dts:
            return min(dts)
        return datetime.fromisoformat(self.items[0].fetched_at)

    @property
    def id(self) -> str:
        key = "|".join(sorted(i.url for i in self.items))
        return hashlib.sha256(key.encode()).hexdigest()[:16]

    def text(self) -> str:
        rep = self.representative
        return f"{rep.title}. {rep.summary}"


def collapse_near_duplicates(
    items: list[RawItem], max_distance: int = config.SIMHASH_NEAR_DUP_DISTANCE
) -> tuple[list[RawItem], dict[str, list[str]], int]:
    """Collapse items whose title+summary SimHash is within max_distance.

    Returns (kept items, {kept url: [extra source names]}, dropped count).
    The earliest, highest-tier copy is kept as the representative.
    """
    ordered = sorted(items, key=lambda i: (i.source_tier, i.published_at or ""))
    kept: list[RawItem] = []
    kept_hashes: list[int] = []
    extra_sources: dict[str, list[str]] = {}
    dropped = 0
    for item in ordered:
        digest = simhash64(f"{item.title} {item.summary}")
        match = None
        for idx, existing in enumerate(kept_hashes):
            if hamming(digest, existing) <= max_distance:
                match = idx
                break
        if match is None:
            kept.append(item)
            kept_hashes.append(digest)
        else:
            dropped += 1
            rep = kept[match]
            extra_sources.setdefault(rep.url, []).append(item.source_name)
    return kept, extra_sources, dropped


class _UnionFind:
    def __init__(self, n: int):
        self.parent = list(range(n))

    def find(self, x: int) -> int:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: int, b: int) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[rb] = ra


def cluster_items(
    items: list[RawItem],
    threshold: float = config.CLUSTER_SIM_THRESHOLD,
    window_hours: float = config.CLUSTER_WINDOW_HOURS,
    reference: datetime | None = None,
    coherence: float = config.CLUSTER_GROUP_COHERENCE,
) -> list[Cluster]:
    """Agglomerative TF-IDF cosine clustering inside a time window.

    Candidate pairs are those at or above ``threshold`` inside the
    window, visited strongest first. A pair proposes merging its two
    groups; the merge happens only when the groups are coherent: the
    mean similarity over every cross pair (pairs outside the window
    count as 0) reaches ``coherence``. For two singletons the mean is
    the pair's own similarity, so the pair rule is unchanged. What the
    guard removes is transitivity: under single linkage, one bridge
    item similar to two unrelated events merged all three into one
    story (2026-12-01: Nvidia coverage, a Duterte trial, and a West
    Virginia drug plea published as one event). A bridge is similar
    to one member of each group and to almost nothing else in them,
    so the cross mean stays under the floor and the weld is refused;
    the bridge may still join whichever single group it is broadly
    similar to, or stand alone.
    """
    if not items:
        return []
    reference = reference or datetime.now(timezone.utc)
    kept, extra_sources, _ = collapse_near_duplicates(items)

    docs = [f"{i.title} {i.title} {i.summary}" for i in kept]
    # The vectorizer's stop words are English (iteration 9 note): a
    # non English document keeps its function words as features,
    # which dilutes its similarity to everything, and two reports of
    # the same event in different languages share few tokens, so
    # they rarely cluster together. Same language clustering is
    # unaffected in kind. See textutil.py's language note.
    vectorizer = TfidfVectorizer(stop_words="english", min_df=1)
    try:
        matrix = vectorizer.fit_transform(docs)
    except ValueError:
        return [Cluster(items=[i]) for i in kept]
    sims = cosine_similarity(matrix)

    window = timedelta(hours=window_hours)
    dts = [i.effective_dt(reference) for i in kept]

    def within(a: int, b: int) -> bool:
        return abs(dts[a] - dts[b]) <= window

    pairs: list[tuple[float, int, int]] = []
    for a in range(len(kept)):
        for b in range(a + 1, len(kept)):
            if sims[a][b] >= threshold and within(a, b):
                pairs.append((float(sims[a][b]), a, b))
    # Strongest links first, index order breaking ties: deterministic.
    pairs.sort(key=lambda p: (-p[0], p[1], p[2]))

    groups: list[list[int]] = [[idx] for idx in range(len(kept))]
    group_of = list(range(len(kept)))
    for _, a, b in pairs:
        ga, gb = group_of[a], group_of[b]
        if ga == gb:
            continue
        cross = [
            float(sims[x][y]) if within(x, y) else 0.0
            for x in groups[ga]
            for y in groups[gb]
        ]
        if sum(cross) / len(cross) < coherence:
            continue
        for idx in groups[gb]:
            group_of[idx] = ga
        groups[ga].extend(groups[gb])
        groups[gb] = []

    clusters: list[Cluster] = []
    for group in groups:
        if not group:
            continue
        members = [kept[idx] for idx in group]
        collapsed: list[str] = []
        for item in members:
            collapsed.extend(extra_sources.get(item.url, []))
        clusters.append(Cluster(items=members, collapsed_sources=collapsed))
    return clusters


def rank_clusters(clusters: list[Cluster], prescores: dict[str, float]) -> list[Cluster]:
    """Multi-source clusters first, then by deterministic pre-score.

    Single-source clusters always sort after corroborated ones: they are
    deprioritized at triage and capped at scoring time.
    """
    return sorted(
        clusters,
        key=lambda c: (
            0 if c.source_count >= 2 else 1,
            -c.source_count,
            -prescores.get(c.id, 0.0),
            c.id,
        ),
    )


def coverage_flags(cluster: Cluster, composite: float, now: datetime) -> dict:
    """The trust flags published on an event card. Pure code, no LLM.

    single_source: every copy of the event traces to one independent
    report (lineage count of 1), however many outlets carried it.

    early_developing: the event is still fresh (its earliest item is at
    most EARLY_DEVELOPING_WINDOW_HOURS old at run time), it already scores
    as significant (composite at or above EARLY_DEVELOPING_MIN_COMPOSITE),
    and it rests on at most EARLY_DEVELOPING_MAX_LINEAGES independent
    reports — a small base for a score that size, so the picture is likely
    to move as more reporting lands.
    """
    age = now - cluster.event_dt
    early = (
        age <= timedelta(hours=config.EARLY_DEVELOPING_WINDOW_HOURS)
        and composite >= config.EARLY_DEVELOPING_MIN_COMPOSITE
        and cluster.lineage_count <= config.EARLY_DEVELOPING_MAX_LINEAGES
    )
    return {"single_source": cluster.single_source, "early_developing": early}
