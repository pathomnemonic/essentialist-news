#!/usr/bin/env python3
"""Generate the rich local dev fixture: web/data/fixture-feed.json.

32 events across all six domains, with scores calibrated to the
rubric's base rate since iteration 11 (most events below the 5.5 bar,
a handful clearing it per week of story time, nothing at 8.5 or
above), four
story arcs (one resolved with a retrospective note, one stalled), typed sources-differ notes on several events,
an extended summary (summary_long) on every event, in the shape the
pipeline's synthesis contract emits,
trust fields on every event (outlet and lineage counts, single source
and early developing flags), score history on every event (two entries
on the Phase III readout, whose judgment moved as the story developed),
and one extractive-summary event. Dates are
relative to generation time so the timeframe filters always have
something to show. All content is invented fixture data: outlet names
are illustrative and every URL is on fixture.example. The script also
writes data/stats.json, in the shape the pipeline emits, so the built
fixture site shows the "What the feed saw" section on the How scoring
works page. Regenerate with:

    python3 tools/make_fixture.py
"""
import importlib.util
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data" / "fixture-feed.json"
STATS_OUT = OUT.parent / "stats.json"
ROOT = Path(__file__).resolve().parents[2]
NOW = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)

DOMAINS = [
    "Geopolitics",
    "Science & Medicine",
    "AI & Technology",
    "Macroeconomics",
    "Climate & Energy",
    "Policy & Law",
]
DEFAULT_BAR = 5.5
# Invented, like everything else in the fixture: the raw items the feed
# is imagined to have read in each domain on its most recent run.
RAW_ITEMS = {
    "Geopolitics": 412,
    "Science & Medicine": 286,
    "AI & Technology": 354,
    "Macroeconomics": 198,
    "Climate & Energy": 167,
    "Policy & Law": 143,
}

ARCS = [
    {
        "id": "arc-coal-treaty",
        "title": "The coal phase-out treaty",
        "summary": "Negotiations toward a binding treaty to phase out coal "
                   "power by 2040, from the opening talks to the signing.",
        "domains": ["Climate & Energy", "Geopolitics"],
        "status": "developing",
        "still_unknown": [
            "Whether the enforcement protocol will carry real penalties.",
            "How many signatories will ratify the treaty in their own "
            "parliaments.",
        ],
        "what_would_resolve": "The story resolves when the enforcement "
                              "protocol is adopted and the first "
                              "ratifications are deposited, or when "
                              "signatories begin formally withdrawing.",
        "resolved_at": None,
        "resolution_summary": None,
        "resolution_note": None,
    },
    {
        "id": "arc-alzheimers-trial",
        "title": "The lecanemab successor trial",
        "summary": "A multi-year trial programme for a second-generation "
                   "Alzheimer's antibody, followed from Phase II through "
                   "the Phase III readout.",
        "domains": ["Science & Medicine"],
        "status": "developing",
        "still_unknown": [
            "Whether regulators approve the drug, and with what "
            "restrictions.",
            "Whether the benefit holds in broader, less selected patient "
            "groups.",
        ],
        "what_would_resolve": "The story resolves when regulators decide "
                              "on approval and the first real world "
                              "outcome data is published.",
        "resolved_at": None,
        "resolution_summary": None,
        "resolution_note": None,
    },
    {
        "id": "arc-privacy-case",
        "title": "The continental privacy case",
        "summary": "A landmark case on whether platforms must delete "
                   "training data collected without consent, from filing "
                   "to final ruling.",
        "domains": ["Policy & Law", "AI & Technology"],
        "status": "resolved",
        "still_unknown": [
            "Whether regulators will require existing trained models to "
            "be retrained.",
        ],
        "what_would_resolve": "A final ruling from the continental court.",
        "resolved_at": None,  # filled from the ruling event below
        "resolution_summary": "The court ruled that training data collected "
                              "without consent must be deleted and barred "
                              "its use in future models, ending the case.",
        "resolution_note": "Early coverage treated the deletion duty as "
                           "settled for models already trained; the "
                           "judgment in fact left that question to "
                           "regulators.",
    },
    {
        "id": "arc-currency-union",
        "title": "The currency union expansion",
        "summary": "A regional currency union admits two new member "
                   "states, completing a decade-long convergence process; "
                   "nothing has been heard since the admission.",
        "domains": ["Macroeconomics"],
        "status": "stalled",
        "still_unknown": [
            "Whether the two new members meet the debt criteria at the "
            "first annual review.",
            "Whether the shared central bank adjusts its rate path for "
            "the enlarged bloc.",
        ],
        "what_would_resolve": "The story resolves at the first annual "
                              "review of the new members, when the union "
                              "confirms their membership terms or "
                              "suspends them.",
        "resolved_at": None,
        "resolution_summary": None,
        "resolution_note": None,
    },
]

