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


def _screenshot_items():
    """Items shaped after the 2026-12-01 live over-merge: one published
    story whose Sources list mixed three unrelated events — Nvidia /
    Jensen Huang coverage, the Duterte war crimes trial, and a West
    Virginia drug plea. Headlines follow the owner's screenshot;
    summaries are typical one-sentence RSS summaries for such items."""
    return [
        make_item(
            "Anadolu Agency",
            "US lawmakers seek answers from Nvidia chief over alleged China chip smuggling",
            "US lawmakers have asked Nvidia chief executive Jensen Huang to explain "
            "how the company's advanced chips allegedly reached China despite "
            "export controls, in a letter raising smuggling concerns.",
            "https://x.example/anadolu-nvidia-smuggling",
            when="2026-11-29T09:00:00+00:00",
        ),
        make_item(
            "RTÉ News",
            "Duterte pleads not guilty to alleged war crimes at trial",
            "Former Philippine president Rodrigo Duterte has pleaded not guilty "
            "to alleged war crimes at his trial, where prosecutors outlined the "
            "drug war killings carried out under his government.",
            "https://x.example/rte-duterte-trial",
            when="2026-11-29T10:00:00+00:00",
        ),
        make_item(
            "US Department of Justice",
            "Huntington Man Pleads Guilty to Federal Drug Crime",
            "A Huntington man pleaded guilty in federal court to a drug crime, "
            "admitting he distributed narcotics in West Virginia, the US "
            "Department of Justice announced.",
            "https://x.example/doj-huntington-plea",
            when="2026-11-29T11:00:00+00:00",
        ),
        make_item(
            "Nikkei Asia",
            "Jensen Huang is back. What now for Nvidia?",
            "Nvidia chief Jensen Huang returns to Washington as the chipmaker "
            "navigates export controls on China and questions over its future.",
            "https://x.example/nikkei-huang",
            when="2026-11-29T12:00:00+00:00",
        ),
        make_item(
            "BBC Asia",
            "'They just kept killing': Ex-president Duterte's murder trial re-opens memories of his violent drug war",
            "The murder trial of ex-president Rodrigo Duterte has re-opened "
            "memories of his violent drug war in the Philippines, where thousands "
            "were killed in police operations.",
            "https://x.example/bbc-duterte-drugwar",
            when="2026-11-29T13:00:00+00:00",
        ),
        make_item(
            "Axios",
            "Jensen Huang and the \"cult of the founder\"",
            "Nvidia chief executive Jensen Huang has built a cult of the founder "
            "around himself as the chipmaker's influence in Washington grows.",
            "https://x.example/axios-huang",
            when="2026-11-29T14:00:00+00:00",
        ),
        make_item(
            "Washington Post Politics",
            "GOP House member criticizes Trump intervention for Huang's Nvidia reinstatement",
            "A GOP House member criticized the Trump administration's intervention "
            "on behalf of Nvidia chief Jensen Huang, in a dispute over chip "
            "exports and the company's reinstatement.",
            "https://x.example/wapo-huang",
            when="2026-11-29T15:00:00+00:00",
        ),
        make_item(
            "FT Global Economy",
            "Nvidia's Jensen Huang heads to Washington as chip fight intensifies",
            "Nvidia chief executive Jensen Huang heads to Washington as the fight "
            "over chip exports to China intensifies and lawmakers press the "
            "company on smuggling concerns.",
            "https://x.example/ft-huang-washington",
            when="2026-11-29T16:00:00+00:00",
        ),
    ]


