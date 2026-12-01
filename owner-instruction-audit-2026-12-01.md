# Owner instruction audit: Essentialist News, 2026-12-01

Method: every distinct owner instruction in `owner-direction-2026-11-30.md`,
`VISION.md`, the iteration reports, `monetization-comparison-2026-11-30.md`,
`accounts-pro-2026-11-30.md`, `bias-rating-system-2026-11-30.md`, and
`database-expansion-and-archive-2026-11-30.md` was checked against the code
in `web/` and `app/src/`, and, where the surface is live, against the served
site (files read back from https://pathomnemonic.github.io/essentialist-news/
on 2026-12-01; the live HTML, JS, CSS, and service worker are byte identical
to the local tree, and live `data/feed.json` and `data/stats.json` are the
2026-12-01T06:35Z live run). Later rulings supersede earlier ones; superseded
items are marked superseded, never as gaps. Three gaps the owner named on
2026-12-01 are being fixed by a parallel build leg and are marked IN FLIGHT.
The timeframe gate is judged against the owner's 2026-12-01 refinement
(Day, Week, Month free; only Everything so far is Pro), which iteration 14
is implementing now: IN FLIGHT.

Verdicts: Implemented / Partial / Missing / Superseded / Blocked (owner
step) / In flight.

## VISION.md (standing gate)

| # | Instruction | Source | Verdict | Evidence |
|---|---|---|---|---|
| V1 | Thousands in, a handful out; the filter is the product | VISION | Implemented | Live stats funnel: 25,742 items read, 48 published, 5 above the 5.5 bar (live `data/stats.json`) |
| V2 | Every event scored on Scale and Permanence, scoring shown | VISION | Implemented | Live feed events carry `scale`, `permanence`, `composite`; expansion and export show the parts (`web/js/cards.js`, `web/js/pro.js` exportStoryText) |
| V3 | One event one card; consensus first, differences stated plainly | VISION | Implemented | `consensus_summary` and `sources_differ` on every live event; rendered in the expansion (`web/js/cards.js`) |
| V4 | Stories followed over time; an arc shows what happened before and says when it resolves | VISION | Implemented | Arc drawer and "Previously on this story" (`web/js/app.js`, `web/js/cards.js` arcStatusText, lines 454 to 479); arc follows persist and sync (`arc_follows`) |
| V5 | Reader sets the bar; digests only when enough clears the reader's threshold; silence is a valid output | VISION | Implemented | Bar is never gated (`web/js/app.js`); digest threshold rule in `app/src/pipeline/digest.py`; quiet day states in the feed (`web/js/app.js` quietDayTitle/Line) |
| V6 | Calm by design; no engagement mechanics, no streaks, no push for its own sake | VISION | Implemented | No engagement mechanics anywhere in `web/js`; the cheap personalization roadmap restates the ban (`monetization-comparison-2026-11-30.md` addendum) |
| V7 | Zero dollars per month, free tiers only | VISION | Implemented | Static GitHub Pages host, GitHub Actions pipeline, shared Supabase free tier; no paid service referenced in code or workflows |
| V8 | Zen look and feel: soft, quiet, generous space | VISION | Implemented | Settled design tokens in `web/css/styles.css`; zen first run introduction (`web/js/intro.js`) |

## Owner direction, 2026-11-30, before iteration 13

