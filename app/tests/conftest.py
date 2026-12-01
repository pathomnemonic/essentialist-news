import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from pipeline.feeds import Feed  # noqa: E402
from pipeline.ingest import RawItem  # noqa: E402

APP_DIR = Path(__file__).resolve().parents[1]
FIXTURES = APP_DIR / "fixtures"

WIRE = Feed("fixture-wire", "Fixture Wire", "fixture://wire", "Macroeconomics", 1)
GAZETTE = Feed("fixture-gazette", "Fixture Gazette", "fixture://gazette", "Macroeconomics", 2)


def make_item(source, title, summary, url, when="2026-11-30T08:00:00+00:00", tier=2):
    return RawItem(
        source_name=source,
        source_feed=source.lower().replace(" ", "-"),
        source_tier=tier,
        url=url,
        guid=None,
        title=title,
        summary=summary,
        published_at=when,
        fetched_at="2026-11-30T12:00:00+00:00",
    )


def utc(y, m, d, hh=0):
    return datetime(y, m, d, hh, tzinfo=timezone.utc)
