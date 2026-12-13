# Lineage count capped at the outlet count

**Found:** the web test "built feed.json is valid" has long asserted `1 <= lineage_count <= outlet_count`, and the live feed fails it: 64 of 115 events claimed more independent reports than outlets (one cluster: 146 outlets, 567 lineages). Cause: `Cluster.lineage_count` counted groups of distinct articles, and one outlet publishing several distinct pieces on a story counted several times. One outlet was therefore able to corroborate itself.

**Fix (`app/src/pipeline/cluster.py`):** `lineage_count = min(groups, outlets)` and `news_lineage_count = min(news groups, news outlets)`. Test: `test_one_outlet_cannot_corroborate_itself`.

**Effect on today's feed (computed, not re-run):** no score changes. 7 events (all composite 5.0, 3 outlets, 4 to 6 claimed lineages) drop to 3 lineages; that crosses the high-band gate threshold (4) but none are in the high band. Labels derived from lineage_count (trust line, early-developing) can change on a few small clusters. For Orion: scores can only change for a cluster where claimed lineages passed a guard threshold that the outlet count does not; check `report` and the drift numbers on the first run after this lands.

**The failing web test** stays red on the currently published feed.json (it is the old data) and turns green after the first run with this change. The other 5 old failures were tests that hard-coded fixture numbers against the live feed; they now take their expected numbers from the files they read (`filters.test.mjs`, `bias.test.mjs`).
