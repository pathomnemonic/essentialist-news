# Panel bias rating system: design

Date: 2026-11-30 (owner ruling 10:53 PM MST).
Project: Essentialist News (`~/workspace/slow-news`).
Status: design only. No ratings exist yet; the pilot in section 6 runs
before any table is built.

## The ruling this implements

The owner reversed his 10:46 PM MST ruling the same evening. We do
not license AllSides ratings as our labels. Instead, our own AI panel
researches each outlet's bias, each model rates independently, the
ratings are aggregated across the panel, and strong disagreement
sends the outlet back for a second look instead of being averaged
away. The earlier design (`bias-labels-design-2026-11-30.md`) stays
on file as the fallback (if the pilot fails its bar, licensing is
the plan B) and as a cross check source. Its settled UI and data
model carry over unchanged; see section 7.

The panel is the standing quorum: GenAI's Claude and GPT models in
one chat via the model picker. Gemini joins when it is signed in,
making three raters. Two raters is a valid round; three is better,
and the agreement math below works for either.

Amended the same evening (owner rulings, 10:59 PM MST): the scale
is nine points, not five (section 1); every rating gets a public
per outlet breakdown showing how it was decided (section 7); and
no public surface ever names an outside ratings source (section
9).

## 1. The scale

Nine points (owner ruling, Nov 30, 2026, 10:59 PM MST, refining
the original five). Each point also carries a numeric position,
used only for aggregation (section 4); published labels are
always the words.

- **Strong Left** (−4)
- **Left** (−3)
- **Lean Left** (−2)
- **Slight Left** (−1)
- **Center** (0)
- **Slight Right** (+1)
- **Lean Right** (+2)
- **Right** (+3)
- **Strong Right** (+4)

Definitions, one plain sentence each, applied to news coverage
(story selection, framing, and language), not to any single
article:

- **Strong Left**: the outlet's news coverage consistently and
  strongly favors the left's framing, story selection, and
  vocabulary, and the right appears almost only as a subject of
  criticism.
- **Left**: the outlet's news coverage clearly favors the left's
  framing and story selection across topics and over time, with
  the other side covered mainly to be answered rather than heard.
- **Lean Left**: a detectable tilt toward the left in story
  selection and emphasis, while the other side's positions still
  appear regularly and are treated fairly.
- **Slight Left**: a faint tilt toward the left, visible in the
  aggregate pattern of story choice and emphasis rather than in
  any individual story.
- **Center**: no consistent tilt in either direction across a
  broad sample, with both sides' positions reported in their own
  terms. Center is a finding, not a default: an outlet with too
  little evidence is Unrated, never Center by assumption.
- **Slight Right**: a faint tilt toward the right, visible in the
  aggregate pattern of story choice and emphasis rather than in
  any individual story.
- **Lean Right**: a detectable tilt toward the right in story
  selection and emphasis, while the other side's positions still
  appear regularly and are treated fairly.
- **Right**: the outlet's news coverage clearly favors the
  right's framing and story selection across topics and over
  time, with the other side covered mainly to be answered rather
  than heard.
- **Strong Right**: the outlet's news coverage consistently and
  strongly favors the right's framing, story selection, and
  vocabulary, and the left appears almost only as a subject of
  criticism.

Three rules that keep the scale honest:

- **Rated within the outlet's home country context.** A British
  paper is rated against the British political spectrum, a German
  one against Germany's. The stored record names the country frame
  so a reader is never misled into reading a foreign Center as a US
  Center. Where an outlet publishes distinct national editions with
  visibly different tilts, each edition is its own rating row.
- **News and opinion desks are rated separately where they
  differ.** The primary rating is always the news desk, because our
  feeds carry news. Where an outlet's opinion or editorial side
  sits a step or more away from its news desk, the record carries a
  short opinion note ("news Lean Left; editorial board Left"), and
  the expansion shows the news rating, with the note available
  where the label is explained. One combined number for a split
  outlet is exactly the silent averaging this system exists to
  avoid.
- **Wire copy is the wire's rating.** A story carried from a wire
  service inherits the wire's rating in the coverage bar, not the
  carrying outlet's, matching how the pipeline already counts
  lineage rather than mastheads.

## 2. The evidence pack

Every rater works from the same assembled evidence pack for the
outlet. The pack is gathered once per outlet per cycle, from public
sources, and is stored with the rating; sections 1 to 4 are what
the reader sees in the breakdown (section 7), and section 5 stays
internal (section 9). Five sections:

