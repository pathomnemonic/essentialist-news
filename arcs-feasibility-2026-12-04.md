# Can we do story arcs from the data we have? (idea 3)

Short answer: not reliably today. Reliably in about a week of history, with four changes.

## What the archive shows (2026-11-19 to 12-04)

- Live arcs in the product: 0. `arcs.py` exists but nothing populates it.
- 837 unique events over about 5 days of archive.
- Multi-day groups by same-story match: 8 at the 0.65 threshold, 38 at 0.5. The 0.5 set contains false merges.
- Duplicates were the main pollution (same story, many outlets). Dedupe is now done (`dedupe.py`, committed 4ab2c1f), which makes arc matching trustworthy.
- About 16 to 21 stories per day clear the bar. That is not a "handful", which matters for the score-field and closing designs.

## Verdict

An arc needs the same story on two or more days with a story-level score. At 0.65 we get eight candidates in five days, enough for a demo, too few and too young for a hero surface. The mockup uses a real one (ICJ and Myanmar, 11-19 and 11-23).

## Work to make it real

1. Persist arcs in a file the pipeline reads and writes each run (like `llm-budget.json`). Today they vanish.
2. Create arcs from the deduped archive at match score 0.65 or higher, never lower; candidates at 0.45 are shown to no one.
3. Run model synthesis only for multi-day above-bar arcs, to write "still unknown" and "what would resolve this". A few calls a day, inside the budget.
4. Let history accumulate; revisit when the archive spans 14 days.
5. Quiet nodes ("nothing new in 10 days") need no model; they come from dates.

Owner of 1 to 3: me. Orion: report weekly the count of multi-day groups at 0.65.
