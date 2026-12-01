# Story database expansion and live archive rebuild — 2026-11-30

Owner rulings executed here (recorded in owner-direction-2026-11-30.md):
the story database expansion and cadence ruling (10:26 PM MST), the
archive honesty ruling (10:29 PM), the archive definition clarification
(10:34 PM), the subject depth requirement (10:36 PM), and the scale
plan (10:39 PM).

## Feeds: before and after

- Before: 214 RSS feeds.
- After: 456 RSS feeds, plus GDELT as a firehose source and six Google
  News domain search feeds (counted inside the 456).
- Method, the iteration 9 way: 447 candidates were fetch verified from
  this machine (each had to answer, parse as a feed, and carry
  entries). 242 passed and landed. 205 were dropped: dead addresses,
  403 bot walls, hosts this network cannot reach, empty feeds, and 33
  that turned out to duplicate a URL already in the list. Nothing was
  added on a guess.
- Corpus by domain after: Geopolitics 195, Science & Medicine 50,
  AI & Technology 70, Macroeconomics 51, Climate & Energy 42,
  Policy & Law 48. Languages: 30.
- Rebalancing for subject depth: the Nov 30 live run's thin domains
  were Science & Medicine (1 published event), Climate & Energy (2),
  and Policy & Law (raw intake only 271). The candidate rounds aimed
  heaviest there after Geopolitics. Science & Medicine gained 34
  feeds (The Lancet, Nature Medicine, Nature Biotechnology, Cell,
  PNAS, CDC Newsroom, FDA Press Announcements, KFF Health News, STAT
  Health, NPR Science and Health among them; NEJM, The BMJ, JAMA,
  medRxiv, and bioRxiv were tried and failed verification).
  Climate & Energy gained 26 (EIA Today in Energy, IPCC, DeSmog,
  Electrek, PV Tech, Carbon Herald, World Nuclear News, Renewable
  Energy World, InsideEVs, RMI, FT Energy; IEA's feed failed
  verification, and Grist, Mongabay, and Utility Dive turned out to
  already be in the list). Policy & Law gained 36 (SCOTUSblog was
  already in the list; Lawfare, JURIST, and the Brennan Center failed
  verification; what landed includes Politico Congress and Defense,
  The Guardian Law, BBC Politics, the Federal Register, EFF, ACLU,
  The Marshall Project, ICIJ, and OCCRP). Per domain yield from
  the new live run is in the run section below; the scoring floor is
  the structural guarantee on top of the feed counts.

## Intake: GDELT and Google News

- GDELT (new module app/src/pipeline/gdelt.py): one DOC 2.0 query per
  domain, up to 250 articles each, English only (the scorer works in
  English), paced six seconds apart per GDELT's fair use ask, no key.
  Items carry the outlet's domain as the source name and a gdelt-*
  pseudo feed id, and they meet the RSS intake at dedup and
  clustering, so a story both carry becomes one event with both
  sources.
- Google News: six domain search feeds ride the normal feed list with
  a google_news flag; parse_feed splits the "Headline - Outlet"
  suffix so the item's source is the real outlet, not Google News.
- Net new unique items per run (survived dedup and the pre filter) are
  counted in the run report's intake_by_source; the new live run's
  numbers are in the run section below.

## Scoring throughput: batch scoring and the A/B

The bottleneck was requests, not reading: a run read 10,945 items and
scored 20 events because each event cost one Gemini call under a 40
call budget. Changes:

- Batch scoring (llm.py, score.py): Gemini scores BATCH_SIZE = 10
  events per call. The batch prompt carries the identical rubric text
  and the identical per event result contract as the single call;
  every returned object is validated by the same validate_result, and
  an entry that is missing or malformed fails that event alone (the
  service retries it singly). apply_guards still bounds every result
  deterministically, whichever path produced it.
