# Side feeds: Local and Ideas, built and live

Dec 1, 2026. Both feeds from the owner's design (Dec 1, 9:59 AM MST) are built, tested, and live at pathomnemonic.github.io/essentialist-news: Local and Ideas tabs in the hamburger menu, a pipeline lane each, Pro gating with the yearly free taste, main feed toggles, digest sections, and introduction coverage.

## What shipped

### Local (web/local.html, pipeline lane in app/src/pipeline/sidefeeds.py)
- The reader's ZIP maps to a rough region through a static table built from free data (app/src/pipeline/regions.py): 68 metros with named ZIP prefix lists, and a state region for every state plus DC, Puerto Rico, and Guam (120 regions total). Every 3 digit ZIP prefix 0 to 999 resolves; a ZIP inside a metro gets the metro, everything else gets its state. The same table ships to the client as data/side/regions.json, and the mapping logic is mirrored in web/js/sidefeeds.js; both sides are pinned by tests.
- Ingest is free only: Google News RSS location queries for the region (its outlets' coverage is what the query returns), clustered by the pipeline's own clusterer. Government self published items (.gov domains reporting their own announcements) are dropped from the lane.
- Scoring is the lane's own: significance inside the locality (how many of the region's outlets carried the story, 3.0 for a single outlet up to 9.0 for nine or more, plus a small civic bump for council, school board, election, and similar coverage) times proximity (1.0 when a carrying outlet names the region, else 0.9). It never touches the global Scale composite. Pools are built once per region per run and shared by every reader of that region; nothing is scored per reader.

### Ideas (web/ideas.html, same module)
- A curated shelf of 35 blog and Substack RSS feeds, plus the Hacker News free APIs (Firebase and Algolia) as the breakout signal.
- Discovery ranks by resonance relative to the source: a post's HN points against its own domain's median (log scaled), plus independent pickups across the shelf. A small blog's breakout outranks a famous name's average post; this is pinned by a test (120 points against a baseline of 6 beats 400 against 380). Near duplicates are removed by the shared clusterer.
- The final bar is Permanence heavy (lane score = 0.6 Permanence + 0.4 resonance component) over a shortlist of 20, capped at 3 per domain in the final 12. In GitHub Actions the bar is one Gemini call per shortlisted essay (cap 15 a day). In this sandbox there is no Gemini key, so the first live build used the module's deterministic Permanence fallback and is labeled as such in its data (scored_by); the first Actions run applies the real bar.

