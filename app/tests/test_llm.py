import pytest

from pipeline.cluster import Cluster
from pipeline.llm import (
    ContractError,
    FakeProvider,
    PendingQueue,
    RateLimitError,
    ScoringService,
    validate_result,
)

from conftest import make_item


def _payload():
    items = [
        make_item("Wire", "Central bank raises interest rates to fight inflation",
                  "The central bank raised rates, affecting millions of borrowers.",
                  "https://x.example/1", tier=1),
        make_item("Gazette", "Interest rates go up as central bank acts on inflation",
                  "The central bank increased interest rates to curb inflation.",
                  "https://x.example/2"),
    ]
    return {"cluster": Cluster(items=items), "extracted_text": "Full text here.",
            "open_arcs": [], "feed_domain": "Macroeconomics"}


def _valid():
    return {
        "headline": "h", "consensus_summary": "s",
        "summary_long": "The longer telling of the same event.",
        "sources_differ": None,
        "scale": 6.0, "permanence": 5.0,
        "scale_anchor": "between 5 and 8", "permanence_anchor": "between 2 and 5",
        "domains": ["Geopolitics"], "arc_match": {"arc_id": None, "confidence": 0.0},
        "arc_synthesis": None,
    }


def test_fake_provider_satisfies_contract():
    result = FakeProvider().score_and_synthesize(_payload())
    assert validate_result(result) is result
    assert 0 <= result["scale"] <= 10
    assert result["summary_long"].strip()


def test_contract_requires_summary_long():
    bad = _valid()
    del bad["summary_long"]
    with pytest.raises(ContractError):
        validate_result(bad)
    bad = _valid()
    bad["summary_long"] = "   "
    with pytest.raises(ContractError):
        validate_result(bad)


def test_contract_rejects_out_of_range_score():
    bad = _valid()
    bad["scale"] = 11.0
    with pytest.raises(ContractError):
        validate_result(bad)


def test_contract_rejects_non_half_step():
    bad = _valid()
    bad["permanence"] = 5.3
    with pytest.raises(ContractError):
        validate_result(bad)


def test_contract_rejects_unknown_domain():
    bad = _valid()
    bad["domains"] = ["Sports"]
    with pytest.raises(ContractError):
        validate_result(bad)


def test_contract_rejects_missing_anchor():
    bad = _valid()
    bad["scale_anchor"] = "  "
    with pytest.raises(ContractError):
        validate_result(bad)


# --- Arc synthesis: the judgment that rides on the arc match -----------------

def _synthesis(**overrides):
    base = {
        "still_unknown": ["Whether the fund is final."],
        "what_would_resolve": "Ratification by the signatory parliaments.",
        "resolved": False,
        "resolution_note": None,
    }
    base.update(overrides)
    return base


def _matched(synthesis):
    good = _valid()
    good["arc_match"] = {"arc_id": "arc-1", "confidence": 0.8}
    good["arc_synthesis"] = synthesis
    return good


def test_contract_accepts_arc_synthesis_on_a_match():
    assert validate_result(_matched(_synthesis())) is not None


def test_contract_accepts_a_resolution_judgment():
    good = _matched(
        _synthesis(
            resolved=True,
            resolution_note="Early coverage overstated the fund size.",
        )
    )
    assert validate_result(good)["arc_synthesis"]["resolved"] is True


def test_contract_rejects_synthesis_without_a_match():
    bad = _valid()
    bad["arc_synthesis"] = _synthesis()
    with pytest.raises(ContractError):
        validate_result(bad)


def test_contract_rejects_a_match_without_synthesis():
    with pytest.raises(ContractError):
        validate_result(_matched(None))


def test_contract_rejects_a_missing_synthesis_key():
    bad = _valid()
    del bad["arc_synthesis"]
    with pytest.raises(ContractError):
        validate_result(bad)


def test_contract_rejects_resolution_without_a_note():
    with pytest.raises(ContractError):
        validate_result(_matched(_synthesis(resolved=True)))


def test_contract_rejects_a_note_without_resolution():
    with pytest.raises(ContractError):
        validate_result(
            _matched(_synthesis(resolution_note="A note with no resolution."))
        )


def test_contract_rejects_too_many_unknowns():
    with pytest.raises(ContractError):
        validate_result(
            _matched(_synthesis(still_unknown=[f"q{i}" for i in range(7)]))
        )


