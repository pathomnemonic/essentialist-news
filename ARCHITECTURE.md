# Architecture & Trade-Off Review — the slow news product (Phase 1, revised to v2)

**Product:** A "slow news" reader and digest platform, a direct competitor to News Minimalist. Ingest thousands of daily news items, deduplicate them into real-world events, score each event for true significance, and surface only the handful that matter — on a minimalist web app and in threshold-driven digests. The product name is a single constant in the pipeline config (`PRODUCT_NAME`) plus the app README title, nowhere else; it was decided on 2026-11-30 as "Essentialist News" after a deep clearance check (verdict USE WITH CAUTION), and internal identifiers (the `slow_news` schema, repo paths) do not carry it.

**Hard constraint:** $0/month forever. Perpetual free tiers only. No trials, no pay-as-you-go overages, no credit card on file anywhere it could be charged.

**Status:** v2. This document is the decision record. §0 records the synthesis of the local Phase 1 draft, the Nov 30, 2026 free-tier research (which wins wherever it disagrees, because it cites official pages read that day), and the GenAI panel's two independent designs (Claude Opus 4.6 and GPT 6.1 Sol). Phase 2 (pipeline core) is built against this version.

---

## 0. Decisions (v2 synthesis)

| # | Question | Decision | Source and reason |
|---|----------|----------|-------------------|
| 1 | Database | **Shared Supabase project, new `slow_news` schema** | Local draft. The panel's Turso (Claude) and Cloudflare D1 (GPT) are rejected: one stack, one credential surface, the shared project is already kept alive by daily traffic so the 7-day pause rule never binds, and Supabase Auth + RLS are already integrated. Their generosity is unneeded at ~70 event rows/day. |
| 2 | Frontend hosting | **Cloudflare Pages** | Panel (both) + research. This overrides the local draft's GitHub Pages: the research quotes GitHub Pages terms barring use as a hosting service for an online business or SaaS, and Vercel Hobby bars commercial use outright. The pipeline emits plain static files either way, so switching hosts costs nothing. Cloudflare Pages free: unlimited static requests and bandwidth, 500 builds/month. |
| 3 | Email | **Brevo free, 300 sends/day** | Local draft + research. The panel picked Resend, but research verifies Resend free is 100/day and 3,000/month with hard failure past quota; Brevo is 300/day at the same $0. Global send cap in code: 280/day. Mechanism (owner ruling, 2026-12-01): Brevo is called from the digest-mailer Edge Function on the shared Supabase project; the pipeline's digest runner computes who is due and invokes the function per reader, and the function holds the API key as its BREVO_API_KEY secret. |
| 4 | LLM sizing | **Gemini Flash-Lite primary, funnel sized to a reported ~500 requests/day per project, treated as not guaranteed** | Research: Google no longer publishes free-tier numbers and states they are not guaranteed; Flash-Lite is reported at ~500 RPD, Gemini 3.8 Flash at only ~20 RPD (rejected as primary). Hard budgets in code: ≤40 scoring calls/run, ≤200/day, pacing between calls, and a resumable pending queue so a quota-exhausted day defers scoring instead of losing news. |
| 5 | Fallback LLMs | **Groq `openai/gpt-oss-120b`, then OpenRouter `:free` models** | Research: Groq free allows 1,000 requests/day but binds at 200,000 tokens/day (roughly 50+ scoring calls). OpenRouter free is 50 requests/day at $0 spend; its 1,000/day tier requires a ~$10 credit purchase, which breaks the $0 rule, so OpenRouter is a spare tire only. |
| 6 | Deterministic pre-scoring before the LLM | **Adopted** | Claude's strongest point, GPT concurs. Code scores and ranks every cluster before any LLM call; only clusters clearing the gate (≥2 independent sources, or a high pre-score) are extracted and sent. Deterministic guards then bound the LLM's output (see §3): single-source ceiling, and a composite that may not exceed the pre-score by more than 3.0 without being clamped and flagged. |
| 7 | Extractive fallback summary | **Adopted, labeled** | Both panel designs. When every provider fails, the card is published with the lead headline plus the first extracted sentence, stored as `summary_kind = 'extractive'`, and never presented as LLM-written. |
| 8 | Arc matching | **Code first, LLM as second signal only** | Panel formula adopted (0.4 entity + 0.3 keyword + 0.2 geographic + 0.1 temporal overlap). Code score ≥0.65 links on its own; 0.45–0.65 links only when the LLM's arc suggestion names the same arc with ≥0.6 confidence; an LLM suggestion alone never links an event. |
| 9 | Near-duplicate collapse | **SimHash adopted** | Both panel designs. A 64-bit SimHash over title + summary collapses wire copies republished across outlets (Hamming distance ≤3) before TF-IDF clustering. |
| 10 | Composite formula | **Equal-weight arithmetic mean kept for v1** | Local draft. Both panel models proposed a geometric mean; it is recorded as a Phase 3 calibration candidate, not switched silently, because changing the formula changes the meaning of every published score floor. |
| 11 | Personal RSS | **Static per-user files kept for v1** | Local draft. The panel's on-demand endpoint objection is recorded: this stack has no dynamic endpoint, files regenerate only for users whose floor was crossed or whose follows changed, and the design is revisited past ~200 users. |
| 12 | GDELT | **Off by default** | Local draft; the panel agrees it is optional enrichment. Research notes the DOC API asks one request per 5 seconds, returns metadata only, and requires attribution. |
| 13 | Regional terms flag | **Recorded for the owner** | Research: Gemini free-tier terms bar API clients made available to users in the EEA, Switzerland, or the UK, and free-tier inputs may be used to improve Google's products (inputs here are public news text only). No free workaround exists; this is a conscious launch decision, not a build blocker. |

