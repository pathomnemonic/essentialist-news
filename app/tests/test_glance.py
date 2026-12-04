"""The watch glance (web/data/glance.json): contract, text fitting, fixtures, states.

Spec: watch/SPEC.md. Schema: watch/glance.schema.json.
"""

import importlib.util
import json
import sys
from datetime import datetime
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
WATCH = ROOT / "watch"
sys.path.insert(0, str(WATCH / "tools"))

import glance_state  # noqa: E402
import make_fixtures  # noqa: E402
from minischema import validate  # noqa: E402

spec = importlib.util.spec_from_file_location("build_site", ROOT / "web" / "tools" / "build_site.py")
build_site = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_site)

SCHEMA = json.loads((WATCH / "glance.schema.json").read_text(encoding="utf-8"))


def ev(i, composite, date="2026-12-04T00:00:00+00:00", **extra):
    base = {"id": f"e{i}", "headline": f"Headline {i}", "scale": 6.0, "permanence": 5.0,
            "composite": composite, "event_date": date, "summary_long": "x" * 500,
            "summary_kind": "llm", "simple_summary": "A plain sentence."}
    base.update(extra)
    return base


# ---- selection ----------------------------------------------------------

def test_only_stories_that_clear_the_bar_and_at_most_three():
    feed = {"generated_at": "T", "events": [ev(1, 5.4), ev(2, 5.5), ev(3, 7.0), ev(4, 6.1), ev(5, 6.9), ev(6, 8.0)]}
    g = build_site.glance_payload(feed, 5.5, "https://x/")
    assert [s["id"] for s in g["stories"]] == ["e6", "e3", "e5"]
    assert g["quiet"] is False and g["bar"] == 5.5 and g["schema"] == 1
    assert g["story_url"] == "https://x/index.html#story={id}"


def test_silence_is_a_valid_output():
    g = build_site.glance_payload({"generated_at": "T", "events": [ev(1, 2.0), ev(2, 5.4)]}, 5.5)
    assert g["stories"] == [] and g["quiet"] is True
    assert build_site.glance_payload({"events": []}, 5.5)["quiet"] is True


def test_ties_break_on_the_newer_event():
    feed = {"events": [ev(1, 6.0, "2026-12-01T00:00:00+00:00"), ev(2, 6.0, "2026-12-03T00:00:00+00:00")]}
    assert [s["id"] for s in build_site.glance_payload(feed, 5.5)["stories"]] == ["e2", "e1"]


def test_edition_changes_only_when_the_stories_do():
    a = build_site.glance_payload({"events": [ev(1, 6.0), ev(2, 7.0)]}, 5.5)
    b = build_site.glance_payload({"generated_at": "later", "events": [ev(2, 7.0), ev(1, 6.0)]}, 5.5)
    c = build_site.glance_payload({"events": [ev(1, 6.0), ev(2, 7.1)]}, 5.5)
    assert a["edition"] == b["edition"] != c["edition"]


def test_fixture_data_is_marked():
    assert build_site.glance_payload({"fixture": True, "events": []}, 5.5)["fixture"] is True
    assert "fixture" not in build_site.glance_payload({"events": []}, 5.5)


def test_base_url_and_bar_come_from_the_pipeline_not_hardcoded():
    assert build_site.site_base().endswith("/essentialist-news/")
    assert 0 < build_site.default_bar() < 10


# ---- text fitting -------------------------------------------------------

def test_display_width_counts_wide_characters_double():
    assert build_site.display_width("abc") == 3
    assert build_site.display_width("美联储") == 6
    assert build_site.display_width("é") == 1  # combining accent


def test_short_headline_keeps_what_fits_and_cuts_on_a_clause():
    assert build_site.short_headline("How far behind are open-weight models?") == "How far behind are open-weight models?"
    assert build_site.short_headline("Flock Cuts Hundreds of Jobs as Cities Abandon Its Cameras") == "Flock Cuts Hundreds of Jobs"
    assert build_site.short_headline("Ford to end car production in Germany after 100 years of building cars there") == "Ford to end car production in Germany"
    # A clause too short to stand alone ("Cracked") is not a cut point; the
    # word cut keeps the fuller phrase and marks it with an ellipsis.
    assert build_site.short_headline("Cracked: researchers solve the paradox of the strongest eggshell ever") == "Cracked: researchers solve the paradox\u2026"


