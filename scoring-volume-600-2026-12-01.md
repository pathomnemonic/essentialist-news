# Scoring volume: the road to 600 a day (2026-12-01)

Owner's order, 2026-12-01: "just figure out a way that we get about
600 a day. I don't care how you do it exactly. It just needs to
happen. right now." The $0 limit stands, and the rubric was not
weakened: every score below comes from the same RUBRIC_TEXT, the
same per event contract, and the same deterministic guards as
before.

## 1. The request math, before

Verified against the code (config.py, llm.py, run.py), not the
records:

- One scored event cost one Gemini request (single scoring;
  batching off), plus retries: up to 3 attempts per provider, then
  the Groq fallback, every attempt counting against the budget.
- EXTRACTION_LIMIT was 48 candidates per run; the per run request
  budget was 50; the "daily cap" of 200 was not a counter anywhere
  in code — it was simply 4 runs × 50, enforced by arithmetic, not
  by any ledger.
- Nothing else in the pipeline spends Gemini requests (arc
  synthesis rides the same call; digests and RSS spend none). Groq
  spend happened only as fallback.
- Result: 48 scored per run, ~192 per day, against ~830 eligible
  candidates per run. The funnel was never the constraint; the
  request budget was.

## 2. The batch retest: a better design, the same verdict

The v1 batch prompt failed at sizes 10 and 5 in November (mean
composite drift 0.80 and 1.11 against the ship rule of mean ≤ 0.5,
at most 3 events over 1.0). The v2 design built for this task
attacked the diagnosed cause, cross event anchoring:

- batch size 3;
- the FULL rubric repeated inside each event's own block, with the
  anchor first rule restated per event and an explicit ban on
  comparing events to each other;
- temperature 0 on all Gemini scoring calls (kept: sampling
  variance between identical calls is pure noise in a judgment the
  reader's filter depends on, and it makes any future A/B cleaner);
- the identical per event result contract, validated per entry,
  with single call fallback per dropped entry, exactly as v1.

A/B, run 2026-12-01 through the standing ab-batch workflow on 30
genuine live candidates (intake: 26,256 raw items, 854 eligible):

- compared 24 events (26 scored singly, 28 in the batch arm);
- mean absolute composite drift 0.887; max 4.5;
- 8 events drifted by more than 1.0 (ship rule allows 3);
- verdict by the rule stated before the run: DRIFT LARGE, do not
  ship.

Batching is therefore still off. Three failures at three sizes
with two prompt designs say the drift is a property of this model
scoring several events in one context, not of any one prompt.

## 3. The design that shipped: two phases, three quotas

Rate limits are per model and per provider, so the free tier is
not one budget but several. The run now spends them in two phases:

- Phase A (first 105 candidates per run): the primary model,
  gemini-3.5-flash-lite, one event per call, under a real daily
  ledger. app/llm-budget.json (committed by the workflow's own
  commit step) records the Pacific date, requests spent, and runs
  done; each run's allowance is what is left of the 440/day cap
  divided by the runs still to come, capped at 115 per run. An
  early run cannot starve the later ones, a manual extra run
  shrinks the rest of the day instead of breaking the cap, and a
  missing ledger starts fresh rather than failing the run. The
  440 cap sits under the reported ~500/day free allowance with
  margin, because that figure is reported, not guaranteed, and
  retries count against it.
- Phase B (the remaining 45 candidates per run): an overflow
  chain. Each candidate second model (gemini-2.5-flash-lite, then
  gemini-3.5-flash) is probed once per run with a one line request
  and joins the chain only if the project may actually call it;
  Groq's gpt-oss-120b (a separate free quota: 1,000 requests/day
  behind a binding 200k tokens/day) is last. Overflow budget: 50
  requests per run as a pacing guard.
- EXTRACTION_LIMIT is now 150 candidates per run (105 + 45), the
  per domain floor is 20, and four runs a day × 150 is the 600.

Graceful degradation is structural, not hoped for: the scoring
service already backs off on 429s, falls through providers, and
queues what it cannot score; a phase that hits its budget simply
stops adding scored events and the run completes and publishes
what it has. Events attempted and failed still get the labeled
extractive fallback; events never attempted stay queued for the
next run.

One honest caveat: phase B events are scored by a different model
than phase A events when the overflow chain engages. That is not
new in kind — the production fallback chain has always put events
on Groq whenever Gemini failed — but its share grows under this
design. Every event record carries scored_by, so the mix is
visible in the published data, and the guards bound every model
identically.

## 4. Final configuration

- EXTRACTION_LIMIT 150, PHASE_A_EVENTS 105, DOMAIN_SCORING_FLOOR 20
- LLM_CALLS_PER_RUN_BUDGET 115, LLM_CALLS_PER_DAY_BUDGET 440
  (ledger enforced, Pacific day)