# (headline, summary, differ, scale, permanence, domains, hours_ago,
#  sources[(name, slug)], arc_id, summary_kind, lineages)
# differ is None or a list of {"type", "text"} entries with type in
# fact / framing / interpretation / forecast. lineages is the count of
# independent reports behind the event (wire copies counted once); None
# means every outlet reported independently.
EVENTS = [
    # --- Story arc: coal treaty -------------------------------------------
    ("Coal phase-out talks open with forty countries at the table",
     "Negotiators from more than forty countries opened talks in Geneva on "
     "a treaty that would commit signatories to end coal power by 2040, "
     "with financing for grid transitions in lower-income countries the "
     "central point of contention.",
     None, 5.5, 3.5, ["Climate & Energy", "Geopolitics"], 24 * 28,
     [("Reuters", "coal-talks-open"), ("BBC News", "coal-talks-geneva"),
      ("Al Jazeera", "coal-talks-financing")],
     "arc-coal-treaty", "llm", None),
    ("Draft coal treaty text agreed after two weeks of negotiation",
     "Negotiators agreed a draft treaty text that keeps the 2040 phase-out "
     "date, adds a compensation fund for coal-dependent regions, and leaves "
     "the enforcement mechanism to a follow-up protocol.",
     [{"type": "fact",
       "text": "Wire reports describe the compensation fund as agreed; two "
               "outlets note its size is still bracketed in the text and "
               "not final."}],
     5.5, 4.5, ["Climate & Energy", "Geopolitics"], 24 * 13,
     [("Reuters", "coal-draft-agreed"), ("The Guardian", "coal-draft-text"),
      ("Associated Press", "coal-draft-ap")],
     "arc-coal-treaty", "llm", None),
    ("Nations sign treaty to phase out coal power by 2040",
     "More than forty countries signed a treaty in Geneva committing them "
     "to phase out coal power by 2040, the first binding international "
     "agreement on coal, with a financed transition fund for developing "
     "economies.",
     [{"type": "framing",
       "text": "Most outlets lead on the 2040 deadline; energy press "
               "coverage stresses that the enforcement protocol is still "
               "unwritten."},
      {"type": "fact",
       "text": "One outlet reports 43 signatories; the treaty "
               "secretariat's own list shows 41."}],
     8.0, 8.0, ["Climate & Energy", "Geopolitics"], 30,
     [("Reuters", "coal-treaty-signed"), ("BBC News", "coal-treaty-bbc"),
      ("The Guardian", "coal-treaty-guardian"),
      ("Al Jazeera", "coal-treaty-aljazeera")],
     "arc-coal-treaty", "llm", None),
    # --- Story arc: Alzheimer's trial --------------------------------------
    ("Phase II results show Alzheimer's antibody slows decline by a third",
     "A Phase II trial of a second-generation Alzheimer's antibody reported "
     "a 34 percent slowing of cognitive decline over 18 months, with a side "
     "effect profile the investigators described as manageable.",
     None, 5.0, 4.0, ["Science & Medicine"], 24 * 21,
     [("STAT", "alz-phase2-stat"), ("Nature", "alz-phase2-nature")],
     "arc-alzheimers-trial", "llm", None),
    ("Independent group replicates Alzheimer's antibody biomarker results",
     "An independent research group replicated the trial's biomarker "
     "findings in a separate cohort, strengthening the case that the "
     "antibody's effect on amyloid markers is real, while noting the "
     "clinical benefit remains to be confirmed at scale.",
     None, 4.5, 4.5, ["Science & Medicine"], 24 * 9,
     [("Science", "alz-replication"), ("STAT", "alz-replication-stat")],
     "arc-alzheimers-trial", "llm", None),
    ("Phase III readout confirms Alzheimer's drug benefit; approval filing next",
     "The Phase III trial met its primary endpoint, confirming a clinically "
     "meaningful slowing of decline, and the sponsor said it will file for "
     "approval in the US and Europe this year.",
     [{"type": "fact",
       "text": "Medical press reports a 31 percent slowing; the company's "
               "release says 35 percent, using a different analysis "
               "population."}],
     6.5, 6.5, ["Science & Medicine"], 24 * 3 + 5,
     [("STAT", "alz-phase3-stat"), ("Reuters", "alz-phase3-reuters"),
      ("Nature", "alz-phase3-nature")],
     "arc-alzheimers-trial", "llm", None),
    # --- Story arc: privacy case (resolved) --------------------------------
    ("Continental court accepts landmark privacy case against AI platforms",
     "The continental court agreed to hear a case on whether AI platforms "
     "must delete personal data collected without consent for model "
     "training, setting up a ruling with consequences for every large "
     "model trained on scraped data.",
     None, 5.5, 4.5, ["Policy & Law", "AI & Technology"], 24 * 40,
     [("Associated Press", "privacy-case-filed"),
      ("The Guardian", "privacy-case-guardian")],
     "arc-privacy-case", "llm", None),
    ("Judges signal skepticism of platform defenses in privacy case hearing",
     "At a two-day hearing, judges questioned platform lawyers sharply on "
     "whether consent can be retroactive, a line of questioning legal "
     "analysts read as unfavorable to the platforms ahead of the ruling.",
     None, 5.0, 4.0, ["Policy & Law", "AI & Technology"], 24 * 18,
     [("The Guardian", "privacy-hearing"), ("Bloomberg", "privacy-hearing-bb")],
     "arc-privacy-case", "llm", None),
    ("Court rules platforms must delete non-consented training data",
     "The continental court ruled that AI platforms must delete personal "
     "data collected without consent and may not use it in future models, "
     "a binding precedent across the bloc that takes effect immediately.",
     [{"type": "interpretation",
       "text": "Legal coverage agrees on the deletion duty; outlets differ "
               "on whether existing trained models must be retrained, "
               "which the judgment leaves to regulators."}],
     7.5, 7.5, ["Policy & Law", "AI & Technology"], 24 * 2 + 3,
     [("Reuters", "privacy-ruling-reuters"),
      ("Associated Press", "privacy-ruling-ap"),
      ("The Guardian", "privacy-ruling-guardian"),
      ("Bloomberg", "privacy-ruling-bloomberg")],
     "arc-privacy-case", "llm", None),
    # --- Geopolitics ---------------------------------------------------------
    ("River border agreement ends a thirty-year dispute between two states",
     "Two neighboring states signed an agreement demarcating their river "
     "border, ending a dispute that has closed crossings and stalled trade "
     "for three decades, with a joint commission to manage the waterway.",
     None, 6.5, 7.5, ["Geopolitics"], 24 * 9 + 2,
     [("BBC News", "river-border"), ("Al Jazeera", "river-border-aj"),
      ("Associated Press", "river-border-ap")], None, "llm", None),
    ("Regional bloc agrees a joint air-defense procurement pact",
     "Six countries agreed to buy and operate air-defense systems jointly, "
     "pooling procurement in a way officials said would cut costs by a "
     "fifth and bind their militaries closer together.",
     None, 5.5, 4.5, ["Geopolitics"], 24 * 11,
     [("Reuters", "air-defense-pact"), ("BBC News", "air-defense-bbc")],
     None, "llm", None),
    ("Ceasefire monitoring mission extended for another year",
     "The international body voted to extend a ceasefire monitoring "
     "mission for twelve months, keeping observers in place while talks on "
     "a permanent settlement remain stalled.",
     None, 4.0, 3.0, ["Geopolitics"], 24 * 16,
     [("Associated Press", "ceasefire-extended"), ("Al Jazeera", "ceasefire-aj")],
     None, "llm", None),
    # --- Science & Medicine --------------------------------------------------
    ("Gene therapy restores hearing in children born with a rare deafness gene",
     "Children born with a rare genetic form of deafness gained functional "
     "hearing after a one-time gene therapy, in results clinicians called "
     "the strongest evidence yet that the approach works for this condition.",
     [{"type": "fact",
       "text": "Clinical coverage reports 11 of 12 children responding; "
               "one outlet counts 10, excluding a child whose follow-up "
               "is incomplete."}],
     6.5, 7.5, ["Science & Medicine"], 20,
     [("Nature", "gene-therapy-hearing"), ("STAT", "gene-therapy-stat"),
      ("BBC News", "gene-therapy-bbc")], None, "llm", None),
    ("New antibiotic class kills drug-resistant bacteria in early trials",
     "A new class of antibiotic killed several drug-resistant pathogens in "
     "early human trials without the toxicity that ended earlier attempts, "
     "addressing one of the most urgent gaps in medicine.",
     None, 5.5, 4.5, ["Science & Medicine"], 24 * 4 + 7,
     [("Science", "antibiotic-class"), ("Nature", "antibiotic-nature")],
     None, "llm", None),
    ("Malaria vaccine rollout reaches ten million children",
     "The malaria vaccine programme passed ten million children immunized "
     "across the rollout countries, with early data showing a measurable "
     "drop in severe cases in the first districts covered.",
     None, 7.0, 6.0, ["Science & Medicine"], 24 * 8,
     [("The Guardian", "malaria-rollout"), ("BBC News", "malaria-bbc"),
      ("Associated Press", "malaria-ap")], None, "llm", None),
    ("Study links ultra-processed diets to earlier cognitive decline",
     "A long-running cohort study found that diets high in ultra-processed "
     "food were associated with measurably earlier cognitive decline, an "
     "observational result the authors caution cannot prove causation.",
     [{"type": "interpretation",
       "text": "Health coverage is split: some outlets present the link "
               "as established; the study's own authors stress it is an "
               "association."}],
     5.0, 3.0, ["Science & Medicine"], 24 * 6 + 1,
     [("The Guardian", "upf-study"), ("NPR", "upf-study-npr")], None, "llm", None),
    ("Regional observatory reports a rare comet brightening sharply",
     "A regional observatory reported that a little watched comet has "
     "brightened far beyond its forecast as it approaches the sun, a claim "
     "no other observatory has yet confirmed; others are checking tonight.",
     None, 3.5, 2.5, ["Science & Medicine"], 3,
     [("Sky & Telescope", "comet-brightening")], None, "llm", None),
    # --- AI & Technology -----------------------------------------------------
    ("Open-weight model matches frontier systems on independent benchmarks",
     "An open-weight AI model released this week matched the leading "
     "proprietary systems on a suite of independently run benchmarks, "
     "narrowing a capability gap that had defined the industry's economics.",
     [{"type": "fact",
       "text": "Benchmark coverage differs: two outlets report parity on "
               "the full suite; one notes the open model still trails on "
               "long horizon agentic tasks."}],
     7.0, 6.0, ["AI & Technology"], 9,
     [("Ars Technica", "open-model-benchmarks"),
      ("Reuters", "open-model-reuters"), ("The Guardian", "open-model-guardian")],
     None, "llm", 2),
    ("Chip export rules tightened to cover a new class of accelerators",
     "Export authorities extended chip controls to a newer class of AI "
     "accelerators, closing a gap that had let restricted buyers acquire "
     "near-frontier compute through intermediaries.",
     None, 5.5, 4.5, ["AI & Technology", "Geopolitics"], 24 * 2 + 8,
     [("Bloomberg", "chip-rules"), ("Reuters", "chip-rules-reuters")],
     None, "llm", None),
    ("Industry adopts a shared standard for AI content credentials",
     "Major platforms and camera makers adopted a shared cryptographic "
     "standard for labeling AI-generated content, the first provenance "
     "system with commitments from both producers and distributors.",
     None, 5.0, 5.0, ["AI & Technology"], 24 * 12,
     [("Ars Technica", "content-credentials"), ("BBC News", "credentials-bbc")],
     None, "llm", None),
    ("Undersea cable fault slows traffic between two continents for a day",
     "A fault on a major undersea cable slowed internet traffic between "
     "two continents for roughly a day before repair ships restored full "
     "capacity, with no data loss reported.",
     None, 4.0, 2.0, ["AI & Technology"], 24 * 1 + 4,
     [("BBC News", "cable-fault"), ("Reuters", "cable-fault-reuters")],
     None, "extractive", None),
    # --- Macroeconomics ------------------------------------------------------
    ("Central bank raises rates by half a point, citing sticky inflation",
     "The central bank raised its benchmark rate by half a percentage "
     "point, its largest move this cycle, citing inflation that has stayed "
     "above target for nine consecutive months.",
     [{"type": "forecast",
       "text": "Markets coverage is split on whether this ends the "
               "tightening cycle; the bank's own statement pointedly "
               "does not say."}],
     5.5, 4.5, ["Macroeconomics"], 14,
     [("Financial Times", "rates-hike-ft"), ("Bloomberg", "rates-hike-bb"),
      ("Reuters", "rates-hike-reuters")], None, "llm", None),
    ("Two largest economies sign a tariff standstill agreement",
     "The world's two largest economies agreed to freeze tariffs at "
     "current levels for two years and reopen a trade dialogue, pausing "
     "an escalation that had begun to rewire supply chains.",
     None, 6.0, 4.0, ["Macroeconomics", "Geopolitics"], 24 * 3 + 1,
     [("Financial Times", "tariff-standstill"), ("Reuters", "tariff-reuters"),
      ("Bloomberg", "tariff-bloomberg")], None, "llm", None),
    ("Sovereign fund rules rewritten to bar fossil fuel holdings",
     "One of the world's largest sovereign wealth funds adopted binding "
     "rules barring new fossil fuel holdings, a change its board said "
     "reflects long-run return expectations rather than politics.",
     None, 5.5, 6.5, ["Macroeconomics", "Climate & Energy"], 24 * 15,
     [("Financial Times", "sovereign-fund"), ("The Guardian", "sovereign-guardian")],
     None, "llm", None),
    ("Currency union ministers agree admission terms for two candidate states",
     "Finance ministers of a regional currency union agreed the admission "
     "terms for two candidate states, setting debt and deficit criteria "
     "the candidates must meet at a first review after joining.",
     None, 5.0, 5.0, ["Macroeconomics"], 24 * 26,
     [("Reuters", "currency-terms"), ("Financial Times", "currency-terms-ft")],
     "arc-currency-union", "llm", None),
    ("Regional currency union admits two new member states",
     "A regional currency union admitted two new members, extending the "
     "shared currency to twenty million more people and completing a "
     "decade-long convergence process.",
     None, 6.0, 7.0, ["Macroeconomics"], 24 * 19,
     [("Reuters", "currency-union"), ("BBC News", "currency-union-bbc")],
     "arc-currency-union", "llm", None),
    # --- Climate & Energy ----------------------------------------------------
    ("Fusion pilot plant reports net energy gain for a full hour",
     "A fusion pilot plant sustained net energy gain for a full hour, ten "
     "times longer than any previous run, a milestone engineers said "
     "moves the technology from physics demonstration toward engineering.",
     [{"type": "interpretation",
       "text": "Specialist coverage urges caution: the gain figure counts "
               "energy at the plasma, not net electricity to the grid."}],
     7.5, 6.5, ["Climate & Energy", "Science & Medicine"], 6,
     [("Nature", "fusion-hour"), ("Reuters", "fusion-reuters"),
      ("BBC News", "fusion-bbc")], None, "llm", None),
    ("Grid battery storage passes a tenth of evening demand in one market",
     "Battery storage supplied more than a tenth of evening peak demand "
     "in a major grid market for the first time, a threshold operators "
     "said changes how they plan for still, hot evenings.",
     None, 5.0, 5.0, ["Climate & Energy"], 24 * 7 + 3,
     [("The Guardian", "grid-batteries"), ("Bloomberg", "grid-batteries-bb")],
     None, "llm", None),
    ("Island states win a binding loss-and-damage payout mechanism",
     "Small island states secured a binding mechanism that pays out "
     "automatically after extreme weather events, converting a decade of "
     "negotiation into an operating fund with pre-agreed triggers.",
     None, 6.0, 6.0, ["Climate & Energy", "Geopolitics"], 24 * 10,
     [("Al Jazeera", "loss-damage"), ("The Guardian", "loss-damage-guardian"),
      ("Associated Press", "loss-damage-ap")], None, "llm", None),
    # --- Policy & Law ---------------------------------------------------------
    ("Parliament enacts a comprehensive digital privacy law",
     "Parliament passed a comprehensive digital privacy law giving "
     "residents deletion and portability rights over their data, with "
     "enforcement handed to a new regulator funded from fines.",
     None, 6.5, 7.5, ["Policy & Law"], 24 * 8 + 2,
     [("The Guardian", "privacy-law"), ("Reuters", "privacy-law-reuters"),
      ("BBC News", "privacy-law-bbc")], None, "llm", None),
    ("Electoral commission orders a full recount in a disputed region",
     "The electoral commission ordered a full recount of ballots in a "
     "disputed region after an audit found mismatched tallies, delaying "
     "certification of the national result by at least a week.",
     [{"type": "fact",
       "text": "One outlet reports the mismatch affects 2 percent of "
               "ballots; the commission's statement says 'a small number "
               "of precincts' without a figure."}],
     5.0, 3.0, ["Policy & Law"], 24 * 1 + 9,
     [("Associated Press", "recount-ordered"), ("BBC News", "recount-bbc")],
     None, "llm", 1),
    ("City network agrees binding rules for short-term rentals",
     "A network of forty cities adopted binding shared rules for "
     "short-term rentals, including registration and night caps, in the "
     "first coordinated attempt to treat the platforms as one market.",
     None, 4.0, 5.0, ["Policy & Law"], 24 * 22,
     [("The Guardian", "rental-rules"), ("NPR", "rental-rules-npr")],
     None, "llm", None),
]