@pytest.mark.parametrize("headline", [
    "Amazon Web Services Releases 1.1-Trillion Parameter Open-Weights AI Model Ergo",
    "Scientists confirm the first direct detection of a primordial black hole passing through the inner solar system",
    "美联储宣布将基准利率下调四分之一个百分点并暗示明年可能进一步放松货币政策",
    "أعلنت المنظمة انتهاء تفشي المرض في منطقة القرن الأفريقي بعد عامين من الجهود الصحية",
    "Supercalifragilisticexpialidocious" * 3,
])
def test_short_headline_always_fits_and_never_ends_on_a_dangling_word(headline):
    short = build_site.short_headline(headline)
    assert 0 < build_site.display_width(short) <= build_site.GLANCE_SHORT_WIDTH
    if short != headline:
        assert short.endswith("…") or build_site.display_width(short) <= 40
    assert not build_site._TRAILING_STOP.search(short.rstrip("…"))


def test_an_ai_watch_headline_wins_when_it_fits():
    e = ev(1, 6.0, headline="A very long original headline that would never fit on a wrist at all",
           watch_headline="Rate cut shocks markets")
    assert build_site.glance_payload({"events": [e]}, 5.5)["stories"][0]["short"] == "Rate cut shocks markets"
    too_long = dict(e, watch_headline="x" * 60)
    short = build_site.glance_payload({"events": [too_long]}, 5.5)["stories"][0]["short"]
    assert short != "x" * 60 and build_site.display_width(short) <= 40


def test_first_sentence_skips_abbreviations_and_caps_length():
    assert build_site.first_sentence("The U.S. Federal Reserve cut rates. Markets rose.") == "The U.S. Federal Reserve cut rates."
    assert build_site.first_sentence("Dr. Lee said so. Then more.") == "Dr. Lee said so."
    long = build_site.first_sentence("word " * 80)
    assert len(long) <= 160 and long.endswith("…")
    assert build_site.first_sentence(None) == "" and build_site.first_sentence("  ") == ""


def test_extractive_summaries_never_reach_the_wrist():
    junk = ev(1, 6.0, summary_kind="extractive", simple_summary="Access options Access Nature and 54 other journals")
    assert build_site.glance_payload({"events": [junk]}, 5.5)["stories"][0]["summary"] == ""


def test_domain_slug_matches_the_web_tokens():
    assert build_site.domain_slug("AI & Technology") == "ai-technology"
    assert build_site.domain_slug("Science & Medicine") == "science-medicine"
    assert build_site.domain_slug("Climate & Energy") == "climate-energy"
    assert build_site.domain_slug(None) is None


# ---- size, schema, fixtures -------------------------------------------------

def test_worst_case_payload_stays_tiny_and_carries_no_long_text():
    worst = [ev(i, 9.0 - i / 10, headline="W" * 92, simple_summary=("word " * 60), domains=["Climate & Energy"])
             for i in range(40)]
    raw = json.dumps(build_site.glance_payload({"generated_at": "T", "events": worst}, 5.5, "https://x/"), ensure_ascii=False)
    assert len(raw.encode()) < 3072
    assert "summary_long" not in raw and "xxxx" not in raw


def test_emitter_output_validates_against_the_schema():
    for events in ([], [ev(1, 6.0)], [ev(i, 6.0 + i / 10) for i in range(9)]):
        g = build_site.glance_payload({"generated_at": "2026-12-04T06:00:00+00:00", "events": events}, 5.5, "https://x/")
        assert validate(g, SCHEMA) == []


