# Essentialist News watch companion: full specification

Status: ready for implementation once the owner gate (section 15, G0) is
decided. Written 2026-12-04. Audience: the agents who build the Apple Watch and
Wear OS apps, and the owner who approves them.

Everything the pipeline can do for the watch already exists and is tested
(`web/data/glance.json`, `watch/glance.schema.json`, `watch/fixtures/`,
`watch/tools/glance_state.py`). Native code does not exist yet and could not be
built or run where this was written (no Xcode, Android SDK or devices). Where a
platform fact below comes from memory and not from a device or current docs, it
is listed in section 16 to verify first. Mockups are in `watch/mockups/png/`
(contact sheet: `_sheet.png`); they illustrate the layout and are not pixel
specifications.

Contents: 1 Principles · 2 Scope · 3 Data contract · 4 States · 5 Information
design · 6 Apple Watch · 7 Wear OS · 8 Visual system · 9 Interaction and motion
· 10 Refresh, network, battery · 11 Accessibility · 12 Localization · 13 Privacy
and security · 14 Architecture, build, tests · 15 Decisions and work packages ·
16 Assumptions to verify · 17 Acceptance checklist

---

## 1. Principles: what the watch must be, and must not be

The watch is the product's promise in the smallest possible form: thousands of
items in, a handful out, and silence when nothing matters. A watch is also the
most interruptive device a person owns, so the standing rules in `VISION.md`
bind here harder than anywhere.

| VISION rule | What it means on the wrist |
|---|---|
| The filter is the product; a handful out | At most 3 stories. No "more" button, no list of everything. |
| Scoring is shown, not hidden | Every story shows Scale and Permanence with the same words and 0 to 10 meter as the web card. |
| Silence is a valid output | When nothing clears the bar the screen says "Nothing today" and nothing else. No filler, no apology. |
| Calm by design | No sound, haptic, badge, counter, streak, "new" marker or animation that asks for attention. The apps never notify. |
| The reader sets the bar | The watch uses the generic default bar. A reader's own bar stays on their phone. |
| $0 per month, forever | One GET to one public file. No server, no analytics, no paid service. Store or signing fees are an owner decision (G0), not assumed. |
| Not a general news reader | No feed, no search, no saved stories, no settings that tune the filter. |

