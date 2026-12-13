"""Central configuration and budgets.

The product name lives in exactly one place: PRODUCT_NAME below (plus the
README title). Everything else in the codebase refers to the product
generically. Internal identifiers (the ``slow_news`` database schema, file
paths) deliberately do not carry the product name.
"""

# Decided by the owner 2026-11-30: "Essentialist News" (deep clearance
# check on file, verdict USE WITH CAUTION). If the name ever changes
# again, this is the one line to change.
PRODUCT_NAME = "Essentialist News"

DOMAINS = [
    "Geopolitics",
    "Science & Medicine",
    "AI & Technology",
    "Macroeconomics",
    "Climate & Energy",
    "Policy & Law",
]

# --- Funnel -----------------------------------------------------------------
CLUSTER_SIM_THRESHOLD = 0.30      # TF-IDF cosine, title + summary
# Group coherence floor: two groups merge only when the MEAN pairwise
# similarity across the groups reaches this floor (pairs outside the
# time window count as 0). Single linkage needed just one link at the
# pair threshold, so a bridge item sharing vocabulary with two
# unrelated events (a chip-smuggling guilty plea reads like both the
# Nvidia story and a drug-case plea) welded them into one story —
# the 2026-12-01 over-merge. The floor sits below the pair threshold
# because a genuine member is rarely similar to every other member;
# what it must not be is similar to only one.
CLUSTER_GROUP_COHERENCE = 0.20
CLUSTER_WINDOW_HOURS = 48         # only items within this window can cluster
# Shared-evidence floor for a stage 2 merge (2026-12-02): similarity
# alone welded four Taiwan items into one "story" — a chip-industry
# think piece, a tariff explainer, a daily market close, and a heroin
# smuggling case — because their pairwise cosines rested on ONE shared
# term: the place name "taiwan" carried 84–100% of every dot product,
# plus a digit collision ("15 years" vs "1.15%"). A merge below
# CLUSTER_STRONG_SIMILARITY must therefore share at least
# CLUSTER_MIN_SHARED_TERMS content terms across the two groups
# (the TF-IDF vocabulary: stop words already removed, pure digit
# terms excluded because digit tokens collide across unrelated
# contexts). No rarity cap: in a small corpus an event's own core
# names are its most frequent terms, and rarity was never the
# signal — breadth is. Same-event coverage shares names,
# organizations, and specifics, half a dozen terms or more; the
# welded pairs shared one or two. At or above the strong bar the
# text is near-verbatim and needs no term count.
CLUSTER_MIN_SHARED_TERMS = 3
CLUSTER_STRONG_SIMILARITY = 0.55
# Cross-language merge (2026-12-02, audit item 3): the same event in
# two languages published as two stories because TF-IDF shares almost
# no tokens across languages. After the TF-IDF stage, two groups with
# different language sets merge when they share at least this many
# distinctive anchors (proper nouns and numbers, folded for case and
# accents), where distinctive means present in at most
# CROSS_LANGUAGE_ANCHOR_MAX_GROUPS of the run's groups. Two is the
# floor because one shared name is one public figure, and one public
# figure anchors many different events; two rare names (or a name
# and a rare number) inside the window is what one event looks like
# from two languages.
CROSS_LANGUAGE_MIN_SHARED_ANCHORS = 2
CROSS_LANGUAGE_ANCHOR_MAX_GROUPS = 3
SIMHASH_NEAR_DUP_DISTANCE = 3     # Hamming distance <= this = same wire copy
MIN_SOURCES_TO_SCORE = 2          # independent outlets required at the gate
# Max clusters scored per run. The owner's scale ruling (2026-11-30)
# named scoring throughput, not reading, as the bottleneck (a run read
# ~11,000 items and scored 20), and approved batch scoring to lift
# this toward 200. Batching failed its fidelity A/B three times: the
# same live candidates scored singly and in batches drifted by a mean
# of 0.80 composite points at batch size 10 and 1.11 at size 5
# (2026-11-30), and the rebuilt v2 design at size 3 (full rubric
# repeated per event, temperature 0) still drifted 0.887 with 8 of 24
# compared events over 1.0 (2026-12-01), against a ship rule of mean
# at or below 0.5 and at most 3 events over 1.0. So scoring stays one
# event per call, and volume comes from spending the whole free tier
# across two phases (owner's 600 a day order, 2026-12-01): the first
# PHASE_A_EVENTS candidates ride the primary model's daily request
# budget, the rest ride an overflow chain (a second Gemini model
# bucket when the project can reach one, then Groq's separate free
# quota). 150 candidates a run, four runs a day, is the 600 goal.
# Full record: scoring-volume-600-2026-12-01.md.
EXTRACTION_LIMIT = 150            # max clusters scored per run
PHASE_A_EVENTS = 105              # of those, scored on the primary model
# Per domain scoring floor (owner's subject depth requirement, 2026-11-30):
# this many of each run's scoring slots are reserved for each domain's best
# candidates before the remaining slots fill by global rank, so no subject
# a reader can tap starves because another domain had a louder day.
DOMAIN_SCORING_FLOOR = 20
# Events per batched scoring call. Batching is OFF (BATCH_SCORING
# below): every A/B so far drifted too much (see EXTRACTION_LIMIT's
# note). The code path stays for a future retest if the model or the
# prompt changes; the A/B workflow (ab-batch.yml) is the retest route.
BATCH_SIZE = 10
BATCH_SCORING = False             # off = every event scored by its own call
MIN_PRESCORE_TO_SCORE = 5.0       # single-source escape hatch at the gate