# The extended summary for every event, keyed by headline: several
# sentences in the same invented world, consensus facts first, then the
# background, with the differences noted where they matter. This is the
# summary_long field the pipeline's synthesis contract asks the LLM for;
# the fixture writes it by hand so the demo carries the same record
# shape a live run emits.
SUMMARY_LONG = {
    "Coal phase-out talks open with forty countries at the table":
        "Negotiators from more than forty countries opened talks in "
        "Geneva on a treaty that would commit signatories to end coal "
        "power by 2040. The talks follow two years of preparatory "
        "meetings and a scientific assessment that put coal at the top "
        "of the list of sources to retire first. Financing for grid "
        "transitions in lower-income countries is the central point of "
        "contention: wealthier states want the fund settled after the "
        "phase-out dates, while coal-dependent economies want the money "
        "committed first. Nothing has been agreed yet, and opening "
        "talks of this kind have stalled before; what would make this "
        "round different is a draft text with dates in it.",
    "Draft coal treaty text agreed after two weeks of negotiation":
        "Negotiators agreed a draft treaty text that keeps the 2040 "
        "phase-out date and adds a compensation fund for coal-dependent "
        "regions. The enforcement mechanism, the part that would give "
        "the treaty consequences, is left to a follow-up protocol that "
        "has not been drafted. Wire reports describe the compensation "
        "fund as agreed, but two outlets note its size is still "
        "bracketed in the text, which in treaty language means the "
        "number is not final. A draft text is a real step: most "
        "negotiations never produce one. It is not yet a commitment "
        "any country has signed.",
    "Nations sign treaty to phase out coal power by 2040":
        "More than forty countries signed a treaty in Geneva committing "
        "them to phase out coal power by 2040, the first binding "
        "international agreement on coal. The treaty carries a financed "
        "transition fund for developing economies, sized in the final "
        "text after two weeks of argument over the number. Most outlets "
        "lead on the 2040 deadline; energy press coverage stresses "
        "that the enforcement protocol is still unwritten, so what "
        "happens to a signatory that misses the date is an open "
        "question. One outlet reports 43 signatories while the treaty "
        "secretariat's own list shows 41. Signing is not ratification: "
        "each signatory's parliament must still approve the treaty "
        "before it binds, and that is where agreements of this size "
        "usually slow down.",
    "Phase II results show Alzheimer's antibody slows decline by a third":
        "A Phase II trial of a second-generation Alzheimer's antibody "
        "reported a 34 percent slowing of cognitive decline over 18 "
        "months. The drug is designed to clear amyloid earlier in the "
        "disease course than the first generation of antibodies, and "
        "the investigators described the side effect profile, including "
        "the brain swelling seen with this drug class, as manageable. "
        "Phase II trials are small and their results regularly shrink "
        "or vanish in larger studies, so this is a promising signal "
        "rather than evidence a treatment works. The larger Phase III "
        "trial, already recruiting, is the test that matters.",
    "Independent group replicates Alzheimer's antibody biomarker results":
        "An independent research group replicated the trial's biomarker "
        "findings in a separate cohort, confirming that the antibody "
        "lowers the amyloid markers it is designed to target. "
        "Replication by a group with no stake in the drug is the step "
        "that turns a company's claim into a finding other scientists "
        "can build on. The group is careful to note that biomarker "
        "movement is not the same as clinical benefit: whether patients "
        "decline more slowly is a question only the larger outcome "
        "trial can answer. That trial is still running.",
    "Phase III readout confirms Alzheimer's drug benefit; approval filing next":
        "The Phase III trial met its primary endpoint, confirming a "
        "clinically meaningful slowing of decline, and the sponsor said "
        "it will file for approval in the US and Europe this year. The "
        "result matters because earlier drugs in this class won "
        "approval on biomarker changes with disputed clinical effect; "
        "this trial measured the clinical outcome directly, in a large "
        "group, over eighteen months. Medical press reports a 31 "
        "percent slowing while the company's release says 35 percent, "
        "using a different analysis population; both come from the "
        "same data. Approval is not assured, and regulators will weigh "
        "the benefit against the class's known risks, including brain "
        "swelling in a minority of patients.",
    "Continental court accepts landmark privacy case against AI platforms":
        "The continental court agreed to hear a case on whether AI "
        "platforms must delete personal data collected without consent "
        "for model training. The case was brought by a coalition of "
        "privacy groups after regulators declined to act on their "
        "complaints. Accepting a case decides nothing about its "
        "merits, but this court takes only a fraction of the cases "
        "filed with it, and its rulings bind every platform operating "
        "in the bloc. The consequences reach beyond the named "
        "defendants: every large model trained on scraped data rests "
        "on the practice the case challenges. A ruling is likely a "
        "year or more away.",
    "Judges signal skepticism of platform defenses in privacy case hearing":
        "At a two-day hearing, judges questioned platform lawyers "
        "sharply on whether consent can be retroactive, a line of "
        "questioning legal analysts read as unfavorable to the "
        "platforms. Hearings are signals, not decisions: judges test "
        "the weakest points of both sides, and the platforms' turn to "
        "face hard questions about deletion costs came on the second "
        "day. Still, the consent question is the heart of the case, "
        "and the bench returned to it repeatedly. The ruling, when it "
        "comes, will be written by judges who have now heard the "
        "strongest version of each side.",
    "Court rules platforms must delete non-consented training data":
        "The continental court ruled that AI platforms must delete "
        "personal data collected without consent and may not use it in "
        "future models, a binding precedent across the bloc that takes "
        "effect immediately. The judgment ends a case that began with "
        "privacy groups' complaints and became the bloc's defining "
        "test of whether training data is subject to the same consent "
        "rules as any other processing. Legal coverage agrees on the "
        "deletion duty; outlets differ on whether existing trained "
        "models must be retrained, which the judgment leaves to "
        "regulators. That follow-up fight will decide how much of the "
        "ruling bites on models already deployed, but the principle "
        "is settled: data taken without consent cannot be kept.",
    "River border agreement ends a thirty-year dispute between two states":
        "Two neighboring states signed an agreement demarcating their "
        "river border, ending a dispute that has closed crossings and "
        "stalled trade for three decades. The agreement sets the "
        "boundary along the river's current channel and creates a "
        "joint commission to manage the waterway, including irrigation "
        "draws in dry years, which were the dispute's original cause. "
        "Border agreements of this kind tend to hold because both "
        "sides gain the same thing: predictable crossings and trade. "
        "The commission's first meeting, and whether the closed "
        "crossings actually reopen, will show how much of the "
        "agreement is real in its first year.",
    "Regional bloc agrees a joint air-defense procurement pact":
        "Six countries agreed to buy and operate air-defense systems "
        "jointly, pooling procurement in a way officials said would "
        "cut costs by a fifth. Joint buying binds the members' "
        "militaries closer together: shared systems mean shared "
        "training, spare parts, and upgrade paths for decades. It is "
        "also the kind of agreement that can quietly lapse if one "
        "member's budget or government changes, since the purchases "
        "themselves are spread over years and each tranche is "
        "separately funded. The first joint order, expected next "
        "year, is the point at which the pact becomes hardware "
        "rather than paper.",
    "Ceasefire monitoring mission extended for another year":
        "The international body voted to extend a ceasefire monitoring "
        "mission for twelve months, keeping observers in place while "
        "talks on a permanent settlement remain stalled. Extensions "
        "of this kind are routine and usually pass without debate; "
        "this one was no exception. The mission's presence keeps a "
        "record of violations and a channel between the sides, but "
        "it has no power to enforce the ceasefire it watches. Nothing "
        "about the underlying dispute changed with the vote, and the "
        "same extension has been granted several times before.",
    "Gene therapy restores hearing in children born with a rare deafness gene":
        "Children born with a rare genetic form of deafness gained "
        "functional hearing after a one-time gene therapy, in results "
        "clinicians called the strongest evidence yet that the "
        "approach works for this condition. The therapy delivers a "
        "working copy of the gene to the inner ear, and the children "
        "treated, most of them toddlers, began responding to sound "
        "within weeks. Clinical coverage reports 11 of 12 children "
        "responding; one outlet counts 10, excluding a child whose "
        "follow-up is incomplete. The condition is rare, so the "
        "number of children this helps directly is small, but the "
        "result is a proof of principle for gene therapy in the inner "
        "ear, a site long considered out of reach. How long the "
        "effect lasts is not yet known.",
    "New antibiotic class kills drug-resistant bacteria in early trials":
        "A new class of antibiotic killed several drug-resistant "
        "pathogens in early human trials without the toxicity that "
        "ended earlier attempts. New classes matter because resistance "
        "to existing drugs grows every year while the pipeline of "
        "replacements has been nearly empty for decades. These are "
        "early trials: small groups, short courses, and safety as the "
        "main question. Most candidates that look this promising "
        "still fail later, on efficacy in sicker patients or on side "
        "effects that only appear at scale. The result earns the drug "
        "its larger trials, nothing more, but larger trials for a "
        "genuinely new class are rare enough to be worth noting.",
    "Malaria vaccine rollout reaches ten million children":
        "The malaria vaccine programme passed ten million children "
        "immunized across the rollout countries, with early data "
        "showing a measurable drop in severe cases in the first "
        "districts covered. Reaching ten million children is a "
        "logistics result as much as a medical one: the vaccine needs "
        "four doses and a cold chain, delivered through clinics that "
        "were already stretched. The vaccine is partially effective "
        "rather than sterilizing, so it works alongside bed nets and "
        "treatment rather than replacing them. The early severe-case "
        "data comes from the districts with the best reporting, and "
        "the programme's own evaluators caution that the full picture "
        "needs another season.",
    "Study links ultra-processed diets to earlier cognitive decline":
        "A long-running cohort study found that diets high in "
        "ultra-processed food were associated with measurably earlier "
        "cognitive decline. The study followed participants' eating "
        "habits and cognitive scores over years, and the association "
        "held after adjusting for income, education, and overall "
        "calorie intake. It is an observational result: people who "
        "eat differently also live differently in ways no adjustment "
        "fully captures, and the authors caution it cannot prove "
        "causation. Health coverage is split on exactly this point, "
        "with some outlets presenting the link as established. "
        "Studies of this design are how nutrition science generates "
        "hypotheses; they are not how it settles them.",
    "Regional observatory reports a rare comet brightening sharply":
        "A regional observatory reported that a little watched comet "
        "has brightened far beyond its forecast as it approaches the "
        "sun. Comets do sometimes flare when a pocket of ice gives "
        "way, and a genuine outburst would make this one visible far "
        "earlier than expected. But the claim rests on one "
        "observatory's instruments, no other observatory has "
        "confirmed it, and brightening estimates are easy to get "
        "wrong when a comet is near the sun's glare. Other "
        "observatories are checking tonight, and their readings will "
        "decide whether this is an event or a measurement error.",
    "Open-weight model matches frontier systems on independent benchmarks":
        "An open-weight AI model released this week matched the "
        "leading proprietary systems on a suite of independently run "
        "benchmarks. The result narrows a capability gap that had "
        "defined the industry's economics: if the best openly "
        "available model is as capable as the best rented one, the "
        "case for building products on closed systems weakens. "
        "Benchmark coverage differs: two outlets report parity on the "
        "full suite, while one notes the open model still trails on "
        "long horizon agentic tasks, the kind that matter most for "
        "automation. Benchmarks also age quickly, and parity this "
        "month has been overtaken within a quarter before. What is "
        "harder to reverse is the release itself: the weights are "
        "public and cannot be withdrawn.",
    "Chip export rules tightened to cover a new class of accelerators":
        "Export authorities extended chip controls to a newer class "
        "of AI accelerators, closing a gap that had let restricted "
        "buyers acquire near-frontier compute through intermediaries. "
        "Each round of controls so far has been answered by a new "
        "workaround within a year or so, and this round is written "
        "against the last workaround specifically. The rules raise "
        "the cost and delay of acquiring the chips rather than "
        "making it impossible, which officials describe privately as "
        "the actual goal. Rules of this kind are also regularly "
        "revised, widened, or loosened as administrations and "
        "negotiations change, so the durable fact is the direction "
        "of travel, not this particular list.",
    "Industry adopts a shared standard for AI content credentials":
        "Major platforms and camera makers adopted a shared "
        "cryptographic standard for labeling AI-generated content, "
        "the first provenance system with commitments from both "
        "producers and distributors. A credential standard only "
        "works if both ends adopt it: cameras that sign genuine "
        "footage and platforms that check the signature. Previous "
        "labeling efforts failed on exactly that coordination. This "
        "one has the signatures of the firms that matter, but "
        "adoption on paper is not adoption in products, and nothing "
        "obliges anyone to display the labels the standard makes "
        "possible. The first platforms to surface the labels in "
        "their feeds will show whether it is infrastructure or "
        "ceremony.",
    "Undersea cable fault slows traffic between two continents for a day":
        "A fault on a major undersea cable slowed internet traffic "
        "between two continents for roughly a day before repair "
        "ships restored full capacity. Traffic rerouted onto other "
        "cables automatically, which is why the effect was slower "
        "service rather than an outage, and no data loss was "
        "reported. Faults of this kind happen several times a year "
        "across the global cable network, most often from anchors "
        "and fishing gear. The cause of this one has not been "
        "announced. By the time the repair finished, the incident "
        "had no remaining effect on anyone's connection.",
    "Central bank raises rates by half a point, citing sticky inflation":
        "The central bank raised its benchmark rate by half a "
        "percentage point, its largest move this cycle, citing "
        "inflation that has stayed above target for nine consecutive "
        "months. A half point move signals the bank thinks smaller "
        "steps were not working, and it raises borrowing costs "
        "across mortgages, business loans, and government debt "
        "within weeks. Rate decisions are also reversible: the same "
        "committee can cut at its next meetings if the data turn, "
        "and markets are already pricing the path after this move "
        "rather than the move itself. Markets coverage is split on "
        "whether this ends the tightening cycle; the bank's own "
        "statement pointedly does not say.",
    "Two largest economies sign a tariff standstill agreement":
        "The world's two largest economies agreed to freeze tariffs "
        "at current levels for two years and reopen a trade "
        "dialogue, pausing an escalation that had begun to rewire "
        "supply chains. A standstill is not a rollback: every tariff "
        "imposed during the escalation stays in place, and the "
        "agreement's value is that firms can plan two years ahead "
        "without pricing in the next round. Supply chains that "
        "already moved will not move back for a pause, which is why "
        "trade economists quoted in coverage describe the deal as "
        "stopping the damage rather than repairing it. The dialogue "
        "reopening matters if it produces the sector agreements the "
        "standstill itself does not contain.",
    "Sovereign fund rules rewritten to bar fossil fuel holdings":
        "One of the world's largest sovereign wealth funds adopted "
        "binding rules barring new fossil fuel holdings, a change "
        "its board said reflects long-run return expectations rather "
        "than politics. The fund is large enough that its rules "
        "move other investors: asset managers who want its business "
        "tend to adopt compatible policies. Existing holdings are "
        "not sold under the new rules, which bar new purchases, so "
        "the fund's actual portfolio changes slowly, over years of "
        "turnover. Rules adopted by a board can be revisited by a "
        "later board, but the fund has historically changed its "
        "exclusion lists rarely and in one direction.",
    "Currency union ministers agree admission terms for two candidate states":
        "Finance ministers of a regional currency union agreed the "
        "admission terms for two candidate states, setting debt and "
        "deficit criteria the candidates must meet at a first review "
        "after joining. Agreeing terms is the step before the step: "
        "the candidates still have to be admitted, and the criteria "
        "agreed here are the ones they will be judged against. "
        "Admission terms in this union have historically been "
        "applied loosely at the door and strictly afterwards, which "
        "is the pattern the candidates' own finance ministries are "
        "planning around. Nothing about the shared currency changes "
        "until the admissions themselves happen.",
    "Regional currency union admits two new member states":
        "A regional currency union admitted two new members, "
        "extending the shared currency to twenty million more people "
        "and completing a decade-long convergence process. Admission "
        "is the point of no easy return: members gain the shared "
        "central bank's rates and lose their own, permanently in "
        "practice. Prices, wages, and savings in the two states are "
        "now denominated in the shared currency, converted at rates "
        "fixed at admission. The union's own history says the real "
        "test comes later, at the first annual review and the first "
        "downturn, when the new members must live with monetary "
        "policy set for the bloc as a whole. The admission itself, "
        "after ten years of convergence work, was the expected "
        "outcome of a process that had already done most of its "
        "changing.",
    "Fusion pilot plant reports net energy gain for a full hour":
        "A fusion pilot plant sustained net energy gain for a full "
        "hour, ten times longer than any previous run. Duration is "
        "the point: earlier gains lasted seconds, and a power plant "
        "needs a reaction that holds steady while heat is drawn off "
        "and equipment wears. Specialist coverage urges caution on "
        "the headline figure, because the gain counts energy at the "
        "plasma, not net electricity delivered to the grid, and the "
        "plant's total draw from the grid during the run was larger "
        "than what the reaction produced. That gap is the "
        "engineering problem the field has always said comes next. "
        "A milestone in the physics is not a power station, but the "
        "list of things fusion has never done keeps getting shorter.",
    "Grid battery storage passes a tenth of evening demand in one market":
        "Battery storage supplied more than a tenth of evening peak "
        "demand in a major grid market for the first time. The "
        "evening peak is the hardest part of the grid's day, when "
        "solar output falls and demand stays high, and it has "
        "historically been met by gas plants kept for those hours. "
        "Operators said the threshold changes how they plan for "
        "still, hot evenings, because a tenth is large enough to "
        "retire the least efficient peakers from the plan. One "
        "market's milestone is also one market's weather and build "
        "out; other grids are years behind this one. The trend it "
        "marks, batteries moving from experiment to infrastructure, "
        "has been visible in the construction figures for some time.",
    "Island states win a binding loss-and-damage payout mechanism":
        "Small island states secured a binding mechanism that pays "
        "out automatically after extreme weather events, converting "
        "a decade of negotiation into an operating fund with "
        "pre-agreed triggers. The automatic trigger is the substance "
        "of the win: previous arrangements required fresh appeals "
        "and pledges after each disaster, which arrived late or not "
        "at all. A payout that follows the weather data removes the "
        "politics from the timing, though not from the fund's size, "
        "which is set by contributors and will be argued over at "
        "every replenishment. For the states that won it, the "
        "mechanism changes recovery planning from fundraising to "
        "budgeting.",
    "Parliament enacts a comprehensive digital privacy law":
        "Parliament passed a comprehensive digital privacy law "
        "giving residents deletion and portability rights over their "
        "data, with enforcement handed to a new regulator funded "
        "from fines. The law replaces a patchwork of sector rules "
        "with one framework, and its rights apply to every firm "
        "handling residents' data, including firms based elsewhere. "
        "Statutes like this one tend to outlast the parliaments that "
        "pass them: the regulator, once staffed, becomes a permanent "
        "feature firms must design around. The open questions are "
        "practical ones the text leaves to the regulator, including "
        "how quickly deletion requests must be honored and how the "
        "fines scale for repeat offenders. Companies have a "
        "transition period before enforcement begins.",
    "Electoral commission orders a full recount in a disputed region":
        "The electoral commission ordered a full recount of ballots "
        "in a disputed region after an audit found mismatched "
        "tallies, delaying certification of the national result by "
        "at least a week. A recount is a procedure, not an outcome: "
        "it can confirm the original count as easily as overturn "
        "it, and most recounts move totals by small margins. One "
        "outlet reports the mismatch affects 2 percent of ballots; "
        "the commission's statement says only 'a small number of "
        "precincts' without a figure, and that gap is why the "
        "recount's result, rather than its announcement, is the "
        "event that will matter. Until then, the national result is "
        "uncertified but not, on the published numbers, in doubt.",
    "City network agrees binding rules for short-term rentals":
        "A network of forty cities adopted binding shared rules for "
        "short-term rentals, including registration and night caps, "
        "in the first coordinated attempt to treat the platforms as "
        "one market. Cities have regulated rentals one at a time for "
        "years, and hosts responded by shifting listings across "
        "borders; shared rules are meant to close that gap. The "
        "rules bind the cities to enforce alike, which is the part "
        "networks like this usually fail at, since enforcement "
        "budgets are local and uneven. For residents the practical "
        "effect, if enforcement holds, is fewer whole-home listings "
        "in the capped districts. For the platforms it is one rule "
        "book instead of forty.",
}


