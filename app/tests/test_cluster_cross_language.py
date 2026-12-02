"""Cross-language merging (audit item 3, 2026-12-02).

The same event reported in two languages used to publish as two
stories: TF-IDF shares almost no tokens across languages, so the
Spanish and German clusters of one event never joined. The
cross-language pass in cluster_items joins stage 2 groups whose
language sets differ when they share at least two distinctive
anchors — proper names (a multiword name counts once) and numbers,
the vocabulary that survives translation.

The language ruling (2026-12-01) rides on top, unchanged: a merged
event with English reporting presents from the English source and
carries no translation marker; a merged event with no English
reporting is still held when no model summary is available, and
publishes marked translated_from when one is.
"""

import json
from datetime import datetime, timezone

from pipeline.cluster import cluster_items
from pipeline.ingest import RawItem
from pipeline.llm import PendingQueue, ProviderError, ScoringService, validate_result
from pipeline.run import _ExtractiveFallbackService, run_pipeline
from pipeline.score import translation_source_language

NOW = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)
REF = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)


def _item(source, feed, title, summary, url, language, tier=2):
    return RawItem(
        source_name=source,
        source_feed=feed,
        source_tier=tier,
        url=url,
        guid=None,
        title=title,
        summary=summary,
        published_at="2026-12-01T08:00:00+00:00",
        fetched_at="2026-12-01T11:00:00+00:00",
        language=language,
    )


def _spanish_items():
    """The Eisenkot story in Spanish, two outlets (from test_language)."""
    return [
        _item(
            "Deutsche Welle (Español)", "dw-es",
            "Eisenkot declara rotas las negociaciones para formar "
            "gobierno con Netanyahu en Israel",
            "El opositor Gadi Eisenkot, encargado de formar un nuevo "
            "gobierno, declaró rotas el lunes las conversaciones para "
            "conformar una alianza gubernamental con el partido de "
            "derecha Likud del primer ministro interino, Benjamin "
            "Netanyahu.",
            "https://dw.example/es/eisenkot", "es",
        ),
        _item(
            "El País", "el-pais",
            "Eisenkot rompe las negociaciones con Netanyahu para "
            "formar gobierno en Israel",
            "Gadi Eisenkot anunció la ruptura de las negociaciones "
            "para formar un gobierno de coalición en Israel junto a "
            "Benjamin Netanyahu y su partido Likud, después de semanas "
            "de conversaciones entre ambas partes.",
            "https://elpais.example/eisenkot", "es",
        ),
    ]


def _german_item():
    """The same Eisenkot story in German: shared anchors are the
    names Eisenkot, Netanyahu, and Likud; almost nothing else in the
    token set overlaps the Spanish text."""
    return _item(
        "Deutsche Welle", "dw-de",
        "Eisenkot erklärt die Verhandlungen mit Netanyahu für gescheitert",
        "Der Oppositionspolitiker Gadi Eisenkot hat die Gespräche mit "
        "Ministerpräsident Benjamin Netanyahu und dessen Partei Likud "
        "für gescheitert erklärt. Die Verhandlungen über eine neue "
        "Koalition liefen seit Wochen.",
        "https://dw.example/de/eisenkot", "de",
    )


def _english_item():
    """The same story in English, from the top-tier fixture wire."""
    return _item(
        "Fixture Wire", "fixture-wire",
        "Eisenkot breaks off coalition talks with Netanyahu",
        "Gadi Eisenkot broke off negotiations to form a coalition "
        "government with Benjamin Netanyahu's Likud party in Israel "
        "on Monday, ending weeks of talks.",
        "https://wire.example/eisenkot", "en", tier=1,
    )


def _spanish_distractor():
    """A different event that shares one public figure: Netanyahu at
    his corruption trial. One shared name (counted once, however
    many words it has) must never merge it into the Eisenkot event."""
    return _item(
        "El País", "el-pais",
        "Netanyahu declara ante el tribunal en su juicio por corrupción",
        "Benjamin Netanyahu compareció el martes ante el tribunal de "
        "distrito, donde la fiscalía presentó nuevos documentos sobre "
        "los regalos recibidos durante su mandato. La audiencia duró "
        "tres horas y continuará la próxima semana.",
        "https://elpais.example/netanyahu-juicio", "es",
    )


# --- The merge itself ---------------------------------------------------------

def test_spanish_and_german_same_event_merge_into_one_cluster():
    items = _spanish_items() + [_german_item()]
    clusters = cluster_items(items, reference=REF)
    assert len(clusters) == 1
    (cluster,) = clusters
    assert len(cluster.items) == 3
    assert cluster.languages == ["de", "es"]
    # No English reporting: the translation marker names the
    # dominant language, exactly as the language rules already say.
    assert translation_source_language(cluster) == "es"


