# Digest cadence fix: the promise matches the behavior

Date: 2026-12-01. Task: redesign the digest sending logic so a
reader who chose daily gets a digest daily and weekly means
weekly, with no silent months for high bar readers. A second
owner defect in the same area, the signed out save on the Digest
page, is fixed in the same pass (Part 3). A late owner refinement
superseded the original "quiet note" point during the work: no
empty digests ever (Part 1, rule 4).

## Part 1: the cadence design

### Before

One rule governed every cadence (digest.py's should_send_digest):
a digest sent only when at least min_stories (default 5) stories
had cleared the reader's bar since the last digest. Daily and
weekly changed nothing but the maximum frequency. A reader with a
high bar who chose daily could receive nothing for a month, with
no explanation, while the settings page implied a daily digest.
The Digest page copy even promised it in those terms ("Daily — at
most one digest a day, and only when enough clears my bar").

### After

The cadences divide honestly, by what the reader chose:

1. **Threshold** (unchanged): send when at least min_stories
   stories cleared the bar since the last digest. That is what
   this cadence always said it was.
2. **Daily and weekly**: due when the chosen interval has elapsed
   since the last digest (digest.py's new cadence_due) and at
   least one story was scored in the period. The interval is the
   promise; the threshold no longer gates it.
3. **What a daily or weekly digest carries**: cleared stories
   lead, counted plainly (the subject and the quiet line both
   count cleared stories; the body heading reads "Cleared your
   bar"). Any shortfall is filled from the period's highest
   scoring below bar stories under a separate, clearly headed
   section, **"Closest to your bar"**, introduced in words
   ("These scored highest this period but fell short of your
   bar") and with every story carrying a visible label: "Below
   your bar · scored 5 · 0.5 under your bar of 5.5". A below bar
   story is never presented as cleared, in HTML or in text.
4. **Nothing cleared at all**: the email opens with one plain
   line, "Nothing cleared your bar.", and the body is the
   period's top stories, all under the Closest heading and
   labels. **Nothing scored at all in the period**: no send, for
   any cadence. There is no quiet note email; an email carrying
   no stories is clutter even when it is honest. The reader stays
   due and the period carries forward, because last_digest_at
   only advances on a successful send, so the next period's
   window simply extends. (The template's old quiet day state
   survives only as a defensive fallback the sender no longer
   produces.)

### The threshold, and why

The fill threshold is the reader's own **min_stories** setting
(default 5), reinterpreted per cadence and stated on the settings
page: for threshold readers it remains the trigger; for daily and
weekly readers it is the size the digest aims for. When fewer
than min_stories cleared, the closest fill tops the digest up to
that many stories in total (digest.py's closest_limit). When
nothing cleared, the body is **5** of the period's best
(FALLBACK_STORY_COUNT in digest.py), matching the essentials
length the product already uses: a real digest, not a token
gesture. Using the reader's own number, rather than a new global
constant, means the person who set a high bar and a small digest
gets exactly the trade they configured, and the settings copy can
explain one number instead of two.

### Where it lives

- digest.py: period_events (the period's scored stories, the
  honest denominator), closest_events, closest_limit,
  cadence_elapsed, cadence_due; should_send_digest kept as the
  threshold rule. Module docstring rewritten to state the design.
- digest_send.py: plan_run branches on cadence (threshold rule
  vs cadence_due, followed hits still trigger on their own),
  computes the closest fill, and passes it to the renderer.
  digest_logs accounting now counts what the email actually
  carried: story_count is cleared + closest + followed hits, and
  event_ids include the closest stories' ids.
- email_template.py: render_digest_email gains a `closest`
  input; the Closest section renders in HTML and text with the
  below bar pill on each story. Subject for a nothing cleared
  digest: "{product}: nothing cleared your bar".

### Untouched, as required

The 280 per day Brevo ceiling stands exactly as before:
config.DIGEST_DAILY_SEND_CAP, plan_daily_sends ordering, and
sent_today's digest_logs count from UTC midnight are unchanged,
as is the loud REFUSED line at the ceiling. .github/workflows/
pipeline.yml was **not** edited; no workflow change is needed,
because the existing "Send due digests" step already runs
digest_send on the standing schedule and every change here is
inside the runner.

## Part 2: settings copy

web/digest.html now states the behavior at the moment of
choosing: the lede promises the cadence, the cleared lead, the
labeled fill, and "No email ever arrives empty"; the min_stories
field is labeled "Stories per digest" with a note explaining its
two roles; the daily and weekly radio labels read plainly "a
digest every day" / "a digest every week"; and a note under the
cadence choices spells out the fill, the nothing cleared case,
and the one silent case (nothing scored at all, period rolls
forward). web/tools/smoke_test.py's digest expectations were
updated to pin the new words ("a digest every week", "Closest to
your bar") in place of the old cadence wording.

## Part 3: the signed out save defect

### Before

A signed out visitor could fill in the Digest page and press
Save; the settings went only into this browser's localStorage
(PREFS_KEY), the page answered "Saved. Your digest follows these
settings from the next send.", and nothing was enrolled anywhere:
the mailer reads account rows in Supabase, so no digest would
ever be emailed. Worse, on sign in account.js writes the account
row down over the local store, silently discarding the signed out
choices.

### After (web/js/digest.js, web/digest.html)

1. **Gated controls**: signed out, the email delivery controls
   (the cadence radios and the email channel checkbox) are
   disabled, and a gate note shows in plain words: "Sign in so
   your digest has somewhere to go", with a working link to
   account.html, explaining that saved choices stay on this
   device as feed preferences and the email digest starts only
   after sign in.
2. **Honest save status**: a signed out save now answers "Saved
   on this device only. These choices shape your feed here, but
   no email digest is set: sign in and apply them to your
   account, and the digest starts from there." It never claims a
   digest is set for a signed out visitor.
3. **Apply on sign in, by explicit offer** (chosen over automatic
   application, so a device's stray choices can never silently
   overwrite an account's settled settings): a signed out save
   also stashes the choices under a separate key
   (user_preferences_device_choices), which account.js's account
   row overwrite cannot destroy. Once signed in, the page shows
   the offer with both choices: "Apply the choices from this
   device to my account" (writes them to the local store and
   account.js's noteViewChanged sync carries them up; a visible
   note confirms) or "Keep my account settings" (stash discarded,
   form refilled from the account's values). An explicit signed
   in save also clears any stash.

### Verification of both states

Driven in Chromium against the real page (Playwright, local
static server), 16 checks, all passing, run twice: once on the
fix as built and once after the iteration 21 agent's digest
background changes landed in the same files. Signed out: gate
visible with the sign in words and link, cadence radios and
email channel disabled, offer hidden, save status device only
and honest, stash written. Signed in (account state set to a
user, the exact state contract digest.js consumes): gate hidden,
controls enabled, offer visible; applying carried the device
choices into the account preferences, cleared the stash, showed
the applied note, and refilled the form.

## Part 4: the iteration 21 background wiring

The iteration 21 agent added a Pro digest background to the
template while this work ran (render_digest_email's `background`
input, BACKGROUNDS token sets, falling back to Dusk). The sender
side is now wired in the files this task owns: the stored column
is `digest_background` on user_preferences (migration
app/migrations/2026-12-01-personalization.sql, default 'dusk';
the Digest page saves the same key), UserPreferences carries it
as digest_background, prefs_from_row reads it, and render_email
passes it through. A test pins the whole path (a 'paper' reader's
HTML carries paper's background token; a reader with no stored
value renders dusk). Coordination note: email_template.py changed
under this task mid flight; it was re read before relying on it,
the two features compose (closest and background are independent
inputs), and the full suite below ran against the combined state.

## Proof

proof/newsletter/ was regenerated against the changed template:
digest-proof (unchanged payload: 5 cleared stories plus one
followed update) and a new **nothing-cleared-proof** (the same
real snapshot at a 7.5 bar: opens "Nothing cleared your bar.",
body is the top 5 stories of the period, each pill labeled with
its score and shortfall), at phone and desktop widths, all four
captures NO-OVERFLOW. The old quiet-day proof files were removed:
that state is no longer a thing the sender produces.
render_proof.py and capture.mjs were updated to match.

## Gates

- Pipeline pytest: **167 passed** (full app suite; 18 of them new
  or re pinned for this work: cadence_due, period and closest
  logic, plan_run end to end for daily fill, nothing cleared,
  nothing scored, threshold unchanged, template closest
  rendering, and the background wiring).
- Web node tests: **111 passed** (bias 14, filters 75,
  personalize 6, pro 16).
- Smoke: **all checks passed** (web/tools/smoke_test.py).
- Browser verification of the Digest page gate: **16 of 16**,
  twice (see Part 3).

## Files changed

app/src/pipeline/digest.py, app/src/pipeline/digest_send.py,
app/src/pipeline/email_template.py (closest input only; the
background input is iteration 21's), app/tests/test_digest.py,
app/tests/test_digest_send.py, app/tests/test_email_template.py,
web/digest.html, web/js/digest.js, web/tools/smoke_test.py,
proof/newsletter/ (render_proof.py, capture.mjs, renders).
Not edited, deliberately: .github/workflows/pipeline.yml
(another agent owns it; no change needed, see Part 1).
