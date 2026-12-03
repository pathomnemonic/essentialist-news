from pipeline.cluster import Cluster
from pipeline.score import (
    RUBRIC_TEXT,
    apply_guards,
    build_scoring_prompt,
    composite,
    deterministic_pre_score,
    distribution_note,
    enactment_stage,
    extractive_result,
    record_score,
    rescore_on_development,
    snap_half,
)

from conftest import make_item


# Distinct wordings of one treaty signing, one per outlet: a cluster
# built from these holds that many independent reports. (Identical
# texts would be one report carried by many mastheads, which is a
# different shape — see the wire cluster tests below.)
_TREATY_SUMMARIES = [
    "Countries signed a treaty.",
    "Delegates from dozens of states put their names to the accord after a final night of talks.",
    "The agreement was confirmed at a ceremony in the Swiss city, ending years of negotiation.",
    "Foreign ministers gathered to sign the pact, which enters into force once parliaments approve it.",
    "After months of deadlock, envoys reached a deal and signed it in Geneva on Friday.",
    "The signing ceremony drew representatives from across Europe, Asia and the Americas.",
    "Officials said the document commits signatories to shared rules on trade and security.",
    "Applause broke out in the hall as the last delegation added its signature to the text.",
    "The pact, negotiated over six years, was finally concluded and signed by all parties.",
    "Diplomats described the agreement as a landmark for cooperation between the signatory states.",
    "With the ceremony complete, the accord now goes to national legislatures for ratification.",
    "The deal was sealed in Geneva, where talks had been held since the spring session.",
]


def _cluster(n_sources):
    items = [
        make_item(f"Outlet {i}", "Treaty signed in Geneva", _TREATY_SUMMARIES[i],
                  f"https://x.example/{i}", tier=1 if i == 0 else 2)
        for i in range(n_sources)
    ]
    return Cluster(items=items)


def _result(scale, permanence):
    return {
        "headline": "h", "consensus_summary": "s", "sources_differ": None,
        "scale": scale, "permanence": permanence,
        "scale_anchor": "a", "permanence_anchor": "a",
        "domains": ["Geopolitics"], "arc_match": {"arc_id": None, "confidence": 0.0},
    }


def test_composite_is_equal_weight_mean():
    assert composite(8.0, 6.0) == 7.0
    assert composite(9.0, 9.0) == 9.0
    assert snap_half(5.3) == 5.5


def test_single_source_ceiling():
    out, flags = apply_guards(_result(9.0, 9.0), source_count=1, pre_score=7.5)
    assert out["composite"] <= 6.0
    assert "single_source_ceiling" in flags


def test_multi_source_not_capped_by_ceiling():
    out, flags = apply_guards(_result(9.0, 9.0), source_count=4, pre_score=7.5)
    assert out["composite"] == 9.0
    assert flags == []


def test_prescore_clamp():
    # Pre-score 3.0 means the cheap signals see little here; an LLM claim of
    # 9/9 must be pulled back to at most 6.0 composite and flagged.
    out, flags = apply_guards(_result(9.0, 9.0), source_count=3, pre_score=3.0)
    assert out["composite"] <= 6.0
    assert "clamped_to_prescore" in flags


def test_prescore_rewards_corroboration():
    assert deterministic_pre_score(_cluster(4)) > deterministic_pre_score(_cluster(1))


# --- Score history -------------------------------------------------------------

def test_record_score_appends_and_caps_at_the_limit():
    history = []
    for day in range(1, 16):
        history = record_score(
            history, f"2026-11-{day:02d}T00:00:00+00:00", 5.0, 5.0, 5.0
        )
    assert len(history) == 12
    # The three oldest entries are gone; the newest is last.
    assert history[0]["at"] == "2026-11-04T00:00:00+00:00"
    assert history[-1]["at"] == "2026-11-15T00:00:00+00:00"


def test_record_score_computes_the_composite_when_not_given():
    history = record_score([], "2026-11-30T00:00:00+00:00", 8.0, 6.0)
    assert history == [
        {
            "at": "2026-11-30T00:00:00+00:00",
            "scale": 8.0,
            "permanence": 6.0,
            "composite": 7.0,
        }
    ]


