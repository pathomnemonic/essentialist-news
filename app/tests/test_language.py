"""Language of stories (owner ruling, 2026-12-01).

A story whose reporting carries no English must never publish the
extractive fallback: the fallback is the primary source's own words,
and showing foreign-language text as if it were our English summary
is the defect this file pins against. Such a story is published only
with a model written English summary and a ``translated_from`` marker
naming the language, or held out of the feed (and left in the pending
queue) when no model summary is available. English events, including
their extractive fallback, are untouched.
"""

import json
from datetime import datetime, timezone

from pipeline.cluster import Cluster
from pipeline.ingest import RawItem
from pipeline.llm import PendingQueue, ProviderError, ScoringService, validate_result
from pipeline.run import _ExtractiveFallbackService, run_pipeline
from pipeline.score import build_scoring_prompt, translation_source_language

NOW = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)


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
    """One story, two Spanish outlets, no English reporting."""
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


def _english_items():
    """One story, two English outlets."""
    return [
        _item(
            "Fixture Wire", "fixture-wire",
            "Central bank holds interest rates steady amid inflation worries",
            "The central bank held interest rates steady on Tuesday, "
            "citing persistent inflation worries and a resilient labor "
            "market, and signaled that future rate decisions will "
            "depend on incoming data.",
            "https://wire.example/rates", "en", tier=1,
        ),
        _item(
            "Fixture Gazette", "fixture-gazette",
            "Interest rates held steady by central bank as inflation "
            "worries persist",
            "Interest rates were held steady by the central bank on "
            "Tuesday amid persistent inflation worries, with officials "
            "pointing to a resilient labor market and data dependent "
            "decisions ahead.",
            "https://gazette.example/rates", "en",
        ),
    ]


class _FailingProvider:
    """Every call fails: the model path was attempted, nothing came back."""

    name = "failing"

    def score_and_synthesize(self, payload):
        raise ProviderError("provider down")


class _EnglishStubProvider:
    """A model that answers in English, as the prompt instructs."""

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


_FEED_DOMAINS = {
    "dw-es": "Geopolitics",
    "el-pais": "Geopolitics",
    "fixture-wire": "Macroeconomics",
    "fixture-gazette": "Macroeconomics",
}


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
    feed = json.loads(
        (tmp_path / "out" / "feed.json").read_text(encoding="utf-8")
    )
    return report, feed, queue


# --- The marker's source: which language, if any -----------------------------

def test_translation_source_language_spanish_only():
    cluster = Cluster(items=_spanish_items())
    assert translation_source_language(cluster) == "es"


def test_translation_source_language_dominant_wins():
    items = _spanish_items() + [
        _item(
            "Le Monde", "le-monde", "Titre", "Résumé.",
            "https://lemonde.example/x", "fr",
        )
    ]
    assert translation_source_language(Cluster(items=items)) == "es"


def test_translation_source_language_none_with_any_english():
    items = _spanish_items() + _english_items()[:1]
    assert translation_source_language(Cluster(items=items)) is None


def test_translation_source_language_none_for_english():
    assert translation_source_language(Cluster(items=_english_items())) is None


def test_scoring_prompt_demands_english_and_translation():
    prompt = build_scoring_prompt(Cluster(items=_spanish_items()), None, [])
    assert "in English" in prompt
    assert "translate" in prompt.lower()


# --- (i) No model summary available: held, never extractive ------------------

def test_spanish_cluster_never_emits_extractive_summary(tmp_path):
    report, feed, queue = _run(tmp_path, _spanish_items(), _FailingProvider())
    # The cluster formed and was taken as a candidate...
    assert report["candidates"] == 1
    # ...the model path was attempted and failed, and the event was
    # held rather than extractive-published.
    assert report["held_no_english"] == 1
    assert report["scored_extractive"] == 0
    assert report["events_published"] == 0
    assert feed["events"] == []
    # No Spanish text anywhere in the published feed.
    raw = json.dumps(feed, ensure_ascii=False)
    assert "declara rotas" not in raw
    assert "negociaciones" not in raw
    # Held is not lost: the event waits in the pending queue for a
    # later run with model capacity.
    assert len(queue) == 1


# --- (ii) Model summary available: published, marked translated --------------

def test_translated_event_carries_the_marker(tmp_path):
    report, feed, _queue = _run(tmp_path, _spanish_items(), _EnglishStubProvider())
    assert report["candidates"] == 1
    assert report["held_no_english"] == 0
    assert report["events_published"] == 1
    (event,) = feed["events"]
    assert event["languages"] == ["es"]
    assert event["translated_from"] == "es"
    assert event["summary_kind"] == "llm"
    # The summaries are the model's English rendering, not the
    # sources' Spanish words.
    assert event["consensus_summary"].startswith("Gadi Eisenkot broke off")
    assert "negociaciones" not in event["consensus_summary"]
    assert "negociaciones" not in event["summary_long"]


# --- (iii) English events are untouched ---------------------------------------

def test_english_event_has_no_marker(tmp_path):
    report, feed, _queue = _run(tmp_path, _english_items(), _EnglishStubProvider())
    assert report["events_published"] == 1
    (event,) = feed["events"]
    assert event["translated_from"] is None


def test_english_extractive_fallback_still_publishes(tmp_path):
    report, feed, _queue = _run(tmp_path, _english_items(), _FailingProvider())
    assert report["held_no_english"] == 0
    assert report["scored_extractive"] == 1
    assert report["events_published"] == 1
    (event,) = feed["events"]
    assert event["summary_kind"] == "extractive"
    assert event["translated_from"] is None
    assert "interest rates" in event["consensus_summary"].lower()
