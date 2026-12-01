# First live pipeline run: the site now serves real news

Date: 2026-11-30 (run executed 2026-12-01 04:36 to 04:41 UTC).
Project: Essentialist News (`~/workspace/slow-news`,
repo `pathomnemonic/essentialist-news`, public).
Site: https://pathomnemonic.github.io/essentialist-news/

## Dispatch route

`gh_actions.py` could not do this job: it is hardcoded to
`pathomnemonic/improv-itinerary` and has no dispatch command. A new
driver, `~/workspace/daybench-tools/gh_essentialist.py`, was written
on the same custom.github credential surrogate pattern. It dispatched
`.github/workflows/pipeline.yml` through the GitHub API
(`POST /actions/workflows/pipeline.yml/dispatches`, ref `main`,
inputs `mode: live`). HTTP 204.

## The run

Run 46576941131
(github.com/pathomnemonic/essentialist-news/actions/runs/46576941131),
head `8525e3267`. Conclusion: **success**. Every step green: test
gate, key check (passed on the stored `GEMINI_API_KEY`; `GROQ_API_KEY`
absent, not needed), pipeline run, assemble, commit to main
(`8525e32..c100c8e`), publish to gh-pages (`5585019..766d0b7`).

The pipeline step's own report, from the run log: 214 feeds read, 7
failed; 10,945 raw items; 10,841 after dedup; 8,229 clusters; 20
candidates; 20 scored by the LLM (Gemini), 0 by the extractive
fallback; 20 events published; 20 LLM calls.

## What the live site now shows, verified against the record

Verification did not rest on the run's self report:

- The GitHub Pages build record: latest build is commit `766d0b7c1`
  (this run's publish commit), status "built", finished 04:42:02 UTC,
  no error. Pages serves exactly that build.
- `data/feed.json` at that build: no fixture flag and no fixture
  note. `generated_at` 2026-12-01T04:37:05Z, the run's start. 20
  events. Zero `fixture.example` links anywhere; source URLs are real
  (dw.com, theguardian.com, aa.com.tr, tagesschau.de, and the rest).
- Score distribution, composite: 6.5, 6.2, 6.2, then 5.0 and below.
  17 of 20 events below the 5.5 bar, 3 above it, none at 8.5 or
  above. That is the calibrated shape: most below, a few above, the
  top band empty.
- Event dates run 2026-11-22 to 2026-11-30, the current news window.
  Top event: "Nvidia reinstates CEO Jensen Huang following brief
  resignation over security and espionage scandal" (6.5).
- `data/stats.json` at the same build: no fixture flag, same
  timestamp, totals 10,945 raw items, 20 events published, 3 above
  the bar.
- A per event file that only this run created,
  `data/events/f447990f51880012.json`, was read back from the live
  origin: a real event, `scored_by: "gemini"`, 24 outlets, composite
  5.0, real links throughout.

One tooling note: the text fetch of `feed.json` kept returning a
crawl taken at 04:42 UTC, in the same minute the Pages build flipped,
and showed the old fixture copy. The verification above rests on the
Pages build record, the branch content at the built commit, and the
fresh per event read from the live origin, which agree with each
other.

## Caveats, stated plainly

- Clustering is loose in places. The top cluster's link list mixes
  the Nvidia story with unrelated Duterte ICC trial items that share
  names and themes, and one event carries 61 counted lineages, which
  overstates its corroboration. The swap to real data is complete;
  cluster precision on real world input is the visible next quality
  question. No code was changed in this task.
- The run's `score_distribution_note` came back null, so the run log
  carries no distribution warning either way for this run.
- The archive the site serves is still the backfilled fixture
  archive; this run replaced the feed and stats, as designed. Live
  archive depth builds from here, one run at a time, on the existing
  six hour schedule.