1. **Ownership and funding.** Who owns the outlet, its funding
   model (advertising, subscription, public funding, state
   funding, a proprietor with stated politics), and any ownership
   driven editorial episodes on record.
2. **Endorsement history.** The outlet's editorial endorsements in
   recent election cycles in its home country, and any pattern of
   endorsing across the aisle.
3. **Story selection and language patterns.** What the outlet
   covers heavily and what it ignores relative to peers, recurring
   loaded vocabulary in news (not opinion) copy, and headline
   framing habits. Concrete examples with dates, not impressions.
4. **Corrections and standards practices.** Whether it publishes
   corrections visibly, has a standards editor or public editor,
   belongs to a press council, and how it has handled its own
   significant errors.
5. **Existing public ratings.** AllSides, Ad Fontes, and MBFC
   ratings for the outlet, quoted with their dates. These are
   evidence to weigh, never the answer: a rater who simply echoes
   them has not done the task, and the reasons field (section 3)
   must show independent engagement with sections 1 to 4. This
   section is **internal only**: it never appears in the public
   breakdown or anywhere else a reader can see (section 9). Its
   only other role is the sanity check in section 8.

A pack that comes back thin (a small outlet with little public
record) is itself a result: the outlet is rated only if the panel
can still cite real evidence, otherwise it stays Unrated. Thin
evidence never gets padded with reputation or vibes.

## 3. The blind first round

- Each panel model rates the outlet **independently**, in its own
  chat, from the evidence pack alone. No model sees another's
  rating, reasons, or the aggregation until its own rating is
  returned. This is the standing panel discipline applied to
  ratings: raw material in, judgment out, no anchoring.
- Each rater returns exactly four things: the **rating** (one of
  the nine words, or Unrated with a reason), a **confidence**
  (high, medium, or low), its **cited reasons** (specific evidence
  from the pack, quoted or closely paraphrased with the pack
  section named), and any **news/opinion split** it found.
- The rater prompt ends with the standing open ended invitation:
  anything in the evidence that does not fit the scale, say so
  rather than forcing a word.
- Ratings are recorded verbatim, per model, before anyone computes
  anything. The record is the audit trail; nothing is edited after
  the fact.

## 4. Aggregation and disagreement

Aggregation runs on the numeric positions (−4 to +4, section 1);
published labels are always the words.

- **Consensus rule.** The published rating is the **median** of the
  panel's positions. A spread of one step (for example Slight
  Left, Center, Center) is normal measurement noise: it resolves
  to the median, and the record notes the agreement level (below).
  With two raters, the median falls between their two positions:
  the rating resolves to the step both raters' cited evidence
  supports more strongly, and if the evidence is genuinely even,
  the outlet goes to round two as if the spread were larger; a
  coin flip is never published.
- **Agreement level is part of the label.** Every published rating
  carries one of three agreement states, stored and shown (see
  sections 5 and 7): **Agreed** (all raters on the same step),
  **Near** (raters within one step of each other), or **Split**
  (two or more steps apart after round two; see below).
- **Disagreement protocol.** A spread of **two or more steps**
  (for example Lean Left against Center, or Slight Left against
  Lean Right) sends the outlet to a **second round**: each model
  is shown the other models' ratings and cited reasons alongside
  the evidence pack, and re rates, again returning rating,
  confidence, and reasons that engage with where the others
  differed.
- **Persistent splits are published as splits.** If round two still
  leaves a spread of two or more steps, the outlet is published
  with a **split rating**: the label shows the spread itself (for
  example "Lean Left to Lean Right: panel split") and the coverage
  bar counts it at both ends' midpoint only in aggregate
  statistics, never as a single word on the outlet's own row. A
  split is a finding about genuine contestability, not a failure
  to be hidden. Splits are also the first candidates for a human
  look by the owner.
- Confidence is recorded and published with the rating; a median
  built from low confidence ratings reads differently from one
  built from high confidence, and readers deserve to see that.

## 5. Why this can be better than the competitors

Ground News shows a label. AllSides shows a label. Neither shows
its work at the level of the individual outlet in a way a reader
can check. This system is designed so the label is the summary,
not the whole product:

1. **Every rating carries its evidence and reasons in public.**
   Tapping a rating opens the per outlet breakdown (section 7):
   each model's own label and cited reasons, how the aggregate was
   reached, and the underlying evidence (ownership, funding,
   endorsements, corrections practice). A reader who doubts a
   rating can read the same evidence the panel read and judge
   whether the conclusion follows. No competitor in our survey
   publishes per outlet reasoning.