def test_english_source_is_preferred_when_the_event_has_one():
    items = _spanish_items() + [_german_item(), _english_item()]
    clusters = cluster_items(items, reference=REF)
    assert len(clusters) == 1
    (cluster,) = clusters
    assert len(cluster.items) == 4
    assert cluster.languages == ["de", "en", "es"]
    # Presented from the English source, and no translation marker:
    # the ruling's first half.
    assert cluster.representative.language == "en"
    assert cluster.representative.source_name == "Fixture Wire"
    assert translation_source_language(cluster) is None


def test_one_shared_public_figure_does_not_merge_two_events():
    items = _spanish_items() + [_german_item(), _spanish_distractor()]
    clusters = cluster_items(items, reference=REF)
    assert len(clusters) == 2
    by_size = sorted(clusters, key=lambda c: len(c.items))
    (single, merged) = by_size
    assert [i.url for i in single.items] == [
        "https://elpais.example/netanyahu-juicio"
    ]
    assert len(merged.items) == 3
    assert merged.languages == ["de", "es"]


# --- The merged event at run level: the language rules still hold -------------

class _FailingProvider:
    name = "failing"

    def score_and_synthesize(self, payload):
        raise ProviderError("provider down")


class _EnglishStubProvider:
    name = "stub"

    def score_and_synthesize(self, payload):
        return validate_result(
            {
                "headline": "Eisenkot breaks off coalition talks with Netanyahu",
                "consensus_summary": (
                    "Gadi Eisenkot broke off negotiations to form a "
                    "coalition government with Benjamin Netanyahu's "
                    "Likud party in Israel."
                ),
                "summary_long": (
                    "Gadi Eisenkot broke off negotiations to form a "
                    "coalition government with Benjamin Netanyahu's "
                    "Likud party in Israel. The talks had run for "
                    "weeks before collapsing on Monday."
                ),
                "sources_differ": None,
                "scale": 6.0,
                "permanence": 5.0,
                "scale_anchor": "stub: national government formation",
                "permanence_anchor": "stub: effects last months",
                "domains": ["Geopolitics"],
                "arc_match": {"arc_id": None, "confidence": 0.0},
                "arc_synthesis": None,
            }
        )


_FEED_DOMAINS = {"dw-es": "Geopolitics", "el-pais": "Geopolitics", "dw-de": "Geopolitics"}


def _run(tmp_path, items, provider):
    queue = PendingQueue(tmp_path / "pending")
    service = ScoringService(
        [provider], budget=40, queue=queue,
        sleeper=lambda _s: None, min_interval=0,
    )
    report = run_pipeline(
        feeds=[],
        fetcher=lambda url: "",
        html_fetcher=lambda url: None,
        service=_ExtractiveFallbackService(service),
        out_dir=tmp_path / "out",
        extra_items=items,
        extra_feed_domains=_FEED_DOMAINS,
        now=NOW,
    )
    feed = json.loads((tmp_path / "out" / "feed.json").read_text(encoding="utf-8"))
    return report, feed, queue


def test_merged_no_english_event_is_held_without_a_model_summary(tmp_path):
    items = _spanish_items() + [_german_item()]
    report, feed, queue = _run(tmp_path, items, _FailingProvider())
    # One candidate, not two: the two language editions merged
    # before scoring, so the run holds ONE event, not two stories.
    assert report["candidates"] == 1
    assert report["held_no_english"] == 1
    assert report["events_published"] == 0
    assert feed["events"] == []
    assert len(queue) == 1


def test_merged_no_english_event_publishes_once_marked_translated(tmp_path):
    items = _spanish_items() + [_german_item()]
    report, feed, _queue = _run(tmp_path, items, _EnglishStubProvider())
    assert report["candidates"] == 1
    assert report["events_published"] == 1
    (event,) = feed["events"]
    assert event["languages"] == ["de", "es"]
    assert event["translated_from"] == "es"
    assert event["summary_kind"] == "llm"
    assert event["source_count"] == 3
    assert "negociaciones" not in event["consensus_summary"]


def test_merged_event_with_english_publishes_once_unmarked(tmp_path):
    items = _spanish_items() + [_german_item(), _english_item()]
    report, feed, _queue = _run(tmp_path, items, _EnglishStubProvider())
    assert report["candidates"] == 1
    assert report["events_published"] == 1
    (event,) = feed["events"]
    assert event["languages"] == ["de", "en", "es"]
    assert event["translated_from"] is None
    assert event["source_count"] == 4