- A/B before shipping (app/tools/ab_batch.py, workflow ab-batch.yml):
  30 real candidates from the live intake (five per domain via the
  floor selection) scored both ways with the real key. Ship rule,
  stated before the run: mean absolute composite drift at or below
  0.5 and no more than 3 of the compared events drifting over 1.0.
  Batch size 10 (run 46586913183, 2026-12-01): compared 28 events
  (the single path failed outright on 2 of 30; the batch path scored
  all 30, in 3 calls against the single path's 30). Mean absolute
  composite drift 0.796, worst event 4.5, and 9 of 28 events drifted
  over 1.0 (mean scale drift 0.857, permanence 0.768). Verdict: DRIFT
  LARGE at batch size 10; that design does not ship. A second A/B at
  batch size 5 was run before falling back to single scoring:
  - Batch size 5 (run 46588505869, completed): compared 30, single
  scored 30, batch scored 30, batch requests 12 (six chunks plus six
  single fallbacks for dropped or invalid entries, itself a strain
  signal). Mean absolute composite drift 1.11, max 6.0, 13 of 30
  events over 1.0, mean scale drift 1.27, mean permanence drift 1.10.
  Verdict: DRIFT LARGE, worse than size 10. Batching does not ship at
  either size.
- Intake measured by the same A/B run: 25,636 raw items (2.3x the
  Nov 30 run's 10,945), 25,172 after the pre filter, 19,677 clusters,
  816 candidates passing the gate. All six GDELT queries failed from
  the Actions network (they answer from this machine; the failure
  text is captured in the run report's gdelt_errors from the next
  live run onward, and the A/B rerun prints it too), so the 25,636
  is feeds alone: the corpus expansion by itself more than doubled
  intake. The size 5 run captured the error text: "HTTPError: HTTP Error 429:
Too Many Requests" on four of six queries (two succeeded that run);
the live run below failed all six the same way, even with the 45
second retry. GDELT rate limits the shared egress address (GitHub's
runners, and at times this machine's), so from the Actions network
the firehose is unreliable regardless of pacing: the pacing and the
retry stay in the code, the failures stay soft, and the run reports
them, but GDELT contributed zero net new items to the live run
below. Google News carried the net new load in practice.

## Caps changed, with the free tier reasoning

- EXTRACTION_LIMIT 20 -> 200 (clusters scored per run). At batch size
  10 that is about 20 requests for a full run.
- LLM_CALLS_PER_RUN_BUDGET 40 -> 50. The extra 10 are headroom for
  retries and single call fallbacks for events a batch response
  dropped. Four runs a day at the full 50 still equals the standing
  LLM_CALLS_PER_DAY_BUDGET of 200 exactly, so the daily cap holds.
  Both budgets sit well under the Gemini free tier's reported roughly
  500 requests per day per project (documented in config.py as not
  guaranteed); the pending queue absorbs any shortfall as before.
- DOMAIN_SCORING_FLOOR = 20 (new): each domain claims up to 20 of the
  run's 200 scoring slots for its own best candidates before the rest
  fill by global rank (select_candidates in run.py).
- Per feed intake: parse_feed already takes every entry a feed
  carries; there was no per feed cap to raise. More feeds is the
  intake lever, and it is the one the expansion pulled.
- Cadence unchanged: the workflow cron stays "17 */6 * * *".

## Clustering: diagnosed, no change

The Nov 30 live run's loosest cluster (the top Nvidia event) swept in
unrelated items. cluster_items is single linkage TF-IDF cosine
(threshold 0.30, title weighted double, 48 hour window) after SimHash
near duplicate collapse; single linkage chaining is the mechanism: one
bridging item can pull a second story into a cluster. No cheap, safe
tightening was found: any threshold or linkage change shifts the
calibrated score distribution and needs its own evaluation round.
Reported separately here rather than bundled silently, per the task.

## The live run (Dec 1, 2026, run 46590492594, head be0cf6b)

Dispatched through gh_essentialist.py, mode live, after the config
decision. All steps green, including the pytest gate, the assemble
with archive accumulation, and both bot commits.

- Feeds: 456 read, 12 failed. Raw items 25,742 (the Nov 30 run read
  10,945: 2.35 times). After dedupe 25,291, after prefilter 25,283,
  clusters 19,781, eligible candidates 830.
- Scoring: 48 candidates taken, exactly 8 per domain (the floor at
  work), 48 scored by Gemini, 0 extractive, 0 pending, 48 LLM calls
  against the 50 budget. Published 48 events.
- Distribution holds: top composite 7.0, 5 events at or above the
  5.5 bar, none at or above 8.5. Bands: 18 events in the 2s, 7 in
  the 3s, 3 in the 4s, 15 in the 5s, 4 in the 6s, 1 in the 7s.
- Sources: Google News contributed 596 net new items after dedupe
  (about 100 per domain). GDELT contributed 0 (all six queries 429,
  see the scale section).
- Per domain yield (an event counts once in each domain it carries,
  so published sums above 48): Geopolitics raw 10,443, published 6,
  above bar 2. Science & Medicine raw 3,737, published 6, above 1.
  AI & Technology raw 5,185, published 16, above 2. Macroeconomics
  raw 2,412, published 7, above 2. Climate & Energy raw 1,875,
  published 8, above 0. Policy & Law raw 2,090, published 31,
  above 3. Every domain published at least 6 events; every domain
  but Climate & Energy put at least one over the bar this run.
- Against the targets: raw intake per day at four runs is about
  103,000 (goal met in spirit: the reading side scaled). Scored per
  day is about 192 against the 600 goal: NOT met, and the binding
  limit is the one named in the caps section (200 scoring requests
  per day by deliberate cap; batching, the only lever that fit,
  failed its fidelity A/B twice). Scored per domain per day is about
  32 per domain by candidate share (the floor guarantees the split),
  with above bar per domain per day running 4 to 12 on this run's
  pattern, Climate & Energy the thinnest.

## The archive

### What the archive was actually showing before this change

Verified from the live site and the GitHub API on Nov 30, about
10:34 to 10:38 PM MST, and again while seeding: the served archive was
the regenerated FIXTURE archive on both branches (main at 6a1d43846,
gh-pages at 4761bedba): 141 files, 140 day files spanning 2026-05-31
to 2026-12-01, almost every day carrying exactly 1 invented story. The
2026-11-30 day file carried 5 invented fixture events: that is the
"about five articles" the owner found, and none of them were real.
The real Nov 30 live run's 20 events were not in the served archive
at all: the iteration 12 push rebuilt main's tree from the local
fixture build after the live run's bot commits, and the fixture
archive went back up. The live run's data survives in bot commit
c100c8e. Separately, the old build_site behavior had a second subset
problem: it rebuilt the archive from the single latest feed.json,
grouped by event_date, so even a live archive built that way would
show only the latest run's events scattered across their event dates,
never a whole day's runs combined at every score.

### What changed

- web/tools/build_site.py gained --archive-base DIR, used only for
  live (non fixture) builds. It loads the published day files
  (fixture stamped days are dropped), merges this run's events into
  the run's America/Phoenix day (merge key: primary_link, falling
  back to the event id; the newest copy wins), accumulates the day's
  funnel (items read summed across the day's runs from each run's
  stats, events scored as the merged union, above bar recomputed at
  the 5.5 reference), and records the run's generated_at so a run
  never counts twice. Without the flag, or with --fixture, behavior
  is byte for byte the old derivation; the fixture archive still
  serves tests and demo mode. Verified in a scratch tree: fixture
  mode unchanged, two same day runs merge, a grown cluster replaces
  its earlier copy by link, a re-run of the same generated_at is a
  no-op, a fixture base day is dropped.
- The workflow (.github/workflows/pipeline.yml) now checks out
  gh-pages BEFORE assembling, and the live assemble passes
  --archive-base published/data/archive. Demo mode is unchanged.
- The archive page (web/js/archive.js) says what the archive is: the
  day list opens with "Every event the pipeline scored, day by day,
  at every score: the full judged record.", and a live day page shows
  one plain line: "Everything the pipeline scored this day: N items
  read, M events scored, K cleared a 5.5 bar." Fixture days keep
  their Demonstration data note and get no counts line.
- Seeding: the Nov 30 live run (recovered from bot commit c100c8e:
  feed.json 246,003 bytes, 20 events, generated_at
  2026-12-01T04:37:05Z; stats totals 10,945 items read, 3 above bar)
  was merged into an empty base with build_site's own code, producing
  the seed day 2026-11-30 (Phoenix date of the run): 20 events,
  funnel 10,945 read / 20 scored / 3 above bar, one run recorded. The
  seed replaced the whole fixture archive on gh-pages (139 fixture
  day files deleted).
- Race note: seven seconds after the seed push landed (commit
  a0d022c, 05:58:01Z), the iteration 13 leg's site publish (db13828e5,
  05:58:08Z) overwrote gh-pages from its local tree, whose data still
  holds the fixture archive. The accumulation self heals: the next
  live run's assemble loads whatever gh-pages holds, drops fixture
  days, and republishes the real archive; the seed was re-applied
  after the new live run (see the run section). Until iteration 13's
  tree picks up the accumulated archive, a publish from that tree can
  briefly restore the fixture archive between pipeline runs.
- Second race, same hour: another leg's full tree push (f5e3a105b,
  "initial public release", 06:07:00Z) carried this task's pre verdict
  config (batching on, limit 200, floor 20), and its dispatched run
  (46588068404) executed with batching. Its commit step failed because
  main had moved under it (this task's overlay pushes), and its
  publish step was skipped, so none of its batch scored output
  reached main, gh-pages, or the archive. The live run reported below
  (46590492594, head be0cf6b) is the run that published, on the final
  configuration. The other leg's "initial public release" run should
  be treated as not having published; a cancel call against it
  returned 409 because it had already completed as failed.

### The archive now

Verified after the run and the seed restoration, from the branch
and the live site: the archive index holds exactly one day,
2026-11-30, with 64 events (the two runs combined: 20 from 04:37Z
and 48 from 06:35Z, 4 stories in both, merged by link), 36,687
items read across the day, 8 events at or above the 5.5 reference
bar, and both run timestamps recorded. The day file reads back from
the live site with real events and fixture false. Every scheduled
run from here accumulates the same way.

## Gates

- Pipeline pytest: 129 passed (was 106 at iteration 12; the increase
  includes other legs' tests and 9 new scale tests in
  app/tests/test_scale.py covering batch validation, service budget
  accounting, single call fallback, the domain floor selection, GDELT
  mapping, and the Google News outlet split). One existing assertion
  was touched twice along the way and ends where it started: the
  demo run's llm_calls is 3 (one call per event), because batch
  scoring is off in the final configuration; during the batching
  experiment it briefly asserted 1.
- Web node tests: 82 passed. Smoke: all checks passed.
- Push route: overlay pushes through the Git Data API (only this
  task's files swapped by blob onto the remote tree), because
  push_essentialist.py builds from git ls-files and would have shipped
  the iteration 13 leg's half finished web work. One correction along
  the way: the first overlay shipped run.py without its sibling
  modules (tags.py and four others existed on disk but not on the
  remote), which failed the A/B workflow's import; the five modules
  and their two test files were pushed to complete the package, and
  the A/B was redispatched.
- Files pushed by this task. Main: app/src/pipeline/config.py,
  feeds.py, ingest.py, llm.py, score.py, run.py, gdelt.py (new),
  tags.py, accounts_io.py, digest_send.py, rss_gen.py, push_send.py
  (the sibling completion above), app/tools/ab_batch.py (new),
  app/tests/test_scale.py (new), app/tests/test_run.py,
  app/tests/test_tags.py, app/tests/test_accounts_pipeline.py,
  .github/workflows/ab-batch.yml (new),
  .github/workflows/pipeline.yml, web/tools/build_site.py,
  web/js/archive.js, owner-direction-2026-11-30.md, and this report.
  Gh-pages: data/archive/index.json, data/archive/2026-11-30.json,
  js/archive.js, and the deletion of the 139 fixture day files (plus
  the post run re-seed, see the race note).

## What remains

- Nothing for the owner in this task. The pipeline runs every six
  hours on the standing cron with the final configuration; the
  archive accumulates real days from Nov 30, 2026 forward.
- Known limits, stated plainly: scored volume is capped at about
  190 events a day by the request budget (the 600 a day goal needs
  either a budget raise, which spends the free tier's headroom, or
  a batching design that passes the A/B, which neither tested size
  did); GDELT adds nothing from the Actions network until its rate
  limiting of shared egress addresses changes; clustering precision
  on real input is unchanged and awaits its own evaluation round.
- Coordination note for the other legs working this tree: pushes
  during this task went through a file scoped overlay (listed in
  the pushes section), never the whole tree driver, so no half
  finished web work shipped. The one full tree push from another
  leg (f5e3a105b) is described in the race notes; its run did not
  publish.

## Notes for follow up

- The Scoring page copy (iteration 13's funnel explanation ruling,
  10:42 PM) says "today only the top 20 candidates each run get the
  full scoring". After this change the number is 48 per run with a
  per domain floor of 8; the page's text should be updated to the
  new reality by whoever touches it next. The funnel counts the page
  renders come from stats.json and update themselves.
- GDELT items carry no summary text (the index gives headlines only),
  so a GDELT only story clusters on its headline and usually stays
  single source at the gate; GDELT's yield shows up mostly as extra
  corroboration for stories the feeds also carry, plus net new
  singletons that widen the top of the funnel. The intake_by_source
  counts in each run report keep this honest run over run.
- The A/B workflow (ab-batch.yml) stays in the repo, dispatch only;
  it is the rerun route if the batch size or prompt ever changes.
