"""Regenerate watch/fixtures/*.json from synthetic events.

The fixtures are made with the real emitter (web/tools/build_site.py), so they
cannot drift from what the pipeline publishes. app/tests/test_glance.py fails
if the committed files differ from a fresh run. Regenerate with:

    python3 watch/tools/make_fixtures.py
"""

import copy
import importlib.util
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = HERE.parent / "fixtures"
GENERATED = "2026-12-04T06:00:00+00:00"


def load_build_site():
    spec = importlib.util.spec_from_file_location("build_site", ROOT / "web" / "tools" / "build_site.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def event(i, headline, composite, scale, perm, domain, summary="", kind="llm",
          outlets=4, lineage=4, differ=False, date="2026-12-04T03:10:00+00:00"):
    return {
        "id": f"{i:016x}", "headline": headline, "composite": composite,
        "scale": scale, "permanence": perm, "domains": [domain] if domain else [],
        "simple_summary": summary, "consensus_summary": summary, "summary_kind": kind,
        "outlet_count": outlets, "lineage_count": lineage,
        "sources_differ": [{"type": "framing", "text": "x"}] if differ else [],
        "event_date": date,
    }


def feeds():
    three = [
        event(0xA1, "Central banks coordinate emergency rate cut as credit markets seize", 8.1, 8.5, 7.5,
              "Macroeconomics",
              "Five central banks cut rates together on Thursday after credit markets froze.",
              outlets=11, lineage=6, differ=True),
        event(0xB2, "WHO declares end to the two-year cholera outbreak across the Horn of Africa", 6.9, 6.5, 7.0,
              "Science & Medicine", "", kind="extractive", outlets=5, lineage=3,
              date="2026-12-04T01:40:00+00:00"),
        event(0xC3, "Landmark ruling bars governments from compelling decryption of personal devices", 6.1, 6.0, 6.5,
              "Policy & Law",
              "A high court ruled that forcing people to unlock their devices violates the right against self-incrimination.",
              outlets=7, lineage=4, date="2026-12-03T21:20:00+00:00"),
    ]
    one = three[:1]
    edge = [
        event(0xD4, "美联储宣布将基准利率下调四分之一个百分点并暗示明年可能进一步放松货币政策", 6.8, 7.0, 6.5,
              "Macroeconomics", "美联储周三宣布降息，市场随即上涨。"),
        event(0xE5, "أعلنت المنظمة انتهاء تفشي المرض في منطقة القرن الأفريقي بعد عامين من الجهود الصحية", 6.4, 6.0, 6.8,
              "Science & Medicine", "", kind="extractive"),
        event(0xF6, "Scientists confirm the first direct detection of a primordial black hole passing through the "
              "inner solar system", 6.2, 6.0, 6.5, "Science & Medicine",
              "Astronomers observed gravitational lensing consistent with a primordial black hole inside Jupiter's orbit."),
    ]
    return {"three": three, "one": one, "edge": edge}


def build():
    bs = load_build_site()
    bar = 5.5
    base = bs.site_base()

    def glance(events, fixture=False):
        feed = {"generated_at": GENERATED, "events": events}
        if fixture:
            feed["fixture"] = True
        return bs.glance_payload(feed, bar, base)

    f = feeds()
    out = {
        "glance-3-stories.json": glance(f["three"]),
        "glance-1-story.json": glance(f["one"]),
        "glance-quiet.json": glance([event(0x11, "A calm day", 3.0, 3.0, 3.0, "Geopolitics")]),
        "glance-edge-text.json": glance(f["edge"]),
        "glance-fixture-data.json": glance(f["three"], fixture=True),
    }
    unknown = copy.deepcopy(out["glance-3-stories.json"])
    unknown["future_top_level"] = {"anything": [1, 2, 3]}
    for s in unknown["stories"]:
        s["future_story_field"] = "ignore me"
    out["glance-unknown-fields.json"] = unknown
    schema2 = copy.deepcopy(out["glance-3-stories.json"])
    schema2["schema"] = 2
    schema2["stories"] = [{"id": "x", "title": "Renamed in schema 2"}]
    out["glance-schema-2.json"] = schema2
    return out


def main():
    OUT.mkdir(exist_ok=True)
    for name, doc in build().items():
        (OUT / name).write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print("wrote", name)


if __name__ == "__main__":
    main()
