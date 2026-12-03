"""Distribution properties of the guarded scorer (iteration 11).

The owner's complaint: scores run so high that significant news seems to
happen every day. The rubric promises the opposite (ARCHITECTURE §3 rule
2: of 100 candidates, roughly 60 below 5.0 composite, about 1 at 8.5+).
These tests feed the deterministic scorer a synthetic batch shaped like
the gated candidate set the LLM actually sees (the funnel has already
required at least 2 independent sources or a high pre score), with LLM
claims pitched at the inflated levels models drift to, and assert that
after apply_guards the spread matches the promise in shape:

- the median sits below the 5.5 default bar;
- no routine event, however dramatically the LLM grades it, ends above
  6.0;
- the high band (above 8.5) holds only the exceptionally corroborated
  major events.

The classes: 24 routine local stories, 4 moderately important ones, 2
genuinely major ones. The LLM claims are deliberately hot for the
routine class (up to 7.0 composite for a library story): the guards,
not the model's mood, are what these tests pin.
"""

import statistics

from pipeline.cluster import Cluster
from pipeline.score import apply_guards, deterministic_pre_score

from conftest import make_item


def _result(scale, permanence):
    return {
        "headline": "h", "consensus_summary": "s",
        "summary_long": "The longer telling.",
        "sources_differ": None,
        "scale": scale, "permanence": permanence,
        "scale_anchor": "a", "permanence_anchor": "a",
        "domains": ["Geopolitics"],
        "arc_match": {"arc_id": None, "confidence": 0.0},
    }


# Each additional outlet reports the event in its own words: an
# angle sentence appended to the shared summary. Without it the
# items are one report carried by n mastheads, and since the
# pre-score ladder counts independent reports (2026-12-02), an
# "n-source" fixture would silently be a one-lineage fixture.
_ANGLES = [
    "Reaction came quickly from nearby residents, several of whom said they had waited years for any movement on the question at all.",
    "Officials stressed that the timetable remains provisional and that further details would be published once the paperwork is complete.",
    "Opposition figures questioned the costings and promised to scrutinise the small print when the full document appears next month.",
    "The announcement follows months of quiet negotiation behind closed doors, according to people familiar with the discussions.",
    "What happens next depends on a further vote scheduled for the spring, when members return from the recess break.",
]


def _cluster(title, summary, n_sources, first_tier=2):
    items = [
        make_item(
            f"Outlet {i}", title,
            summary if i == 0 else f"{summary} {_ANGLES[i - 1]}",
            f"https://x.example/{title[:12]}/{i}",
            tier=first_tier if i == 0 else 2,
        )
        for i in range(n_sources)
    ]
    return Cluster(items=items)


def _score(cluster, scale, permanence):
    pre = deterministic_pre_score(cluster)
    out, _flags = apply_guards(
        _result(scale, permanence),
        source_count=cluster.source_count,
        pre_score=pre,
    )
    return out["composite"]


ROUTINE_TOPICS = [
    ("Library extends its evening opening hours",
     "The central library will stay open two hours later on weekdays."),
    ("Council approves funding to resurface Elm Street",
     "Crews will resurface three blocks of Elm Street over the summer."),
    ("School board votes to repaint the gymnasium",
     "The board set aside a small sum to repaint the school gymnasium."),
    ("Farmers market adds a second weekly session",
     "Vendors will set up on Wednesday afternoons as well as Saturdays."),
    ("Bus route 12 gains two evening departures",
     "The transit agency added two evening runs to the number 12 route."),
    ("Park department plants forty trees along the river path",
     "Volunteers helped plant forty young trees along the river path."),
    ("Museum opens a small exhibit of local photographs",
     "The exhibit gathers photographs of the town taken over fifty years."),
    ("Community pool opens for the summer season",
     "The outdoor pool opened on Saturday with free entry for children."),
    ("Fire station hosts an open house for families",
     "Families toured the station and watched a ladder demonstration."),
    ("Recycling pickup moves to Thursdays in the north district",
     "Households in the north district get a new pickup day next month."),
    ("High school theater group stages a spring play",
     "Students performed the play on Friday to a full hall."),
    ("Zoning board hears a proposal for a corner bakery",
     "Residents spoke for and against the proposed corner bakery."),
    ("Water main repairs close one lane downtown this weekend",
     "One lane will close while crews repair a leaking water main."),
    ("Local marathon draws two thousand runners",
     "Runners from across the region took part in the annual marathon."),
    ("Book sale raises funds for the reading program",
     "The annual book sale raised money for the children's reading program."),
    ("Dog park reopens after fence repairs",
     "The dog park reopened on Monday after a month of fence repairs."),
    ("Senior center adds morning exercise classes",
     "Two new morning classes start at the senior center next week."),
    ("Road crew fills potholes on the west side",
     "Crews spent the week filling potholes across the west side."),
    ("Orchestra announces its autumn concert dates",
     "The orchestra will play four concerts this autumn."),
    ("Food bank extends weekend distribution hours",
     "The food bank will stay open longer on Saturdays from next month."),
    ("Night market returns to the old town square",
     "Stalls returned to the square for the first night market of the year."),
    ("School district publishes next year's calendar",
     "The calendar sets the first day of classes for late August."),
    ("Public workshop teaches home composting basics",
     "Gardeners ran a free workshop on composting at home."),
    ("Clinic offers free flu shots on Saturday",
     "The clinic will offer free flu shots on Saturday morning."),
]