Watch usability rules, which this spec must also satisfy ("not a poor watch
experience"):

1. **A glance is under five seconds.** The first thing visible on each screen is
   the answer: the domain, the headline, the two scores. Nothing needs scrolling
   to understand the story.
2. **One idea per screen, two levels deep at most.** Level 1: story pages.
   Level 2: a detail screen. Nothing deeper.
3. **No truncation of meaning.** The whole headline is shown wherever there is
   room (the app). Where there is not (complications, tiles) a purpose built
   short form is used, and the surface leads with the score and domain, not the
   cut text.
4. **Instant.** Every launch shows cached content immediately. A spinner is a
   defect, not a state.
5. **Legible and tappable.** Platform text styles only, scaling with the user's
   text size; tap targets at least 44 pt on Apple Watch and 48 dp on Wear OS.
6. **Respects the device.** Always-on and ambient modes honored, refresh budgets
   respected, no background work beyond one hourly fetch.

## 2. Scope

Surfaces, in priority order:

1. **Complications and widgets**: Apple accessory families (circular,
   rectangular, inline; the rectangular family is also what Smart Stack shows)
   and Wear OS complications (short text, ranged value, long text). Most
   glances happen here and never open an app.
2. **Wear OS tile.**
3. **The app**: a pager of up to 3 story pages and a detail screen on tap.

Out of scope, permanently: notifications originated by the watch apps, any
account or sign in, per reader bars or follows, saved stories, reading the full
story on the watch, voice, standalone audio. Out of scope until separately
approved: per reader glance (needs auth on the watch).

The existing web push alerts already mirror to watches on both platforms (see
`watch-companion-2026-12-04.md`, tier 0). The apps add the glance surfaces;
they do not replace that path.

## 3. Data contract

Single source: `https://pathomnemonic.github.io/essentialist-news/data/glance.json`
(published by the pipeline with the rest of `web/data`; emitted by
`web/tools/build_site.py`). Machine readable contract:
`watch/glance.schema.json`. Example documents: `watch/fixtures/`.

Top level: `schema` (1), `generated_at`, `edition`, `bar`, `score_max` (10),
`quiet`, `stories` (0 to 3), `story_url`, `hints`, optional `fixture`.

Per story: `id`, `headline` (whole), `short` (at most 40 display columns),
`summary` (one AI written sentence, or empty), `scale`, `permanence`,
`composite`, `domain` (slug) and `domain_label`, `outlets`, `reports`,
`differ`, `event_date`.

Rules clients must follow:

- **Unknown fields are ignored. An unknown `schema` number is refused**
  (state `unsupported`). Within schema 1 changes are additive only.
- **Never show `fixture: true` data.** It is demo data (state `unavailable`).
- **`summary` empty means omit the section.** It is empty whenever the AI
  summary was not available. In the live feed on 2026-12-04, 15 of 18 events
  had only extractive summaries (scraped page leads, often site boilerplate), so
  the emitter withholds them. Expect many stories with no summary.
- **`short` is a fallback, and a lossy one.** It is cut at a clause or word
  boundary and can lose the object of the sentence ("Amazon Web Services
  Releases…"). The emitter prefers an AI written event field `watch_headline`
  (at most 40 columns) when the pipeline provides one; WP-A2 builds it.
  Complications therefore lead with score and domain and treat `short` as
  secondary. Clients never truncate `headline` themselves for the app.
- **Order is meaningful**: strongest composite first, newest first on ties.
  Never re-sort.
- **`edition`** changes only when the set of stories or their scores change.
  Use it to skip redraws and to avoid re-laying out a screen that is open.
- **`story_url`** is a template: replace `{id}`.
- **Size**: under 3 KB by test. Treat anything larger as invalid input.

The glance is generated each pipeline run (about every 6 hours). The pipeline,
not the client, decides which stories clear the bar.

## 4. States and exact copy

One pure function decides what a surface shows:
`watch/tools/glance_state.py::evaluate(doc, now)`. Each platform ports it
(Swift, Kotlin) and must reproduce all 19 vectors in
`watch/fixtures/state-vectors.json`, which are written by hand and run in CI
(`app/tests/test_glance.py`). Never re-derive these rules from this prose; the
vectors win.

| State | When | Shows | Words (exact) |
|---|---|---|---|
| `stories` | 1 to 3 stories, age under 36 h | The pages. Under 12 h no label. | none |
| stale label | age 12 h to under 24 h | A muted line above the page. | `Updated N hours ago` (N whole hours) |
| stale label | age 24 h to under 36 h | Same. | `Updated yesterday` |
| `quiet` | `stories` empty, age under 36 h | One centered line. Stale label rules apply. | `Nothing today` |
| `hidden` | age 36 h or more | Stories are withheld; old news must not look current. | `Out of date` and `Open Essentialist on your phone.` |
| `unavailable` | No document yet and no network, unparseable or wrong typed document, `fixture: true`, unknown schema value, timestamp unparseable, clock more than 1 h behind the server | One centered line. | `Can't reach Essentialist` |
| `unsupported` | `schema` newer than the app knows | One centered line. | `Update Essentialist` |

Details:

- **Clock skew**: a clock up to 1 h behind `generated_at` is clamped to age 0;
  further behind is `unavailable` (a wrong watch clock must not make old news
  look fresh or hide fresh news).
- **Offline or failed refresh**: show the last good document and let the age
  rules apply. Never show an error banner over cached content.
- **First launch with no cache and no network**: `unavailable`. The words are
  neutral, not alarming; no retry button, the app retries on its next refresh.
- **Complications** use the same states: `stories` shows the top story;
  `quiet` shows the quiet form; `hidden`, `unavailable` and `unsupported`
  show the quiet form with no stories (a complication never shows an error
  message or a stale story).

## 5. Information design

### 5.1 The story page (Level 1)

One story per page, vertical paging, up to 3 pages, a position indicator
(system pager dots) and nothing else. Top to bottom:

1. Optional stale label (muted, one line).
2. **Domain pill**: `domain_label` in the domain's colour on its soft fill
   (tokens in 8.2). The only colour accent on the page besides the meters.
3. **Whole headline**, platform headline style, semibold, up to 5 lines at the
   default text size.
4. **Two meters**: `Scale` and `Permanence`, each a thin bar on a 0 to 10 track
   with the numeric value (one decimal) at the end. Same words as the web card.
   Fill uses the accent, never a heat or red/green scale (calm; no alarm
   semantics).

No composite number on the page: the web card derives the significance score
from the two, and the page shows the two parts the reader can reason about.
The composite appears only where space allows one number (complications, tile).

Fit rule: for headlines up to 64 characters (about three quarters of live
headlines; the live median is 61, maximum 92), the pill, headline and both
meters are visible together without scrolling on the smallest supported screen.
A longer headline may push the meters below the visible area; the page then
keeps the headline first. (See `apple-glance.png`, `wear-glance.png`.)

### 5.2 The detail screen (Level 2)

Tap anywhere on a story page to push it. Scrollable single column:

1. `What happened`: label and the `summary` sentence. **Omitted entirely when
   `summary` is empty** (`apple-no-summary.png`).
2. Provenance: `Reported by {outlets} outlets in {reports} independent reports.`
   (singular forms when 1: `1 outlet`, `1 independent report`), and when
   `differ` is true the sentence `Outlets differ.` The words match the web
   card's "Why this score" panel.
3. Handoff button: `Open on iPhone` or `Open on phone` (Wear OS). The only
   action in the app.

Back is the platform gesture. There is no Level 3.

### 5.3 Quiet, stale, hidden pages

See section 4 and mockups `apple-quiet`, `apple-stale`, `apple-hidden`,
`wear-quiet`. The quiet page is a single centered line in light weight. It is
a correct result, not an error: no illustration, no secondary text, no action.

### 5.4 Large text and accessibility sizes

When the user's text size makes a story page overflow, the app switches from
pager to a single scrolling list (Level 1 becomes one column, each row the
domain, whole headline and both meters, tap pushes the detail). This avoids
nested vertical scrolling inside a vertical pager, which makes the Crown or
rotary ambiguous. Complications and tiles use the system's own scaling and
never grow.

## 6. Apple Watch (watchOS)

Targets: an independent watch app plus widget extension, and the minimal iPhone
container app Apple requires. Minimum OS and exact API names: section 16.

**Screen sizes** (logical points, approximate; verify): 40 mm 162 by 197,
41 mm 176 by 215, 44 mm 184 by 224, 45 mm 198 by 242, 46 mm 208 by 248, Ultra
205 by 251. The smallest supported screen is the layout reference; acceptance
tests run on 40 or 41 mm and on 46 mm or Ultra.

**App.** SwiftUI. Level 1 is a vertical paging container driven by the Digital
Crown; Level 2 is a pushed `ScrollView`. Content insets: keep text clear of the
status time (top right) and of the pager indicator (right edge): about 26 pt
right inset, 14 pt left, 34 pt top on the story page (`apple-glance.png`).

**Complications and Smart Stack** (WidgetKit accessory families), one widget
configuration with these families:

| Family | Content | Rules |
|---|---|---|
| Circular | Gauge ring of `composite` on 0 to 10 with the number inside, one decimal. | Quiet: empty ring and an en dash. |
| Rectangular (also Smart Stack) | Row 1: `domain_label` small caps left, `composite` right. Row 2: `short`, at most 2 lines, clamped with an ellipsis. | Quiet: row 1 `Essentialist`, row 2 `Nothing today`. |
| Inline | `{composite} · {domain_label}` on one line. | Quiet: `Nothing today`. |
| Corner (optional) | Same as circular. | Optional. |

Tapping any of them opens the app on page 1. The widget never shows a stale or
out of date story: in `hidden`, `unavailable` and `unsupported` it shows the
quiet form.

**Always-on (luminance reduced).** Black background, ink at about 80 percent,
no meters, no ring, no motion. The story page keeps domain, whole headline and
the composite number only (`apple-ambient.png`). Re-render on `isLuminanceReduced`
changes, and do not update content in this mode beyond what the system asks.

**Handoff.** `Open on iPhone` continues an `NSUserActivity` carrying the
`story_url` for the story; the container app opens it in the default browser.
The product is a web app, so the link opens in Safari, not the installed home
screen app, because iOS does not route links into installed web apps. That is
acceptable and must be documented in the store listing and the in-app help line
(none: no help screen).

## 7. Wear OS

Targets: one watch app module (Compose for Wear OS), a tile, and complication
data sources. Minimum OS and library names: section 16. No phone app is
required for the glance itself.

**Screens**: round (about 192 dp small, 228 dp large) and square/rectangular
variants. The layout is built for round and verified on square.

**Round safe area.** Usable width at a given height on a circle of diameter D is
`w(y) = 2 * sqrt(R^2 - (y - R)^2)` with `R = D / 2` and `y` measured from the
top. An element of width `w_e` may sit only where `w(y) >= w_e` at its nearest
edge to the bezel. At D = 228 dp, a 124 dp wide meter must end by about
y = 208 dp. Scale proportionally: meters 0.54 of D wide, headline column 0.65
of D, top padding about 0.105 of D, bottom padding about 0.10 of D
(`wear-glance.png`). The first design of this page ignored this rule and clipped
the labels at the bezel (see section 17, item 9).

**App.** Level 1 is a vertical pager driven by the rotary input with the system
page indicator; Level 2 a pushed scrolling column. The meters on round screens
are the stacked form: label left and value right on one line, the bar under it.
The wide row form is used on rectangular screens only.

**Tile.** One tile layout: domain pill, `short` up to 3 lines, `composite` ring.
Freshness interval 60 minutes. Tap opens the app. Quiet tile: `Nothing today`.

**Complications:**

| Type | Content |
|---|---|
| Short text | Text is `composite` one decimal; title is the domain label trimmed to 7 characters. |
| Ranged value | `composite`, min 0, max 10, with the number as text. |
| Long text | Title is `domain_label`; text is `short`. |

Quiet or any non-`stories` state: a short text `–` with no title (ranged: no
value, empty ring), long text `Nothing today`.

**Handoff.** `Open on phone` starts a remote activity on the paired phone with
`ACTION_VIEW` on the story URL; it opens in the phone's browser, or in the
installed web app if the user enabled link capture. If the phone is not
reachable, the button shows the platform's standard failure confirmation.

## 8. Visual system

### 8.1 Mode

Dark only on the watch (an OLED, dim, glanceable device). Ground is the
product's dark `--bg` `#0b1e3f` while active, true black in always-on and for
complication backgrounds the system draws itself. Ink, muted, accent, and
domain colours are the product's dark tokens (`web/css/styles.css`), so the
watch and the web read as one product.

### 8.2 Tokens and measured contrast

| Role | Value | Contrast on `#0b1e3f` |
|---|---|---|
| Ink (headline, values) | `#edf3fc` | 14.8 : 1 |
| Muted (labels, provenance) | `#a9bcd6` | 8.5 : 1 |
| Accent (meter fill, button, ring) | `#8ab4ff` | 7.9 : 1 |
| Button text on accent | `#0b1e3f` | 7.9 : 1 |
| Meter track | `#1c3560` | 1.4 : 1 (decorative; the value is also printed) |
| Meter fill on track | `#8ab4ff` on `#1c3560` | 5.8 : 1 |
| Always-on ink on black | `#cfd8e6` | 14.6 : 1 |
| Always-on muted on black | `#7f8da3` | 6.2 : 1 |

Domain pills use `--dom-*` (text) on `--dom-*-soft` (fill):
geopolitics `#b3a5f5` on `#2a2350`, science-medicine `#6fd3a2` on `#123527`,
ai-technology `#8ab4ff` on `#1c3560`, macroeconomics `#e8c56a` on `#3d2f0c`,
climate-energy `#4fd2e8` on `#0d3542`, policy-law `#eda0c8` on `#3d1a2e`.
A story with no domain (`domain` null) shows no pill. Contrast for every pill
pair must be checked at build time (AA, 4.5 : 1 for text).

Colour never carries meaning alone: every score has its number, every state its
words.

### 8.3 Type

Platform type: San Francisco on Apple Watch, Roboto Flex or the platform font
on Wear OS, via text styles, never fixed font sizes. Weights: headline
semibold, body regular, quiet line light. All text scales with the user's text
size. No custom size smaller than the platform's smallest standard style
(mockups use roughly 10.5 to 11 px labels for illustration only; real builds use
the platform styles, which are larger).

### 8.4 Layout

Spacing steps 4, 8, 12, 16. Corner radii follow the platform (the web's 22 px
corner is not copied). The only filled control is the handoff button (full width
pill, 44 pt or 48 dp tall).

## 9. Interaction and motion

- **No haptics or sound from the apps.** The only watch haptic is the system's
  own for a mirrored push alert, which the reader controls in system settings.
- **Pager**: Crown or rotary moves between story pages; swipe works too. No
  wrap-around: page 3 does not loop to page 1.
- **Tap** on a story page pushes the detail; tap on the handoff button hands
  off. Nothing else is interactive. No long press, no swipe actions.
- **Motion**: only the platform's standard transitions, with the product's easing
  (`cubic-bezier(0.22, 0.8, 0.28, 1)`) for any custom animation, 300 to 400 ms,
  and none at all under Reduce Motion or in always-on.
- **Live updates are never applied under the reader's finger.** If a refresh
  brings a new `edition` while the app is open, keep what is on screen and apply
  it the next time the app is opened. Complications and tiles update on the
  system's schedule.
- **Launch**: render cached content in the first frame; refresh in the
  background; no launch screen content other than the system's.

## 10. Refresh, network, battery

- One request: `GET .../data/glance.json` over HTTPS with `If-None-Match`
  (ETag). A 304 is the normal case. GitHub Pages serves ETag and a short
  `max-age` (verify); honour them, do not add a query string.
- **Cadence**: refresh at most once per `hints.refresh_minutes` (60). Never
  poll faster, never retry in a tight loop; on failure retry at the next
  scheduled refresh with exponential backoff capped at 6 h.
- **Apple**: request widget timeline reloads no more often than hourly, and also
  reload after the watch app fetches new data. Assume a small daily reload
  budget (verify) and never spend it on retries.
- **Wear OS**: tile freshness 60 minutes; complication update period no shorter
  than 60 minutes; after the app fetches a new edition, request a complication
  update explicitly. Use WorkManager with network constraints for the fetch.
- **Budget**: the document is under 3 KB; about 24 requests a day is under
  100 KB a day.
- **Staleness is computed on the client from `generated_at` and the device
  clock**, not from the time of the last fetch.
- No push channel, no background connections, no sockets.

## 11. Accessibility

- Every page is one accessibility element group read in this order: domain,
  headline, `Scale 8.5 out of 10`, `Permanence 7.5 out of 10`. Page position:
  `Story 1 of 3`. Quiet: `Essentialist. Nothing today.` Stale: the stale label
  is read first.
- Meters are exposed as values with a range (0 to 10), not as images.
- Handoff button label: `Open on iPhone` or `Open on phone`, role button.
- VoiceOver and TalkBack navigate pages with the standard actions; the pager
  must be operable without the Crown or rotary.
- Respect Reduce Motion, Reduce Transparency, Bold Text, Increase Contrast, and
  the platform's large text, with the list fallback in 5.4.
- Complications expose the same text as their visible form plus the domain
  label in full.
- Contrast: section 8.2. No information by colour alone.

## 12. Localization and text handling

- Interface strings are English only at launch, kept in one strings file per
  platform with the exact copy from sections 4 and 5, and nothing built by
  concatenating translated fragments.
- Story text can be any language (the pipeline translates and stores
  `languages` and `translated_from`). Rules: render in the system text engine,
  never cut text by character count on the client; right to left text mirrors the
  page layout (meters, label and value positions, pager side); CJK wraps by the
  platform's line breaking. The emitter measures `short` in display columns
  (East Asian wide characters count 2), so a Chinese `short` has at most 20
  characters. Fixtures `glance-edge-text.json` cover Chinese, Arabic and a long
  English headline (`wear-edge-cjk.png`, `wear-edge-rtl.png`).
- Numbers use the locale's digits and decimal separator, one decimal place.

## 13. Privacy and security

- **No account, no identifier, no analytics, no crash reporter, no ads SDK.**
  The apps hold no user data. The only stored item is the last glance document
  (a cache of public data).
- Network: HTTPS only, one host (`pathomnemonic.github.io`). Pin nothing
  (GitHub rotates certificates); rely on platform trust. No cookies.
- Permissions: Wear OS declares `INTERNET` only (and the standard
  complication/tile permissions the platform requires); watchOS needs no
  entitlement beyond networking.
- Store privacy declarations (if shipped): data not collected.
- Never log document contents. No secrets exist in the apps, none may be added.
- The handoff URL is built only from `story_url` with `{id}` replaced by a
  validated `id` (non-empty string, URL encoded). Reject anything else.

## 14. Architecture, build, tests

### 14.1 Layout

```
watch/
  SPEC.md  glance.schema.json  fixtures/  mockups/  tools/   (exist now)
  android/   Gradle multi-module: app, tile, complications, contract
  ios/       Xcode project: container app, watch app, widgets, shared package
```

Each platform has a small **contract module** (decode, validate, state machine)
with no UI, so the logic is tested in isolation: Kotlin in `android/contract`,
a Swift package in `ios/Shared`.

### 14.2 Contract tests (required, same on both platforms)

1. Decode every file in `watch/fixtures/` that is schema 1, ignore unknown
   fields (`glance-unknown-fields.json`), refuse `glance-schema-2.json`.
2. Run all 19 vectors in `state-vectors.json` against the ported state machine
   with an injected clock.
3. Format the exact stale labels and provenance strings, including singular forms.
4. Reject oversize and malformed input (over 3 KB, wrong types, 4 stories).

### 14.3 Render tests

Snapshot tests for each screen state in section 5 on a small round (192 dp),
large round (228 dp), square Wear profile, and on watchOS 41 mm and 46 mm or
Ultra, at default and at the largest accessibility text size. Fixtures drive
them; the mockups are the visual reference. A change of more than a stated
tolerance fails CI. Preferred tools (verify): JVM screenshot tests for Compose
for Wear OS (no emulator), XCTest snapshot or Xcode preview snapshots.

### 14.4 CI

Public repository: standard GitHub runners are free, so Android builds and
tests run on `ubuntu-latest` (Gradle is available), iOS on a `macos` runner.
Required checks on every PR: contract tests, render tests, lint, and a check
that `watch/fixtures` still matches `python3 watch/tools/make_fixtures.py`
(already enforced by the pipeline's own test gate). No secrets in CI for
verification. Signing keys and store credentials are an owner decision (G0) and
live only in release workflows.

### 14.5 Manual QA matrix (before any release)

Apple Watch: smallest and largest supported size, always-on, Reduce Motion,
largest text, VoiceOver, Airplane mode, wrong clock. Wear OS: small round, large
round, square, ambient, largest font, TalkBack, Airplane mode, wrong clock, phone
unreachable for handoff. For each: fresh, stale (13 h), yesterday, hidden,
quiet, unavailable, one story, three stories, edge text.

## 15. Decisions and work packages

### 15.1 Owner decisions

**G0, cost and distribution. RESOLVED 2026-12-04: option C, both platforms; the owner has already paid the Apple and Google fees, which are exempt from the $0 rule. Native work is unblocked.** Options: (A) stay with the
zero cost push path only (no apps); (B) Wear OS first, sideloaded, no store fee;
(C) both platforms, accepting developer program fees (from memory about $99 a
year for Apple, about $25 once for Google Play; verify). Recommendation: B, then
revisit C only if there is demand. Record the ruling here: **none yet.**

**G1, AI watch headline (WP-A2).** Adds one field to the scoring contract and
some LLM budget per event. Recommendation: yes, because the deterministic `short`
visibly loses meaning (section 3).

**G2, per reader glance.** Needs sign in on the watch. Recommendation: no.

### 15.2 Work packages, in order

**WP-A1 (no gate): publish and verify the glance.** After the branch merges and
the next pipeline run, confirm `data/glance.json` is live, valid against the
schema, under 3 KB, with an ETag. Acceptance: a CI step or scheduled check
fetches the live file and runs the schema and state checks; failures raise the
existing alert path.

**WP-A2 (gate G1): AI watch headline.** Add an optional `watch_headline`
(at most 40 columns) to scoring output and validation, store it on events, fall
back to the deterministic cut. Acceptance: contract tests for validation, cost
estimate in the budget report, emitter already prefers it (tested).

**WP-B (no gate): verify tier 0 on real devices.** As in
`watch-companion-2026-12-04.md`.

**WP-C (gate G0 B or C): Wear OS app.** Sections 5, 7 to 14. Deliverables:
the app, tile, three complications, contract module with all tests, render tests,
CI, a signed sideload APK or store build, and a one page install guide.
Acceptance: section 17.

**WP-D (gate G0 C): Apple Watch app.** Sections 5, 6 to 14, including the
container app, widgets, handoff. Acceptance: section 17.

**WP-E (after C or D): conformance.** Both platforms pass the shared fixtures
and vectors; screenshot parity with the mockups within tolerance; QA matrix
recorded in this directory.

**WP-F (with C or D): release operations.** Versioning, signing key custody
(owner), release workflow, privacy declaration, rollback note. No analytics.

Dependencies: C and D are independent of each other and of A2. E needs at
least one of them. A1 and B can start immediately.

### 15.3 Risks

- **Short headline quality** (mitigated by leading with score and domain, fixed
  properly by A2).
- **Summary availability**: most live events currently lack an AI summary;
  the detail screen is often just provenance and the handoff. This is a pipeline
  quality issue to investigate separately; the spec handles it gracefully.
- **Platform budget limits** may delay complication refreshes; the staleness
  rules keep a late update from looking current.
- **Handoff opens a browser, not the installed web app** on iOS.
- **Cost** (G0). Unresolved.

## 16. Platform assumptions to verify before building

These are from memory, not from current documentation or devices:

1. Web push from an installed home screen web app on iOS 16.4 and later mirrors
   to a paired Apple Watch; Android notifications bridge to Wear OS.
2. watchOS: independent watch apps are allowed but still ship via an iPhone app;
   widgets using accessory families work on the minimum OS chosen (target
   watchOS 10 or later for Smart Stack); vertical page style `TabView` is
   available.
3. Wear OS: minimum API (target Wear OS 4 / API 33 or later), the current
   Compose for Wear OS pager and tile libraries and their exact names, the
   complication data source types, and `RemoteActivityHelper` for handoff.
4. Screen sizes in section 6 and the Wear round diameters in section 7.
5. WidgetKit's reload budget and Wear OS minimum update periods.
6. GitHub Pages cache headers (`ETag`, `Cache-Control: max-age`).
7. Developer program fees (G0).
8. Whether iOS opens a `github.io` link in the installed web app (expected: no).

## 17. Acceptance checklist

A release candidate passes when all are true:

1. All contract tests and the 19 state vectors pass on the platform.
2. Every state in section 4 renders with the exact copy, on every screen size in
   14.3, at default and largest text.
3. A fresh launch with no network shows `Can't reach Essentialist`; a launch with
   a cache shows content in the first frame.
4. The apps never produce a notification, haptic or sound of their own.
5. No custom text smaller than the platform's smallest style; every string
   passes the contrast table.
6. Complications and tiles never show a story older than 36 hours or any
   error text.
7. Handoff works from a real watch to a real phone on each platform, with the
   documented browser behavior.
8. Network capture shows exactly one host, one request per refresh, ETag
   honoured, no other connections, no identifiers.
9. Round screens: no element is clipped by the bezel at 192 and 228 dp. (The
   first mockup of the glance page failed this; it was caught only by rendering
   it, which is why render tests are required, not optional.)
10. The QA matrix in 14.5 is recorded for the release.