| # | Instruction | Source | Verdict | Evidence |
|---|---|---|---|---|
| 1 | App opens onto the reading experience, not filters; one quiet Filters control | Direction 5:24 and 5:32 PM | Implemented | Feed opening is header, status line, stories; Filters is one control opening the pop up (`web/index.html`, iteration 13) |
| 2 | Parity audit against News Minimalist | Direction 5:32 PM | Implemented | `parity-news-minimalist-2026-11-30.md`; its filter gaps folded in as the Pro subfilters (row 24). Residual parity items are the per category thresholds and outlet muting, which live on as roadmap items (gap G9) |
| 3 | Density: compress the top, multiple stories visible, adjust text size to match | Direction 6:01 PM | Partial | Density fully implemented and measured: three full stories at 390x844 and 412x915 (iteration 13 report). No reader facing text size control exists anywhere (`grep textSize/fontSize` in `web/js` and `web/*.html`: nothing); card text was resized by design only. See gap G8 |
| 4 | Clicking the title opens the lead article, new tab | Direction 6:04 PM | Implemented | Headline anchor to `primary_link` (`web/js/cards.js`); live links verified real (iteration 13 live sample) |
| 5 | Score calibration tightens; high scores rarer | Direction 6:06 PM ruling 1 | Implemented | Live run distribution: top score 7.0, 5 of 48 at or above 5.5, none at or above 8.5 (live `stats.json` score_bands) |
| 6 | Read stories stay in place and turn gray | Direction 6:06 PM ruling 2 | Implemented | `.card-seen` muted treatment (`web/css/styles.css` line 722); seen state persists on device (`web/js/app.js`) |
| 7 | Card view option: full screen cards, one story per display | Direction 6:06 PM ruling 3, as reshaped by iteration 13 ruling 10 | Implemented | Card view stage fits one screen exactly (iteration 13 measurements); deck navigation overlay |
| 8 | Lean list face, nuts and bolts only | Direction 6:06 PM ruling 4 | Superseded | Replaced by the card face ruling (iteration 13 ruling 13, row 44): exactly three things on the face |
| 9 | Subject reading path: tap a subject label, read just that subject, one clear way back | Direction 6:07 PM | Implemented | `web/js/app.js` subject state, subject bar with the subject's color, `subject-all` way back (lines 717 to 751, 1231 to 1234); the subject path is not blocked by the domain Pro gate (subjectCriteria applies independently, lines 502 to 506) |
| 10 | Default timeframe is the week | Direction 6:14 PM | Implemented | `Filters.DEFAULT_TIMEFRAME` is 7d; status line keys off the week |
| 11 | Expansion model: headline and blurb by default, expand in place for everything plus a longer version; pipeline writes two lengths | Direction 6:19 PM | Implemented | Live events carry `summary_long` beside `consensus_summary`; expansion renders it (`web/js/cards.js`) |
| 12 | App shell vision: logo and hamburger, navigation in the menu, one status line, swipe in both views, Saved view, zen introduction, app feel | Direction 6:24 PM | Implemented | Iteration 12 built the shell; iteration 13 rulings 1, 7, 8, 14, 21 (rows 32, 38, 39, 45, 52) brought it to its current form; menu holds Feed, Archive, Scoring, Settings, Saved, Introduction |
| 13 | Filters control on the right of the top bar, hamburger on the left | Direction 6:26 PM | Implemented, with a refinement in flight | Layout is live (`web/index.html`); the 2026-12-01 refinement (symbol button, wordmark larger) is row 63 |
| 14 | Settings persist across refresh (bug fix) | Direction 6:26 PM | Implemented | View, seen, saved, dismissed, and introduction state all in localStorage (`web/js/app.js` lines 81 to 244); account sync layered on top for signed in readers |
| 15 | Digest domain checkboxes default to all checked; none selected is an error | Direction 6:28 PM | Implemented | `Filters.initialDigestDomains` and `digestDomainsError` (`web/js/filters.js` lines 666, 685), used at submit in `web/js/digest.js` (lines 57 to 88) |
| 16 | Accounts on the shared Supabase project with the fleet's sign in methods; digest preferences on the account | Direction 6:28 PM | Partial | All four methods coded (email and password, magic link, Google, Apple) on `web/account.html` over the shared project, schema `slow_news`; the profile trigger was verified end to end with a real throwaway signup (accounts report). Google and Apple OAuth have never been exercised live, and preference sync, while complete in code (bar, domains, timeframe, sort, theme, color scheme, digest, subfilters; topic follows preserved on apply, `web/js/account.js` applyAccountState), has not been verified on the live site with a real sign in. See gap G7 |
| 17 | Panel consult on monetization | Direction 6:28 PM | Implemented | `panel-monetization-2026-11-30.md` and `monetization-comparison-2026-11-30.md` |
| 18 | Clickable things need an affordance cue without looking like hyperlinks | Direction 6:31 PM | Partial | Title and subject cues exist (headline link styling with `::after`, pointer cursors, subject tile). The expansion affordance half is the owner's 2026-12-01 complaint, row 61, in flight |
| 19 | Score distribution visualization in the News Minimalist spirit, honest form | Direction 6:32 PM | Implemented | Pipeline emits `score_bands` (live in `stats.json`); `Filters.scoreHistogram` draws ten bands with real counts and the reader's own bar on the Scoring page (`web/js/stats.js` line 108) |
| 20 | Archive backfill for depth (fixture) | Direction 6:38 PM | Superseded | Built (fixture archive), then the archive honesty ruling (row 56) removed the fixture archive from the live site; the fixture archive remains for tests and demo only |
| 21 | Domain filtering is Pro | Direction 6:40 PM, kept by the 10:49 PM revised ladder | Implemented | `data-pro-gate="domains"` on the Filters fieldset (`web/index.html` line 86); free readers' chip clicks are a no op and the lock shows (`web/js/account.js` decorate) |
| 22 | Time range selection is Pro; free readers keep the default week | Direction 6:42 PM | Superseded in part | Superseded by the owner's 2026-12-01 refinement (row 64): Day, Week, Month free, only Everything so far Pro. Current code gates every timeframe change for free readers (`web/js/app.js` lines 442 to 452: `canUse("timeframe")` reverts any non Pro choice), so against the ruling now in force this is partial and in flight (iteration 14) |
| 23 | Gated controls carry only a small lock; no banners, modals, nagging | Direction 6:42 PM | Implemented, clarity in flight | Lock spans on the gated fieldsets and Settings sections (`data-pro-gate` in `web/index.html`, `web/digest.html`, `web/settings.html`); no banner or modal exists. The owner's 2026-12-01 clarity complaint about the pop up is row 62, in flight. Audit note beyond that complaint: the subfilter panel carries its one lock on the "Narrow further" head only, with no per group lock marks, though its controls do disable when locked (`web/js/account.js` buildSubfilterUI) |
| 24 | Pro subfilters: region, subtopics, hide list, well sourced only, language | Direction 6:55 PM | Implemented | UI and enforcement in `web/js/account.js` (buildSubfilterUI) and `web/js/pro.js` (applySubfilters, gated on Pro at line 122 of account.js); pipeline tagging in `app/src/pipeline/tags.py`; live feed carries regions on 23 of 48 events and subtopics on 32 of 48, and untagged events honestly do not match a choice |
| 25 | Plain All time timeframe keeping the reader's bar | Direction 6:55 PM | Implemented | Built in iteration 12; renamed by iteration 13 ruling 15 (row 46) |
| 26 | Choosing All time moves the bar to 8.0, fully adjustable, not a lock | Direction 6:59 PM | Implemented | `web/js/app.js` lines 454 to 458; view restores as itself |
| 27 | Funnel line states all three stages in one breath | Direction 6:55 PM | Implemented as amended | The feed and completion block locations were later removed by rulings (rows 36, 51); the three stage funnel survives where the later rulings keep it, the Scoring page walk and facts (`web/js/stats.js` lines 27 to 50; live funnel in `stats.json`) |
| 28 | Digest delivery scheduling (threshold, daily, weekly) | Pro build out, 6:50 PM | Partial and Blocked | Rules and sender built (`app/src/pipeline/digest.py`, `digest_send.py`, 280 per day cap coded). Blocked on the owner's Brevo account for actual sending. Beyond that blocker, nothing runs the sender: `.github/workflows/pipeline.yml` has no digest step and no Supabase or Brevo secrets, so even with a Brevo key the sender would not execute on a schedule. See gap G5 |
| 29 | Arc resolution alerts over web push | Pro build out, 6:50 PM | Blocked | Code ready on both sides (`app/src/pipeline/push_send.py`; service worker push handlers; `subscribePush` in `web/js/account.js`). `VAPID_PUBLIC_KEY` is empty in the live `web/js/config.js` (line 158): no key pair exists, an owner step. Same wiring note as row 28: no workflow step invokes the sender |
| 30 | Personal RSS feed per reader | Pro build out, 6:50 PM | Partial | `app/src/pipeline/rss_gen.py` writes `web/rss/{token}.xml` and the Account and Digest pages show the reader their real link. But no process ever runs it: no workflow step, and it needs the service role key placed where it runs. No generated feed file is served. See gap G6 |
| 31 | Deep archive access and full archive search as Pro | Pro build out, 6:50 PM | Superseded | The depth monetization rejection (row 59) removed both gates the same night; archive and search are free for everyone, implemented in `web/js/archive.js` and `web/archive.html` ("The whole archive is open to everyone") |
| 32 | Saved stories synced across devices | Pro build out, 6:50 PM | Implemented | `web/js/account.js` syncSavedStories (line 376), Pro gated, merges remote saves on sign in |
| 33 | Follow a topic, surfaced the day it clears the bar | Pro build out, 6:50 PM | Implemented, delivery dependent | Follow chips write `slow_news.topic_follows` (`web/js/account.js` buildSubfilterUI, Follow a topic group, free to follow); the digest and push senders surface a followed topic once, with notified marks. The surfacing rides on rows 28 and 29, so it cannot actually reach a reader until those unblock |
| 34 | Export of a week or a story | Pro build out, 6:50 PM | Implemented | `web/js/pro.js` export builders; Settings week export and Saved view per story export, both Pro gated (`web/settings.html` line 89) |
| 35 | Multiple bars or profiles | Pro build out, 6:50 PM | Implemented | `slow_news.user_bars` with Settings UI to add, apply, remove (`web/js/settings.js` lines 137 to 168; `web/js/account.js` lines 451 to 478) |