---

## 1. Decisions vs. the reference stack

The Gemini-drafted reference stack (Python + GitHub Actions + Supabase + Google AI Studio + Vercel/Cloudflare + Brevo) is sound, but the owner already runs a proven stack: one shared Supabase project with per-app schemas and RLS, GitHub Actions scheduled workflows, static hosting, repos under `github.com/pathomnemonic`. Where the existing stack fits, it wins: fewer accounts, fewer credentials, infrastructure already exercised daily. §0 records where v2 departs from this draft.

| # | Question | Decision | One-line reason |
|---|----------|----------|-----------------|
| a | Database | **New `slow_news` schema in the shared Supabase project** (`replaqmcwynrxclunkck`) | The shared project is already pinged daily and never pauses; a second free project would pause after 7 idle days and doubles credential surface. |
| b | Frontend | **Static-first PWA on Cloudflare Pages** (v2, see §0 decision 2), dynamic bits via Supabase directly | The public feed is the same for everyone and can be pre-rendered to JSON; per-user state (settings, follows, personal RSS token) lives in Supabase and is read client-side. No server framework needed. |
| c | Ingestion runtime | **Python 3.12 in GitHub Actions**, scheduled every 6 hours | Matches the reference stack and the owner's Actions experience; Python has the best free extraction/clustering libraries. |
| d | LLM | **Provider abstraction; Gemini free tier primary (AI Studio), Groq free tier and OpenRouter free models as fallbacks** | One JSON-schema contract, three interchangeable backends, exponential backoff; no single quota can kill a run. |
| e | Email | **Brevo free tier (300 emails/day) for digests; personal RSS + Web Push as the uncapped channels** | Email is deliberately rationed by the threshold design; RSS and push cost nothing per user and scale without caps. |

### 1a. Database: shared project, new schema

