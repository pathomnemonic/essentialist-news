from pipeline.cluster import cluster_items, coverage_flags, rank_clusters
from pipeline.score import deterministic_pre_score

from conftest import make_item, utc

REF = utc(2026, 11, 30, 12)


def _floods_wire_copies():
    """The same wire story in two outlets, the second lightly edited."""
    a = make_item(
        "Fixture Wire",
        "River floods displace thousands after levee breach in the north",
        "Floods displaced thousands of residents after a river levee breached "
        "in the north on Monday, with rescue teams moving people from "
        "low-lying districts as waters rose through the night.",
        "https://x.example/floods-a",
        when="2026-11-30T10:30:00+00:00",
        tier=1,
    )
    b = make_item(
        "Fixture Gazette",
        "River floods displace thousands after levee breach",
        "Floods displaced thousands of residents after a river levee breached "
        "in the north on Monday, with rescue teams moving people from "
        "low-lying districts as waters rose.",
        "https://x.example/floods-b",
        when="2026-11-30T10:45:00+00:00",
    )
    return a, b


def _rates_pair():
    a = make_item(
        "Fixture Wire",
        "Central bank raises interest rates by half a point to fight inflation",
        "The central bank raised its benchmark interest rate, citing persistent "
        "inflation, in a move that will affect millions of borrowers.",
        "https://x.example/rates-a",
        tier=1,
    )
    b = make_item(
        "Fixture Gazette",
        "Interest rates go up as central bank acts on inflation",
        "Markets reacted after the central bank increased interest rates to curb "
        "inflation, a decision that will affect millions of mortgage holders.",
        "https://x.example/rates-b",
        when="2026-11-30T08:20:00+00:00",
    )
    return a, b


def test_same_event_from_two_outlets_clusters_together():
    a, b = _rates_pair()
    other = make_item(
        "Fixture Gazette",
        "Local bakery wins regional award",
        "A family-run bakery in a small town won a regional baking award for "
        "its sourdough bread.",
        "https://x.example/bakery",
        when="2026-11-30T09:10:00+00:00",
    )
    clusters = cluster_items([a, b, other], reference=REF)
    assert len(clusters) == 2
    big = max(clusters, key=lambda c: c.source_count)
    assert big.source_count == 2
    assert {i.url for i in big.items} == {a.url, b.url}


def test_single_source_cluster_is_deprioritized():
    a, b = _rates_pair()
    solo = make_item(
        "Fixture Gazette",
        "Local bakery wins regional award",
        "A family-run bakery in a small town won a regional baking award.",
        "https://x.example/bakery",
    )
    clusters = cluster_items([a, b, solo], reference=REF)
    prescores = {c.id: deterministic_pre_score(c) for c in clusters}
    ranked = rank_clusters(clusters, prescores)
    assert ranked[0].source_count == 2
    assert ranked[-1].source_count == 1


def test_far_apart_in_time_does_not_cluster():
    a, _ = _rates_pair()
    late = make_item(
        "Fixture Gazette",
        "Central bank raises interest rates by half a point to fight inflation",
        "The central bank raised its benchmark interest rate, citing inflation.",
        "https://x.example/rates-late",
        when="2026-12-15T08:00:00+00:00",
    )
    clusters = cluster_items([a, late], reference=REF)
    assert len(clusters) == 2


def test_wire_copies_across_outlets_are_one_lineage():
    a, b = _floods_wire_copies()
    clusters = cluster_items([a, b], reference=REF)
    assert len(clusters) == 1
    cluster = clusters[0]
    # Two mastheads carried the event, but there is only one report.
    assert cluster.outlet_count == 2
    assert cluster.lineage_count == 1
    assert cluster.single_source is True


def test_independent_reports_are_separate_lineages():
    a, b = _rates_pair()
    clusters = cluster_items([a, b], reference=REF)
    big = max(clusters, key=lambda c: c.source_count)
    assert big.outlet_count == 2
    assert big.lineage_count == 2
    assert big.single_source is False


def test_wire_copy_plus_independent_report_is_two_lineages():
    a, b = _floods_wire_copies()
    independent = make_item(
        "Fixture Herald",
        "Floods leave thousands displaced in northern river towns",
        "Thousands of residents remained displaced on Monday after the river "
        "floods breached the levee in the north, with towns counting damaged "
        "homes and rescue teams still moving people from flooded districts.",
        "https://x.example/floods-c",
        when="2026-11-30T11:05:00+00:00",
    )
    clusters = cluster_items([a, b, independent], reference=REF)
    big = max(clusters, key=lambda c: c.source_count)
    assert big.outlet_count == 3
    assert big.lineage_count == 2
    assert big.single_source is False


def test_coverage_flags_single_source_and_early_developing():
    a, b = _floods_wire_copies()
    cluster = cluster_items([a, b], reference=REF)[0]
    # Fresh (90 minutes old at REF), significant, one lineage: both flags.
    flags = coverage_flags(cluster, composite=7.0, now=REF)
    assert flags == {"single_source": True, "early_developing": True}
    # Same cluster, modest score: no longer early developing.
    flags = coverage_flags(cluster, composite=4.5, now=REF)
    assert flags == {"single_source": True, "early_developing": False}


def test_coverage_flags_old_event_is_not_early_developing():
    a, b = _floods_wire_copies()
    cluster = cluster_items([a, b], reference=REF)[0]
    later = utc(2026, 12, 2, 12)
    flags = coverage_flags(cluster, composite=8.0, now=later)
    assert flags["early_developing"] is False
    assert flags["single_source"] is True


def test_coverage_flags_well_corroborated_fresh_event_is_not_early():
    a, b = _rates_pair()
    third = make_item(
        "Fixture Herald",
        "Central bank rate rise hits borrowers as inflation persists",
        "Borrowers and mortgage holders face higher costs after the central "
        "bank raised interest rates, a move lenders said reflects persistent "
        "inflation across the country.",
        "https://x.example/rates-c",
        when="2026-11-30T11:30:00+00:00",
    )
    cluster = max(cluster_items([a, b, third], reference=REF),
                  key=lambda c: c.source_count)
    assert cluster.lineage_count == 3
    flags = coverage_flags(cluster, composite=7.5, now=REF)
    assert flags == {"single_source": False, "early_developing": False}


def test_cluster_records_the_languages_of_its_items():
    a, b = _rates_pair()
    b.language = "es"
    clusters = cluster_items([a, b], reference=REF)
    big = max(clusters, key=lambda c: c.source_count)
    assert big.languages == ["en", "es"]