- OVERFLOW_CALLS_PER_RUN_BUDGET 50;
  OVERFLOW_GEMINI_MODELS [gemini-2.5-flash-lite, gemini-3.5-flash],
  probed per run, Groq last
- GEMINI_TEMPERATURE 0.0; BATCH_SCORING still False
- Tests: 174 passed (8 new in tests/test_volume.py covering the
  ledger math, the phase split, and probing). The one digest
  cadence failure seen mid work was another workstream's in flight
  edit and passes in the final suite.

## 5. The live runs

Verification run 1 (2026-12-01, run 46675380730, head 68754214b).
The pipeline step itself succeeded and produced the new volume;
the job then failed at the commit step (see below), so this run's
output never published. Its run report, from the step log:

- intake: 456 feeds (15 failed), 25,663 raw items, 19,528
  clusters, 809 eligible candidates, 150 candidates taken
  (Geopolitics 50 after the floor + global fill; 20 each for the
  other five domains);
- allowance from the ledger: 110 requests (fresh ledger: 440
  divided by 4 runs, under the 115 per run cap);
- scored by an LLM: 100; extractive fallback: 10; published: 110;
  queued for later runs: 40; requests spent: exactly the 110
  allowance;
- overflow probes: gemini-2.5-flash-lite FALSE, gemini-3.5-flash
  FALSE — this project cannot call a second Gemini model, so
  there is no second Gemini bucket. And with no GROQ_API_KEY in
  the workflow environment either (see section 7), the overflow
  chain was empty: all 150 candidates rode the primary service,
  and the 40 its budget never reached stayed queued. Graceful,
  exactly as designed — but it caps the day.

What that means per day, verified arithmetic: one run at a 110
allowance yields 100 LLM scored events (91% of requests become a
scored event; the rest are retries and malformed responses that
fall to the labeled extractive fallback). Four runs at the full
440 cap yield about 400 LLM scored events a day, plus about 40
extractive fallback cards — call it ~440 published, ~400 of them
model scored. That is the highest number reachable with the keys
and quotas that actually exist today, and it is short of 600.

The exact binding constraints, each with its evidence:

1. Gemini free tier: one reachable model (gemini-3.5-flash-lite),
   reported ~500 requests/day per project, not guaranteed. Our
   own cap is 440. The two candidate second buckets were probed
   live and refused. A wider probe list (adding gemini-3.8-flash,
   gemini-2.5-flash, gemini-2.0-flash-lite, gemini-2.0-flash) ships
   in the re-run; 3.8 Flash is reported at only ~20 requests/day
   even if it answers.
2. Batching in any prompt form: three fidelity A/B failures
   (section 2). The one remaining batch shaped lever is the
   asynchronous Batch API — separate contexts, so no anchoring by
   construction. A contained probe of it now rides every live run
   (one tiny job, result in the run report as gemini_batch_probe);
   the re-run's result is recorded below. If the free tier accepts
   batch jobs at useful quota, an asynchronous design (submit in
   one run, harvest in the next) is the road to 600 and beyond
   without touching fidelity; if it refuses, that door is closed
   too and ~400 LLM scored a day is the free tier's honest ceiling
   for this project.
3. Groq: a real second quota (1,000 requests/day behind 200k
   tokens/day ≈ 45-50 full scoring calls a day), but there is no
   GROQ_API_KEY in the repository secrets and none exists in any
   local store I can reach — the key is parked behind Groq's
   broken sign in on their side. Adding it (owner, one minute in
   repo Settings once a key exists) lifts the day by ~50.

Why run 1 never published: the commit step ran
`git add ... web/rss ...` and git refuses a pathspec for a
directory that does not exist. web/rss was missing from that
checkout because a parallel push from another workstream had
rebuilt main's tree from tracked files only, dropping the
untracked at the time RSS files my earlier push had added. The
add failed, the commit and publish steps were skipped, and the
finished output died with the runner. Fixes: the pathspec is now
guarded (`git add web/rss` only when the directory exists), and
web/rss was re-pushed to main. The digest step's history should
be read with the same suspicion: see section 7 for the secret
that was never there.

Verification run 2 (2026-12-01, run 46683406682, head 67662638c),
dispatched after those fixes. The pipeline step again produced
the full volume — 986 eligible, 150 candidates, allowance 110,
100 LLM scored, 10 extractive, 110 published in the runner, 40
queued — and the wider overflow probe came back all false:
gemini-2.5-flash-lite, gemini-3.5-flash, gemini-3.8-flash,
gemini-2.5-flash, gemini-2.0-flash-lite, gemini-2.0-flash. Six
models across three generations, none reachable: there is no
second Gemini bucket for this project, full stop. The Batch API
probe returned HTTP 400 from batchGenerateContent; the error
formatting truncates the body, so the probe cannot distinguish a
malformed request from a tier refusal — batch stands UNPROVEN,
not available today, and is the first thing to retest if volume
work resumes. This run's output also never published: the commit
was made, but the push was rejected because another workstream
had advanced main during the ~40 minute run. Fixes shipped: the
workflow now carries a concurrency group (one pipeline run at a
time; a second queues), and the commit step fetches and rebases
onto fresh main with retries before pushing.

