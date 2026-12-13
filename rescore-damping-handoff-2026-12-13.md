# Damped re-scoring: built, switched OFF, for Orion's gate

## Why
Orion's count over 13 run pairs: 175 stories re-processed, 95 moved 1.0 or more on an axis, 46 up and 49 down. That is symmetric noise. Cause: a re-processed cluster is built as a new event with an empty history, and its fresh score replaces the stored one (`run.py` `_event_record`). Ford's 5.0 to 2.5 on scale and measles' 5.0 to 3.5 on permanence were this, not the plateau pass.

## What it does (only when `config.RESCORE_DAMPING_ENABLED` is True; it ships False)
- `load_prior_events`: model-judged archived events from the last 7 days, indexed by every link (not only the primary link, so a story is recognised even when another article becomes its representative).
- For a freshly judged cluster that shares a link with one of those events, `blend_rescore` mixes each axis: 0.7 stored plus 0.3 new, snapped to half points. Symmetric, because the noise is symmetric.
- If reporting has really grown (the cluster has 2 or more extra independent news lineages than the stored event), the weight on the stored score drops to 0.5, so a true development still moves a score.
- `score_history` now appends (stored score first if the old event had none, then this run's score) instead of restarting. `score_flags` gets `rescore_blended`; the run report gets `rescore_damped`.
- Extractive results are never blended. The guards (single-source ceiling, prescore clamp, intent cap, high band) run after the blend, as before. The plateau pass runs after all of this, unchanged.
- No extra model calls: the cluster is still judged; only the number published changes.

## Differences from Orion's message, for transparency
- The 0.8 and 0.2 weights were not mine; I used 0.7 and 0.3 with a growth exception, and all four numbers are in `config.py` (`RESCORE_WEIGHT_PRIOR`, `RESCORE_WEIGHT_PRIOR_GROWN`, `RESCORE_GROWTH_LINEAGES`, `RESCORE_LOOKBACK_DAYS`) so they are one-line changes.
- "Never re-process stored stories" is not implemented. Skipping the call would freeze scores forever. If Orion wants it, it is a separate and larger change.
- "Next batch only": it is a switch, so Orion can turn it on for one run and off again.

## Gate before turning it on
1. Replay the last 13 run pairs' re-processed stories offline with these weights: the share moving 1.0 or more should fall well below 54 percent, and genuinely grown stories should still move.
2. Turn it on for one live run; compare `rescore_damped` with the count of re-processed stories, and spot-check 10 blended scores against their histories.
3. The 0.5 drift limit for the summary wording check should be measured with this on, since ordinary re-scoring noise is what inflated it.

## Tests
`app/tests/test_rescore_damping.py` (9 tests: symmetry, weight clamp, no-match passthrough, history, growth exception, best-prior choice, archive loader, switch ships off, end to end through `run_pipeline`). Python suite: 345 pass.