- New schema `slow_news` in project `replaqmcwynrxclunkck`, following the owner's established per-app pattern (public for Dx Dash, `language_dash`, `meddaily`, `studybible`, `daybench`).
- **Pause rule solved for free:** Supabase free projects pause after ~7 days of inactivity. The shared project is already kept alive by the other apps' daily traffic and keepalive pings. A separate free project would need its own keepalive discipline and would still be one missed week from pausing — and a paused project silently kills the digest pipeline.
- **Risk accepted:** one project's 500 MB database quota is shared across all apps. This product is text-only and aggressively pruned (see §4): raw articles are discarded after extraction, events are small rows. Budgeted footprint: under 50 MB steady state, with a monthly prune job for article rows older than 90 days.
- RLS on every table from day one, per house rule. Public read access is granted only to published events and arcs via explicit policies; everything user-scoped is owner-only.

### 1b. Frontend: Cloudflare Pages static PWA + Supabase as the dynamic surface

v1 chose GitHub Pages for familiarity. v2 switches to Cloudflare Pages (§0 decision 2): the Nov 30, 2026 research quotes GitHub Pages terms barring use as a free hosting service for an online business or SaaS, and Cloudflare Pages free carries no commercial-use prohibition, unlimited static requests and bandwidth, and 500 builds/month. The build output is plain static files, so nothing else in the design changes.

- The **public feed is identical for all visitors**. The pipeline already runs every 6 hours; it can emit `feed.json`, per-domain JSON, and archive pages as static files committed to the Pages branch (or built by a Pages workflow). Reading news costs zero database queries and zero function invocations.
- **Per-user surfaces are thin and fit Supabase directly:**
  - *Settings & preferences:* authenticated writes to `slow_news.user_preferences` via Supabase Auth + RLS. The static app is a Supabase JS client; no custom backend.
  - *Personal RSS:* each user gets an unguessable token. Their feed is generated by the pipeline into a static file at an unlisted path (`/rss/<token>.xml`) on each run — regenerated only for users whose floor was crossed or whose follows changed. Static file, secret URL, zero compute per read. Token rotation = delete and regenerate the file.
  - *Follow Resolution & arc pages:* arc timelines are public and static; the follow action is an authenticated insert into `arc_follows`.
  - *Web Push:* subscriptions stored in `push_subscriptions`; sending happens from the digest job (see §1e).
- **Trade-off accepted:** no server-side rendering and no edge personalization. For a typography-first reader this is a feature: first paint is a static file, the app works offline as a PWA, and there is no hosting bill at any scale.

### 1c. Ingestion: Python on GitHub Actions, every 6 hours

- GitHub Actions scheduled workflows are already the owner's proven cron (his capture workflows run this way). Free for public repos; the repo will be public (with the standing pre-public personal-data scan).
- Python for the ecosystem: `feedparser` for RSS, `trafilatura` for article extraction, `scikit-learn` TF-IDF for clustering — all free, all local, no API keys.
- 4 runs/day at 6-hour intervals. Each run is budgeted at under 10 minutes of wall time, far inside Actions limits.
- GDELT is an optional enrichment source behind a config flag, off by default in v1: RSS alone saturates the funnel (§5), and GDELT's firehose adds dedup burden without adding signal at our thresholds. Revisit after launch if coverage gaps appear.

### 1d. LLM: abstraction layer, Gemini primary, two free fallbacks

One internal interface: `score_and_synthesize(cluster) -> strict JSON`. Three providers implement it:

1. **Primary: Google AI Studio, Gemini 3.5 Flash-Lite free tier** (model `gemini-3.5-flash-lite`). Chosen for the largest reported free request volume (~500 requests/day per project, not guaranteed; see §4). Gemini 3.8 Flash is reported at only ~20 requests/day and is not viable as the primary. Free-tier data terms differ from paid; acceptable here because all inputs are public news text — nothing private is ever sent.
2. **Fallback 1: Groq free tier** (fast inference, free developer tier with per-model rate limits). Used automatically on Gemini 429s after backoff.
3. **Fallback 2: OpenRouter free models** (`:free` endpoints). Last resort; quality varies, so fallback-2 output is flagged in the database (`scored_by`) for later audit.