def _bridge_items():
    """The ordinary court coverage any 48-hour window contains. A
    chip-smuggling guilty plea shares vocabulary with both the Nvidia
    smuggling story and the drug plea; a drug-trial plea shares
    vocabulary with both the plea and the Duterte trial. Under the old
    single-linkage rule these welded all three events into one story."""
    return [
        make_item(
            "US Department of Justice",
            "Man Pleads Guilty to Smuggling Nvidia Chips to China",
            "A man pleaded guilty in federal court to smuggling advanced Nvidia "
            "chips to China in violation of export controls, the US Department "
            "of Justice announced, in a case prosecutors said involved shell "
            "companies and falsified shipping records.",
            "https://x.example/doj-chip-plea",
            when="2026-11-29T12:30:00+00:00",
        ),
        make_item(
            "Fixture Wire",
            "Accused drug trafficker pleads not guilty as trial opens",
            "An accused drug trafficker pleaded not guilty as his trial opened "
            "in federal court, where prosecutors said the guilty plea of a "
            "co-defendant in the drug case would be central evidence.",
            "https://x.example/wire-drug-trial",
            when="2026-11-29T11:30:00+00:00",
        ),
    ]


def _cluster_of(clusters, url):
    for c in clusters:
        if any(i.url == url for i in c.items):
            return c
    raise AssertionError(f"no cluster contains {url}")


def test_screenshot_events_stay_separate():
    items = _screenshot_items()
    clusters = cluster_items(items, reference=REF)
    nvidia = _cluster_of(clusters, "https://x.example/anadolu-nvidia-smuggling")
    nvidia_urls = {i.url for i in nvidia.items}
    # The Nvidia coverage clusters together...
    assert "https://x.example/nikkei-huang" in nvidia_urls
    assert "https://x.example/axios-huang" in nvidia_urls
    assert "https://x.example/ft-huang-washington" in nvidia_urls
    # ...and neither other event is inside it.
    assert "https://x.example/rte-duterte-trial" not in nvidia_urls
    assert "https://x.example/bbc-duterte-drugwar" not in nvidia_urls
    assert "https://x.example/doj-huntington-plea" not in nvidia_urls
    duterte = _cluster_of(clusters, "https://x.example/rte-duterte-trial")
    assert {i.url for i in duterte.items} == {
        "https://x.example/rte-duterte-trial",
        "https://x.example/bbc-duterte-drugwar",
    }
    plea = _cluster_of(clusters, "https://x.example/doj-huntington-plea")
    assert {i.url for i in plea.items} == {"https://x.example/doj-huntington-plea"}


def test_bridge_items_cannot_weld_unrelated_events():
    items = _screenshot_items() + _bridge_items()
    clusters = cluster_items(items, reference=REF)
    nvidia_core = {
        "https://x.example/anadolu-nvidia-smuggling",
        "https://x.example/nikkei-huang",
        "https://x.example/axios-huang",
        "https://x.example/ft-huang-washington",
    }
    duterte = {
        "https://x.example/rte-duterte-trial",
        "https://x.example/bbc-duterte-drugwar",
    }
    for c in clusters:
        urls = {i.url for i in c.items}
        # No cluster mixes the events, however the bridges land.
        assert not (urls & nvidia_core and urls & duterte)
        assert not (
            "https://x.example/doj-huntington-plea" in urls
            and urls & (nvidia_core | duterte)
        )
    # The genuine groups survive the bridges.
    nvidia = _cluster_of(clusters, "https://x.example/anadolu-nvidia-smuggling")
    assert nvidia_core <= {i.url for i in nvidia.items}
    trial = _cluster_of(clusters, "https://x.example/rte-duterte-trial")
    assert duterte <= {i.url for i in trial.items}


def test_cluster_records_the_languages_of_its_items():
    a, b = _rates_pair()
    b.language = "es"
    clusters = cluster_items([a, b], reference=REF)
    big = max(clusters, key=lambda c: c.source_count)
    assert big.languages == ["en", "es"]


def test_one_outlet_cannot_corroborate_itself():
    """Several distinct pieces from one outlet are one outlet, so the
    independent-report count never exceeds the masthead count."""
    a, b = _rates_pair()
    from dataclasses import replace
    b = replace(b, source_name=a.source_name)
    (cluster,) = [c for c in cluster_items([a, b], reference=REF) if len(c.items) == 2]
    assert len(cluster.lineage_groups) == 2          # two distinct reports of the text
    assert cluster.outlet_count == 1
    assert cluster.lineage_count == 1
    assert cluster.news_lineage_count == 1
    assert cluster.single_source is True