2. **The panel's agreement level is part of the label.** "Center ·
   Agreed" and "Lean Right · Split, Slight Left to Right" are
   different claims and they look different. Competitors
   present every rating with the same false certainty; we show
   where judgment was easy and where it was genuinely contested.
3. **Ratings are re run quarterly, and changes are logged with
   reasons.** Outlets drift; owners change; desks turn over. Each
   quarterly cycle re rates from a fresh evidence pack, and any
   rating that moves is published with what changed in the evidence
   to move it. A public change log turns the table from a static
   chart into a maintained record.
4. **The methodology is published.** This document's method, in
   plain reader language, sits on the Scoring page beside the
   label explanation: the scale, the evidence sections, the blind
   round, the median rule, the split rule. It describes only our
   own process and names no outside ratings source (section 9). A
   reader can disagree with our method knowing exactly what it is.

Secondary advantages that fall out of the design: no licensing fee
and no NonCommercial term hanging over the Pro tier (the blocker
that stalled the AllSides route); ratings exist for outlets the US
centric public charts never rated, including non English outlets
rated in their own country's frame; and the cross check in
section 8 gives us an external tripwire no purely in house system
has.

## 6. The pilot

Before the full table is built, the system is proven on a small
set, end to end, exactly as it would run at scale.

- **The set:** the **10 outlets most common in our stories' source
  lists** (by appearance across the live feed's events at pilot
  time), which are also the outlets whose labels readers will
  actually see most.
- **The run:** evidence packs assembled for all 10; blind first
  round with the standing quorum (GenAI Claude and GPT; Gemini
  joins if signed in); aggregation by section 4; second rounds
  wherever triggered; every step recorded.
- **What gets measured:** per outlet spread after round one; how
  many outlets needed round two; how many stayed split; each
  model's confidence distribution; and the AllSides cross check
  (section 8) deltas for the pilot set.
- **The success bar** (recalibrated to the nine point grain):
  **at least 8 of the 10 outlets land within one step of each
  other across models after round one**, and no more than 1
  outlet remains a published split after round two. Meeting the
  bar means the full table build proceeds on this design. Missing
  it means the design goes back for revision (pack quality and
  rater instructions first) and is re piloted; the AllSides
  licensing route in `bias-labels-design-2026-11-30.md` is the
  fallback if a second pilot also misses.
- The pilot's full record (packs, verbatim ratings, spreads,
  outcomes) is written to a pilot report file and summarized to
  the owner before the full build starts.

## 7. Data model and UI (settled, carried over)

Unchanged from `bias-labels-design-2026-11-30.md`:

- **One static file**, `web/data/bias-ratings.json`, beside
  feed.json, keyed by **feed id** (the stable id in feeds.py).
  Each record carries: the rating word, the agreement state, the
  panel's per model ratings, confidences, the country frame, the
  opinion note where one exists, the date rated, the cycle number,
  and a link to the outlet's breakdown (below). The file is
  hand refreshed on the quarterly cycle, not generated by the
  pipeline.
- **One breakdown file per rated outlet**,
  `web/data/bias-breakdowns/<feed-id>.json`, published beside the
  ratings file in the same refresh. It carries everything the
  breakdown view shows: the aggregate record, each model's own
  label, confidence, and cited reasons, the aggregation detail,
  and the public evidence sections (pack sections 1, 2, and 4,
  plus the story selection material the raters cited from section
  3). Pack section 5 (existing public ratings) is never copied
  into it (section 9).
- **Nothing on the card face.** Inside a story's expansion, each
  rated outlet in the Sources list shows its rating word in small
  muted text beside its name, with the agreement state shown where
  it is not Agreed.
- **One slim coverage bar** at the top of the Sources section:
  Left, Center, and Right shares of the story's rated sources
  (every negative position folds to the Left share, every positive
  position to the Right share, Center counts as Center; per
  outlet, unweighted), shown only when at least 3 rated sources
  cover the story, with the one sided note when one side holds at
  least 70 percent of the rated coverage and the opposite side at
  most 10 percent. Split rated outlets count by their spread's
  midpoint in the bar and are named in the label explanation.
- **Unrated outlets show nothing.** No placeholder, no guess, no
  inherited rating from a parent brand unless the panel rated that
  brand's edition specifically.
