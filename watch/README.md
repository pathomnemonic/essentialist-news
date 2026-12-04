# watch/

Watch companion (Apple Watch and Wear OS) for Essentialist News.

- `SPEC.md`: the full specification, decisions, and fleet work packages.
- `glance.schema.json`: JSON Schema for `web/data/glance.json`.
- `fixtures/`: example documents and `state-vectors.json` (19 cases every
  platform port must pass).
- `mockups/`: `mockups.html` and rendered `png/` (open `png/_sheet.png`).
- `tools/`: `minischema.py` (validator), `make_fixtures.py`,
  `glance_state.py` (reference state machine), `render_mockups.cjs`.

```bash
# regenerate fixtures through the real emitter
python3 watch/tools/make_fixtures.py

# tests (from app/, with the project installed)
python -m pytest tests/test_glance.py -q

# re-render mockups (needs Node Playwright)
node watch/tools/render_mockups.cjs
```

Native apps are not built yet; see SPEC section 15 (gate G0).