## Iteration 13 rulings (owner, 2026-11-30, about 10:11 to 10:42 PM)

| # | Instruction | Verdict | Evidence |
|---|---|---|---|
| 36 | Swipe becomes dating app style: card moves with the drag, saved and X stamps, word highlights gone | Implemented | Iteration 13 report section 1; drag probe measured; semantics from iteration 12 kept |
| 37 | Introduction wording shorter, warm, personal | Implemented | `web/js/intro.js`; verbatim text in the iteration 13 report |
| 38 | Filters is a real button; tutorial shows Filters and the hamburger before reading | Implemented | Pill button in the header; orientation step rings the real controls (`web/js/intro.js` lines 45 to 73). Button presentation refined again on 2026-12-01, row 63 |
| 39 | One level below button at the end of the articles, band by band, never changes the saved bar | Implemented | Reveal builder in `web/js/filters.js`; sits in the completion block per ruling 20; proof in iteration 13 report section 4 |
| 40 | Run line, Updated stamp, and Fixture word removed from the feed opening | Implemented | No run line element in the live `index.html` or `web/js/app.js` opening; funnel survives only on the Scoring page |
| 41 | Status line "N out of X stories cleared your bar", X a true count of individual stories in the selected window | Implemented | Denominator sums the per event `item_count` the pipeline emits; live feed events all carry it (48 of 48 checked); if any event lacks a count the line drops the denominator rather than print a partial sum (iteration 13, "What X counts") |
| 42 | Theme toggle moves into the hamburger menu; dark is the new visitor default | Implemented | `web/js/chrome.js` lines 24 to 61: toggle lives in the menu, unseeded default dark, stored choice wins |
| 43 | Hamburger menu opens as a side drawer over a dimmed backdrop on every page | Implemented | `web/js/chrome.js` lines 116 to 166: drawer, backdrop, Escape, backdrop tap, and choice close it |
| 44 | Card view is a true full screen card; scroll only after expanding | Implemented | Iteration 13 report section 10, stage measured top 134, bottom 834 of 844 |
| 45 | List density: at least two full stories plus a third starting, measured at 412x915 and 390x844 | Implemented | Measured three full stories at both viewports (iteration 13 density table) |
| 46 | The word Read comes off the card face | Implemented | No Read label in `web/js/cards.js` face builders; muted seen treatment carries the meaning |
| 47 | Card face is exactly three things: one top line (subject tile, time ago, score tile with just the number), title, short description; Save and Dismiss move into the expansion | Implemented | Face builders in `web/js/cards.js`; actions in the expanded set (lines 529, 867); keyboard shortcuts kept |
| 48 | Tutorial teaches on a real card in the real feed, chrome orientation first | Implemented | `web/js/intro.js`: orientation step, then five lessons ring the practice card's real elements in the feed |
| 49 | Rename All time to honest wording (Everything so far) on every surface | Partial | The "all" timeframe is renamed everywhere (`web/js/filters.js` lines 694, 705; `web/index.html` line 96). The separate major timeframe still reads "All-time major (sets your bar to 8.0)" in both places (`web/js/filters.js` line 693; `web/index.html` line 97). Iteration 13 left it deliberately as an owner's call; it remains open. See gap G4 |
| 50 | Filters becomes a pop up with its own X; inline panel and wording toggle go away | Implemented | Modal sheet in `web/index.html` (line 73, "Filters" sheet title with close control); button keeps its set state |
| 51 | Sort order inside Filters: time or significance, each direction; default significance high to low; persists | Implemented | Four orders in the pop up; choice persists in the view state and in account preference sync (`sort_mode` in `web/js/pro.js` prefs mapping) |
| 52 | Settings and Digest are separate pages; nothing is labeled "Digest settings" | Implemented | `web/digest.html` and `web/settings.html` are separate pages with separate menu entries; no "Digest settings" string in the web tree |
| 53 | Small quiet relative Updated line on the feed, no counts, no stamp | Implemented | Updated line under the status row, computed from the feed's generated time (iteration 13 report section 19) |
| 54 | Completion block counts only the reader's current view; run totals sentence leaves the block; the one level below button sits under the below bar line | Implemented | Iteration 13 report section 20; the proof seed's count of 134 reconciles exactly with the view's criteria |
| 55 | The practice card is a meta news story, full real card treatment, client only, never in data or counts, gone after the tutorial | Implemented | `web/js/intro.js` practiceEvent (lines 259 to 306): headline, subject, 9.1 score tile, blurb, expansion with differing sources; built on the client inside the tutorial flow only |

