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
