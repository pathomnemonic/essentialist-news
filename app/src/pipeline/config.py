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
CLUSTER_WINDOW_HOURS = 48         # only items within this window can cluster
SIMHASH_NEAR_DUP_DISTANCE = 3     # Hamming distance <= this = same wire copy
MIN_SOURCES_TO_SCORE = 2          # independent outlets required at the gate
# Max clusters scored per run. Was 20 until 2026-11-30; the owner's scale
# ruling that day named scoring throughput, not reading, as the bottleneck
# (a run reads ~11,000 items and scored 20). Batch scoring (several events
# per Gemini call, BATCH_SIZE below) makes 200 scored events cost ~20
# requests, inside the per run budget, so the limit is now the number of
# events worth scoring, not the number of calls.
EXTRACTION_LIMIT = 200            # max clusters scored per run
# Per domain scoring floor (owner's subject depth requirement, 2026-11-30):
# this many of each run's scoring slots are reserved for each domain's best
# candidates before the remaining slots fill by global rank, so no subject
# a reader can tap starves because another domain had a louder day.
DOMAIN_SCORING_FLOOR = 20
# Events per batched scoring call (owner's scale plan, 2026-11-30). The
# rubric text is unchanged; the batch prompt asks for one result object per
# event, in order, each validated by the same contract as a single call.
# Validated by a live A/B before it shipped: see
# database-expansion-and-archive-2026-11-30.md.
BATCH_SIZE = 10
BATCH_SCORING = True              # off = every event scored by its own call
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
# Per run budget raised 40 -> 50 on 2026-11-30 with batch scoring: a run
# scoring 200 events needs ~20 batch calls, and the rest of the 50 is
# headroom for retries and single call fallbacks for events a batch
# response dropped. Four runs a day at the full 50 still equals the
# standing 200/day cap exactly, so the daily cap holds.
LLM_CALLS_PER_RUN_BUDGET = 50
LLM_CALLS_PER_DAY_BUDGET = 200
LLM_MIN_INTERVAL_SECONDS = 4.0    # pacing between calls
LLM_MAX_RETRIES = 3               # per provider, exponential backoff
GEMINI_MODEL = "gemini-3.5-flash-lite"
GROQ_MODEL = "openai/gpt-oss-120b"

# --- Scoring guards -----------------------------------------------------------
SINGLE_SOURCE_CEILING = 6.0       # composite cap for one-outlet events
PRESCORE_CLAMP_MARGIN = 3.0       # composite may exceed pre-score by at most this
DEFAULT_NOISE_FLOOR = 5.5
# The high band gate (iteration 11): a composite above HIGH_BAND_THRESHOLD
# needs exceptional corroboration, at least this many independent reports
# (lineages) and a pre score that itself reached HIGH_BAND_MIN_PRESCORE,
# or apply_guards reduces it to the threshold and flags it.
HIGH_BAND_THRESHOLD = 8.5
HIGH_BAND_MIN_LINEAGES = 4
HIGH_BAND_MIN_PRESCORE = 6.0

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
SCORE_HISTORY_LIMIT = 12          # score entries kept per headline event

# --- Digests --------------------------------------------------------------------
BREVO_DAILY_LIMIT = 300
DIGEST_DAILY_SEND_CAP = 280       # headroom under the Brevo cap
DEFAULT_MIN_STORIES_PER_DIGEST = 5
