"""Same-story duplicate cards merge into one card with a steadier score."""
from pipeline.dedupe import merge_same_story, same_story_score


def ev(i, headline, summary, scale, perm, kind="llm", when="2026-12-01T10:00:00+00:00", sources=("A",)):
    return {"id": i, "headline": headline, "consensus_summary": summary,
            "scale": scale, "permanence": perm, "composite": round((scale + perm) / 2, 1),
            "summary_kind": kind, "event_date": when, "sources": list(sources),
            "source_count": len(sources), "outlet_count": len(sources), "item_count": 1,
            "links": [{"url": f"https://x/{i}", "source": "A", "title": headline}],
            "score_flags": []}


SC1 = ("The US Supreme Court heard oral arguments on Monday on state bans of "
       "AR-15 semiautomatic rifles, with justices pressing both sides.")
SC2 = ("Supreme Court justices heard arguments on whether state bans on "
       "semiautomatic AR-15 rifles are constitutional.")


def test_duplicates_merge_and_scores_take_the_median():
    a = ev("a", "Supreme Court hears arguments on AR-15 bans", SC1, 4.5, 3.0)
    b = ev("b", "US Supreme Court hears AR-15 ban challenge", SC2, 7.5, 7.5, sources=("B", "C"))
    c = ev("c", "Supreme Court weighs state AR-15 bans", SC1, 5.0, 8.0)
    (m,) = merge_same_story([a, b, c])
    assert m["scale"] == 5.0 and m["permanence"] == 7.5 and m["composite"] == 6.2
    assert m["id"] == "b"  # most sources
    assert sorted(m["merged_event_ids"]) == ["a", "c"]
    assert m["sources"] == ["A", "B", "C"]
    assert "median_of_3_judgments" in m["score_flags"]


def test_distinct_stories_are_not_merged():
    a = ev("a", "Supreme Court hears arguments on AR-15 bans", SC1, 5, 5)
    b = ev("b", "Eurozone inflation eases to 3.7% in November",
           "Eurozone inflation slowed to 3.7% in November as energy prices eased.", 5, 5)
    assert len(merge_same_story([a, b])) == 2


def test_outside_the_window_is_not_merged():
    a = ev("a", "Supreme Court hears arguments on AR-15 bans", SC1, 5, 5)
    b = ev("b", "Supreme Court hears arguments on AR-15 bans", SC1, 5, 5, when="2026-12-05T10:00:00+00:00")
    assert len(merge_same_story([a, b])) == 2


def test_extractive_copy_never_sets_the_score_when_a_judged_copy_exists():
    a = ev("a", "Supreme Court hears arguments on AR-15 bans", SC1, 6.5, 6.5)
    b = ev("b", "Supreme Court hears arguments on AR-15 bans", SC1, 5.0, 5.0, kind="extractive")
    (m,) = merge_same_story([a, b])
    assert m["summary_kind"] == "llm" and m["composite"] == 6.5
    assert same_story_score(a, b) > 0.45