# The tier each fixture outlet carries, on the same scale as the
# pipeline's curated feed list (1 = the institution itself publishing
# its own material, 2 = major outlet, 3 = specialist). The journals
# are tier 1: they publish the research the story reports. Emitted on
# every link, as the pipeline emits it, so source labels in the demo
# rest on the same data a live run would carry.
SOURCE_TIERS = {
    "Nature": 1,
    "Science": 1,
    "Reuters": 2,
    "Associated Press": 2,
    "BBC News": 2,
    "The Guardian": 2,
    "Al Jazeera": 2,
    "NPR": 2,
    "STAT": 2,
    "Ars Technica": 2,
    "Bloomberg": 3,
    "Financial Times": 3,
    "Sky & Telescope": 3,
}


def build_event(i, row):
    (headline, summary, differ, scale, permanence, domains, hours_ago,
     sources, arc_id, summary_kind, lineages) = row
    composite = (scale + permanence) / 2
    assert abs(composite * 2 - round(composite * 2)) < 1e-9, headline
    links = [
        {
            "source": name,
            "url": f"https://fixture.example/articles/{slug}",
            "title": headline,
            "tier": SOURCE_TIERS[name],
        }
        for name, slug in sources
    ]
    when = NOW - timedelta(hours=hours_ago)
    outlet_count = len(sources)
    lineage_count = outlet_count if lineages is None else lineages
    assert 1 <= lineage_count <= outlet_count, headline
    return {
        "id": f"fixture-{i:02d}",
        "headline": headline,
        "consensus_summary": summary,
        "summary_long": SUMMARY_LONG[headline],
        "sources_differ": differ,
        "scale": scale,
        "permanence": permanence,
        "composite": round(composite, 1),
        "pre_score": round(composite - 0.3, 1),
        "score_flags": [],
        "summary_kind": summary_kind,
        "scored_by": "fixture",
        "domains": domains,
        "source_count": outlet_count,
        "outlet_count": outlet_count,
        "lineage_count": lineage_count,
        "single_source": lineage_count == 1,
        # Same rule as pipeline cluster.coverage_flags, restated for the
        # fixture: fresh (12 hours or less), composite at or above 6.0,
        # and at most two independent reports behind it.
        "early_developing": bool(
            hours_ago <= 12 and composite >= 6.0 and lineage_count <= 2
        ),
        "sources": [name for name, _ in sources],
        "links": links,
        "primary_link": links[0]["url"],
        "story_arc_id": arc_id,
        "score_history": [
            {
                "at": when.isoformat().replace("+00:00", "Z"),
                "scale": scale,
                "permanence": permanence,
                "composite": round(composite, 1),
            }
        ],
        "event_date": when.isoformat().replace("+00:00", "Z"),
    }