def test_rescore_on_development_moves_up_a_third_down_a_half():
    # Iteration 11: the move is asymmetric. A headline event judged
    # (6, 4) re-judged against a development scored (8, 7) moves a
    # third of the way up on each axis: (6.5, 5.0).
    assert rescore_on_development(6.0, 4.0, 8.0, 7.0) == (6.5, 5.0, 5.8)


def test_rescore_on_development_can_move_down():
    assert rescore_on_development(8.0, 8.0, 4.0, 4.0) == (6.0, 6.0, 6.0)


def test_rescore_on_development_no_move_when_equal():
    assert rescore_on_development(5.0, 5.0, 5.0, 5.0) == (5.0, 5.0, 5.0)


# --- High band gate (iteration 11) --------------------------------------------

def test_high_band_gate_blocks_thin_corroboration():
    # A 9.0 claim on three independent reports, however strong the
    # pre score, is reduced to the 8.5 threshold and flagged.
    out, flags = apply_guards(_result(9.0, 9.0), source_count=3, pre_score=6.5)
    assert out["composite"] == 8.5
    assert "high_band_gate" in flags


def test_high_band_gate_blocks_a_weak_pre_score():
    # Plenty of outlets, but the cheap signals never saw much here
    # (pre score 5.9, under the 6.0 the high band demands): the clamp
    # alone would allow 8.8, so the gate is what closes it to 8.5.
    out, flags = apply_guards(_result(9.0, 9.0), source_count=6, pre_score=5.9)
    assert out["composite"] == 8.5
    assert "high_band_gate" in flags


def test_high_band_gate_opens_for_exceptional_corroboration():
    out, flags = apply_guards(_result(9.0, 9.0), source_count=5, pre_score=6.5)
    assert out["composite"] == 9.0
    assert flags == []


def test_pre_score_no_longer_pays_for_corroboration_alone():
    # Five independent reports of a story with no rubric keyword
    # signals and no tier 1 source: corroboration by itself reaches
    # only 5.0, and no cluster pre score exceeds the 7.0 cap. The
    # five items are five reports, each in its own words — five
    # outlets carrying one text would be one report, and the ladder
    # would pay the one report rung instead (pinned below).
    plain = [
        make_item("Outlet 0", "Council approves the annual budget",
                  "The council voted on the budget on Tuesday.",
                  "https://x.example/p0", tier=2),
        make_item("Outlet 1", "Budget passed by town council in late vote",
                  "Councillors backed the spending plan after a long evening session at the town hall.",
                  "https://x.example/p1", tier=2),
        make_item("Outlet 2", "Town budget clears its final hurdle",
                  "The spending package for next year was waved through with only two members voting against it.",
                  "https://x.example/p2", tier=2),
        make_item("Outlet 3", "Councillors sign off on next year's spending",
                  "A majority on the council endorsed the figures following three hours of debate about road repairs.",
                  "https://x.example/p3", tier=2),
        make_item("Outlet 4", "Annual spending plan gets the green light",
                  "The chamber agreed the budget shortly before midnight, closing weeks of committee scrutiny.",
                  "https://x.example/p4", tier=2),
    ]
    cluster = Cluster(items=plain)
    assert cluster.news_lineage_count == 5
    assert deterministic_pre_score(cluster) == 5.0
    assert deterministic_pre_score(_cluster(12)) <= 7.0


# --- Distribution note ---------------------------------------------------------

def test_distribution_note_flags_a_hot_run():
    note = distribution_note([6.0] * 10 + [9.0] * 2)
    assert note is not None
    assert "12 of 12" in note


def test_distribution_note_quiet_on_a_normal_run():
    assert distribution_note([4.0, 5.0, 6.0, 7.0]) is None
    assert distribution_note([]) is None


# --- summary_long (iteration 11, owner ruling 6:19 PM) -------------------------

def test_scoring_prompt_asks_for_summary_long():
    prompt = build_scoring_prompt(_cluster(2), "Some extracted text.", [])
    assert '"summary_long"' in prompt