### Pro gating and the free taste (as designed, exactly)
- Pro: Local refreshes every 6 hours (it rides the pipeline's own run cadence), Ideas daily (the lane rebuilds when the Pacific date turns).
- Free: a baked snapshot of the top 10 of the past year per feed, produced by the pipeline and shipped as data files. Local snapshots are harvested through six civic angle queries over the year window and ranked by angle spread times 2 plus lane score, so the set is the year's most covered regional stories, not the last fortnight's. The snapshot regenerates only when the state file (app/side-state.json) says 365 days have passed; a test pins the gate (364 days: not due; 365: due).
- Anti gaming, as built: the free set exists only as those baked files. The client caps every free read at 10 in code (capFreeItems runs on every read, so even a hand edited data file cannot widen it). Filter and bar controls never apply to lane items at all. There is no endpoint and no client path that fetches or scores fresh side content for a free reader: the page scripts request the live files only when the account's Pro state is active, and the main feed loader does the same. Region switching for a free reader loads only that region's snapshot file. Tests pin: free set never exceeds 10 with a live file present and hostile filter settings; Pro toggles admit a lane item at composite 2.5 beside a bar of 8.0.
- UI copy states the cadence plainly on both tabs and in Settings: free refreshes once a year; Pro refreshes Local every six hours and Ideas daily.

### Introduction and first run
- The introduction gained a "Two more shelves" step between the spiel and the orientation. Ideas shows the actual free yearly top 10 (fetched from the snapshot file, real articles, no account). Local offers the optional ZIP; entering it resolves the region, saves it, and lists that region's yearly snapshot headlines. Skipping leaves Local unconfigured. The step reads snapshot files only, so the tutorial cannot become a backdoor.

### Pro integration
- Main feed: per feed toggles in Settings (Side feeds section), gated like every Pro control (visible, greyed, locked with the Pro label for Free; the feature key is "side-feeds"). Placement rule, documented in app.js where it is implemented: side items merge after the main feed's own transforms and join the reader's chosen order by their lane score; the bar, domain, and timeframe filters never remove them (their toggle is their whole gate); they are excluded from subject views; and they are kept out of state.events, so the status line, below bar count, and funnel keep describing the main filter alone. Cards carry a Local or Ideas badge in the meta row and the lane's why line in the expansion ("Covered by 6 outlets around Tucson", "Broke out at 12 times its blog's usual reach").
- Digest: a "Side feeds in my digest" fieldset on the Digest page (Pro gated) stores digest_include_local and digest_include_ideas in the reader's preferences. The sender (digest_send.side_sections_for) reads the published lane files for the reader's region and the Ideas lane, and email_template renders Local and Ideas sections at the foot of the email with the same lane badges in HTML and text. The region value is validated as a file stem before it ever names a file. Honest status: the columns ride app/migrations/2026-12-01-side-feeds.sql, written and NOT applied, following the personalization precedent; until the owner approves applying it (and the account sync carries the fields), the choice is stored on the device and the sender reads the columns with off defaults, so no digest changes yet. The rendering and loading are fully built and tested.

## First build, measured (Dec 1, 2026, 17:34 to 18:06 UTC)
- Local live: 120 of 120 regions, zero failures. Local snapshots: 120 of 120, every one with the full 10 items.
- Ideas live: 12 items from 264 candidates across the shelf. Ideas snapshot: 10 items. HN baselines refreshed for 35 domains.
- Dead feed: ribbonfarm (its RSS returned nothing usable; the feed URL answers with redirects, so it may recover; it is simply absent from this build). Works in Progress initially 404'd at /feed and was corrected to its real /rss.xml inside this build.

## Coverage limits, stated honestly
- The region table names 68 metros. A ZIP outside them gets its whole state as the region: honest geography, coarser news. There is no true ZIP level locality; the design never claimed it.
- Google News' year window is relevance ranked and recent weighted. The six angle harvest is the mitigation, and it visibly works (Tucson's set spans a mass shooting recovery, data center rules, a housing groundbreaking, a school board result, a franchise vote), but the snapshot is "the year's most covered stories" as Google News surfaces them, not a complete archive of the year.
- GDELT was evaluated for the local snapshot and rejected: its year queries are noisy at metro level (the car model Hyundai Tucson collides with Tucson, Arizona) and it rate limits at one request per 5 seconds, unusable across 120 regions.
- Ideas depends on HN having noticed a post. A breakout that never touched HN or the shelf's own cross pickups is invisible to the lane; the shelf's breadth is the mitigation, and the bar cannot promote what discovery never found.
- Unassigned ZIP prefix blocks (military, territories' edges) are assigned to the nearest state in the table and commented as such in regions.py.

## Gates
- Pipeline pytest: 187 passed (was 176; +8 sidefeeds, +3 digest side sections).
- Web node tests: 123 passed (was 115 through iteration 21; +5 sidefeeds, plus iteration 22's growth).
- Smoke: all checks pass, including new markers for both tabs, the lane CSS, and the shell bump to v28.

## Push and live verification
- push_essentialist: main at 38c9e734c3 (662 files, including the side pipeline, region table, tests, migration, workflow step, and the generated data under web/data/side), gh-pages code at 66a176d559. The first push attempt was interrupted by a runtime restart after staging; the re run completed and both heads were read back.
- One mechanism worth naming: push_essentialist deliberately preserves remote data/ on gh-pages and skips local data (the Nov 30 fixture guard), so the side data was published by a separate incremental commit on gh-pages (2be2ff6d2d) adding only data/side/** (243 files) onto the pushed tree, every other entry carried by SHA. From the next pipeline run onward this is unnecessary: the workflow's new "Build side feeds" step regenerates the data inside the run and the publish step rsyncs it; the commit step now also tracks app/side-state.json so the yearly gate survives between runs.
- Live reads after the build: local.html, ideas.html, data/side/regions.json, data/side/ideas-snapshot.json, and per region snapshot files all serve 200 with the real content; the live Local page carries the plain cadence copy. Signed in interactive checks (Pro live view, toggles in the feed) were not run from this sandbox; the parent fleet's browser route owns those, and the logic paths are pinned by the node tests against the real generated files.

## Coordination notes
- Iteration 22 was editing the same repo throughout. Shared files (app.js, index.html, intro.js, settings and digest surfaces, styles.css, sw.js) were re read immediately before every edit; all edits are small and scoped. One repair was needed and made: an app.js edit briefly clipped the feed load catch block; it was restored in the same session and syntax verified. The smoke test's shell version pin moved from v27 to v28 with the shell bump, following the established pattern.
- pipeline.yml was touched only for the side feeds step, its state file in the commit step, and nothing else.
