# Web frontend (Phase 3)

A dependency-light static PWA: plain HTML, CSS, and vanilla JS. No
framework, no bundler, no build step beyond `tools/build_site.py`, which
copies a pipeline feed into `data/` and generates the PWA manifest.
Deploys to Cloudflare Pages as plain static files (ARCHITECTURE.md §0,
decision 2).

## The product name

The name is **Essentialist News**, decided by the owner on 2026-11-30
after a deep clearance check (verdict USE WITH CAUTION). On the frontend
it lives in exactly one place: `PRODUCT_NAME` in `js/config.js`, which
mirrors `PRODUCT_NAME` in `../app/src/pipeline/config.py`. Every page
title, brand line, and label is filled from that constant by
`js/chrome.js`; `tools/build_site.py` reads the pipeline constant to
generate `manifest.webmanifest` and stamp `data/feed.json`. The only
other literal occurrences are the Open Graph tags in the four page
heads, which must be static for crawlers. Rename = edit the two
constants, the four OG tag blocks, and re-run the build script.

## Run locally

```bash
python3 tools/make_fixture.py     # regenerate the rich dev fixture (30 events)
python3 tools/make_icons.py       # regenerate the icon PNGs + favicon.ico (stdlib only)
python3 tools/make_og_image.py    # regenerate assets/og-image.png (needs PIL)
python3 tools/build_site.py       # fixture -> data/feed.json + archive + manifest
                                  #   or: python3 tools/build_site.py --demo
                                  #   (copies app/output/demo/feed.json instead)
python3 -m http.server 8000       # serve web/ at http://localhost:8000
```

Pages: `index.html` (feed), `archive.html` (past digests by date),
`settings.html` (digest preferences), `about.html` (how scoring works).

## How the pieces fit

- `js/filters.js` — pure filter/grouping logic (score floor, domains,
  timeframe, arc timelines, archive grouping). No DOM; unit-tested.
- `js/cards.js` — event card rendering shared by feed and archive:
  headline, consensus summary, significance badge, expandable “why this
  score” (Scale + Permanence meters, source count), “where sources
  differ” only when the event carries one, sources with the primary /
  open-access link first and badged.
- `js/app.js` — feed loading, filter bar wiring, and the story-arc
  drawer (“Previously on this story”) with the Follow resolution button.
  Follows are stored in localStorage as `arc_follows`, shaped like the
  `slow_news.arc_follows` table, and the button text says plainly that
  nothing can be sent until accounts launch.
- `js/settings.js` — preferences saved to localStorage as
  `user_preferences`, shaped exactly like the `slow_news.user_preferences`
  table (same keys, same value domains) so the Supabase upsert drops in
  later. The personal RSS link is display-only, in the
  `/rss/<token>.xml` shape from the architecture.
- `sw.js` — service worker: shell cache-first, feed/archive data
  network-first with cache fallback for offline reading.
- Theme: system light/dark by default, manual toggle, persisted.

## Verify

```bash
node --test tests/filters.test.mjs   # filter logic + fixture/feed contract
python3 tools/smoke_test.py          # serves web/ locally, checks all routes
```

Manual check list (once, in a browser, after the commands above):

1. Feed loads with the fixture banner; cards show scores, summaries, and
   sources; a link to a tier 1 source is badged “Primary document”.
2. Slider at 8.0 leaves only major stories; domain chips narrow the
   list; “All-time major (sets your bar to 8.0)” shows old high scorers.
3. A card with an arc (“Previously on this story”) opens the drawer with
   a date-ordered timeline; Follow resolution toggles and the note under
   it explains the on-device-only state honestly.
4. Archive lists 22 days; opening a day renders that day's cards.
5. Settings: change the floor, cadence, channels; save; reload — values
   persist. The RSS link shows the token URL shape.
6. Toggle dark mode; reload — the choice persists; text stays readable.
7. DevTools → Application: manifest parses with the configured name;
   service worker activates; go offline and reload — the shell and last
   feed still render.
8. Keyboard only: skip link works, all controls reachable, focus ring
   visible, Esc closes the arc drawer.