def test_extractive_result_carries_summary_long():
    cluster = _cluster(2)
    out = extractive_result(
        cluster,
        "Countries signed a treaty in Geneva on Tuesday. "
        "The text commits signatories to a phase out by 2040. "
        "A follow up protocol will handle enforcement.",
    )
    assert out["summary_long"].strip()
    assert len(out["summary_long"]) >= len(out["consensus_summary"])


# --- Intent is not change: the enactment ladder (2026-12-02) ------------------
#
# Owner report, Dec 2, 2026: a card scored 6.0/6.0 for a minister
# saying defence procurement "must" be overhauled. Nothing had been
# enacted, funded, or implemented; the score came from the extractive
# fallback (pre score 5.8, snapped to 6.0 on both axes) and no guard
# encoded the rubric's intent skepticism. The ladder now binds twice:
# rubric rule 5 states it for the model, and apply_guards enforces
# the Permanence ceilings deterministically on every result,
# fallback included.

def _text_result(scale, permanence, headline, summary):
    result = _result(scale, permanence)
    result["headline"] = headline
    result["consensus_summary"] = summary
    return result


def test_rubric_states_the_enactment_ladder():
    assert "Intent is not change" in RUBRIC_TEXT
    assert "enactment ladder" in RUBRIC_TEXT
    # The words-alone step names its Permanence ceiling, and the
    # rubric reaches the model verbatim in the scoring prompt.
    assert "Permanence stays at or below 3" in RUBRIC_TEXT
    assert "Intent is not change" in build_scoring_prompt(_cluster(2), "", [])


def test_enactment_stage_reads_the_ladder():
    assert enactment_stage(
        "The UK must overhaul defence procurement, the minister said."
    ) == "words"
    assert enactment_stage(
        "The cabinet approved the reform programme on Tuesday."
    ) == "decided"
    assert enactment_stage(
        "The Treasury allocated the money over five years."
    ) == "funded"
    assert enactment_stage(
        "The new procurement law takes effect on Monday."
    ) == "in_force"
    # No markers at all: an event that simply happened is uncapped.
    assert enactment_stage("Library extends its evening opening hours.") is None
    # A signed treaty changes things by itself: in force, not decided.
    assert enactment_stage("Long war ends with a signed peace treaty.") == "in_force"
    # A ruling that someone "must" act is the ruling, not the words.
    assert enactment_stage("Court rules minister must publish the contracts.") == "in_force"


def test_intent_cap_holds_words_alone_to_the_words_step():
    out, flags = apply_guards(
        _text_result(
            7.0, 7.0,
            "Minister: UK must overhaul defence procurement",
            "The UK must overhaul its peacetime model of defence "
            "procurement, the minister said.",
        ),
        source_count=3, pre_score=7.5,
    )
    assert out["permanence"] == 3.0
    assert out["composite"] == 5.0
    assert "intent_cap" in flags


def test_intent_cap_decision_made_sits_one_step_up():
    out, flags = apply_guards(
        _text_result(
            7.0, 7.0,
            "Cabinet approves defence procurement overhaul",
            "The cabinet approved the reform programme on Tuesday; "
            "details of implementation are to follow.",
        ),
        source_count=3, pre_score=7.5,
    )
    assert out["permanence"] == 5.0
    assert "intent_cap" in flags


def test_intent_cap_funded_program_sits_above_a_decision():
    out, flags = apply_guards(
        _text_result(
            8.0, 8.0,
            "Treasury allocates funds to defence procurement reform",
            "The Treasury allocated the money over five years, with "
            "contracts to be awarded next year.",
        ),
        source_count=3, pre_score=7.5,
    )
    assert out["permanence"] == 6.5
    assert "intent_cap" in flags


def test_intent_cap_leaves_a_change_in_force_uncapped():
    out, flags = apply_guards(
        _text_result(
            7.5, 7.5,
            "New defence procurement law takes effect",
            "The law came into force on Monday, replacing the old "
            "purchasing rules.",
        ),
        source_count=3, pre_score=7.5,
    )
    assert out["permanence"] == 7.5
    assert flags == []


