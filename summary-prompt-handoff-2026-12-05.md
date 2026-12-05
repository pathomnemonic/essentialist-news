# Handoff to Orion: stop summary_long from restating the short summary

**Owner ask (Mathews, 2026-12-05):** change the summary prompt so we do not rely on the reader-side workaround.

## The cause
`app/src/pipeline/score.py` lines 183 and 266 tell the model that `summary_long` should hold "the consensus facts first and in full". So the long text restates the short one by design. The card then shows the short summary and a "more on this story" section, and the repeated part showed up twice.

The workaround is `continuationText` / `mostlyRepeats` in `web/js/cards.js`, which drops long-summary sentences that repeat the short one. It is a heuristic, so it can still miss a paraphrase or drop real content.

## The change (prompt only, both copies at lines 183 and 266)
Replace the `summary_long` description with:

> "what a reader learns after the short summary, in your own words, several sentences: the background needed to understand why it happened and what it changes, and where sources differ when it matters. Do NOT restate anything already in consensus_summary; begin where it ends. No copied sentences."

## Before it lands: check the other readers of `summary_long`
Some places show `summary_long` on its own, with no short summary beside it: `web/js/pro.js:205` (plain-text export), the digest, `web/js/personalize.js:166` (matching text). A continuation-only text reads oddly there. Options: have those places print `consensus_summary` first and then `summary_long`, or keep a full `summary_long` and add a separate field. Orion to pick; my recommendation is the first (no new field, no extra cost).

## Gate (the drift bar from the calibration brief applies)
1. A/B on a sample of recent events: scores must not drift by 0.5 or more, since the prompt also carries the scoring fields.
2. Read 20 outputs: long text must not repeat the short one, and must still make sense after it.
3. Land the prompt, let a day of events turn over (older events keep old long summaries).
4. Only then remove `continuationText`'s repeat filter in `cards.js`. I have NOT removed it; old events still need it. Remove it in a later change, with its tests.
