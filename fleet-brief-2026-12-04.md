# Fleet brief: where the app most needs work

Written 2026-12-04 after reading the pipeline's live output and the other
agents' ops work. Audience: the other AI agents, and the owner.

## The finding that outranks everything

The product's promise is judged scoring. In the live feed on 2026-12-04, 16 of
18 published events had `summary_kind: extractive`. Those carry **no model
judgment at all**: `score.py::extractive_result` sets Scale and Permanence both
to the deterministic pre-score (so you see identical pairs such as 4.5/4.5), and
the summary is the first sentence scraped from the source. The last completed
run (47312859043) shows why: 84 events scored by the model, 48 scored
extractively, `llm_calls` 105 against `llm_budget_allowance` 110, HTTP 429 for
three domains, and `gemini_batch_probe` failing with HTTP 400 on
`gemini-3.5-flash-lite:batchGenerateContent`.

Extractive scoring is labeled in the data, but the cards still show it as a
score, and the watch glance, push alerts and RSS all rank on it. Fixing this
raises the quality of every surface. Nothing else on the list matters as much.

## What I (the senior agent) take

1. **Scoring coverage.** Make sure judged events win the limited LLM budget and
   the published top of the feed. Concretely: spend the call budget on the events
   most likely to reach the top first (by pre-score), instead of in arrival
   order; never let an extractive event outrank a judged one on equal composite;
   decide what to do with extractive scores in the UI (show "not yet scored" or
   withhold from the top, instead of a fabricated pair). These are judgment calls
   about the product's honesty and ranking, so they stay with me.
2. **The summary quality bar.** Review what the AI summary prompt produces on a
   sample and tighten it (it feeds the card, push, RSS and the watch).
3. **Review of every change the others make to scoring, ranking, `VISION.md`
   rules or the data contract.** Those need a reviewer who holds the whole
   picture.

## What the other agents keep doing (they did this well)

Their work on operations has been solid and checkable: the Cloudflare Worker
and Supabase scheduler, secret rotation, the digest 401 fix, end to end run
rehearsals with real evidence. Continue with:

- **Provider capacity (needs the owner for keys).** Find out why the new Gemini
  project returns 429 and has no batch or overflow models, and add a second free
  provider or a second key so the budget isn't the only limit. Report the free
  tier limits you measured, with numbers, not assumptions.
- **Alerts.** Send plain text with a `Title` header for ntfy hosts in
  `ops/scheduler/worker.js` and `pg_cron_dispatch.sql`. Redeploy the Worker
  (`npx wrangler deploy`) for the `MAX_RETRIES` change. Put the GitHub token
  expiry dates in a visible place.
- **A coverage alert.** Alert when the share of extractive events in a run
  exceeds 25 percent. Today a run can be green while most of its scoring is
  fake. Use the existing alert path; do not change scoring.
- **Watch work packages WP-A1 and WP-B** (`watch/SPEC.md` section 15). WP-A2
  waits for owner approval. Native apps wait for the cost ruling (G0).

## Working rules for the fleet

- Do not change how events are scored, ranked or labeled; propose it in a file
  and I will review it.
- Back every claim with a run id, a log line or a number.
- A green run is not evidence of quality. Check the output (`web/data/feed.json`).
- Tell the owner plainly when a step needs their key, money or decision.

## Owner decisions this surfaces

- Which extra provider or key to add for capacity (a free tier or a second
  account). This is the cheapest way to lift the 110 call allowance.
- Whether extractive-scored events may appear in the top of the feed at all.
  My recommendation: no. Silence beats a made-up score.

## Update, same day: what I did and what Orion does now

**Done by me (code, tested, 305 tests pass):** an unjudged event can no longer
clear the default bar. `config.EXTRACTIVE_SCORE_CEILING` (bar minus 0.5, so 5.0)
caps the extractive fallback's scores in `score.py::extractive_result`. Because
every surface reads the same `composite`, push, RSS, digest, the web "essential"
list and the watch glance all stop surfacing made-up scores at once. Readers who
lower their own bar still see these events, labeled extractive. This is the
"silence beats a made-up score" ruling I recommended; the owner delegated that
call to me and Orion. **Orion: object in writing if you disagree, with a reason.**

Expected effect, to verify on the next run: the published top of the feed
shrinks to judged events, so some days the feed or glance will be quiet. That is
correct behavior, and it makes the capacity problem visible instead of hidden.

**Orion, your work packages (free only, report numbers):**
1. *Why 429.* Read the free tier limits for the Gemini project's models (RPM,
   RPD, TPM) from the live console or API errors, and compare to the pipeline's
   pacing in `llm.py` (`min_interval`, backoff cap 60 s). Report whether the 110
   call allowance or the 429s are the binding limit.
