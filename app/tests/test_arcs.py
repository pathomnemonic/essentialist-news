from datetime import timedelta

from pipeline.arcs import (
    Arc,
    EventText,
    apply_synthesis,
    compute_arc_status,
    decide,
    match_event,
)

from conftest import utc


def test_decide_thresholds():
    # Code alone links at/above the link threshold.
    assert decide(0.65, "a1", None, 0.0) == "link"
    assert decide(0.90, "a1", "other", 0.1) == "link"
    # Candidate zone: needs the LLM naming the same arc with confidence.
    assert decide(0.55, "a1", "a1", 0.7) == "link"
    assert decide(0.55, "a1", "a1", 0.3) == "candidate"
    assert decide(0.55, "a1", "other", 0.9) == "candidate"
    assert decide(0.55, "a1", None, 0.0) == "candidate"
    # Below candidate: an LLM suggestion alone never links.
    assert decide(0.30, "a1", "a1", 0.99) == "none"


def _geneva_arc():
    return Arc.from_text(
        "arc-geneva",
        "Geneva coal phase-out treaty",
        "Countries negotiate a treaty in Geneva to phase out coal power. "
        "The Geneva talks involve energy ministers from forty countries "
        "debating the coal treaty text.",
        utc(2026, 11, 10),
    )


def test_match_event_links_strong_overlap():
    event = EventText(
        "Geneva coal treaty signed by forty countries",
        "Countries signed the Geneva treaty to phase out coal power by 2040, "
        "a structural shift in energy policy.",
    )
    result = match_event(event, utc(2026, 11, 30), [_geneva_arc()])
    assert result["decision"] == "link"
    assert result["arc_id"] == "arc-geneva"
    assert result["code_score"] >= 0.65


def test_match_event_no_link_for_unrelated():
    event = EventText(
        "Local bakery wins regional award",
        "A family-run bakery won a regional baking award for its sourdough.",
    )
    result = match_event(event, utc(2026, 11, 30), [_geneva_arc()],
                         llm_arc_id="arc-geneva", llm_confidence=0.99)
    assert result["decision"] == "none"
    assert result["arc_id"] is None


# --- Lifecycle status: pure timing rules -------------------------------------

NOW = utc(2026, 11, 30, 12)


def test_status_developing_within_48_hours():
    assert compute_arc_status(NOW, NOW - timedelta(hours=1)) == "developing"
    assert compute_arc_status(NOW, NOW - timedelta(hours=47)) == "developing"
    assert compute_arc_status(NOW, NOW - timedelta(hours=48)) == "developing"


def test_status_quiet_window_before_a_week_is_not_stalled():
    # Between 48 hours and a full week the story is warm, not stalled:
    # stalled requires the full quiet week.
    assert compute_arc_status(NOW, NOW - timedelta(days=3)) == "developing"
    assert compute_arc_status(NOW, NOW - timedelta(days=6, hours=23)) == "developing"


def test_status_stalled_after_a_full_quiet_week():
    assert compute_arc_status(NOW, NOW - timedelta(days=7)) == "stalled"
    assert compute_arc_status(NOW, NOW - timedelta(days=20)) == "stalled"


def test_status_faded_after_three_quiet_weeks():
    assert compute_arc_status(NOW, NOW - timedelta(days=21)) == "faded"
    assert compute_arc_status(NOW, NOW - timedelta(days=60)) == "faded"


def test_status_resolved_beats_every_timing_rule():
    old = NOW - timedelta(days=90)
    assert compute_arc_status(NOW, old, resolved_at=old) == "resolved"


def test_status_no_events_yet_is_developing():
    assert compute_arc_status(NOW, None) == "developing"


def test_match_event_skips_closed_arcs_but_not_stalled():
    event = EventText(
        "Geneva coal treaty signed by forty countries",
        "Countries signed the Geneva treaty to phase out coal power by 2040, "
        "a structural shift in energy policy.",
    )
    arc = _geneva_arc()
    arc.status = "faded"
    assert match_event(event, utc(2026, 11, 30), [arc])["decision"] == "none"
    arc.status = "resolved"
    assert match_event(event, utc(2026, 11, 30), [arc])["decision"] == "none"
    arc.status = "stalled"
    assert match_event(event, utc(2026, 11, 30), [arc])["decision"] == "link"


def test_apply_synthesis_records_judgment_then_resolution():
    arc = _geneva_arc()
    at = utc(2026, 11, 30)
    apply_synthesis(
        arc,
        {
            "still_unknown": ["Whether the fund size is final."],
            "what_would_resolve": "Ratification by the signatory parliaments.",
            "resolved": False,
            "resolution_note": None,
        },
        at,
    )
    assert arc.still_unknown == ["Whether the fund size is final."]
    assert arc.what_would_resolve.startswith("Ratification")
    assert arc.resolved_at is None

    apply_synthesis(
        arc,
        {
            "still_unknown": [],
            "what_would_resolve": "Ratification by the signatory parliaments.",
            "resolved": True,
            "resolution_note": "Early coverage treated the draft fund size as final.",
        },
        at,
        resolution_summary="The treaty was ratified by all signatories.",
    )
    assert arc.status == "resolved"
    assert arc.resolved_at == at
    assert arc.resolution_note.startswith("Early coverage")
    assert arc.resolution_summary.startswith("The treaty was ratified")