_WIRE_COLLAPSED = [
    "Andover Advertiser", "Bridport News", "Dunmow Broadcast",
    "Gazette News", "News and Star", "Stourbridge News",
    "Times and Star", "WH Times",
]


def _wire_cluster():
    """The reported card's shape: ten mastheads, one wire story.

    Two copies of the story survived near duplicate collapse, each
    in its own wording (the real event's lineage count was 2); the
    other eight mastheads are collapsed sister titles. Both kept
    items are tier 3 and their text carries no rubric keyword
    signals, so the pre score is the corroboration rung alone.
    """
    title = "UK must overhaul defence procurement, Streeting says"
    items = [
        make_item("Burnham and Highbridge Weekly News", title,
                  "The UK must overhaul its complacent peacetime model "
                  "of defence procurement to be ready to fight by "
                  "2030, Wes Streeting said.",
                  "https://x.example/burnham", tier=3),
        make_item("Herald Series", title,
                  "Britain needs to change how it buys military "
                  "equipment so the armed forces can fight, the "
                  "defence secretary told MPs during a Commons "
                  "debate on Monday afternoon.",
                  "https://x.example/herald", tier=3),
    ]
    return Cluster(items=items, collapsed_sources=list(_WIRE_COLLAPSED))


def test_extractive_fallback_wire_story_scores_at_its_lineage():
    # The reported card, rebuilt faithfully (news source count 10,
    # lineage count 2). Under the masthead ladder this shape pre
    # scored 5.8 and the fallback published 6.0 on both axes; only
    # the intent cap stood in the way. The ladder now pays the two
    # report rung, so the fallback's own arithmetic lands at 3.0
    # and no guard has to rescue the card.
    cluster = _wire_cluster()
    assert cluster.news_source_count == 10
    assert cluster.news_lineage_count == 2
    pre = deterministic_pre_score(cluster)
    assert pre == 3.0
    result = extractive_result(
        cluster,
        "The UK must overhaul its \u201ccomplacent peacetime model\u201d "
        "of defence procurement to be ready for war by 2030, Wes "
        "Streeting said. The Defence Secretary announced reforms to "
        "the way military equipment is purchased.",
    )
    assert result["composite"] == 3.0  # the fallback's raw arithmetic
    out, _flags = apply_guards(result, cluster.news_lineage_count, pre)
    assert out["permanence"] <= 3.0
    assert out["composite"] < 5.5


def test_intent_cap_still_binds_the_fallback_when_reports_are_real():
    # Five independent reports of the same announcement: the
    # corroboration is genuine, so the ladder pays 5.0 and the
    # fallback would publish 5.0 on both axes. The intent cap is
    # still what holds a words only event down: Permanence lands
    # at the words step, flagged, composite below the floor.
    title = "UK must overhaul defence procurement, Streeting says"
    items = [
        make_item("Burnham and Highbridge Weekly News", title,
                  "The UK must overhaul its complacent peacetime model "
                  "of defence procurement to be ready to fight by "
                  "2030, Wes Streeting said.",
                  "https://x.example/burnham", tier=3),
        make_item("Herald Series", "Streeting: defence buying must change",
                  "Britain needs to change how it buys military "
                  "equipment so the armed forces can fight, the "
                  "defence secretary told MPs during a Commons "
                  "debate on Monday afternoon.",
                  "https://x.example/herald", tier=3),
        make_item("Gazette News", "Minister calls time on peacetime procurement model",
                  "The way Britain purchases kit for its services is "
                  "too slow and complacent, according to the minister, "
                  "who promised a different approach in a speech on "
                  "Tuesday.",
                  "https://x.example/gazette", tier=3),
        make_item("News and Star", "Defence procurement not fit for purpose, minister says",
                  "Speaking at a conference in London, the secretary "
                  "of state said the current system leaves the country "
                  "unprepared and demanded a complete rethink of "
                  "buying.",
                  "https://x.example/newsandstar", tier=3),
        make_item("WH Times", "Call for overhaul of military purchasing",
                  "A senior minister has said the machinery for "
                  "equipping the armed forces belongs to another era "
                  "and must be rebuilt around smaller suppliers and "
                  "faster contracts.",
                  "https://x.example/whtimes", tier=3),
    ]
    cluster = Cluster(items=items)
    assert cluster.news_lineage_count == 5
    pre = deterministic_pre_score(cluster)
    assert pre == 5.0
    result = extractive_result(cluster, None)
    assert result["composite"] == 5.0  # the fallback's raw arithmetic
    out, flags = apply_guards(result, cluster.news_lineage_count, pre)
    assert out["permanence"] == 3.0
    assert out["composite"] < 5.5
    assert "intent_cap" in flags