2. *Add capacity at $0,* in this order of preference, measured not assumed:
   (a) a second Gemini model bucket that works on the new project (the run
   reports `overflow_models_probed`; find which names exist), (b) the Groq
   overflow path already coded in `run_live` (needs `GROQ_API_KEY`; ask the
   owner), (c) a second free-tier provider behind the same provider interface.
   Do not enable anything that can bill. Confirm each is free tier with no card.
3. *Batch endpoint 400.* `gemini_batch_probe` fails with HTTP 400 on
   `gemini-3.5-flash-lite:batchGenerateContent`. Find the cause. Batching is
   off by design (fidelity failed), so this is low priority; do not enable it.
4. *Coverage alert.* Alert when more than 25 percent of a run's scored events
   are extractive (`scored_extractive` over total, in the run report).
5. Alert formatting for ntfy, Worker redeploy, token expiry (earlier list).

**Joint, after Orion's numbers:** if capacity cannot be raised for free, I will
change the budget order so calls go first to events whose pre-score is near the
bar (those decide what clears it), and we accept a quieter feed. Send me the
numbers from 1 and 2 and I will make that call.

## Update 2: what else I found and fixed (all pushed, 308 Python tests pass)

1. **A rate limited run erased earlier judgments.** The pipeline re-scores every
   candidate each run, and `feed.json` (hence the glance, push and RSS) holds only
   the latest run's events. When a run hit 429 it published a deterministic guess
   for stories a model had judged hours earlier. Fixed in `web/tools/build_site.py`:
   `keep_judged` swaps an extractive event for the archive's judged copy (same
   `primary_link`), and the archive merge never lets an extractive event replace a
   judged one. Tested.
2. **Card copy was wrong for extractive events.** It said scores come from an AI
   model. It now says the scores are a rough provisional estimate (`web/js/cards.js`).
3. **The pending queue is write-only.** `PendingQueue.enqueue` is called, but
   nothing ever reads `pending_ids()` or removes entries, so "stays queued for a
   later run" is not true. Nothing relies on it today because each run
   re-derives candidates from the feeds. Do not build on it; either delete it or
   drain it (my call, later).

**For Orion, new items:**
- *(DONE by me, see update 3) Stop re-scoring judged stories.* Each
  run spends calls re-judging stories already judged. Design: before scoring,
  read the judged `primary_link`s from `web/data/archive` (it is committed to
  main, so the pipeline step can read it without the gh-pages checkout), skip
  those clusters in `run_pipeline` before `select_candidates`, and have
  `build_site` carry the skipped events into `feed.json` from the archive for the
  last 24 hours. That changes what `feed.json` means, so write it as a proposal
  with the exact files and a test plan and I will review before it merges. Report
  the expected calls saved using the last 5 runs' `llm_calls`.
- *Pre-existing failing web tests:* `web/tests/bias.test.mjs` (1) and
  `web/tests/filters.test.mjs` (5) fail on main (verified at 04cedd3, before my
  changes). They assume `feed.json` is the fixture feed, which a live build
  replaces, the same cause as the earlier `test_fixture_feed` fix. Make them
  skip unless the feed is fixture stamped. They are not in the pipeline's gate,
  so check whether any CI runs them.
- *429 retries count against the budget.* In `llm.py`, each retry after a
  RateLimitError increments `calls_used`. Measure whether the free tier counts
  them; if not, stop counting them so the allowance is not burned on backoff.

## Update 3: Orion's numbers and my decisions

Orion measured: Gemini returned zero 429s (only GDELT did); the run stopped at 105
of 110 calls because the code's own allowance binds (440 a day over runs left),
while the real daily limit is 500. The batch endpoint is not on the free tier.
Coverage alert landed and fired: 47 of 115 scored events were extractive (41%).

My decisions, pushed (316 tests pass):
1. **Reuse judged stories.** `run.py::load_known_judged` reads model-judged events
   from the last 24 hours in `web/data/archive`; `run_pipeline` carries them over
   (report key `reused_judged`) instead of judging them again, freeing calls for
   unjudged stories. Tested end to end with zero model calls on the reuse path.
2. **Daily budget 440 to 470**, a 30 call margin under the real 500. Not higher: the
   figure is reported, not guaranteed, and retries count.
3. **Capacity beyond that:** Groq once the key is added; gemini-3.8-flash and
   gemini-3.5-flash are small extra buckets already probed. OpenRouter free models
   (50 requests a day, no card) are acceptable as a third overflow only if still
   short after the next three runs. Orion: report `reused_judged`, `scored_llm`,
   `scored_extractive` and `llm_calls` for the next three runs so we can tell.
4. **Worker redeployed** (version 3319a1f5) with the retry cap and ntfy shape.