## Late rulings, 2026-11-30, 10:26 PM to 10:59 PM

| # | Instruction | Source | Verdict | Evidence |
|---|---|---|---|---|
| 56 | Story database vastly more expansive; updates at least every 6 hours; reading more beats updating more often | Expansion ruling 10:26 PM | Implemented | 456 feeds verified in `app/src/pipeline/feeds.py` and the live funnel (`feeds_read: 456`); workflow cron `17 */6 * * *` in `.github/workflows/pipeline.yml`; live run read 25,742 items, 2.35 times the first live run |
| 57 | Archive honesty: live archive begins at the first live run (Nov 30, 2026), real runs only, each day substantial | Archive ruling 10:29 PM | Implemented | Live `data/archive/index.json`: exactly one day, 2026-11-30, 64 events; fixture days dropped by the accumulation build (`web/tools/build_site.py` --archive-base) |
| 58 | Archive definition: a day shows every event scored that day, all runs combined, with one plain line and the day's funnel counts | Clarification 10:34 PM | Implemented | `web/js/archive.js` lines 23 to 30 and 110 to 117; live day file: 36,687 items read, 64 events scored, 8 above the 5.5 reference |
| 59 | Freshness shown as relative time rather than a bare date | Direction 10:30 PM | Implemented | Delivered as the Updated line ruling (row 53) |
| 60 | Subject depth: no tappable subject feels empty; report per domain yield; rebalance starved domains; per domain scoring floors | Requirement 10:36 PM and scale plan 10:39 PM | Partial | Floors implemented (`DOMAIN_SCORING_FLOOR = 8` in `app/src/pipeline/config.py` line 50; the live run took exactly 8 per domain) and feed lists rebalanced toward the starved domains (expansion report). Yield reported per domain. But in the latest live run Climate & Energy published 8 events with 0 above the 5.5 bar, so at the default bar that subject still reads empty on the day. See gap G3 |
| 61 | Scale plan: batch scoring only if a fixture A/B shows small drift | Scale plan 10:39 PM | Implemented | A/B run at batch sizes 10 and 5; both failed the pre stated ship rule (mean drift 0.80 and 1.11); `BATCH_SCORING = False` in `app/src/pipeline/config.py` line 56. The decision rule was honored exactly as ruled |
| 62 | Scale plan: GDELT firehose and Google News topic feeds, deduped, net new reported | Scale plan 10:39 PM | Partial | Google News feeds implemented: 596 net new items in the live run. GDELT module built (`app/src/pipeline/gdelt.py`) but contributed 0: all six queries return HTTP 429 from the GitHub Actions network; the retry is in the code and the failures are reported per run. See gap G2 |
| 63 | Scale plan targets: raw intake per day; scored 600 or more per day; per domain figures; report the binding limit exactly if a target cannot be met | Scale plan 10:39 PM | Partial | Intake about 103,000 per day at four runs (met in spirit). Scored about 192 per day against the 600 goal: not met. The binding limit is named exactly, as the ruling required: the deliberate 200 requests per day cap (`LLM_CALLS_PER_DAY_BUDGET = 200`, run budget 50, `EXTRACTION_LIMIT = 48`), held under the Gemini free tier's reported roughly 500 per day, with batching, the only lever that fit, failed out by row 61. See gap G1 |
| 64 | Explain the funnel honestly on the Scoring page, plain language, real numbers per stage, the honest limit stated, no unexplained jargon | Funnel ruling 10:42 PM | Implemented | `web/about.html` stage walk with the live funnel rendered from `stats.json` (`web/js/stats.js` lines 27 to 50); the limit sentence reads "only the top 48 candidates in each run" live, updated the same night from 20 when the cap changed; the words lineage, composite, and rubric do not appear on the page |
| 65 | Bias labels from a publicly reputed source, cited | Ruling 10:46 PM | Superseded | Reversed 7 minutes later by the panel rating ruling (row 66); the AllSides design stays on file as fallback and internal cross check only |
| 66 | Our own panel researches and rates each outlet's bias; agreement published; strong disagreement goes to a second round; nine point scale; tapping a rating opens the full breakdown; per outlet page from the Scoring page; methodology published; nothing public names an outside source | Rulings 10:53 PM and 10:59 PM; design in `bias-rating-system-2026-11-30.md` | Partial, with the reader facing half Missing | Done: the system design, the evidence packs, the blind pilot across three models, aggregation on the nine point scale, one round two (Al Jazeera, converged), the pilot bar met (9 of 10 within one step in round one, 0 published splits), and the data files: `web/data/bias-ratings.json` plus 10 breakdown files, with zero outside source names in them. Missing: every reader facing surface. No code in `web/js`, `web/*.html`, or `web/css` references bias at all (grep: zero matches), so there are no rating words in the expansion's source list, no coverage bar, no breakdown view, no per outlet page, and no methodology or rated outlets list on the Scoring page. And the data files are not live: `data/bias-ratings.json` on the served site returns 404; they exist only staged in the local tree. The full table beyond the 10 pilot outlets is also not built. See gap G10 |
| 67 | Depth monetization rejected: archive and search free; monetization is personalization and delivery over the central scoring pass; add a Supporter state beside Pro | Rebuttal 10:49 PM | Implemented | Gates removed end to end (row 31); Supporter migration applied and verified by read back, web state and plan naming in `web/js/account.js` and `web/js/pro.js` (accounts report addendum); no payment wiring, as ruled |
| 68 | Cheap personalization for Pro, named example: reader picked color schemes | Ruling 10:53 PM | Implemented | Five schemes (Dusk, Forest, Ember, Plum, Rose) as CSS variable blocks in `web/css/styles.css` (lines 109 to 241) that do not touch the heat or domain color variables; picker in Settings under Appearance behind `data-pro-gate="color-schemes"` (`web/settings.html` line 109); choice persists on device and on the account (`color_scheme` column, migration `2026-11-30-color-scheme.sql`; prefs mapping in `web/js/pro.js`; applied at load by `web/js/chrome.js`). The rest of the roadmap was ruled as specced, not built: gap G9 |
| 69 | Trust page drafted for owner approval, not published | Approved addition, 2026-11-30 evening | Missing | No trust page draft exists anywhere in the project (no file, no section in `web/about.html`). See gap G11 |