# --- Reporting lineage and coverage flags -------------------------------------
# Two items in a cluster are the same reporting lineage when one is the
# other's wire copy: their title + summary keyword sets overlap at or above
# this Jaccard similarity. Independently reported stories on the same event
# share far fewer of their words; near-verbatim copies with light edits
# (a trimmed headline, a cut summary) share almost all of them.
LINEAGE_TEXT_SIMILARITY = 0.80
# An event is flagged early_developing when it is fresh, already scores as
# significant, and still rests on very few independent reports — the facts
# are likely to move. See cluster.coverage_flags.
EARLY_DEVELOPING_WINDOW_HOURS = 12
EARLY_DEVELOPING_MIN_COMPOSITE = 6.0
EARLY_DEVELOPING_MAX_LINEAGES = 2

# The typed vocabulary for the sources-differ note (LLM contract):
# fact = outlets report different facts or figures; framing = same facts,
# different emphasis or lead; interpretation = different explanations of
# cause or meaning; forecast = different predictions of what happens next.
DIFFER_TYPES = ["fact", "framing", "interpretation", "forecast"]

# --- LLM budget ---------------------------------------------------------------
# Research (2026-11-30): Gemini Flash-Lite free tier is reported at roughly
# 500 requests/day per project and is NOT guaranteed. Budgets sit well under
# that, and the pending queue absorbs any shortfall.
# Phase A budgets (2026-12-01): scoring is one event per call, so the
# per run budget bounds PHASE_A_EVENTS scoring slots plus retry
# headroom, and the daily cap is enforced across runs by the ledger
# in run.py (allowance = what is left of the day divided by the runs
# still to come). The daily cap sits under the reported ~500/day free
# tier allowance with margin, because the reported figure is not
# guaranteed and retries count against it too.
LLM_CALLS_PER_RUN_BUDGET = 115
LLM_CALLS_PER_DAY_BUDGET = 470
# Overflow phase budgets: a separate, smaller request budget for the
# overflow chain (second Gemini model bucket, then Groq). Groq's own
# binding limit is tokens (200k/day), not requests, so this budget is
# a pacing guard, not the quota itself.
OVERFLOW_CALLS_PER_RUN_BUDGET = 50
# Probed per run, one tiny request each; only models that answer
# join the chain. gemini-3.1-flash-lite leads the list since
# 2026-12-04: same published free tier as the primary model
# (500 requests/day), never probed before that date. The
# 2026-12-01 verification run probed
# gemini-2.5-flash-lite and gemini-3.5-flash: both unreachable for
# this project. The wider list costs four extra requests a day and
# settles the remaining generations (3.8 Flash is reported at only
# ~20 requests/day, but a bucket is a bucket).
OVERFLOW_GEMINI_MODELS = [
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3.8-flash",
    "gemini-2.5-flash",
    "gemini-2.0-flash-lite",
    "gemini-2.0-flash",
]
LLM_MIN_INTERVAL_SECONDS = 4.0    # pacing between calls
LLM_MAX_RETRIES = 3               # per provider, exponential backoff
GEMINI_MODEL = "gemini-3.5-flash-lite"
GEMINI_TEMPERATURE = 0.0          # deterministic scoring (see llm.py)
GROQ_MODEL = "openai/gpt-oss-120b"

# --- Scoring guards -----------------------------------------------------------
SINGLE_SOURCE_CEILING = 6.0       # composite cap for one-outlet events
PRESCORE_CLAMP_MARGIN = 3.0       # composite may exceed pre-score by at most this
DEFAULT_NOISE_FLOOR = 5.5

# An event no model judged (extractive fallback) must never clear the
# default bar: its scores are a deterministic guess, and silence beats a
# made-up score (fleet brief 2026-12-04). One half step under the bar.
EXTRACTIVE_SCORE_CEILING = DEFAULT_NOISE_FLOOR - 0.5