def test_contract_rejects_blank_unknowns():
    with pytest.raises(ContractError):
        validate_result(_matched(_synthesis(still_unknown=["  "])))


def test_fake_provider_emits_the_synthesis_field():
    result = FakeProvider().score_and_synthesize(_payload())
    assert result["arc_synthesis"] is None  # the payload names no open arcs


def test_fake_provider_suggests_a_matching_arc_with_synthesis():
    payload = _payload()
    payload["open_arcs"] = [
        {"id": "arc-rates", "title": "Central bank interest rates inflation"}
    ]
    result = FakeProvider().score_and_synthesize(payload)
    assert result["arc_match"]["arc_id"] == "arc-rates"
    synthesis = result["arc_synthesis"]
    assert synthesis["resolved"] is False
    assert synthesis["still_unknown"]
    assert synthesis["what_would_resolve"]


def test_contract_accepts_typed_differences():
    good = _valid()
    good["sources_differ"] = [
        {"type": "fact", "text": "One outlet reports 41 signatories; another reports 43."},
        {"type": "framing", "text": "Most outlets lead on the deadline; energy press leads on enforcement."},
    ]
    assert validate_result(good) is good


def test_contract_rejects_untyped_string_differences():
    # The pre-typing contract shape: a bare string note. It must fail
    # cleanly with a ContractError, not crash and not slip through.
    bad = _valid()
    bad["sources_differ"] = "Outlets disagree about the details."
    with pytest.raises(ContractError):
        validate_result(bad)


def test_contract_rejects_unknown_differ_type():
    bad = _valid()
    bad["sources_differ"] = [{"type": "tone", "text": "One outlet is angrier."}]
    with pytest.raises(ContractError):
        validate_result(bad)


def test_contract_rejects_empty_differ_text():
    bad = _valid()
    bad["sources_differ"] = [{"type": "fact", "text": "  "}]
    with pytest.raises(ContractError):
        validate_result(bad)


def test_contract_rejects_empty_differ_list():
    bad = _valid()
    bad["sources_differ"] = []
    with pytest.raises(ContractError):
        validate_result(bad)


def test_fake_provider_emits_typed_differences():
    # The shared payload: two independent reports whose headlines lead
    # with different words, so the fake provider reports a framing entry.
    result = FakeProvider().score_and_synthesize(_payload())
    differ = result["sources_differ"]
    assert isinstance(differ, list) and differ
    assert all(e["type"] in ("fact", "framing", "interpretation", "forecast")
               for e in differ)
    assert any(e["type"] == "framing" for e in differ)


def test_fake_provider_reports_conflicting_figures_as_fact():
    items = [
        make_item("Wire", "Nations sign treaty to phase out coal power by 2040",
                  "41 countries signed a treaty in Geneva to phase out coal.",
                  "https://x.example/t1", tier=1),
        make_item("Gazette", "Coal phase-out treaty agreed in Geneva",
                  "43 countries agreed a treaty in Geneva to end coal power.",
                  "https://x.example/t2"),
    ]
    payload = {"cluster": Cluster(items=items), "extracted_text": "Full text.",
               "open_arcs": [], "feed_domain": "Climate & Energy"}
    result = FakeProvider().score_and_synthesize(payload)
    types = [e["type"] for e in result["sources_differ"]]
    assert "fact" in types
    assert "framing" in types


class _AlwaysRateLimited:
    name = "limited"

    def score_and_synthesize(self, payload):
        raise RateLimitError("429")


def test_fallback_chain_after_rate_limit(tmp_path):
    service = ScoringService(
        [_AlwaysRateLimited(), FakeProvider()],
        budget=10, queue=PendingQueue(tmp_path),
        sleeper=lambda _s: None, min_interval=0, max_retries=2,
    )
    scored = service.score(_payload())
    assert scored is not None
    result, provider = scored
    assert provider == "fake"
    assert service.calls_used == 3  # 2 rate-limited attempts + 1 success


def test_budget_exhaustion_queues_pending(tmp_path):
    queue = PendingQueue(tmp_path)
    service = ScoringService(
        [FakeProvider()], budget=1, queue=queue,
        sleeper=lambda _s: None, min_interval=0,
    )
    assert service.score(_payload()) is not None
    assert service.score(_payload()) is None
    assert len(queue) == 1
