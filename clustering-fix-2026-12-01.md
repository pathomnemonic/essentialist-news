# Story clustering over merge: root cause and fix (2026-12-01)

## The defect

One published story's Sources list (owner screenshot, Dec 1, 2026) mixed
three unrelated events:

- Nvidia / Jensen Huang coverage: Anadolu Agency (lawmakers seek answers
  from the Nvidia chief over alleged China chip smuggling), Nikkei Asia,
  Axios, Washington Post Politics, FT Global Economy.
- The Duterte war crimes trial: RTÉ News, BBC Asia.
- A West Virginia drug plea: US Department of Justice ("Huntington Man
  Pleads Guilty to Federal Drug Crime").

## Root cause

There is exactly one grouping stage in the pipeline: `cluster_items` in
`app/src/pipeline/cluster.py` (`run.py` builds each event record directly
from one cluster; nothing else merges items). It used **single-linkage**
TF-IDF cosine clustering: two items were unioned whenever their pairwise
similarity reached `CLUSTER_SIM_THRESHOLD` (0.30, title counted twice plus
summary, 48 hour window), and union-find made membership transitive. A
cluster therefore needed no internal coherence at all: every member only
had to resemble *one* other member.

That is a chaining machine. Court coverage is the perfect bridge material:
a guilty plea about chip smuggling shares its vocabulary with both the
Nvidia smuggling story ("Nvidia", "chips", "smuggling", "China") and an
unrelated drug plea ("man pleads guilty", "federal court", "Department of
Justice announced"), and drug-trial coverage shares vocabulary with both
that plea and the Duterte trial ("drug", "trial", "pleads"). Each link
clears 0.30 on its own; the endpoints resemble each other not at all.

Evidence, from a reproduction built on the screenshot's items (headlines
from the screenshot, typical one-sentence RSS summaries):

- The 8 screenshot items alone cluster correctly even under the old code:
  pairwise links Anadolu–Nikkei 0.310, Anadolu–FT 0.329, RTÉ–BBC 0.358,
  Nikkei–Axios 0.379, Nikkei–FT 0.384, while the cross-event pairs sit at
  0.000 to 0.196 (RTÉ–DOJ plea 0.196, BBC–DOJ plea 0.065). So the live
  weld did not come from these items resembling each other.
- Add two ordinary bridge items of the kind any 48 hour news window
  contains (a DOJ chip-smuggling guilty plea; a drug-trial plea story)
  and the old code welds the events: chip plea–Anadolu 0.340,
  chip plea–Huntington plea 0.370, drug-trial item–Huntington plea 0.307,
  producing one 6-source cluster spanning the Nvidia story and the plea
  cluster, with the Duterte pair one link (0.289 in this small corpus)
  from joining through the same bridge. In the production run the corpus
  is roughly 11,000 items, summaries run longer, and the IDF weights
  differ, but the structural point does not depend on any of that: under
  single linkage, one bridge item per seam is all a weld ever needs, and
  a 48 hour window over hundreds of feeds supplies bridges in bulk.

## The fix

`cluster_items` is now agglomerative with a coherence guard
(`app/src/pipeline/cluster.py`, new constant
`CLUSTER_GROUP_COHERENCE = 0.20` in `config.py`):

- Candidate pairs are unchanged: TF-IDF cosine at or above 0.30 inside
  the 48 hour window, visited strongest first (index order breaks ties,
  so runs stay deterministic).
- A pair proposes merging its two groups. The merge happens only when
  the groups are coherent: the **mean similarity over every cross pair**
  (pairs outside the window count as 0) reaches 0.20.
- For two singletons the mean is the pair's own similarity, so the pair
  rule is exactly what it was. What the guard removes is transitivity:
  a bridge is similar to one member of each group and to almost nothing
  else in them, so the cross mean stays under the floor and the weld is
  refused. The bridge can still join a single group it is broadly
  similar to, or stand alone.
- The floor sits below the pair threshold because a genuine member is
  rarely similar to *every* other member of a growing cluster; what it
  must not be is similar to only one.

Near-duplicate collapse (SimHash), reporting lineage, ranking, and the
time window are untouched. `.github/workflows/pipeline.yml` and `web/`
were not touched.

## Before and after

Reproduction set (8 screenshot items + 2 bridge items), cluster
composition:

- **Before (single linkage):** 3 clusters, the largest
  [Anadolu, DOJ Huntington plea, drug-trial wire item, Nikkei, DOJ chip
  plea, Axios, FT] — two events welded, Duterte one link away.
- **After (coherence guard):** 4 clusters —
  [Anadolu, Nikkei, Axios, FT] (the Nvidia story, intact),
  [RTÉ, BBC Asia] (the Duterte trial),
  [DOJ Huntington plea, DOJ chip plea, drug-trial wire item] (a bounded
  court cluster, welded to nothing),
  [Washington Post Politics] alone (it was borderline under the old code
  too: best pair 0.213).

Offline dry pass over the bundled demo corpus (`pipeline.run --demo`,
run against a HEAD copy for "before" and the working tree for "after"):
identical output — 3 events published (coal treaty, central bank rates,
river floods), each with 2 sources, before and after. No regression on
genuine same-event grouping.

Regression tests added to `app/tests/test_cluster.py`, built from these
very examples:

- `test_screenshot_events_stay_separate` — the 8 screenshot items form
  the Nvidia cluster (Anadolu, Nikkei, Axios, FT together), the Duterte
  pair alone together, and the Huntington plea alone.
- `test_bridge_items_cannot_weld_unrelated_events` — with both bridge
  items added, no cluster mixes the Nvidia core with the Duterte pair,
  and the Huntington plea shares a cluster with neither event, however
  the bridges land; the genuine groups survive intact.

Full pipeline suite: **176 passed** (174 before, plus the 2 new tests).

## Honest residuals

- Pair-level merges between two same-genre press releases can still
  happen: the chip-smuggling plea and the Huntington plea are different
  events whose texts genuinely resemble each other (shared DOJ
  boilerplate), and their pair similarity (0.370) clears the pair bar on
  its own merits. The guard stops such pairs from *welding groups into
  multi-event stories*, which was the published defect; separating two
  boilerplate twins at pair level would need a signal TF-IDF does not
  carry (the event-defining entities differ, the genre vocabulary is
  what matches). Worth a future look, not claimed here.
- No live run was attempted from this environment: a live run spends
  the shared Gemini daily budget that the scoring-volume workstream is
  managing, and publishes nothing from here. The production proof is
  the next scheduled Actions run: its run report's cluster count and
  the published feed's Sources lists should show no multi-event
  stories of this shape. The fixture proof above stands in until then.
- Story arcs (`arcs.py`) link *events across days* with their own
  thresholds; that is a separate surface from a story's Sources list
  and was out of scope here.