def test_the_schema_actually_rejects_bad_documents():
    good = build_site.glance_payload({"generated_at": "T", "events": [ev(1, 6.0)]}, 5.5, "https://x/")
    import copy
    leak = copy.deepcopy(good); leak["stories"][0]["summary_long"] = "leak"
    assert any("unexpected field" in e for e in validate(leak, SCHEMA))
    four = copy.deepcopy(good); four["stories"] = good["stories"] * 4
    assert any("more than 3" in e for e in validate(four, SCHEMA))
    wrong = copy.deepcopy(good); wrong["stories"][0]["composite"] = 11
    assert any("above 10" in e for e in validate(wrong, SCHEMA))
    missing = copy.deepcopy(good); del missing["edition"]
    assert any("missing edition" in e for e in validate(missing, SCHEMA))
    bad_schema = copy.deepcopy(good); bad_schema["schema"] = 2
    assert validate(bad_schema, SCHEMA)


def test_committed_fixtures_match_a_fresh_build():
    fresh = make_fixtures.build()
    for name, doc in fresh.items():
        committed = json.loads((WATCH / "fixtures" / name).read_text(encoding="utf-8"))
        assert committed == doc, f"{name} is stale: run python3 watch/tools/make_fixtures.py"


@pytest.mark.parametrize("name", ["glance-3-stories.json", "glance-1-story.json", "glance-quiet.json",
                                  "glance-edge-text.json", "glance-fixture-data.json"])
def test_fixtures_conform_to_the_schema(name):
    doc = json.loads((WATCH / "fixtures" / name).read_text(encoding="utf-8"))
    assert validate(doc, SCHEMA) == []


# ---- state machine ----------------------------------------------------------

VECTORS = json.loads((WATCH / "fixtures" / "state-vectors.json").read_text(encoding="utf-8"))["vectors"]


@pytest.mark.parametrize("vector", VECTORS, ids=[v["name"] for v in VECTORS])
def test_state_vectors(vector):
    doc = vector["doc"] if "doc" in vector else json.loads(
        (WATCH / "fixtures" / vector["fixture"]).read_text(encoding="utf-8"))
    assert glance_state.evaluate(doc, datetime.fromisoformat(vector["now"])) == vector["expect"]


def test_live_feed_produces_a_valid_glance():
    feed = json.loads((ROOT / "web" / "data" / "feed.json").read_text(encoding="utf-8"))
    g = build_site.glance_payload(feed, build_site.default_bar(), build_site.site_base())
    assert validate(g, SCHEMA) == []
    assert all(s["composite"] >= g["bar"] for s in g["stories"])


def test_merge_keeps_judged_event_over_later_extractive():
    judged = ev(1, 6.5, primary_link="https://x/1")
    guess = ev(2, 5.0, primary_link="https://x/1", summary_kind="extractive")
    first = {"generated_at": "2026-12-04T15:00:00+00:00", "events": [judged]}
    second = {"generated_at": "2026-12-04T19:00:00+00:00", "events": [guess]}
    days = build_site.merge_run_into_days({}, first, 10, 5.5)
    days = build_site.merge_run_into_days(days, second, 10, 5.5)
    (day,) = days.values()
    assert [e["id"] for e in day["events"]] == ["e1"]


def test_merge_still_lets_a_judged_event_replace_an_extractive_one():
    guess = ev(1, 5.0, primary_link="https://x/1", summary_kind="extractive")
    judged = ev(2, 6.5, primary_link="https://x/1")
    days = build_site.merge_run_into_days(
        {}, {"generated_at": "2026-12-04T15:00:00+00:00", "events": [guess]}, 1, 5.5)
    days = build_site.merge_run_into_days(
        days, {"generated_at": "2026-12-04T19:00:00+00:00", "events": [judged]}, 1, 5.5)
    (day,) = days.values()
    assert [e["id"] for e in day["events"]] == ["e2"]


def test_keep_judged_swaps_extractive_for_earlier_judgment():
    judged = ev(1, 6.5, primary_link="https://x/1")
    other = ev(9, 5.0, primary_link="https://x/9", summary_kind="extractive")
    guess = ev(2, 5.0, primary_link="https://x/1", summary_kind="extractive")
    days = {"d": {"events": [judged]}}
    feed = {"events": [guess, other]}
    assert build_site.keep_judged(feed, days) == 1
    assert [e["id"] for e in feed["events"]] == ["e1", "e9"]
