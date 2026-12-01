# Auto update wiring: the scheduled run now updates the live site on its own

Date: 2026-11-30. Project: Essentialist News (`~/workspace/slow-news`,
repo `pathomnemonic/essentialist-news`, public).

## What was wrong

Two faults, either one fatal on its own.

1. **The workflow sat where GitHub never looks.** It lived at
   `app/.github/workflows/pipeline.yml`. GitHub reads workflows only
   from `.github/workflows/` at the repository root, so the schedule
   could never fire, and no run had ever happened.
2. **Its publish step pointed at a place the site does not serve.**
   The old steps committed `app/output/site` to the main branch. That
   path is excluded by the repo gitignore, and main is not what Pages
   serves anyway: the site is served from the gh-pages branch, whose
   root mirrors the `web/` folder minus its dev only files (the shape
   the manual push script, `push_essentialist.py`, has always used).
   The old workflow also never ran the one assemble step that exists,
   `web/tools/build_site.py`, which is what places a run's data into
   `web/data/`, where the app reads it. So even a triggered run would
   have updated nothing a reader can see.

## What changed

### The workflow, moved and completed: `.github/workflows/pipeline.yml`

- Same schedule as before: cron `17 */6 * * *`, every six hours at an
  off hour minute, and the pytest suite still runs first as the gate.
  A failing gate stops everything after it.
- A manual dispatch can choose a mode. Live is the default and is what
  the schedule runs. Demo runs the bundled fixtures fully offline and
  needs no keys; it exists so the loop can be proven and debugged
  without touching the live feeds.
- A key check step now stands between the gate and the run. In live
  mode, when neither `GEMINI_API_KEY` nor `GROQ_API_KEY` is present in
  the repository secrets, the check marks the job not ready: the run,
  assemble, and publish steps skip, the job still completes green,
  and the run summary states plainly that it waits on the owner keys.
  Scheduled runs before the keys exist are therefore quiet no ops
  rather than four failures a day, and nothing can half publish.
- The publish is wired end to end, in the same shape as the manual
  push:
  1. The pipeline runs and writes its output (`feed.json`, per event
     files under `events/`, `stats.json`, a run report) to
     `app/output/site`.
  2. The assemble step, `web/tools/build_site.py --feed
     app/output/site/feed.json`, places the feed, the stats, the per
     event files, and the derived archive into `web/data/` and
     regenerates the manifest. In demo mode the workflow also passes
     the fixture stamp, so demonstration output is labeled as fixture
     data wherever it is served.
  3. The assembled data commits to main as `pipeline-bot`, only when
     it changed.
  4. The workflow checks out gh-pages beside the tree, syncs `web/`
     into it with the manual push's own exclusions (the `tools/` and
     `tests/` folders, `README.md`, and `data/fixture-feed.json`),
     commits, and pushes. Pages serves that branch at the root, so
     the new data is live with no human step anywhere in the chain.
- A concurrency guard keeps a scheduled run and a manual dispatch
  from publishing over each other.
- Cost stays at zero: a public repo's standard runner minutes, the
  built in `GITHUB_TOKEN`, and no new service of any kind.

### The assemble step: `web/tools/build_site.py`

- It now also places the per event files: copied from the `events/`
  folder beside the feed source into `web/data/events/`, and removed
  when the source has none. That is the same rule the stats file
  already followed, so the site can never show a stale run's events.
  Until now the per event files the pipeline emits on every run never
  reached the site at all.
- It gained the `--fixture` stamp described above. The flag only ever
  comes from the workflow's demo mode.

### Removed

- `app/.github/workflows/pipeline.yml`, the nested copy, is deleted.

## Proof, run unattended on 2026-11-30

Two dispatches, both started from the API with no hand in the middle.

**Demo mode, the full loop.** Run 46550630867
(github.com/pathomnemonic/essentialist-news/actions/runs/46550630867),
dispatched at the head that carries the moved workflow. Every step
green: install, the test gate, the key check, the pipeline run (the
offline fixture run: 9 raw items, 3 events published), the assemble
step, the commit, and the publish. The bot's own commits landed:
`6cca195bc` on main ("pipeline: scheduled run site data") and
`ca85e355e` on gh-pages ("pipeline: publish site"). Read back from
the live site afterwards:

- `data/feed.json` is the run's output, fixture stamp on, 3 events.
- `data/events/3bc8da52da110c24.json` answers HTTP 200. Per event
  files are served for the first time.
- `data/stats.json` is the run's own counts.

**Live mode, the gate.** Run 46550793589, dispatched right after.
The test gate passed, the key check held, and the run, assemble, and
publish steps all show as skipped; the job completed green and the
heads of both branches were unchanged afterwards (main still
`6cca195bc`, gh-pages still `ca85e355e`). That is exactly what every
scheduled run does until the keys exist.

One honest limit on the proof: it ran against the code that stands on
remote main today, the initial public release plus the two files
named below. The newer work still uncommitted in the local tree joins
the schedule as soon as the tree is pushed.

## What still waits on the owner

Exactly one step: the live pipeline run itself, the scoring step and
everything downstream of it. It waits on the owner's free tier keys,
added as repository secrets (Settings, Secrets and variables,
Actions):

- `GEMINI_API_KEY` (Google AI Studio), and/or
- `GROQ_API_KEY` (Groq).

Either one alone unblocks live runs; the pipeline already falls back
between providers and to a labeled extractive summary. No key was
created by this work, and no account was opened. The email digest is
not part of this loop: sending still sits behind the Brevo boundary
from the earlier phases and needs its own owner step when that phase
starts.

## What the parent needs to push

The working tree is ready. The two files the workflow depends on were
already placed on remote main through the Contents API so the proof
could run (commits `d279687cb9` for the workflow, `d1c20597e5` for
`build_site.py`), but the tree push rebuilds main from the local
tracked file list, so they must be staged locally or the workflow
would drop off main again:

- Stage the new file `.github/workflows/pipeline.yml`.
- Stage the modified `web/tools/build_site.py`.
- Stage the deletion of `app/.github/workflows/pipeline.yml`.

Then run the usual `push_essentialist.py`. Two consequences worth
knowing: the bot commits the proof run left on main (the demo data
under `web/data/`, including `web/data/events/`) are not in the local
tree, so that push returns the site data to the local fixture build,
and the next workflow run rebuilds it from the pipeline. And once the
tree is pushed, the schedule runs the current code, not the initial
release the proof ran against.
