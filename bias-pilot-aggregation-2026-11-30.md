# Bias pilot: aggregation (final)

Date: 2026-11-30. Project: Essentialist News.
Method: `bias-rating-system-2026-11-30.md` (nine point scale, positions
−4 to +4; published rating is the three model median; Agreed when all
three match, Near when the spread is one step, Split when a spread of
two or more steps survives round two). Raters: Claude Opus 4.6,
GPT 6.1 Sol, Gemini, each blind, from the same evidence packs
(`bias-pilot-evidence-2026-11-30.md`).

## Per outlet results

| Outlet | Claude | GPT | Gemini | Median | Published | Agreement |
|---|---|---|---|---|---|---|
| Reuters | Center (0, High) | Center (0, Medium) | Center (0, High) | 0 | Center | Agreed |
| The Guardian | Left (−3, High) | Left (−3, Medium) | Left (−3, High) | −3 | Left | Agreed |
| BBC News | Center (0, Medium) | Center (0, Medium) | Center (0, Medium) | 0 | Center | Agreed |
| Bloomberg | Slight Left (−1, Medium) | Slight Left (−1, Medium) | Slight Left (−1, Medium) | −1 | Slight Left | Agreed |
| NPR | Lean Left (−2, Medium) | Lean Left (−2, Medium) | Slight Left (−1, Medium) | −2 | Lean Left | Near |
| Al Jazeera | Slight Left (−1, Low) | Center (0, Low) | Lean Left (−2, Low) | −1 | Slight Left (after round two) | Near |
| Ars Technica | Center (0, Low) | Slight Left (−1, Low) | Slight Left (−1, Low) | −1 | Slight Left | Near |
| Associated Press | Slight Left (−1, Medium) | Slight Left (−1, Medium) | Slight Left (−1, Medium) | −1 | Slight Left | Agreed |
| STAT | Center (0, Low) | Center (0, Low) | Slight Left (−1, Low) | 0 | Center | Near |
| Financial Times | Slight Left (−1, Low) | Center (0, Low) | Center (0, Low) | 0 | Center | Near |

## Round two: Al Jazeera (resolved)

| Outlet | Claude R1 | GPT R1 | Gemini R1 | Spread R1 | Claude R2 | GPT R2 | Published | Agreement |
|---|---|---|---|---|---|---|---|---|
| Al Jazeera | Slight Left (−1, Low) | Center (0, Low) | Lean Left (−2, Low) | 2 steps | Slight Left (−1, Low) | Slight Left (−1, Low) | Slight Left (−1) | Near |

The two step round one spread triggered the design's disagreement
protocol. In round two, with the three round one readings shared,
both GenAI models independently returned Slight Left (Low). Claude's
reasons: public ratings for the English service converge left of
center without being strongly left; the documented language and
story selection evidence mostly concerns the Arabic service rather
than the English one; and Qatar state funding is a structural
concern whose direction on a left right scale is ambiguous, nudging
one step left of center but no further. GPT's reasons matched:
English service public ratings consistently indicate some leftward
lean, the framing research mainly concerns the Arabic service which
limits support for Lean Left, and state funding alone does not
establish a domestic left right position, though Center is less
consistent with the English specific ratings.

The published rating is the median position, Slight Left (−1). The
final spread across the panel is one step, so the agreement state
is Near. Al Jazeera is not a published split. Gemini did not take
part in round two; its round one rating stands in the record. All
three round one raters marked it Low confidence; the pack's story
selection and language evidence concerns mainly the Arabic service
while our feeds carry the English service, which is the substance
round two engaged with.

## Pilot bar check (final)

Bar (design section 6): at least 8 of 10 outlets within one step
across models after round one, and no more than 1 published split
after round two.

- Within one step after round one: **9 of 10** (every outlet except
  Al Jazeera, spread 2). First half of the bar: **met**.
- Published splits after round two: **0**. Al Jazeera, the only
  outlet that went to round two, converged on its median position
  (Slight Left) and is published as Near, not a split. Second half
  of the bar (no more than 1): **met**.
- After aggregation, 10 of 10 outlets sit within one step of each
  other; the single round one exception was resolved by round two.

**Pilot verdict: bar met.** The full table build proceeds on this
design.

## Outputs written

- `web/data/bias-ratings.json`: all 10 pilot outlets, keyed by
  feed id, each with the aggregate position and label, agreement
  state, per model ratings and confidences, country frame, opinion
  note where one exists, date rated 2026-11-30, cycle 1, and a
  breakdown link.
- `web/data/bias-breakdowns/<feed-id>.json` for each of the 10:
  verdict, each rater's label, confidence, and cited reasons in
  reader language, the aggregation detail, and the public evidence
  (pack sections 1 to 4, condensed). Gemini's reasons are marked
  `condensed: true` in its breakdown entries: its verbatim text was
  not recoverable at aggregation time, so its reasons restate the
  pack facts its rating rested on rather than quoting it. Claude's
  and GPT's reasons are condensed only for the no outside names
  rule (below).
- This report.

Feed id notes: BBC News uses `bbc-world`, The Guardian
`guardian-world`, NPR `npr-news`, and STAT `stat-news` (the flagship
feed ids in `app/src/pipeline/feeds.py`). Al Jazeera uses `aljazeera`,
its flagship feed id in feeds.py, for the English service our feeds
carry. Reuters, Bloomberg, and Associated Press have no direct feed
in feeds.py (their stories arrive via search feeds), so they use
name slugs: `reuters`, `bloomberg`, `associated-press`.

Al Jazeera's breakdown carries all three round one ratings (marked
round 1, condensed) and both round two ratings (marked round 2),
per the design's rule that round two ratings are shown where a
second round happened.

No outside names check: `bias-ratings.json` and all ten breakdown
files were grepped for the outside ratings sources' names and for
"Media Bias/Fact Check"; zero matches. Where a rater's reasons cited
those sources, the public line reads "independent public ratings"
with the substance kept and the names removed, per the design's
section 9 rule. Pack section 5 appears in no public file.