def load_feed_list():
    """The active feed list, read from the pipeline's own feeds module
    so the fixture stats name the same sources a real run would. Falls
    back to the fixture events' own outlets if that file is missing."""
    feeds_path = ROOT / "app" / "src" / "pipeline" / "feeds.py"
    try:
        spec = importlib.util.spec_from_file_location("fixture_feeds", feeds_path)
        module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
        return [
            {
                "name": feed.name,
                "domain": feed.domain,
                "language": feed.language,
            }
            for feed in module.FEEDS
        ]
    except Exception:
        seen = {}
        for row in EVENTS:
            for name, _slug in row[7]:
                seen.setdefault(name, row[5][0])
        return [
            {"name": name, "domain": domain, "language": "en"}
            for name, domain in seen.items()
        ]


def build_stats(events):
    """The pipeline stats shape, computed from the fixture events the
    same way run.build_stats computes it: an event counts once in each
    domain it carries, and above the bar means a composite at or above
    the default bar."""
    domains = []
    for domain in DOMAINS:
        published = [e for e in events if domain in e["domains"]]
        domains.append(
            {
                "domain": domain,
                "raw_items": RAW_ITEMS[domain],
                "events_published": len(published),
                "above_bar": sum(
                    1 for e in published if e["composite"] >= DEFAULT_BAR
                ),
            }
        )
    return {
        "product": "see PRODUCT_NAME in pipeline config",
        "generated_at": NOW.isoformat().replace("+00:00", "Z"),
        "fixture": True,
        "default_bar": DEFAULT_BAR,
        "domains": domains,
        "totals": {
            "raw_items": sum(RAW_ITEMS.values()),
            "events_published": len(events),
            "above_bar": sum(
                1 for e in events if e["composite"] >= DEFAULT_BAR
            ),
        },
        "feeds": load_feed_list(),
    }


