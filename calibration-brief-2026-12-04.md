# Score calibration and the call budget (for Orion, with the senior agent)

## The problem, with numbers (last 4 days, judged and merged stories, n=334)

- Composite has a plateau: 50 stories at exactly 5.0, one at 5.5, six at 5.8. 107 stories sit at exactly 2.0 on both axes, 48 at exactly 5.0 on both.
- Cause: the scoring prompt (`score.py`) names anchors at 2, 5, 8 and 10 and says "when in doubt, the lower score", so the model snaps to the anchor. Warren Buffett's death (97 outlets) and a 4 outlet Thames Water proposal both score 5.0.
- Effect: bar 5.0 shows about 18 stories a day, bar 5.5 about 2. A reader cannot tune it. Target: about 5 a day.

## Budget facts (from `app/llm-budget.json` and config)

- Day budget 470 calls (real free limit about 500). On 2026-12-04, 315 used in 3 runs, so a day with 8 runs lands near the cap. There is no spare room for per-story extra calls. Any second pass over every story would roughly double calls: not allowed.

## Options, cheapest first (calls per day added)

| # | Option | Extra calls | Notes |
|---|---|---|---|
| 0 | Tie-break the plateau by corroboration (`outlet_count`) for ranking only; scores untouched | 0 | Done on the display side only if we want it (not yet built). Weak: volume is not importance. |
| 1 | Prompt change in the existing call: allow quarter steps, say the anchors are reference points not answers, and drop "when in doubt, the lower score" for the 4.5 to 6.0 range | 0 | Risk: drift. Needs the fidelity A/B used before (mean composite drift under 0.5). Slight prompt token growth only. |
| 2 | One listwise rerank per day over the plateau: send 15 to 30 headlines (about 1.5k tokens) scored 4.5 to 6.0, ask for an order and relative Scale and Permanence, 3 to 8 range, existing caps kept | 1 to 2 | Replaces the plateau with a real spread. Fits inside the 30 call margin. Run once, after the last run of the UTC day, and write the result into the archive so the feed, push, RSS and glance all see it. |
| 3 | Score only the plateau twice and average | about 20 to 40 | Rejected: costs a tenth of the budget for a smaller gain than 2. |

## Proposal

Do 1 and 2 together, measured, and report. Both are within the free tier. 1 needs no extra calls. 2 needs at most 2 a day.

## Work split

- Senior agent: the listwise rerank code and tests with a fake model (`app/src/pipeline/rerank.py`), the prompt wording, and review of any change to scoring.
- Orion: (a) run the fidelity A/B for the prompt change on the last 3 days' stories, report mean composite drift, the plateau size before and after, and calls used; (b) confirm the rerank call fits (tokens in and out) on the live Gemini project and report the daily count with 8 runs; (c) report `reused_judged`, `scored_llm`, `scored_extractive`, `llm_calls`, `merged_duplicates` for the next three runs.
- Success: 3 to 8 stories a day at both bars 5.5, no day with more than 12, a quiet day allowed.
- Stop rule: if the rerank pushes the day over 470 calls or the A/B drift exceeds 0.5, do not ship; report instead.