## Owner refinements, 2026-12-01 (fix leg running in parallel)

| # | Instruction | Verdict | Evidence and audit notes |
|---|---|---|---|
| 70 | The story expansion affordance is too easy to miss (arrow off in a corner) | In flight | Current state: the expand control is a small button at the card's edge (`web/js/cards.js` line 946, `card-expand`, aria label "Show the full story"). Beyond the named point: the same control is the only route to Save and Dismiss in list view since the face ruling, so its visibility gates three actions, not one; the card view has no such problem (cards open expanded) |
| 71 | The Filters pop up no longer makes clear which controls are Pro locked and which are free | In flight | Current state: fieldset level locks exist (rows 21, 23), but inside the pop up the subfilter block carries one lock on its group head only, and once the timeframe refinement (row 72) lands, three of the four timeframe radios become free inside a fieldset that today carries a single Pro lock, so the lock placement itself has to move to the one gated radio. Settings and Digest gates outside the pop up are individually clear |
| 72 | Filters button must be a symbol, not the word Filters; hamburger leftmost; filter symbol rightmost; Essentialist News wordmark larger | In flight | Current live state: the button is the word "Filters" (`web/index.html` line 44, `filter-toggle-text`), the hamburger toggle is leftmost, and the wordmark is at its iteration 12 size. Nothing else in the header audit is outstanding: the drawer, theme item, and set state indication are all in place |
| 73 | Timeframes refined: Day, Week, and Month free for everyone; only Everything so far is Pro | In flight | Supersedes row 22 where they conflict; iteration 14 is implementing it. Current code still reverts every non Pro timeframe change (row 22 evidence) |

