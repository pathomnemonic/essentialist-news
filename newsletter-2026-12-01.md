# Newsletter on Brevo via Supabase: sender, template, proof

Date: 2026-12-01. Task: move the digest sender per the owner's
rulings and design the digest email to a high visual standard.
Audit gap G5 (digest scheduling) is the sender half of this report.

## The rulings this implements

Two rulings landed the same night; the second supersedes the
first, and both are recorded as the dated Dec 1 addendum in
owner-direction-2026-11-30.md:

1. Earlier: no Brevo account; use the built in sender on the
   Supabase stack.
2. Final: one of the email services after all, and Brevo
   confirmed after a comparison (Resend free caps at 100 sends a
   day and wants a verified domain; SES starts sandboxed;
   SendGrid has no real free plan). A Brevo signup under the
   PathoMnemonic identity is in progress.

## Part 1: the sender

Design: the digest send lives on the Supabase side, as structured
before the ruling changed. The pipeline runner
(app/src/pipeline/digest_send.py) computes who is due, renders
the newsletter, and invokes a Supabase Edge Function,
**digest-mailer**, once per reader. The function sends through
Brevo. The transport is one small interface on both sides of the
wire (MailTransport in digest_send.py; MailTransport +
createTransport in the function's transport.ts), so a provider
switch later is a new implementation chosen by settings, not a
rebuild. The function's transport.ts also carries an SMTP
implementation (the project's own mail configuration, mirrored
into function secrets) as the alternate behind the same
interface.

The secret: **BREVO_API_KEY**, a secret on the digest-mailer
Edge Function, set when the owner's Brevo signup completes,
alongside BREVO_SENDER_EMAIL (the verified sender address) and
optional BREVO_SENDER_NAME. No key exists yet and none was
invented; until it is set, the system is gated, below.

The honest cap: Brevo free allows **300 sends a day**; the coded
ceiling stands at **280 a day** (config.BREVO_DAILY_LIMIT = 300,
config.DIGEST_DAILY_SEND_CAP = 280). The runner enforces it
across the whole day, counting sent email rows in digest_logs
from UTC midnight (digest_send.sent_today), not per run. At the
ceiling a run prints a loud REFUSED line naming the ceiling and
leaves the remaining readers due; nobody is silently dropped. A
provider failure writes a digest_logs row with status "failed",
prints the error, and the reader stays due (last_digest_at only
advances on success).

The gate: before sending, the runner probes the function
({"probe": true}). The function answers 200 with the configured
transport's name, or 503 with the reason. While BREVO_API_KEY
does not exist, every run is a plain spoken no op: it prints how
many readers are due and that they remain due, and writes
nothing. The runner also no ops without SUPABASE_SERVICE_ROLE_KEY
in its own environment.

Fallback note, documented only (in config.py, transport.ts, and
the owner direction addendum): Supabase's built in mailer sends
Auth mail only, at a documented **2 emails per hour across the
whole project**, best effort, to organization team addresses
(Supabase docs, checked 2026-12-01). It cannot carry digest mail
and is not a transport here.

Deploy outcome, stated exactly: the function is **deployed and
live**. Version 1 (the earlier same night SMTP design) deployed
first; after the direction update, version 2 (Brevo transport +
probe) was deployed on 2026-12-01 and verified by read back
through the Management API: digest-mailer, status ACTIVE,
version 2, verify_jwt false (the function's own service role
check is the gate). Deploy route: Management API multipart with
file parts keyed `file` (keying parts by filename fails with
"Entrypoint path does not exist"); the deploy script is kept at
supabase/functions/digest-mailer/deploy.py. The live probe
could not be exercised from this machine (the raw service role
key is never available here; credentials are surrogate managed),
so probe behavior is proven by unit tests against the exact HTTP
contract and by the function's deployed code, not by a live
call. No digest has been sent: there is no Brevo key yet, and
the gate holds by design.

## Workflow wiring

.github/workflows/pipeline.yml gained a final step, "Send due
digests", after the Publish step, gated on
steps.keys.outputs.ready == 'true', working-directory app,
running python -m src.pipeline.digest_send with
SUPABASE_SERVICE_ROLE_KEY from repository secrets. It runs on
the standing 6 hour schedule for subscribed readers and self
gates in three states, each a printed no op with exit 0: the
secret is absent, no reader is due, or the function probe
reports sending not configured. One unverified point: whether
SUPABASE_SERVICE_ROLE_KEY already exists as a repository secret
could not be checked from here (the repo secrets list returns
403 to the available token). If it is absent, adding it is the
one remaining wiring step; the step stays a harmless no op
until then.

## Part 2: the newsletter template

app/src/pipeline/email_template.py renders (subject, html, text)
from a pure function; digest_send.render_email feeds it the
reader's bar, the period label, the cleared stories, and followed
story updates (digest_send.updates_for_hits). Decisions:

- Production HTML email discipline: table based layout, inline
  styles, a 600px card, no images anywhere; color and type carry
  the design. A prefers-color-scheme dark style block restyles
  the same markup for dark mode clients (the app's dark tokens).
- The app's own design language: Dusk tokens (background
  #edf3fa, surface white, ink #1c2b3a, accent #2565c7), Georgia
  serif for the wordmark and headlines (the site's .brand
  choice), the system sans stack for body, the score heat bands
  exactly as web/js/cards.js computes them, and the six subject
  color families from the settled tokens, light and dark pairs.
- Content in the ideal order: wordmark header with an accent
  rule; one quiet line (the reader's bar, the period, how many
  stories cleared it); the stories as blocks, each with its
  score tile in its heat color, the subject line in its subject
  color, the headline in full (never truncated, tested), the
  consensus telling, the first "Where sources differ." entry in
  a tinted box where one exists, and the source count plus
  "Read at {source} →" on the primary link (best tier first);
  then followed stories that moved, as an accent panel with a
  status pill; then the in card line "Scores are significance,
  0 to 10: how much of the world a story touches, and how long
  it lasts."; then the page footer: why they received it, the
  Digest settings link, and "Unsubscribe by turning off Email
  digests there", the unsubscribe path the codebase already
  supports (the email_enabled preference on the digest page).
- The quiet day state is honest and unpadded: "Nothing cleared
  your bar." plus the silence over noise paragraph, and nothing
  else; it appears only when there are no stories and no
  updates.
- Subjects: "{product}: N stories cleared your bar" (N counts
  stories plus updates), "stories you follow moved" for updates
  alone, "a quiet day at your bar" for the quiet day. One nit
  observed in the proof and left as designed: the subject's N
  counts updates, while the quiet line counts stories alone
  ("5 stories cleared it" under a "6 stories" subject). Worth
  the owner's eye; not silently changed here.
- All reader data is HTML escaped; a test pins that a headline
  containing markup renders inert.

Tests: app/tests/test_email_template.py (12) and
app/tests/test_digest_send.py (8) cover the heat bands against
cards.js, headline non truncation, the quiet day, update
ordering and shape, footer wording, the transport's HTTP
contract, loud failure, the probe (configured and not
configured, typed error carrying the function's reason), the
service key gate, and the daily count from midnight.

## Proof

Rendered from the live run's real data (gh-pages feed generated
2026-12-01T06:35:08Z, 48 events): the five stories above the
5.5 bar (7.0 Gaza peacekeeping force, 6.5 Riemann hypothesis,
6.5 SpaceX orbital data centers, 6.0 tariffs, 6.0 central
banks), plus one followed story update built from the real two
event Nvidia saga in the same feed (2026-11-23 at 5.2 and
2026-11-28 at 5.0; the latest event is the movement). The live
feed carries no story_arcs, so the update rides the template's
update block, the same block arc movements and followed topic
hits share. A second proof renders the quiet day at the same
bar and period. Files, in ~/workspace/slow-news/proof/newsletter/:

- digest-proof.html and digest-proof.txt (subject: "Essentialist
  News: 6 stories cleared your bar")
- quiet-day-proof.html and quiet-day-proof.txt
- digest-proof-phone.png, digest-proof-desktop.png,
  quiet-day-proof-phone.png, quiet-day-proof-desktop.png
- payload.json, live-feed-snapshot.json (trimmed to the seven
  events used), render_proof.py, capture.mjs (run from
  ~/workspace/ld-shots-gen for its node_modules)

Verified by eye at both widths (390 and 1280): the capture's
overflow measurement reports scrollWidth equal to the viewport
on all four renders (no horizontal overflow), every headline
renders in full including the long central banks headline, the
heat tiles and subject colors read correctly, the differ boxes
and the follow panel are intact, and the quiet day is short and
honest. The proof/ directory is gitignored in this repo by
standing convention (all iteration proofs are local), so these
files live on disk, not in git.

## Gates

- Pipeline pytest: **149 passed** (app, full suite), including
  the 20 digest and template tests.
- Smoke: **all checks passed** (web/tools/smoke_test.py).
- Web node tests: 81 passed, **3 failed**, all three in web
  surfaces the iteration 14 leg is actively rewriting tonight,
  none in any file this task touched (this task changed no web
  files): "card order: the lean face, then the expand region
  with the rest" (the expand cue iteration 14 fix 1 replaces),
  "status line: the out of form states the window's true story
  volume", and "the gates: domains, timeframe, and digest
  topics are Pro" (the timeframe gate iteration 14 fix 4
  changes under the Dec 1 ruling). They read as that leg's mid
  flight state (code moved, tests not yet re pinned), and its
  brief owns re pinning them.

## Git and docs state

Staged, not pushed: app/src/pipeline/config.py, digest.py,
digest_send.py, email_template.py, app/tests/test_digest_send.py,
app/tests/test_email_template.py, supabase/functions/digest-mailer/
(index.ts, transport.ts, README.md, deploy.py),
.github/workflows/pipeline.yml, ARCHITECTURE.md,
owner-direction-2026-11-30.md, and this report. The push was
deliberately sequenced behind the iteration 14 and auth redirect
legs: remote main has already advanced past iteration 13
tonight (56ba31309d), and the iteration 14 leg's local web tests
still fail, so a push from this shared tree now would publish
its unfinished web state. The staged files ride the next push
through push_essentialist.py; nothing in this task's set touches
web/data, so the driver's gh-pages data preservation is not
engaged by these files. Docs updated: the Dec 1 addendum in
owner-direction-2026-11-30.md (final ruling, supersession, cap,
fallback note, design requirement), and ARCHITECTURE.md (the
email stack row, section 1e, the digest job line, and owner
step 4 now reads: signup in progress; the remaining step is
setting BREVO_API_KEY on the function). Historical dated records
keep their Brevo mentions untouched, as history.

## What remains, named plainly

1. Brevo signup completion (in progress, owner's identity):
   then set BREVO_API_KEY and BREVO_SENDER_EMAIL as digest-mailer
   function secrets. Until then digests cannot send, by design,
   and every run says so.
2. SUPABASE_SERVICE_ROLE_KEY as a repository secret, if not
   already present (unverifiable from here, see above).
3. Audit gap G6 (personal RSS generation inside the pipeline
   job) is untouched by this task and still open.