# --- Corroboration counts lineages, not mastheads ----------------------------

_INDEPENDENT_TEXTS = [
    ("Central bank raises interest rates by half a point",
     "The central bank lifted its benchmark rate on Tuesday, citing stubborn inflation across the economy."),
    ("Rate rise decided by central bank after inflation report",
     "Policymakers voted to increase borrowing costs following another month of rising prices for households."),
    ("Interest rates climb as bank acts on prices",
     "The benchmark rate went up by fifty basis points in a move officials said was needed to cool demand."),
    ("Bank of the republic tightens policy again",
     "A further rise in the policy rate was announced this morning after the monthly price index surprised forecasters."),
    ("Borrowing costs rise in latest bank decision",
     "Mortgage holders face higher repayments after the rate setting committee backed a half point increase."),
    ("Central bank hikes rates to fight inflation",
     "The hike, the third this year, follows warnings that price growth remains well above the two percent target."),
    ("Rates up half a point in unanimous bank vote",
     "Every member of the committee supported the increase, minutes show, amid concern over wage growth."),
    ("Bank raises rates despite growth worries",
     "Officials acknowledged the slowdown but said controlling prices had to come first in Tuesdays decision."),
    ("Policy rate lifted as price pressures persist",
     "The move takes the benchmark to its highest level in fifteen years, the bank said in its statement."),
    ("Interest rate rise confirmed by central bank",
     "Markets had largely expected the decision after speeches by two deputy governors last week hinted at it."),
]


def _independent_reports(n):
    items = [
        make_item(f"Outlet {i}", t, s, f"https://x.example/ind/{i}", tier=2)
        for i, (t, s) in enumerate(_INDEPENDENT_TEXTS[:n])
    ]
    return Cluster(items=items)


def test_prescore_pays_lineages_not_mastheads():
    # The reported card's shape: ten mastheads carrying one wire
    # story, two independent reports. The masthead ladder paid the
    # ten source rung (5.75, published as 5.8) for this shape; the
    # lineage ladder pays the two report rung, 3.0.
    cluster = _wire_cluster()
    assert cluster.news_source_count == 10
    assert cluster.news_lineage_count == 2
    assert deterministic_pre_score(cluster) == 3.0


def test_prescore_true_ten_lineages_keep_the_old_level():
    # A genuinely independent ten report event scores exactly what
    # ten mastheads used to score: the rungs are unchanged, only
    # what counts toward them changed.
    cluster = _independent_reports(10)
    assert cluster.news_lineage_count == 10
    assert deterministic_pre_score(cluster) == 5.8


def test_prescore_sister_titles_rise_only_with_reports():
    # Ten mastheads throughout; only the number of independent
    # reports varies. The pre score rises with reports and is flat
    # in mastheads: the same two reports score the same with eight
    # collapsed sister titles behind them as without any.
    scores = []
    for reports in (1, 2, 3, 5, 10):
        base = _independent_reports(reports)
        sisters = Cluster(
            items=list(base.items),
            collapsed_sources=[f"Sister {i}" for i in range(10 - reports)],
        )
        assert sisters.news_source_count == 10
        assert sisters.news_lineage_count == reports
        scores.append(deterministic_pre_score(sisters))
    assert scores == [1.5, 3.0, 4.0, 5.0, 5.8]
    two = _independent_reports(2)
    carried = Cluster(items=list(two.items),
                      collapsed_sources=list(_WIRE_COLLAPSED))
    assert deterministic_pre_score(carried) == deterministic_pre_score(two)