## Counts

81 rows in total: VISION 8, pre iteration 13 rows 1 to 35, iteration
13 rows 36 to 55, late rulings rows 56 to 69, owner refinements rows
70 to 73.

- Implemented: 60 (VISION 8; pre iteration 13: 25, rows 1, 2, 4, 5,
  6, 7, 9, 10, 11, 12, 13, 14, 15, 17, 19, 21, 23, 24, 25, 26, 27,
  32, 33, 34, 35; iteration 13: 19, all but row 49; late rulings: 8,
  rows 56, 57, 58, 59, 61, 64, 67, 68).
- Partial: 10 (rows 3, 16, 18, 28, 30, 49, 60, 62, 63, 66). Row 66's
  reader facing surfaces are missing outright and are detailed in
  gap G10; the row's verdict is Partial because the rating system,
  pilot, and data half are fully built.
- Missing: 1 (row 69, the trust page draft).
- Blocked on an owner step: 1 (row 29, push alerts, VAPID). Row 28
  (digest) is counted under Partial and is also blocked in part
  (Brevo), with a separate missing wiring half in gap G5.
- Superseded: 5 (rows 8, 20, 22, 31, 65). Row 31's superseding
  ruling was itself implemented (row 67's evidence). Row 22's
  subject returns as row 73 under the owner's refinement.
- In flight: 4 (rows 70 to 73), all with parallel build legs.

## Gap list (every Partial or Missing item, buildable detail)

### G1. Scored volume: about 192 events per day against the 600 goal (row 63)
What exists: `EXTRACTION_LIMIT = 48` per run, `LLM_CALLS_PER_RUN_BUDGET
= 50`, `LLM_CALLS_PER_DAY_BUDGET = 200` in `app/src/pipeline/config.py`;
four runs a day score about 192 events. What the ruling requires: 600
or more scored per day, or the binding limit named exactly (done, in
the expansion report and here). What remains is a decision, not code:
raise the daily request cap toward the Gemini free tier's reported
roughly 500 per day (spending the headroom the cap deliberately
protects), or find a batching design that passes the fidelity A/B
that sizes 10 and 5 both failed. The A/B workflow
(`.github/workflows/ab-batch.yml`) is the rerun route.

### G2. GDELT contributes nothing from the Actions network (row 62)
What exists: `app/src/pipeline/gdelt.py`, one query per domain, pacing
and a 45 second retry in code, failures reported per run. What the
ruling requires: GDELT as a working firehose adding net new items.
The difference: GitHub's shared egress addresses are rate limited by
GDELT (HTTP 429 on all six queries in the live run). No code change on
our side fixes another network's rate limit; options are running the
GDELT pull from a different network (a self hosted or scheduled local
run that commits intake), or accepting feeds plus Google News as the
intake (596 net new items in the live run) and retiring the GDELT
expectation.

### G3. A subject can still read empty at the default bar (row 60)
What exists: per domain scoring floor of 8 (the live run published 6
to 16 events per domain) and rebalanced feed lists. What the ruling
requires: no tappable subject feels empty on a normal day. The
difference lives in the gap between scored and above bar: Climate &
Energy scored its full floor but put 0 of 8 above 5.5 in the latest
run, so a reader tapping Climate & Energy at the default bar sees
nothing above it. Buildable fixes: report above bar per domain per
run as a standing number (the data is in `stats.json` domains), and
when a domain's above bar count is zero, let its best below bar
events be reachable in the subject view through the existing one
level below mechanism, or raise that domain's floor until its above
bar expectation is at least one. This is a product choice between
those shapes.

### G4. "All-time major" label never renamed (row 49)
What exists: the major timeframe's label reads "All-time major (sets
your bar to 8.0)" in `web/js/filters.js` line 693 and
`web/index.html` line 97. What the ruling requires: honest wording
for everything named All time; the rename ruling named the "all"
timeframe, and iteration 13 left the major label as an owner's call.
The difference is two strings and any test pins on them; it needs
the owner's word on whether the major view keeps its name or takes
the same Everything so far family of wording.

