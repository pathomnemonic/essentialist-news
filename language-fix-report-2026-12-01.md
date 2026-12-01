# Language fix report (Dec 1, 2026)

Implements the pipeline half of the owner's language ruling (owner-direction-2026-11-30.md, Dec 1, 1:31 PM MST addendum) and the fix shape in iteration-24-language-note-2026-12-01.md. Scope was app/src/pipeline plus pipeline tests. Nothing under web/ was touched, nothing was pushed, and the live pipeline was not run.

## What changed

### app/src/pipeline/score.py

- New `translation_source_language(cluster)`: returns None when any of the cluster's items arrived in English (the ordinary case) or no language is recorded. Otherwise it returns the cluster's dominant recorded language: the most common item language, ties broken by language code so the answer is deterministic. It reads the language the feeds already stamp on every item (feeds.py through ingest.py onto the cluster), nothing new is detected or guessed.
- `build_scoring_prompt` and `build_batch_scoring_prompt` now instruct the model, in both prompt forms: write the headline and both summaries in English, and when the source material is in another language, translate it into English in your own words. This is what makes the translated path real: the one existing scoring call per event is now explicitly a translation call when the reporting is foreign.
- `extractive_result` is unchanged in behavior and documented with its new contract: the fallback copies the representative source's own words, so it is only ever valid for a cluster with English reporting, and its callers hold a no English cluster instead of calling it.

### app/src/pipeline/run.py

- `_ExtractiveFallbackService.score` and `.score_batch`: when the cluster's `translation_source_language` is not None, the wrapper returns None instead of the extractive fallback. The event is held, not dropped: the inner ScoringService has already written the payload to the pending queue on failure, so a later run with model capacity can score it and publish it marked as translated. The wrapper counts these holds on a new `held_language` attribute (its None is indistinguishable from a budget hold downstream, so the count has to live on the wrapper).
- The scoring loop in `run_pipeline` carries the same rule as an assembly level backstop: any result that still arrives as ("extractive", no English cluster) from any service is held and counted, never published.
- The run report gains `held_no_english`: the loop's backstop count plus both fallback services' held counts.
- `_event_record` now emits `translated_from` on every published event: the source language code (for example "es") for a model scored event whose reporting carried no English, and null for ordinary English events. Because a no English cluster can now only reach the record through a model score, a non null value always means the summaries are the model's English rendering of foreign language reporting.

## How the budget is respected

No new model calls exist anywhere in this change. A no English event costs exactly the one scoring call it already cost: the same call, with the prompt now demanding English output and translation. The daily ledger (app/llm-budget.json, cap 440 under the free ceiling, allowance spread across the four runs) is untouched, as are EXTRACTION_LIMIT, PHASE_A_EVENTS, and the overflow chain. The only budget visible effect is on failure: an event whose model call fails is no longer published for free via the extractive fallback; it waits in the pending queue and spends its call on a later run instead, which is the ruling's own trade (a held story over a foreign language card).

## Tests

New file app/tests/test_language.py, 9 tests:

- `translation_source_language`: Spanish only cluster returns "es"; the dominant language wins in a mixed Spanish and French cluster; any English item returns None; English only returns None.
- The scoring prompt pins the English and translation instruction.
- (i) An all Spanish two outlet cluster with a provider that always fails: the cluster is taken as a candidate, no event is published, `held_no_english` is 1, `scored_extractive` is 0, no Spanish text appears anywhere in feed.json, and the event sits in the pending queue (held, not lost).
- (ii) The same Spanish cluster with a stub provider answering in English: the event publishes with `translated_from: "es"`, `summary_kind: "llm"`, and the model's English summaries, with no Spanish in either summary field.
- (iii) English events are untouched: a model scored English event carries `translated_from: null`, and an English cluster whose provider fails still publishes through the extractive fallback exactly as before (`summary_kind: "extractive"`, `translated_from: null`).

Full pipeline suite, run the way the workflow runs it (from app/, with the repo venv): 196 passed, 0 failed. That is the previous 187 plus the 9 new tests; no existing test needed changing.

## Findings and notes

- Nothing in the code contradicts the defect note. The cause chain checks out exactly as written: cluster.py's own comment records that two reports of the same event in different languages share few tokens and rarely cluster together, and `extractive_result` built the card from the representative item's title and summary verbatim.
- One clarification of the note's wording: it says the Spanish event "had no model written summary, so the extractive path published" the source text. In the code the extractive path fires when the scoring service was attempted and every provider failed (or returned unusable output), not when an event was simply never scored; budget exhausted events already stayed queued. The fix covers the attempted and failed case, which is the one that published Eisenkot.
- Mixed language clusters are deliberately untouched, per the task scope: when a cluster carries any English item, summaries are written from the whole cluster as before and no marker is emitted. Cross language cluster merging (the note's deeper item, where the English version would win outright) is not attempted here.
- The marker names the cluster's dominant language. A cluster carried, say, mostly in Spanish with one Portuguese item is marked "es": the language the bulk of its reporting, and therefore its summary, was translated from.
- The card side of the ruling (a "Translated from Spanish" tag on the card's top row when an event's languages carry no English) is not in this task's scope; the feed now carries everything it needs: `translated_from` for the wording and `languages` for the condition.
- Side feeds (sidefeeds.py) were left alone: their Local and Ideas items carry their own lane summaries under the separate ruled side feed design, and nothing in them calls the extractive fallback.
