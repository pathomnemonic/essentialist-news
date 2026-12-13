"""Clustering: group items that describe the same real-world event.

Three deterministic stages, no LLM, no embeddings:
1. SimHash near-duplicate collapse — the same wire copy republished by
   several outlets becomes one item (its extra outlets are remembered).
2. TF-IDF cosine clustering over title + summary, restricted to a time
   window, so a burst of coverage becomes one candidate event. Merging is
   agglomerative with two guards (see cluster_items): a coherence guard
   (two groups merge only when their mean cross similarity clears a
   floor, so one bridge item cannot chain two unrelated events into a
   single story) and a shared-evidence guard (below a strong similarity
   bar, a merge must share several distinctive content terms, so a
   single repeated place name cannot weld different events that merely
   share a topic).
3. A cross-language pass over the stage 2 groups (see
   _merge_cross_language): TF-IDF cannot join the same event reported
   in two languages (the token sets barely overlap), so groups whose
   language sets differ merge when they share enough distinctive
   anchor tokens — proper nouns and numbers, the vocabulary that
   survives translation — inside the time window. One shared name is
   never enough: the same public figure anchors many different
   events, so the bar is two anchors that are rare across the run.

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
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from . import config
from .ingest import RawItem
from .textutil import hamming, jaccard, keywords, simhash64


@dataclass
class Cluster:
    items: list[RawItem]
    collapsed_sources: list[str] = field(default_factory=list)  # near-dup outlets
    # Source names of collapsed near-duplicates whose item was
    # analysis rather than news (parallel to nothing: names only,
    # used to keep analysis out of the news corroboration counts
    # while still crediting the outlet in analysis_sources).
    collapsed_analysis_sources: list[str] = field(default_factory=list)

    @property
    def sources(self) -> list[str]:
        names = {item.source_name for item in self.items}
        names.update(self.collapsed_sources)
        return sorted(names)

    @property
    def source_count(self) -> int:
        return len(self.sources)

    @property
    def news_items(self) -> list[RawItem]:
        """Items that report the event. Analysis pieces comment on an
        event; they are not reports of it (2026-12-02 ruling)."""
        return [i for i in self.items if i.kind != "analysis"]

    @property
    def analysis_items(self) -> list[RawItem]:
        return [i for i in self.items if i.kind == "analysis"]

    @property
    def news_sources(self) -> list[str]:
        """Distinct outlets that REPORTED this event, collapsed
        near-duplicate news copies included. Analysis outlets are
        excluded: a think piece must not corroborate a news event."""
        analysis = set(self.analysis_sources)
        names = {i.source_name for i in self.news_items}
        names |= set(self.collapsed_sources) - analysis
        return sorted(names)

    @property
    def news_source_count(self) -> int:
        return len(self.news_sources)

    @property
    def analysis_sources(self) -> list[str]:
        """Distinct outlets contributing opinion or analysis pieces,
        collapsed near-duplicate analysis copies included. Published
        on the event record so the pieces are marked, never silent."""
        names = {i.source_name for i in self.analysis_items}
        names |= set(self.collapsed_analysis_sources)
        return sorted(names)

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

    @staticmethod
    def _group_lineages(items: list[RawItem]) -> list[list[RawItem]]:
        uf = _UnionFind(len(items))
        words = [keywords(f"{i.title} {i.summary}") for i in items]
        for a in range(len(items)):
            for b in range(a + 1, len(items)):
                if jaccard(words[a], words[b]) >= config.LINEAGE_TEXT_SIMILARITY:
                    uf.union(a, b)
        groups: dict[int, list[RawItem]] = {}
        for idx, item in enumerate(items):
            groups.setdefault(uf.find(idx), []).append(item)
        return list(groups.values())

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
        return self._group_lineages(self.items)

    @property
    def lineage_count(self) -> int:
        """Independent reports behind the event, wire copies counted once.

        Never more than the outlets carrying it (2026-12-13): one outlet
        publishing several distinct pieces on a story is still one outlet,
        and a count above the masthead count made 64 of 115 published
        events claim more corroboration than they had.
        """
        return min(len(self.lineage_groups), self.source_count)

    @property
    def news_lineage_groups(self) -> list[list[RawItem]]:
        """Lineages among news items only. An analysis piece is one
        writer's reading of an event, not an independent report of
        it, so it never forms or extends a corroborating lineage."""
        return self._group_lineages(self.news_items)

    @property
    def news_lineage_count(self) -> int:
        # Bounded by the outlets that reported it, like lineage_count.
        return min(len(self.news_lineage_groups), self.news_source_count)

    @property
    def single_source(self) -> bool:
        """True when the event's NEWS reporting traces to at most one
        report. Analysis pieces do not lift an event out of
        single-source status (2026-12-02 ruling)."""
        return self.news_lineage_count <= 1

    @property
    def best_tier(self) -> int:
        return min((item.source_tier for item in self.items), default=3)

    @property
    def representative(self) -> RawItem:
        """The item the event is presented from.

        An English item stands first when the event has one (owner
        language ruling, 2026-12-01: when a story has an English
        source, present the English source — the representative feeds
        the scoring prompt's lead text and the extractive fallback, so
        a merged cross-language event must not present from a foreign
        item while English reporting exists). Within a language, the
        highest-tier outlet, earliest first.
        """
        return sorted(
            self.items,
            key=lambda i: (
                0 if i.language == "en" else 1,
                i.source_tier,
                i.published_at or i.fetched_at,
            ),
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
) -> tuple[list[RawItem], dict[str, list[str]], dict[str, list[str]], int]:
    """Collapse items whose title+summary SimHash is within max_distance.

    Returns (kept items, {kept url: [extra source names]},
    {kept url: [extra items' kinds]}, dropped count). The kind map
    rides along so a collapsed analysis copy is not later counted as
    a collapsed news report (see Cluster.news_sources). The earliest,
    highest-tier copy is kept as the representative.
    """
    ordered = sorted(items, key=lambda i: (i.source_tier, i.published_at or ""))
    kept: list[RawItem] = []
    kept_hashes: list[int] = []
    extra_sources: dict[str, list[str]] = {}
    extra_kinds: dict[str, list[str]] = {}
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
            extra_kinds.setdefault(rep.url, []).append(item.kind)
    return kept, extra_sources, extra_kinds, dropped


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


_TOKEN_RE = re.compile(r"[^\W_]+")


def _fold(token: str) -> str:
    """Lowercase a token and strip accents, so a name spelled with an
    accent in one language still matches its plain form in another."""
    decomposed = unicodedata.normalize("NFKD", token.lower())
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def _anchor_tokens(text: str) -> set[str]:
    """The language-neutral anchors in one field of text.

    An anchor is a token that survives translation: a proper name
    (capitalized mid-sentence — string-initial and post-punctuation
    tokens are skipped, since any word is capitalized there) or a
    digit-bearing token with at least three digits (a count, a year,
    an amount; shorter digit tokens collide too easily to anchor
    anything). Consecutive
    capitalized tokens form ONE phrase anchor ("Benjamin Netanyahu"
    is one anchor, not two), because the merge bar counts distinct
    names and numbers, and one person must never clear it alone.

    A phrase also emits its last two tokens and its last token as
    anchors in their own right: in German every noun is capitalized,
    so a name arrives glued inside a longer phrase ("Ministerpräsident
    Benjamin Netanyahu", "Partei Likud"), and the name itself is the
    phrase's tail. The merge counts shared anchors with nested
    suffixes counted once (see _count_shared_anchors), so the extra
    forms never inflate a match: "benjamin netanyahu" and its tail
    "netanyahu" together are still one shared name.

    Function words and ordinary vocabulary differ across languages
    and are ignored, which is the point: two reports of one event in
    different languages share their names and numbers and little
    else.
    """
    anchors: set[str] = set()
    phrase: list[str] = []
    prev_end: int | None = None
    prev_name_like = False

    def flush() -> None:
        if phrase:
            anchors.add(" ".join(phrase))
            if len(phrase) >= 2:
                anchors.add(" ".join(phrase[-2:]))
                anchors.add(phrase[-1])
            phrase.clear()

    for match in _TOKEN_RE.finditer(text):
        token = match.group(0)
        joined = (
            prev_end is not None
            and prev_name_like
            and text[prev_end:match.start()].strip() == ""
        )
        if any(ch.isdigit() for ch in token):
            flush()
            # A number anchors only when it carries at least three
            # digits (a year, a vote count, a casualty figure). Short
            # digit tokens collide across unrelated events: "15" is
            # both a sentence of years and the tail of "1.15%", and
            # the tokenizer splits both out as the same token, so a
            # crime story and a market close shared it as an anchor
            # (2026-12-02). One or two digits prove nothing.
            if sum(ch.isdigit() for ch in token) >= 3:
                anchors.add(_fold(token))
            prev_name_like = False
            prev_end = match.end()
            continue
        if len(token) >= 3 and token[0].isupper():
            before = text[: match.start()].rstrip()
            sentence_initial = not before or before[-1] in ".!?:;"
            if sentence_initial and not joined:
                # Capitalization proves nothing here; drop the token.
                # A following capitalized token can still land as the
                # tail of the name that opened the sentence.
                flush()
                prev_name_like = True
                prev_end = match.end()
                continue
            if not joined:
                flush()
            phrase.append(_fold(token))
            prev_name_like = True
            prev_end = match.end()
            continue
        flush()
        prev_name_like = False
        prev_end = match.end()
    flush()
    return anchors


def _item_anchors(item: RawItem) -> set[str]:
    return _anchor_tokens(item.title) | _anchor_tokens(item.summary)


def _count_shared_anchors(a: set[str], b: set[str]) -> int:
    """How many distinct names and numbers two anchor sets share.

    An anchor that is the token suffix of another shared anchor is
    the same name in a shorter form (a phrase and its tail, emitted
    together by _anchor_tokens for languages that glue nouns onto
    names) and counts only once, as the longer form.
    """
    shared = a & b
    return sum(
        1
        for anchor in shared
        if not any(
            other != anchor and other.endswith(" " + anchor) for other in shared
        )
    )


def _merge_cross_language(
    groups: list[list[int]],
    kept: list[RawItem],
    within,
) -> list[list[int]]:
    """Merge stage 2 groups that report one event across languages.

    Two groups are candidates only when their language sets differ
    (same-language groups had their chance at the TF-IDF stage; this
    pass exists for the pairs that stage structurally cannot join)
    and some cross pair sits inside the time window. They merge when
    they share at least config.CROSS_LANGUAGE_MIN_SHARED_ANCHORS
    distinctive anchors — anchors present in at most
    config.CROSS_LANGUAGE_ANCHOR_MAX_GROUPS of the run's groups, so
    a ubiquitous name or the current year counts for nothing, and a
    single shared name (one public figure, two different events)
    never merges anything. Candidates are visited strongest first
    and the test is re-run against the merged sets, so the pass is
    deterministic and a group can collect several language editions
    of its event one merge at a time.
    """
    active = [g for g in groups if g]
    if len(active) < 2:
        return active
    anchors = [_item_anchors(i) for i in kept]
    group_anchors: list[set[str]] = []
    group_langs: list[set[str]] = []
    for group in active:
        merged: set[str] = set()
        for idx in group:
            merged |= anchors[idx]
        group_anchors.append(merged)
        group_langs.append({kept[idx].language for idx in group})
    doc_freq: dict[str, int] = {}
    for merged in group_anchors:
        for anchor in merged:
            doc_freq[anchor] = doc_freq.get(anchor, 0) + 1
    distinctive = [
        {a for a in merged if doc_freq[a] <= config.CROSS_LANGUAGE_ANCHOR_MAX_GROUPS}
        for merged in group_anchors
    ]

    def shared_distinctive(a: int, b: int) -> int:
        return _count_shared_anchors(distinctive[a], distinctive[b])

    def any_within(a: int, b: int) -> bool:
        return any(within(x, y) for x in active[a] for y in active[b])

    candidates: list[tuple[int, int, int]] = []
    for a in range(len(active)):
        for b in range(a + 1, len(active)):
            if group_langs[a] == group_langs[b]:
                continue
            shared = shared_distinctive(a, b)
            if shared >= config.CROSS_LANGUAGE_MIN_SHARED_ANCHORS and any_within(a, b):
                candidates.append((shared, a, b))
    candidates.sort(key=lambda c: (-c[0], c[1], c[2]))

    uf = _UnionFind(len(active))
    root_members: dict[int, list[int]] = {i: list(active[i]) for i in range(len(active))}
    root_anchors: dict[int, set[str]] = {i: set(distinctive[i]) for i in range(len(active))}
    root_langs: dict[int, set[str]] = {i: set(group_langs[i]) for i in range(len(active))}
    for _shared, a, b in candidates:
        ra, rb = uf.find(a), uf.find(b)
        if ra == rb:
            continue
        if root_langs[ra] == root_langs[rb]:
            continue
        if _count_shared_anchors(root_anchors[ra], root_anchors[rb]) < config.CROSS_LANGUAGE_MIN_SHARED_ANCHORS:
            continue
        if not any(within(x, y) for x in root_members[ra] for y in root_members[rb]):
            continue
        uf.union(ra, rb)
        root = uf.find(ra)
        other = rb if root == ra else ra
        root_members[root].extend(root_members.pop(other))
        root_anchors[root] |= root_anchors.pop(other)
        root_langs[root] |= root_langs.pop(other)
    merged_groups: dict[int, list[int]] = {}
    for i in range(len(active)):
        merged_groups.setdefault(uf.find(i), []).extend(active[i])
    return list(merged_groups.values())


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

    A second guard sits beside coherence (2026-12-02): below
    CLUSTER_STRONG_SIMILARITY a merge must also share at least
    CLUSTER_MIN_SHARED_TERMS content terms across the two groups.
    Coherence alone let four Taiwan items weld — a think
    piece, a tariff explainer, a market close, and a heroin case —
    because every pairwise cosine rested on the single shared term
    "taiwan" (84–100% of each dot product) plus a digit collision,
    and the 0.20 floor is easily cleared by one strong term repeated
    in doubled titles. Similarity measures how much text overlaps;
    the term count measures how many different things the overlap is
    about. Same-event coverage shares several; topic siblings share
    a place and a theme.

    The groups then pass through _merge_cross_language, which joins
    groups reporting the same event in different languages on their
    shared distinctive anchors (names and numbers), the one signal
    TF-IDF cannot supply across languages.
    """
    if not items:
        return []
    reference = reference or datetime.now(timezone.utc)
    kept, extra_sources, extra_kinds, _ = collapse_near_duplicates(items)

    docs = [f"{i.title} {i.title} {i.summary}" for i in kept]
    # The vectorizer's stop words are English (iteration 9 note): a
    # non English document keeps its function words as features,
    # which dilutes its similarity to everything, and two reports of
    # the same event in different languages share few tokens, so
    # this stage rarely joins them. That gap is the cross-language
    # pass's job (see _merge_cross_language below): it joins the
    # groups this stage leaves behind on their shared names and
    # numbers. Same language clustering is unaffected in kind. See
    # textutil.py's language note.
    vectorizer = TfidfVectorizer(stop_words="english", min_df=1)
    try:
        matrix = vectorizer.fit_transform(docs)
    except ValueError:
        return [Cluster(items=[i]) for i in kept]
    sims = cosine_similarity(matrix)

    # Content terms per document, for the shared-evidence guard: the
    # TF-IDF vocabulary (stop words already removed by the
    # vectorizer), digit-only terms excluded. Read off the sparse
    # matrix rows.
    vocab = vectorizer.get_feature_names_out()
    csr = matrix.tocsr()
    doc_terms: list[set[str]] = []
    for r in range(csr.shape[0]):
        cols = csr.indices[csr.indptr[r] : csr.indptr[r + 1]]
        doc_terms.append({vocab[c] for c in cols if not vocab[c].isdigit()})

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
    group_terms: list[set[str]] = [set(t) for t in doc_terms]
    for _, a, b in pairs:
        ga, gb = group_of[a], group_of[b]
        if ga == gb:
            continue
        cross = [
            float(sims[x][y]) if within(x, y) else 0.0
            for x in groups[ga]
            for y in groups[gb]
        ]
        mean_cross = sum(cross) / len(cross)
        if mean_cross < coherence:
            continue
        if (
            mean_cross < config.CLUSTER_STRONG_SIMILARITY
            and len(group_terms[ga] & group_terms[gb])
            < config.CLUSTER_MIN_SHARED_TERMS
        ):
            continue
        for idx in groups[gb]:
            group_of[idx] = ga
        groups[ga].extend(groups[gb])
        groups[gb] = []
        group_terms[ga] |= group_terms[gb]
        group_terms[gb] = set()

    groups = _merge_cross_language(groups, kept, within)

    clusters: list[Cluster] = []
    for group in groups:
        if not group:
            continue
        members = [kept[idx] for idx in group]
        collapsed: list[str] = []
        collapsed_analysis: list[str] = []
        for item in members:
            collapsed.extend(extra_sources.get(item.url, []))
            for name, kind in zip(
                extra_sources.get(item.url, []), extra_kinds.get(item.url, [])
            ):
                if kind == "analysis":
                    collapsed_analysis.append(name)
        clusters.append(
            Cluster(
                items=members,
                collapsed_sources=collapsed,
                collapsed_analysis_sources=collapsed_analysis,
            )
        )
    return clusters


def rank_clusters(clusters: list[Cluster], prescores: dict[str, float]) -> list[Cluster]:
    """Multi-source clusters first, then by deterministic pre-score.

    Single-source clusters always sort after corroborated ones: they are
    deprioritized at triage and capped at scoring time.
    """
    return sorted(
        clusters,
        key=lambda c: (
            0 if c.news_source_count >= 2 else 1,
            -c.news_source_count,
            -prescores.get(c.id, 0.0),
            c.id,
        ),
    )


def coverage_flags(cluster: Cluster, composite: float, now: datetime) -> dict:
    """The trust flags published on an event card. Pure code, no LLM.

    single_source: every news copy of the event traces to one
    independent report (news lineage count of at most 1), however
    many outlets carried it. Analysis pieces never count as reports
    here (2026-12-02 ruling).

    early_developing: the event is still fresh (its earliest item is at
    most EARLY_DEVELOPING_WINDOW_HOURS old at run time), it already scores
    as significant (composite at or above EARLY_DEVELOPING_MIN_COMPOSITE),
    and it rests on at most EARLY_DEVELOPING_MAX_LINEAGES independent
    news reports — a small base for a score that size, so the picture is
    likely to move as more reporting lands.
    """
    age = now - cluster.event_dt
    early = (
        age <= timedelta(hours=config.EARLY_DEVELOPING_WINDOW_HOURS)
        and composite >= config.EARLY_DEVELOPING_MIN_COMPOSITE
        and cluster.news_lineage_count <= config.EARLY_DEVELOPING_MAX_LINEAGES
    )
    return {"single_source": cluster.single_source, "early_developing": early}