### G5. Digest scheduling built but never runs; sending blocked on Brevo (row 28)
What exists: `app/src/pipeline/digest_send.py` plans under the coded
280 per day cap, writes `digest_logs`, stamps `last_digest_at`;
cadence rules including daily are in `digest.py`. Two separate
blocks: (1) Blocked, owner step: no Brevo account or `BREVO_API_KEY`
exists, and without it the runner writes nothing, by design. (2)
Missing wiring: `.github/workflows/pipeline.yml` contains no digest
step and no `SUPABASE_SERVICE_ROLE_KEY` or Brevo secret, so no
scheduled process ever invokes the sender. Fix for (2): add a
workflow step (or a second workflow on the same 6 hour cadence) that
runs `digest_send` with the service role key and, once it exists,
the Brevo key as secrets. Until both are done, the Digest page sells
a schedule nothing executes.

### G6. Personal RSS feeds are never generated (row 30)
What exists: `app/src/pipeline/rss_gen.py` writes one XML file per
reader from their preferences; Account and Digest pages display the
signed in reader's real link from `profiles.rss_token`. What the
ruling requires: a working personal feed at that link. The
difference: nothing runs the generator (same missing wiring as G5,
it needs `SUPABASE_SERVICE_ROLE_KEY` where it runs), and the publish
step rsyncs `web/` to gh-pages with `--delete`, so generated files
under `web/rss/` would also need the generator to run before the
publish step in the same job, or be committed by it. Fix: run
`rss_gen` in the pipeline workflow after the run step and before
publish, with the service role key as a secret.