# Coverage alert threshold (fleet brief 2026-12-04): when the extractive
# share of a run's scored events exceeds this, the run alerts instead of
# passing green on mostly guessed scores.
COVERAGE_ALERT_THRESHOLD = 0.25
# Widely discussed (owner ruling, 2026-12-02): a story below the
# default bar can still be the thing everyone is talking about. It
# earns a place at the end of the feed, never in the scored deck,
# inside the window below. The window is hard: at 48 hours the
# story drops out however wide the coverage stays. The owner's
# refinement the same day narrowed the pool itself: Scale above
# the bar, Permanence below it, composite below it. The pool
# originally also required at least 30 distinct outlets (the
# 95th percentile of that edition's outlet counts: median 8, 75th
# percentile 11, 90th percentile 20, maximum 135); the owner
# removed the coverage criterion later the same day
# (2026-12-02): how widely a story was carried is reported on
# its card as information, never a gate. On that live edition
# the pool is empty under either definition, which the product
# accepts: silence is valid.
WIDELY_DISCUSSED_WINDOW_HOURS = 48
# The high band gate (iteration 11): a composite above HIGH_BAND_THRESHOLD
# needs exceptional corroboration, at least this many independent reports
# (lineages) and a pre score that itself reached HIGH_BAND_MIN_PRESCORE,
# or apply_guards reduces it to the threshold and flags it.
HIGH_BAND_THRESHOLD = 8.5
HIGH_BAND_MIN_LINEAGES = 4
HIGH_BAND_MIN_PRESCORE = 6.0
# The intent cap (score.apply_guards, rubric rule 5 in code):
# Permanence ceilings by the enactment stage a story's own text
# evidences. Words alone persist for nobody, however senior the
# speaker; a decision made and funding committed each raise the
# ceiling one step; a change in force is uncapped.
WORDS_ONLY_PERMANENCE_CAP = 3.0
DECIDED_PERMANENCE_CAP = 5.0
FUNDED_PERMANENCE_CAP = 6.5

# --- Story arcs ----------------------------------------------------------------
ARC_LINK_THRESHOLD = 0.65         # code score at/above this links on its own
ARC_CANDIDATE_THRESHOLD = 0.45    # below link; needs an agreeing LLM signal
ARC_LLM_MIN_CONFIDENCE = 0.6

# --- Arc lifecycle ---------------------------------------------------------------
# Status is computed in code from event timing (arcs.compute_arc_status);
# only the resolved judgment comes from the LLM arc synthesis.
ARC_DEVELOPING_WINDOW_HOURS = 48  # a consequential event this recent: developing
ARC_STALLED_AFTER_DAYS = 7        # a full quiet week with no event: stalled
ARC_FADED_AFTER_DAYS = 21         # three quiet weeks, never resolved: faded
# Damped re-scoring (2026-12-13). A story picked up again in a later run was
# re-judged from scratch and the new score replaced the old: across 13 run
# pairs, 95 of 175 re-processed stories moved 1.0 or more on an axis, evenly
# up and down (46 and 49), which is noise, not news. With the switch on, a
# re-judged cluster that shares a link with an archived event from the last
# RESCORE_LOOKBACK_DAYS days is blended with that event's stored score
# (weight RESCORE_WEIGHT_PRIOR on the stored score), and the history gains an
# entry instead of starting over. When reporting has really grown (the
# cluster holds RESCORE_GROWTH_LINEAGES more independent news lineages than
# the stored event) the stored score weighs RESCORE_WEIGHT_PRIOR_GROWN, so a
# true development still moves a score. Off until Orion's drift gate passes.
RESCORE_DAMPING_ENABLED = False
RESCORE_WEIGHT_PRIOR = 0.7
RESCORE_WEIGHT_PRIOR_GROWN = 0.5
RESCORE_GROWTH_LINEAGES = 2
RESCORE_LOOKBACK_DAYS = 7
SCORE_HISTORY_LIMIT = 12          # score entries kept per headline event

# --- Digests --------------------------------------------------------------------
# Owner ruling, 2026-12-01 (final form): Brevo is the sending
# service, confirmed after a comparison (Resend free caps at 100
# sends a day and wants a verified domain; SES starts sandboxed;
# SendGrid has no real free plan). Brevo is called from the
# digest-mailer Edge Function on the shared Supabase project; its
# API key is that function's BREVO_API_KEY secret, set when the
# owner's Brevo signup completes. This supersedes the earlier
# same-night note that ruled Brevo out in favor of Supabase's
# built in mailer.
#
# Fallback note, documented only: Supabase's built in mailer sends
# Auth mail only, at a documented 2 emails per hour across the
# whole project, to organization team addresses (Supabase docs,
# checked 2026-12-01). It cannot carry digest mail; it is recorded
# here so nobody mistakes it for a sending path.
BREVO_DAILY_LIMIT = 300           # Brevo free tier
DIGEST_DAILY_SEND_CAP = 280       # headroom under the Brevo cap
DEFAULT_MIN_STORIES_PER_DIGEST = 5