- The label carries our own line ("Rated by our panel · how this
  works") linking to the methodology on the Scoring page and to
  the outlet's breakdown. No outside ratings source is named or
  credited anywhere public (section 9).

### The breakdown view (owner ruling, 10:59 PM MST)

Tapping a rating opens the outlet's full breakdown: how this
rating was decided, in one calm view. It hangs in two places:

- **Off the source row label** in a story's expansion: tapping the
  rating word beside an outlet's name opens that outlet's
  breakdown.
- **Off a per outlet page** reachable from the Scoring page,
  where the methodology and the rated outlets list live, so a
  reader can browse any outlet's breakdown without finding a
  story it covered first.

The view shows, in order:

1. **The verdict:** the aggregate label (or the split spread),
   the agreement state (Agreed, Near, or Split), the country
   frame, the opinion note where one exists, and when the outlet
   was last rated (date and cycle).
2. **Each rater's call:** every panel model's own label and
   confidence, with its cited reasons, quoted from the rating
   record. Round two ratings are shown where a second round
   happened, marked as such.
3. **How the aggregate was reached:** the panel's positions, the
   median that produced the published label, and the agreement
   level, in one or two plain sentences. Where the rating is a
   published split, this section says so and shows the spread
   instead of a median dressed up as consensus.
4. **The underlying data:** the evidence the panel worked from,
   in plain sections: ownership; funding and sponsorships;
   endorsement history; corrections and standards practice; and
   the story selection and language evidence the raters cited.
   This is pack sections 1 to 4 in reader language. Section 5 of
   the pack never appears (section 9).

The breakdown is the public form of differentiator 1 in section
5: the label is the summary, and this view is the work behind
it, one tap away everywhere the label appears.

## 8. Honest risks and mitigations

- **The panel models carry their own leanings.** A model trained
  largely on one country's media discourse may systematically read
  another country's Center as a lean, or treat familiar framing as
  neutral. This is the system's central risk and no prompt wording
  makes it vanish. The mitigations, all structural: the **blind
  first round** (leanings cannot herd toward a visible consensus);
  **cited evidence required** (a rating that cannot point at pack
  evidence does not stand); **published disagreement** (where the
  models' leanings diverge, the reader sees the split rather than
  a laundered median); **country frame rating** (each outlet
  judged against its own spectrum, stated in the record); and the
  **AllSides cross check** below.
- **The AllSides cross check (internal only).** After
  aggregation, every outlet's consensus is compared against its
  AllSides rating where one exists, mapping their five words onto
  our positions (Left −4, Lean Left −2, Center 0, Lean Right +2,
  Right +4). Any outlet where our consensus differs by **two or
  more steps** on our scale is flagged for a human look before
  publication, and the flag and its resolution are recorded.
  This check, and AllSides itself, are never named in public
  (section 9).
  AllSides is not the answer (per the ruling), but a two step
  divergence from an independent multipartisan process is exactly
  the signal that a panel leaning may have crept in.
- **Evidence packs can inherit the biases of what is publicly
  documented.** Well covered outlets have rich records; quiet ones
  do not. Mitigation: the Unrated state is used without
  embarrassment, and pack thinness is recorded as part of the
  rating's confidence context.
- **Aggregation can hide a correct minority.** A median overrules
  the one rater who noticed the decisive fact. Mitigation: round
  two forces engagement with the others' cited reasons, the
  verbatim round one record is published, and a persistent split
  is published rather than resolved by arithmetic.
- **Ratings age.** An outlet's tilt can move faster than a
  quarterly cycle after an ownership change. Mitigation: an out
  of cycle re rate is triggered by a recorded ownership or editor
  change for any rated outlet, noted in the change log.
- **We are grading the graders with their own kind.** The panel
  judging bias is itself AI judgment, and the owner is the only
  human in the loop. The design accepts this openly: the pilot's
  success bar, the published evidence, and the split labels exist
  so the system's reliability is measured and visible rather than
  asserted.

## 9. No outside names in public (owner ruling, 10:59 PM MST)

The ratings are our own work and must read as our own work.
**Nothing public ever names or references AllSides, Ad Fontes, or
MBFC.** Not in the breakdown view, not in the methodology text on
the Scoring page, not in the label line, not anywhere a reader
can see. There is no credit line and no "compared with" mention:
a reader should never be able to infer that an outside chart was
involved, because presenting borrowed ratings as a feature is
exactly what this system replaced.

Those ratings exist only in internal files: evidence pack section
5, this design, and the cross check record (section 8), where
they serve as a sanity check on our own ratings, flagging any
outlet whose consensus sits two or more steps from the outside
word for a human look. Internal records keep the names; the rule
binds public surfaces only.

The methodology wording proposed for the Scoring page describes
only our own process: evidence packs assembled from public
records, a blind panel rating independently, a published median,
agreement shown, splits published rather than hidden, and
quarterly re rating with a change log. Any draft of public copy
that names an outside source fails review on that ground alone.