Rules of the layer:

- Strict JSON schema enforced on every call; a response that fails validation is retried once, then the cluster is deferred to the next run rather than guessed at.
- Exponential backoff with jitter on 429/5xx; a per-run request budget (§5) that, when exhausted, stops scoring and lets the next run pick up the queue. The pipeline is resumable by design: unprocessed clusters persist in Postgres with a `pending` state.
- Provider and model name recorded on every event row, so scoring drift between providers is measurable instead of anecdotal.

### 1e. Delivery: Brevo email, rationed by design; RSS and push uncapped

- **Brevo free tier: 300 emails/day**, called from the digest-mailer Edge Function on the shared Supabase project (the pipeline runner invokes the function; the function's BREVO_API_KEY secret is the credential). That cap is the binding constraint on email scale, so the product design treats email as the scarce channel:
  - Digests are **threshold-driven**: an email is sent only when at least N stories (user-configured, default 5) have cleared the user's personal noise floor since their last digest. Most days, most users get nothing — which is the product's promise.
  - A hard daily send queue in `digest_logs` with a global cap of 280 sends/day (headroom under 300), prioritized by oldest-waiting digest. If the queue ever exceeds the cap, overflow users are nudged in their next successful digest to switch to RSS/push.
  - Realistic ceiling: ~280 threshold-crossed digests/day. At the expected crossing rate (a digest every few days per active user), that supports on the order of a thousand email users. Beyond that, email becomes a paid decision for the owner — flagged, not silently breached. No card is on file, so Brevo cannot charge; worst case is sends stop at the cap.
- **Personal RSS:** static files per §1b. Unlimited readers, unlimited polls, $0.
- **Web Push:** subscriptions via the Push API; payloads sent from the GitHub Actions digest job using VAPID (free, no intermediary service). Push is sent at the same threshold crossing as email, for users who opt in. No per-message cost at any scale.
- Transactional needs (confirmation, password reset) are handled by Supabase Auth's built-in email within its free limits, keeping Brevo purely for digests.

---

## 2. Data model (schema sketch, `slow_news`)

Conventions: all ids `uuid primary key default gen_random_uuid()`; timestamps `timestamptz`; RLS enabled on every table. Local pipeline writes go through a service-role connection from GitHub Actions (never shipped to clients). Clients use the anon/authenticated roles only.

```sql
create schema if not exists slow_news;

-- One row per source article seen, kept 90 days then pruned.
create table slow_news.articles (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references slow_news.events(id) on delete set null,
  source_name text not null,            -- outlet label, e.g. 'Reuters'
  source_feed text not null,            -- feed identifier from config
  url text not null unique,             -- dedup key #1
  title text not null,
  guid text,                            -- RSS guid, dedup key #2
  published_at timestamptz,
  fetched_at timestamptz not null default now(),
  raw_summary text,                     -- RSS description, kept for clustering
  extracted_text text,                  -- only for top candidates; nulled after scoring
  is_primary_link boolean not null default false  -- open-access/primary source preferred
);

-- One row per clustered real-world event. The product's core object.
create table slow_news.events (
  id uuid primary key default gen_random_uuid(),
  story_arc_id uuid references slow_news.story_arcs(id) on delete set null,
  headline text not null,               -- neutral, written by the LLM
  consensus_summary text not null,      -- one paragraph of established facts
  sources_differ text,                  -- bullet note where framing/facts diverge; null if none
  scale numeric(3,1) not null check (scale between 0 and 10),
  permanence numeric(3,1) not null check (permanence between 0 and 10),
  composite numeric(3,1) not null check (composite between 0 and 10),
  domains text[] not null default '{}', -- subset of the six domain tags
  scored_by text not null,              -- provider+model, for drift audits
  source_count int not null default 0,  -- independent outlets in the cluster
  status text not null default 'published'
    check (status in ('pending','published','held','rejected')),
  first_seen_at timestamptz not null default now(),
  event_date timestamptz not null       -- when it happened, best estimate
);
create index on slow_news.events (composite desc, event_date desc);
create index on slow_news.events (story_arc_id);

-- Persistent threads across weeks/months.
create table slow_news.story_arcs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  summary text not null,                -- living one-paragraph state of the story
  domains text[] not null default '{}',
  status text not null default 'open' check (status in ('open','resolved')),
  resolved_at timestamptz,
  resolution_summary text,              -- filled when a decisive milestone closes the arc
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Users mirror Supabase Auth; profile row created on first sign-in.
create table slow_news.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  rss_token uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now()
);

create table slow_news.user_preferences (
  user_id uuid primary key references slow_news.profiles(id) on delete cascade,
  noise_floor numeric(3,1) not null default 5.5 check (noise_floor between 0 and 10),
  min_stories_per_digest int not null default 5 check (min_stories_per_digest >= 1),
  domains text[] not null default '{}', -- empty = all domains
  email_enabled boolean not null default true,
  push_enabled boolean not null default false,
  digest_cadence text not null default 'threshold'
    check (digest_cadence in ('threshold','weekly')),
  last_digest_at timestamptz
);

create table slow_news.arc_follows (
  user_id uuid not null references slow_news.profiles(id) on delete cascade,
  story_arc_id uuid not null references slow_news.story_arcs(id) on delete cascade,
  created_at timestamptz not null default now(),
  notified_at timestamptz,             -- set when the resolution notice went out
  primary key (user_id, story_arc_id)
);

create table slow_news.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references slow_news.profiles(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,          -- full PushSubscription JSON incl. keys
  created_at timestamptz not null default now()
);

create table slow_news.digest_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references slow_news.profiles(id) on delete cascade,
  channel text not null check (channel in ('email','push','rss')),
  event_ids uuid[] not null,            -- what was in this digest
  story_count int not null,
  provider_message_id text,             -- Brevo id for email sends
  status text not null default 'sent' check (status in ('queued','sent','failed','skipped_cap')),
  created_at timestamptz not null default now()
);
create index on slow_news.digest_logs (user_id, created_at desc);
```

**RLS notes**

- `events`, `story_arcs`: public read (`select` for `anon` and `authenticated`) only where `status = 'published'` (events) — arcs are public in full. No client writes.
- `articles`: no client access at all. Pipeline-only, service role.
- `profiles`, `user_preferences`, `arc_follows`, `push_subscriptions`: owner-only — every policy is `auth.uid() = id` (or `user_id`). Users can read and update their own preferences; inserts for follows/subscriptions are their own only.
- `digest_logs`: owner read-only for their own rows (useful for a "your digest history" view); writes are pipeline-only.
- The pipeline's service-role key lives only in GitHub Actions secrets. It is never in the frontend, never in the repo.

---

## 3. Scoring rubric (the editorial core)

Every clustered event is scored on two axes, 0.0–10.0 in 0.5 steps, plus a weighted composite. The rubric below is written into the scoring prompt verbatim, with anchors, because unanchored LLM scoring inflates: without fixed reference points, models drift toward 7–8 for anything that sounds serious.

**Composite = 0.5 × Scale + 0.5 × Permanence**, rounded to one decimal. Equal weights by design: a huge but fleeting event and a small but permanent one are both half-stories; the product's promise ("news that will still matter in a year") is served by refusing to let either axis dominate. A story must be strong on both to clear the default 5.5 floor comfortably.

### Scale — breadth of impact (people, economies, ecosystems affected, and how directly)

| Score | Anchor |
|-------|--------|
| **2** | A city-level event: a local plant closure (~500 jobs), a regional storm with no casualties, a mid-size company's product recall. Affects thousands, indirectly. |
| **5** | National significance in a mid-size country, or sector-wide: a national rail strike, a country changing its interest-rate regime, a drug approval for a condition affecting ~1M people. Affects millions. |
| **8** | Multi-country or global-sector impact: a major trade agreement signed, a pandemic-grade pathogen declared an international emergency, a foundational model release that changes an industry's economics. Affects tens to hundreds of millions. |
| **10** | Civilization-scale: outbreak of war between major powers, a treaty or discovery that restructures global order, a confirmed breakthrough like practical fusion or a universal cancer therapy. Affects billions or the trajectory of the species. Reserved: expect a true 10 perhaps once a year. |

### Permanence — structural shift vs. transient disruption

| Score | Anchor |
|-------|--------|
| **2** | Gone in a week: a market dip on a rumor, a celebrity or political gaffe, a storm that disrupts a weekend. Nothing is different a month later. |
| **5** | Effects last months to a few years: a CEO change at a major firm, a sanctions round that may be lifted, a drought season. The structure survives; the effects fade or can be reversed. |
| **8** | Lasting structural change, hard to reverse: a constitutional court ruling that redefines rights, a major merger that permanently concentrates an industry, a species declared extinct, a country adopting a new currency regime. Still clearly true in a decade. |
| **10** | Irreversible: a peace treaty ending a long war, a species extinction event, a scientific result that cannot be un-known, a border permanently redrawn and recognized. True in a century. |

### Anti-inflation rules (in the prompt, non-negotiable)

1. **Anchor-first:** the model must name the closest anchor above and below before assigning a number. Scores without anchor citations are rejected and retried.
2. **Base-rate discipline:** the prompt states the expected distribution: of 100 candidate events, roughly 60 should land below 5.0 composite, ~30 between 5.0–6.9, ~9 between 7.0–8.4, and ~1 at 8.5+. Judged per week, not per day: across a normal week only a handful of events clear 5.5, and a day clearing none is normal. A run whose distribution is wildly hotter than this is flagged in the run report for human review (`distribution_note` in score.py, wired into run.py's report in iteration 11).
3. **Single-source ceiling:** an event reported by only one outlet cannot score above 6.0 composite, however dramatic the claim. Unverified drama is exactly the noise being filtered.
4. **No credit for outrage:** emotional intensity, celebrity involvement, and social-media virality contribute zero to both axes. The prompt says so explicitly.
5. **Permanence skepticism:** announced intentions (a bill introduced, a merger proposed, a plan unveiled) score Permanence on the *announcement's* durability, not the outcome's — proposals that routinely die score low until enacted.
6. **Half-points only**, and a score of exactly 10 on either axis requires the model to justify why the once-a-year anchor fits.
7. **When in doubt, the lower score** (added iteration 11): a score between two anchors is a claim that the event plainly exceeds the lower anchor's examples; if the model cannot say how, it assigns the lower anchor's score. Deterministic backstops added the same iteration: the pre-score no longer pays for corroboration as if it were significance (source count alone tops out at 5.0, pre-score cap 7.0), a composite above 8.5 requires at least 4 independent reports and a pre-score of at least 6.0 or it is reduced to 8.5 and flagged (`high_band_gate`), and the headline-event rescore on new developments moves a third of the way up but halfway down, so weak good news cannot ratchet a story upward.

Domain tags (assign 1–2, never more): `Geopolitics`, `Science & Medicine`, `AI & Technology`, `Macroeconomics`, `Climate & Energy`, `Policy & Law`.

---

## 4. The pre-LLM funnel and the free-tier budget

The funnel exists to protect the LLM quota: cheap local computation discards ~98% of raw volume before any model sees a token.

### Per run (4 runs/day)

| Stage | In | Out | How |
|-------|----|----|-----|
| RSS fetch | ~100 curated feeds | **~1,300 raw items/run** (~5,000/day) | `feedparser`; dedup on URL + GUID against `articles` |
| Rule pre-filter | 1,300 | ~700 | Local blocklist/allowlist heuristics: sports scores, celebrity, weather minutiae, listicles, duplicate wire copies |
| Clustering | 700 | **~120 clusters** | TF-IDF cosine similarity on title + RSS summary; single-linkage at a conservative threshold |
| Cluster triage | 120 | **~40 candidates** | Deterministic pre-score (§0 decision 6): clusters ranked by independent-outlet count and a code-computed pre-score from source count and rubric keyword signals (≥2 outlets required to proceed; ≥3 fast-tracked). Single-source clusters are deprioritized and can never clear the gate on volume alone. |
| Extraction | 40 | **~18 full-text events** | `trafilatura` on the top candidates only; per cluster, extract the best open-access article in full plus headlines/summaries of the rest |
| LLM scoring + synthesis | 18 | **~18 scored events** | One batched call per cluster: scores, tags, consensus summary, sources-differ note. Deterministic guards then bound the result: single-source ceiling (§3 rule 3), and a composite more than 3.0 above the pre-score is clamped and flagged. If every provider fails, an extractive fallback summary is published, labeled `summary_kind = 'extractive'` (§0 decision 7) |
| Arc matching | 18 | ~2–4 arc links | One additional call only when a scored event ≥6.0 plausibly matches an open arc (embedding/shortlist pre-filter keeps this rare); new-arc proposals reviewed against a strict bar |

### LLM budget vs. Gemini free tier

- **Calls:** ~18 scoring calls + ~3 arc calls ≈ **21 calls/run × 4 runs = ~85 calls/day** at expected volume, with hard caps enforced in code at **40 calls/run and 200 calls/day**. Batched as one call per cluster, never one per article.
- **Tokens:** each scoring call carries ~3,000 input tokens (extracted text, capped) + ~600 output tokens ≈ 3,600 tokens → **~75k tokens/run, ~300k tokens/day** at expected volume.
- **Headroom, per the Nov 30, 2026 research:** Google no longer publishes free-tier numbers and states they are not guaranteed. Gemini 3.5 Flash-Lite is reported at roughly **500 requests/day per project** and 10–15 requests/minute, so the 200/day hard budget sits at about 40% of the reported cap, with calls paced seconds apart to stay far under per-minute limits. If the real cap is lower, or is cut again (the tier was cut sharply in December 2025 without notice), the provider layer (§1d) spills to Groq (200,000 tokens/day) and then OpenRouter (50 requests/day at $0 spend), and the pending-queue design means a quota-exhausted day degrades to "scores arrive next run," never to lost news. The funnel is deliberately sized to fit inside the reported Flash-Lite budget with headroom rather than to the older, larger published figures.
- **Verification duty:** free-tier numbers must be re-read from Google's published limits page at build time (Phase 2 kickoff) and the pacing constants set from the live figures, not from this document.

### Storage budget

Articles are pruned at 90 days; extracted text is nulled once an event is scored (summaries remain). Events and arcs are permanent but tiny (~2 KB/row). At ~70 published events/day the events table grows ~50 MB/year worst case — within the shared project's budget given the §1a monitoring, and a composite ≥8.0 "all-time" archive is kept forever while low-score events can be pruned at 1 year if space ever pressures.

---

## 5. Phased build plan

Each phase ends at a verification gate. No phase starts until the prior gate passes. This mirrors the owner's working loop: build, verify against the real record, iterate with panel review (GenAI both models + Gemini) on the user-facing surfaces before calling them done.

### Phase 2 — Pipeline first (backend, no UI)

- `slow_news` schema applied to the shared project; feed list (~100 feeds) curated and committed as config.
- Pipeline code: fetch → dedup → pre-filter → cluster → triage → extract → score/synthesize → arc match → write, runnable locally and in Actions.
- **Gate:** three consecutive scheduled runs complete unattended; a hand-checked sample of 30 scored events shows rubric-consistent scores (no inflation vs. §3 distribution); every published event has ≥2 independent sources or is under the single-source ceiling; run cost report shows LLM usage inside §4 budget.

### Phase 3 — Frontend (static PWA)

- Cloudflare Pages site: feed view with minimum-score slider (default ≥5.5), domain filter chips, timeframe switch (24h / 7d / 30d / All-Time ≥8.0), event cards with score breakdown, arc timeline view ("Previously on this story"), public archive, light/dark, PWA manifest + offline shell.
- Auth (Supabase), settings page writing `user_preferences`, Follow Resolution buttons, personal RSS link display, push opt-in.
- **Gate:** panel review pass (GenAI Claude + GPT, Gemini) on screenshots of every view, defects fixed and re-verified; Lighthouse PWA checks pass; the feed renders correctly with JavaScript talking only to static JSON + Supabase.

### Phase 4 — Digests & deployment

- Digest job: threshold check per user, email send through the digest-mailer Edge Function calling Brevo with the 280/day global cap enforced by the runner, Web Push fan-out, personal RSS regeneration, arc-resolution notifications; `digest_logs` written for every send.
- GitHub Actions workflows finalized (pipeline every 6h, digest check hourly), secrets documented, README deployment checklist.
- **Gate:** end-to-end test with seed users: a digest arrives exactly when the threshold is crossed and not before; the cap logic holds under a simulated 400-user backlog; an arc resolution triggers follow notifications once and only once; a full week of unattended runs with zero manual intervention.

### Phase 5 — Launch hygiene

- Personal-data scan of the full repo history before the repo is public (standing house rule), privacy page (what is stored, what is sent to LLM providers — public news text only), and a public "how scoring works" page publishing the §3 rubric.
- **Gate:** launch-gate checklist verified line by line against the live system, not the plan.

---

## 6. Owner steps (only the owner can do these)

Everything else is buildable without him. These require his accounts or his approval:

1. **Google AI Studio API key** — create a project and API key at aistudio.google.com (free tier, no billing enabled) and hand the key over for storage in GitHub Actions secrets.
2. **Groq account + API key** (fallback 1) — free developer account at groq.com; key to secrets.
3. **OpenRouter account + API key** (fallback 2) — free account at openrouter.ai; key to secrets. (Optional at launch; can be added later.)
4. **Brevo account** — signup under the PathoMnemonic identity is in progress (owner confirmed Brevo on 2026-12-01 after a comparison). Remaining step once it completes: set the API key as the digest-mailer function's BREVO_API_KEY secret, with BREVO_SENDER_EMAIL as the verified sender address he picks.
5. **New GitHub repo** — approve the name (working title `slow-news`, subject to his app-name clarity rule: the name must make the product obvious) and create or approve creation of `github.com/pathomnemonic/<name>`; he also approves making it public after the history scan, per house rule.
6. **Product decisions reserved to him:** final app name; sender domain for email; whether GDELT enrichment is ever switched on; the point (if any) at which email outgrows Brevo free and becomes a paid decision.

---

## 7. Cost ledger (proof of $0)

| Component | Provider | Tier | Monthly cost |
|-----------|----------|------|--------------|
| Database + Auth | Supabase (shared project) | Free | $0 |
| Scheduled compute | GitHub Actions (public repo) | Free | $0 |
| Frontend hosting | Cloudflare Pages | Free | $0 |
| LLM scoring | Google AI Studio Gemini | Free tier | $0 |
| LLM fallbacks | Groq, OpenRouter free models | Free tiers | $0 |
| Email digests | Brevo | Free, 300/day cap | $0 |
| Personal RSS | Static files on Pages | Free | $0 |
| Web Push | Push API + VAPID from Actions | Free | $0 |
| Extraction/clustering | Local Python libraries | Open source | $0 |

No credit card is required by any component. Every cap in the system fails closed (sends stop, scoring defers) rather than billing.
