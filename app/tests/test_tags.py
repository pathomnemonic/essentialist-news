from src.pipeline.tags import (
    ALL_SUBTOPICS,
    regions_for,
    subtopics_for,
)


def test_gazetteer_names_the_region():
    assert regions_for("China and India agree border patrol terms", "", []) == ["Asia"]
    assert "Europe" in regions_for("Summit in Paris on trade", "", [])
    assert "Middle East" in regions_for("Tehran announces new talks", "", [])


def test_home_region_only_when_feeds_agree():
    assert regions_for("A quiet administrative change", "", ["the-hindu"]) == ["Asia"]
    assert regions_for("A quiet administrative change", "", ["reuters"]) == []
    # Two different homes: no claim.
    assert regions_for(
        "A quiet administrative change", "", ["the-hindu", "abc-au"]
    ) == []


def test_subtopics_match_their_domain_rules():
    subs = subtopics_for(
        ["AI & Technology"],
        "New AI model tops benchmarks as regulators weigh a ban",
        "",
    )
    assert "Artificial Intelligence" in subs
    assert "Policy & Regulation" in subs


def test_subtopics_stay_inside_the_event_domains():
    # "court" is a Policy & Law keyword; a Geopolitics story alone
    # does not gain Courts.
    subs = subtopics_for(["Geopolitics"], "Leaders meet as court date nears", "")
    assert "Courts" not in subs


def test_taxonomy_is_flat_and_known():
    assert "Artificial Intelligence" in ALL_SUBTOPICS
    assert "Central Banks" in ALL_SUBTOPICS
    assert len(ALL_SUBTOPICS) == len(set(ALL_SUBTOPICS))