def main():
    events = [build_event(i + 1, row) for i, row in enumerate(EVENTS)]
    # The Phase III readout was first judged on an early single report
    # and re-judged once the full results were corroborated: its score
    # history carries both judgments.
    for e in events:
        if e["headline"].startswith("Phase III readout"):
            first_at = (
                datetime.fromisoformat(e["event_date"].replace("Z", "+00:00"))
                - timedelta(days=2)
            )
            e["score_history"] = [
                {
                    "at": first_at.isoformat().replace("+00:00", "Z"),
                    "scale": 5.5,
                    "permanence": 4.5,
                    "composite": 5.0,
                },
                e["score_history"][0],
            ]
    arcs = []
    for arc in ARCS:
        arc = dict(arc)
        arc_events = [e for e in events if e["story_arc_id"] == arc["id"]]
        arc["created_at"] = min(e["event_date"] for e in arc_events)
        arc["updated_at"] = max(e["event_date"] for e in arc_events)
        if arc["status"] == "resolved":
            arc["resolved_at"] = max(e["event_date"] for e in arc_events)
        headline = max(arc_events, key=lambda e: e["composite"])
        arc["headline_event_id"] = headline["id"]
        arc["score_history"] = headline["score_history"]
        arcs.append(arc)
    feed = {
        "product": "see PRODUCT_NAME in pipeline config",
        "generated_at": NOW.isoformat().replace("+00:00", "Z"),
        "fixture": True,
        "note": "FIXTURE DATA for local development. All events, outlets, "
                "and URLs are invented; do not publish.",
        "events": events,
        "story_arcs": arcs,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(feed, indent=1, ensure_ascii=False) + "\n")
    print(f"wrote {OUT}: {len(events)} events, {len(arcs)} arcs")
    stats = build_stats(events)
    STATS_OUT.write_text(json.dumps(stats, indent=1, ensure_ascii=False) + "\n")
    print(f"wrote {STATS_OUT}: {len(stats['domains'])} domains, "
          f"{len(stats['feeds'])} feeds")


if __name__ == "__main__":
    main()
