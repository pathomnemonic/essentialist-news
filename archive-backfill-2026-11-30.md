# Archive backfill, 2026-11-30

Owner ruling (2026-11-30, 6:38 PM MST): the archive needed backfilling. It covered only the fixture window of six weeks, which left the Archive page and the all time views feeling thin.

## What was done

`web/tools/make_fixture.py` gained a `BACKFILL_EVENTS` list of 118 invented events in the same tuple shape and the same style as the original 32, plus a `BACKFILL_SUMMARY_LONG` dict with a hand written extended summary for every one, merged into `SUMMARY_LONG`. `main()` now builds the original events first and the backfill after them, so the original 32 keep their ids (fixture-01 to fixture-32) and their calibrated scores exactly as the calibration leg set them. No pipeline scoring code, prompt, or guard was touched. The fixture and the site data were regenerated through the normal path (`make_fixture.py`, then `web/tools/build_site.py`), so `web/data/feed.json`, the archive index and per day archive files, and `web/data/stats.json` all come from the same event list and agree with each other.

The backfill runs from 42 days back to 183 days back, up to where the original window begins (its oldest event sits 40 days back). All links are on fixture.example and the fixture stamp is preserved. Dates in the fixture are relative to generation time, so the calendar dates below are those of the 2026-11-30 generation; the shape is what carries.

## Before and after

| Measure | Before | After |
|---|---|---|
| Archive span | Oct 22 to Nov 30, 2026 | May 31 to Nov 30, 2026 |
| Days carrying events (archive index) | 21 | 138 |
| Total events | 32 | 150 |
| Events at or above 8.0 | 1 | 4 |
| Events at or above 8.5 | 0 | 0 |
| Events at or above 5.5 | 12 | 35 |
| Stats totals (published, above the bar) | 32, 12 | 150, 35 |

## Distribution discipline

The backfill alone: 118 events over 117 distinct days, 23 of them at or above the 5.5 bar (about one clearing story a week across the span), 3 at 8.0, none above 8.0, and the highest score in the whole fixture remains 8.0. Most backfill days carry a single modest story below the bar, and 25 days inside the backfill span carry no event at all. Across the full 150 events the median composite is 4.5 and 115 events sit below the bar, so the long archive reads the way the calibration promises: a great deal of quiet, a handful of real stories, and almost nothing at the top.

The three backfill events at 8.0 are the autonomous weapons treaty (about six months back), the guinea worm eradication declaration (about four months back), and the global plastics treaty (about two months back). Together with the coal treaty signing in the recent window, the whole six month record holds four events at 8.0 or above and none higher.

## Recent window unchanged

Verified after regeneration: every backfill event is at least 1,016 hours old at generation, so none enters the day, week, or month windows. The week window and the month window contain exactly the original events they held before, with the same ids, and the default week view shows the same stories as the calibrated fixture did.

## Pins updated

Three test pins counted the old archive depth or the totals drawn from it. Each was updated with the reason recorded in place (archive backfill, owner ruling 2026-11-30):

- `app/tests/test_fixture_feed.py`: fixture event count 32 to 150.
- `web/tests/filters.test.mjs`: the funnel line pin, 12 events at or above 5.5 to 35.
- `web/tests/filters.test.mjs`: the completion run line pin, 32 events scored and 12 above the bar to 150 scored and 35 above the bar.

## Gates

- Pipeline pytest: 101 passed.
- Web node tests: 54 passed.
- Smoke suite: all checks passed (it reads the archive at 138 days and the stats at 150 events).

Nothing was committed or pushed; the tree is left for Orion.
