# Essentialist News

The pipeline behind a slow news reader and threshold-driven digest: it ingests
curated RSS feeds, deduplicates and clusters items into real-world events,
scores each event for significance, and emits a static feed plus digests.
Everything runs on perpetual free tiers at $0/month. See `../ARCHITECTURE.md`
for the decision record.

## Layout

- `src/pipeline/` — the pipeline package (generic name on purpose; the product
  name lives in exactly one place, `PRODUCT_NAME` in `src/pipeline/config.py`,
  plus this README's title).
- `schema.sql` — the `slow_news` schema for the shared Supabase project
  (internal identifier; it does not change with the product name). Not applied
  yet; the pipeline runs on local files for now.
- `.github/workflows/pipeline.yml` — scheduled run for a future public repo.
- `fixtures/` — demo feeds and articles so the whole pipeline runs offline.

## Run

```bash
python -m pytest                      # full test suite, no network, no keys
python -m pipeline.run --demo         # fixture run, writes output/demo/
python -m pipeline.run --live         # real feeds; needs GEMINI_API_KEY or GROQ_API_KEY
```

Zero API keys are required for the tests and the demo.