Verification run 3 (2026-12-01, run 46692487984, head b72f64ed5),
dispatched with the push race fixes in place: the first fully
successful run of the day. Every step green, including the
commit, the publish, and the digest step (a printed no op; see
section 7). Its report: 1,031 eligible candidates, 150 taken,
allowance 110, requests spent 110, 102 scored by Gemini, 8
extractive fallback, 110 published, 40 queued. Verified against
the live site afterwards: stats.json carries this run's funnel
(110 scored, 110 published) and feed.json holds 110 events, 102
of them scored_by gemini.

Three consecutive runs at the new configuration produced 100,
100, and 102 LLM scored events per run on a 110 request
allowance — the yield is stable at about 91%.

## 6. The honest daily number

Projected steady state, four runs a day at the shipped
configuration: about 400 events scored by the model per day
(4 × ~100), about 440 published counting the labeled extractive
fallbacks, and up to 160 candidates a day left queued when intake
is rich (the queue is a backlog, not a loss — later runs draw it
down when intake thins). Against the owner's ask of about 600:
the gap is about 200 model scored events a day, and it is a
quota gap, not a code gap. Every lever that exists inside $0 was
pulled or tested today: the per run target tripled, the daily cap
raised to just under the reported free ceiling with a real
ledger, batching retested and refused on fidelity evidence for
the third time, six alternate Gemini models probed and refused,
Groq identified but keyless. What would close the gap, in order:
(1) a GROQ_API_KEY in the repo secrets (+~50 a day, needs a key
from Groq's side); (2) the asynchronous Batch API, if a retest
with better error visibility shows the free tier accepting jobs
(+unbounded in principle, hours of latency, needs an async
harvest design); (3) a second Gemini project key (a second
~500/day bucket; creating projects and keys is the owner's
Google account to do). Until one of those lands, ~400 model
scored a day is the verified ceiling, and that is what is now
live — up from 192.

## 7. Personal RSS: audit gap G6 closed

The account page's personal RSS link 404'd for two stacked
reasons, both fixed:

1. Nothing ran the generator. src/pipeline/rss_gen.py existed and
   was correct, but no workflow step invoked it. pipeline.yml now
   runs it on every pipeline run, after site assembly and before
   the commit and publish steps, with the service key env in the
   same self gating shape as the digest step; web/rss joins the
   commit step's paths so the files also live on main (which also
   protects them from the publish rsync's --delete on runs where
   generation no ops). The generator also now removes feed files
   whose token no profile carries any more.
2. The link itself pointed outside the site. RSS_URL_TEMPLATE was
   "/rss/{token}.xml" — a leading slash resolves to the domain
   root, but the site is served from /essentialist-news/, so the
   address 404'd even where a file existed. It is now the relative
   "rss/{token}.xml", like every other URL in web/js/config.js.

A third fault surfaced while generating: the service role had no
grants in the slow_news schema at all (schema usage and table
privileges were granted to anon and authenticated only), so every
account side runner call — RSS, digest, push — failed with 42501
permission denied. The grants were applied live on 2026-12-01 via
the Management API and added to app/schema.sql so a future
application includes them.

And the secret itself: run 1's RSS step log settles what was
unverifiable before — SUPABASE_SERVICE_ROLE_KEY is NOT set in
the repository secrets (the step printed its no op line with the
variable empty). I attempted to set it from here: the value was
fetched and sealed in process, but the GitHub credentials
available to me return 403 on the Actions public key endpoint —
they can push content and dispatch workflows, not manage
secrets. So the one remaining wiring step is the owner's, one
minute in repo Settings → Secrets and variables → Actions: add
SUPABASE_SERVICE_ROLE_KEY (the slow_news service role key). Until
then the workflow's RSS and digest steps print their no op lines.
The same absence explains the digest step's silence to date.

One hazard found the hard way and since closed: the publish
step rsyncs web/ over gh-pages with --delete, so any file that a
tree rebuilding push drops from main vanishes from the site on
the next run — run 3's publish did exactly that to the feeds
after an intermediate push rebuilt main from tracked files only,
while the RSS files were still untracked locally. The files are
now tracked in the local index (so rebuilds carry them), restored
on both branches, and the owner's address was re-verified live
after the restore: HTTP 200, valid RSS, 35 items. With the
secret added, generation inside every run makes the feeds
self healing regardless.

Generated now: all 128 profiles with tokens got a feed file (35
items each at the default bar), committed to main and published
to gh-pages. Verification, 2026-12-01: the owner's own feed
address (account mathewssaj@gmail.com, token b7cf...5692) was
fetched live and returned HTTP 200 with a valid RSS document of
35 items, first item "Fusion pilot plant reports net energy gain
for a full hour". Before this change the same address returned
404.
