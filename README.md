# Essentialist News

A calm news reader with one job: thousands of stories come in, a handful go out. The filter is the product.

A pipeline reads curated RSS feeds, groups reports into single events, and scores each event for significance on two plain measures, Scale and Permanence. The score is always shown, with the reasons one tap away. Stories are followed as arcs until they resolve. Readers set their own bar, and a digest goes out only when enough clears it. Silence is a valid output. Everything runs on free tiers at zero cost per month.

Live site: https://pathomnemonic.github.io/essentialist-news/

The live site currently shows fixture data: invented stories that demonstrate the full product. Real feeds begin once the pipeline runs with its service keys in place.

## What is here

- `app/` The pipeline. Python. Ingest, clustering, scoring, arc tracking, digest, plus its tests, its fixtures, and `schema.sql` for its database schema.
- `web/` The reader. Plain HTML, CSS, and vanilla JavaScript, built as a static progressive web app. `web/tools/build_site.py` assembles the site data and the manifest.
- `ARCHITECTURE.md` The decision record: how the system is shaped and why.
- `watch-companion-2026-12-04.md` The watch companion decision, the `glance.json` contract, and the fleet's work packages.
- `VISION.md` The standing product gate. What this app is, and what it will not become.

## Run it locally

```bash
cd web
python3 tools/build_site.py
python3 -m http.server 8000
```

Then open http://localhost:8000. Pipeline tests and the offline demo live under `app/`; see `app/README.md`.