# Inflated claims a model in a generous mood hands to routine stories.
ROUTINE_CLAIMS = [
    (4.0, 4.0), (4.5, 4.5), (5.0, 4.0), (5.0, 5.0),
    (5.5, 4.5), (5.5, 5.5), (7.0, 6.0), (7.5, 6.5),
]

MODERATE = [
    ("Court ruling redraws voting district maps",
     "A court ruling on Monday changed how the state draws its voting "
     "districts, effective from the next cycle.", 3, (7.5, 7.5)),
    ("Two regional banks complete their merger",
     "The merger of two regional banks closed on Friday, forming a "
     "lender with branches in nine states.", 4, (8.0, 7.0)),
    ("Agency bans a common pesticide ingredient",
     "The agency bans the ingredient in farm products after a long "
     "review, with a two year phase out.", 3, (7.0, 7.0)),
    ("University adopts an open access policy for research",
     "The university adopts a policy requiring its researchers to "
     "publish in open venues from next year.", 4, (8.5, 7.5)),
]

MAJOR = [
    ("Global ocean treaty takes effect as the final state signs",
     "The final signatory ratifies the treaty this week, bringing "
     "countries across five continents under one set of rules for "
     "fleets worth billions.", 6, (9.0, 9.0)),
    ("Long war ends with a signed peace treaty",
     "The treaty redraws the border and opens trade routes used by "
     "millions. The settlement ratifies the border drawn in the talks.",
     6, (9.5, 8.5)),
]


def _corpus():
    scored = []  # (class, composite)
    for i, (title, summary) in enumerate(ROUTINE_TOPICS):
        scale, permanence = ROUTINE_CLAIMS[i % len(ROUTINE_CLAIMS)]
        scored.append(("routine", _score(_cluster(title, summary, 2), scale, permanence)))
    for title, summary, n, (scale, permanence) in MODERATE:
        scored.append(("moderate", _score(_cluster(title, summary, n), scale, permanence)))
    for title, summary, n, (scale, permanence) in MAJOR:
        scored.append(("major", _score(_cluster(title, summary, n, first_tier=1), scale, permanence)))
    return scored


def test_distribution_shape_matches_the_rubric_promise():
    scored = _corpus()
    composites = [c for _cls, c in scored]
    assert len(composites) == 30
    # The middle of a normal batch sits below the bar.
    assert statistics.median(composites) < 5.5
    # At most half the gated batch clears the bar.
    assert sum(1 for c in composites if c >= 5.5) <= 15
    # The high band is exceptional: at most a small share above 8.0,
    # and only the major class above 8.5.
    assert sum(1 for c in composites if c >= 8.0) <= 4
    assert all(
        cls == "major" for cls, c in scored if c > 8.5
    )
    assert sum(1 for c in composites if c > 8.5) == 2


def test_no_routine_event_ends_above_six():
    scored = _corpus()
    routine = [c for cls, c in scored if cls == "routine"]
    assert len(routine) == 24
    assert max(routine) <= 6.0


def test_major_events_with_exceptional_corroboration_still_score_high():
    scored = _corpus()
    major = [c for cls, c in scored if cls == "major"]
    assert all(c >= 8.5 for c in major)
