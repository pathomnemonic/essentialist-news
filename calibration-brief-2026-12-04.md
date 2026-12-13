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

## Built (senior agent, 2026-12-04, after Orion's reply)

- `app/src/pipeline/rerank.py`: the plateau pass. Band 4.5 to 6.0 (judged and extractive), 25 stories a call, **hard cap 8 calls a day**, each story's new score limited to 1.5 per axis from its old one, every returned score re-run through `apply_guards`, extractive stories re-held at `EXTRACTIVE_SCORE_CEILING` afterwards. A story the pass cannot reach keeps its score; a failed call still counts toward the cap.
- Wiring (`run.py`): runs once a day, on the day's last run, after same-story merge. `_daily_allowance` holds 8 calls back from that run's allowance; the pass's calls are added to the ledger (`calls`), and the ledger gains `reranked` so a later manual run cannot repeat it. The run report gains `plateau_pass` (`band`, `calls`, `reranked`, `plateau_before`, `plateau_after`).
- Tie break (scores untouched, order only): composite, then outlet count, then date. Applied in `run.py`, the glance (`build_site.py`), push (`push_send.py`), the digest (`DigestEvent.outlet_count`, filled in `digest_send.py`), and both website sorts (`sortForFeed`, `sortEvents`).
- Tests: 334 Python (new `test_rerank.py`), web tie-break test. The 6 web failures are the old fixture ones.

## One thing to reconcile

Orion quotes a 440 call day. The code says `LLM_CALLS_PER_DAY_BUDGET = 470` since the Dec 4 decision (real limit about 500). Orion: confirm which figure your numbers used; the pass's 8 calls fit under either.

## Not built yet

The prompt change (option 1) waits on Orion's fidelity A/B, as agreed.

## Follow-up, 2026-12-13: what the default bars deliver now
Method: the latest version of every archived event on origin/main, grouped by event date; both Scale and Permanence at 5.5 or above.

| event date | events | both bars at 5.5+ |
|---|---|---|
| Dec 5 | 153 | 4 |
| Dec 6 | 183 | 5 |
| Dec 7 | 302 | 7 |
| Dec 8 | 293 | 7 |
| Dec 9 | 316 | 9 |
| Dec 10 | 272 | 5 |
| Dec 11 | 142 | 3 |

Mean over Dec 5 to 11: **5.7 a day** (range 3 to 9). That is the "about 5 a day" goal at the default bars, from the first plateau pass onward. Dec 12 is partial (1 so far) and is left out. Before the pass the same measure ran 10 to 21 a day (Nov 30 to Dec 4), which came from the earlier, hotter scoring regime, so the two ranges are not a before and after of the pass alone.

Recommendation: leave the default bars at 5.5 and 5.5. Do not lower them to 5.0 and 5.0 (about 60 stories a day at composite 5.0 and above). Re-check after a week of damped re-scoring, if Orion switches it on, since damping will move some stories across the bar. Caveat: this reads the shipped archive, not the run reports, so it counts what readers could see, not what was scored.