### G7. Accounts: OAuth methods and preference sync not verified live (row 16)
What exists: all four sign in methods coded on the fleet pattern;
the email path's database side verified end to end (throwaway
signup, trigger, preferences row, rss_token, account deleted).
What the ruling requires: readers can sign up with the fleet's
methods and carry their preferences on the account. The difference
is verification, not code, on the evidence available: Google and
Apple OAuth have never completed a live sign in on this site, and
the preference round trip (device to account to a second device)
has not been exercised live. Fix: one live pass per method on the
real site origin, then sign in on a second browser profile and
confirm the account's view, digest preferences, subfilters, theme,
and color scheme arrive. Any failure found is a code fix; none is
known today.

### G8. No reader facing text size control (row 3)
What exists: card text sizes are fixed by design, chosen small
enough to hit the density target. What the ruling's words ask for:
the reader able to "adjust the size of the text to match". If that
meant reader control, it is missing; the cheap personalization
roadmap lists density and text size presets as not built. Buildable
shape (from the roadmap): Compact, Standard, and Large presets as
CSS variables with a stored preference, the same shape as the color
scheme, in Settings under Appearance. Needs the owner's
confirmation that reader control was the intent.

### G9. Cheap personalization roadmap: specced, not built (row 68)
Built: color schemes only. Not built, each specced with cost basis
in `monetization-comparison-2026-11-30.md`: per subject bars applied
automatically in the feed filter (multiple bars exist; the per
domain automatic floor does not), watch words (the inverse, the
hide list, exists; the surfacing list does not), outlet controls
(mute or boost an outlet; no per outlet preference exists), subject
ordering on the home feed, density and text size presets (G8),
reading font choice, digest styling (length and format choices;
cadence and minimum stories exist), and a personal front page
(subject weights from the reader's own seen state). These were
ruled as a roadmap, so they are recorded here as open build items,
not as broken promises.

### G10. Bias ratings: no reader facing surface, data not live, table only 10 outlets (row 66)
What exists: the complete pilot (evidence packs, blind ratings from
three models, aggregation, one round two), the pilot bar met, and
the data files staged locally: `web/data/bias-ratings.json` and
`web/data/bias-breakdowns/` (10 files), clean of outside names.
What the rulings require, none of which exists:
1. Rating words in the expansion's Sources list beside each rated
   outlet, with the agreement state where it is not Agreed. No code
   in `web/js/cards.js` (where the Sources list is built) reads the
   ratings file; grep for bias across `web/js`, `web/*.html`, and
   `web/css` returns zero matches.
2. The slim coverage bar at the top of the Sources section (shown
   only with at least 3 rated sources; one sided note at the 70/10
   thresholds), per the design's section 7.
3. The breakdown view: tapping a rating opens the outlet's verdict,
   agreement, country frame, each model's label, confidence, and
   cited reasons, the aggregation account, and the public evidence.
   The breakdown JSON files exist; no view renders them.
4. A per outlet page reachable from the Scoring page, with the
   methodology in plain language and the rated outlets list. The
   Scoring page (`web/about.html`) has no bias section at all.
5. Publication: the files must reach the served site. Today
   `data/bias-ratings.json` returns 404 live; they sit staged in
   the local git index. Note the push tool's data preservation:
   once published, later pushes preserve them as live data.
6. The full table: ratings exist for the 10 pilot outlets only;
   the design's quarterly cycle and change log do not exist yet.
   The next outlets by feed frequency are the build queue.
Also recorded from the pilot: Gemini's breakdown reasons are marked
condensed (its verbatim text was not recoverable), which the design's
verbatim record rule will need tightened on the next cycle.

### G11. Trust page draft does not exist (row 69)
What exists: nothing. What the approved addition requires: a draft
trust page for the owner's approval, not published, covering how
scoring works, the real funnel numbers, and the bias methodology in
plain language. Much of the raw material now exists in public form
on the Scoring page (the funnel walk, row 64) and in the bias
design; the draft itself was never written.

### In flight items (not gaps)
Rows 70 to 73: the expansion affordance, the Filters pop up lock
clarity, the symbol Filters button with the larger wordmark, and
the timeframe refinement are all with the parallel build legs. The
audit notes beyond the named points are recorded in those rows:
the expansion control also gates Save and Dismiss in list view
(row 70); the subfilter block's single head lock and the timeframe
lock's move to the one gated radio (row 71); nothing else
outstanding in the header (row 72).

### Blocked on owner steps (not gaps)
- Brevo account and sender identity: digest email sending (row 28,
  gap G5 part 1).
- VAPID key pair: push alerts (row 29). The web side is ready and
  the Digest page says plainly that push is not switched on.
Both are named in the Digest and Account surfaces; neither blocks
anything else except the follow a topic surfacing that rides on
them (row 33).
