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
and one extractive-summary event. Behind those 32 sits the archive
backfill (owner ruling, 2026-11-30: the archive needed more depth):
118 further invented events reaching back about six months, scored
more sparsely than the recent window, only three of them at 8.0 and
none above it, so the Archive page and the all time views rest on a
long, mostly quiet record. Dates are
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


# --- Archive backfill ---------------------------------------------------
# Owner ruling, 2026-11-30: the archive needed backfilling beyond the
# six weeks the showcase window covers. These 118 invented events run
# from about six months ago up to where the window above begins (its
# oldest event sits 40 days back; the backfill starts at 42). Same
# tuple shape as EVENTS. The scoring runs sparser than the recent
# window on purpose: 23 of the 118 clear the 5.5 bar, three reach 8.0,
# and none goes above 8.0, because a long archive in which most days
# are quiet is the record the calibration promises. The existing 32
# events keep their ids (fixture-01 to fixture-32); backfill events
# are appended after them in main(), so their ids follow on.
BACKFILL_EVENTS = [
    # --- About six months ago -------------------------------------------
    ("Nations sign the first binding treaty banning autonomous weapons",
     "More than sixty states signed a treaty banning weapons that select "
     "and engage targets without human control, the first binding "
     "international agreement on autonomous weapons, with verification "
     "inspections to begin next year.",
     [{"type": "fact",
       "text": "One outlet counts 64 signatories; the depositary's "
               "published list names 61 states."}],
     8.0, 8.0, ["Geopolitics"], 24 * 181 + 10,
     [("Reuters", "autonomy-treaty"), ("BBC News", "autonomy-treaty-bbc"),
      ("Al Jazeera", "autonomy-treaty-aj"),
      ("The Guardian", "autonomy-treaty-guardian")],
     None, "llm", None),
    ("First recipient of a gene-edited pig kidney leaves hospital well",
     "The first person to receive a kidney from a gene-edited pig left "
     "hospital two months after the transplant, with the organ "
     "functioning and no sign of rejection, in a milestone for "
     "cross-species transplantation.",
     None, 7.0, 8.0, ["Science & Medicine"], 24 * 178 + 6,
     [("Nature", "pig-kidney-nature"), ("STAT", "pig-kidney-stat"),
      ("BBC News", "pig-kidney-bbc")],
     None, "llm", None),
    ("Euro area ministers agree a shared deposit insurance scheme",
     "Finance ministers of the euro area agreed to pool deposit "
     "insurance across the bloc, completing a banking union project "
     "debated for over a decade and meant to stop bank runs from "
     "following national borders.",
     None, 6.5, 5.5, ["Macroeconomics"], 24 * 175 + 14,
     [("Financial Times", "deposit-insurance-ft"),
      ("Reuters", "deposit-insurance-reuters"),
      ("Bloomberg", "deposit-insurance-bb")],
     None, "llm", None),
    ("North Sea wind auction clears at the lowest prices yet recorded",
     "An auction for offshore wind sites in the North Sea cleared at "
     "record low prices, with developers bidding down support payments "
     "as turbine costs fall and supply chains mature.",
     None, 5.5, 5.5, ["Climate & Energy"], 24 * 172 + 9,
     [("The Guardian", "wind-auction"), ("Bloomberg", "wind-auction-bb")],
     None, "llm", None),
    ("Supreme court upholds the right to repair law against industry challenge",
     "The supreme court upheld a law requiring manufacturers to sell "
     "parts and manuals for the products they make, rejecting an "
     "industry challenge and settling the law's future after three "
     "years of litigation.",
     None, 6.0, 5.0, ["Policy & Law"], 24 * 169 + 16,
     [("Reuters", "repair-law-reuters"), ("The Guardian", "repair-law"),
      ("NPR", "repair-law-npr")],
     None, "llm", None),
    ("Two states reopen their shared embassy after a six year closure",
     "Two neighboring states reopened their embassies in each other's "
     "capitals after a six year closure, restoring direct diplomatic "
     "channels that had been cut during a dispute over fishing rights.",
     None, 5.0, 5.0, ["Geopolitics"], 24 * 167 + 8,
     [("BBC News", "embassy-reopens"), ("Al Jazeera", "embassy-reopens-aj")],
     None, "llm", None),
    ("Browser makers agree to phase out third party tracking cookies by 2028",
     "The makers of the major web browsers agreed a shared timetable to "
     "end third party tracking cookies by 2028, closing a practice the "
     "advertising industry has relied on for two decades.",
     None, 5.5, 4.5, ["AI & Technology"], 24 * 165 + 11,
     [("Ars Technica", "cookie-phaseout"), ("Reuters", "cookie-reuters")],
     None, "llm", None),
    ("Large trial finds vitamin D supplements do not prevent fractures",
     "A trial of more than twenty thousand adults found that vitamin D "
     "supplements did not reduce fractures in generally healthy people, "
     "adding weight to guidance that routine supplementation is "
     "unnecessary for most.",
     None, 4.5, 5.5, ["Science & Medicine"], 24 * 163 + 15,
     [("Nature", "vitamin-d-trial"), ("STAT", "vitamin-d-stat")],
     None, "llm", None),
    ("Regional development bank raises its lending ceiling by a fifth",
     "A regional development bank raised its lending ceiling by twenty "
     "percent, freeing funds for infrastructure loans its governors "
     "said would go mainly to water and power projects.",
     None, 5.0, 4.0, ["Macroeconomics"], 24 * 161 + 7,
     [("Financial Times", "dev-bank-ceiling"),
      ("Reuters", "dev-bank-reuters")],
     None, "llm", None),
    ("Transit agency takes delivery of its last diesel bus",
     "A metropolitan transit agency took delivery of its final diesel "
     "bus, completing a fleet plan under which every replacement from "
     "now on will be electric or hydrogen powered.",
     None, 4.5, 4.5, ["Climate & Energy"], 24 * 159 + 13,
     [("The Guardian", "last-diesel-bus"), ("NPR", "diesel-bus-npr")],
     None, "llm", None),
    ("Parliament requires plain language in all public contracts",
     "Parliament passed a law requiring public contracts to be written "
     "in plain language, with a readability standard agencies must meet "
     "before a contract can be signed.",
     None, 4.0, 5.0, ["Policy & Law"], 24 * 158 + 10,
     [("The Guardian", "plain-language-law"),
      ("Reuters", "plain-language-reuters")],
     None, "llm", None),
    ("Island nation signs a fishing access deal with its former colonial power",
     "An island nation signed a five year fishing access agreement with "
     "its former colonial power, settling fees and quotas that had been "
     "disputed since independence.",
     None, 4.5, 3.5, ["Geopolitics"], 24 * 156 + 5,
     [("Al Jazeera", "fishing-deal-aj"), ("BBC News", "fishing-deal-bbc")],
     None, "llm", None),
    ("University consortium releases an open archive of historical newspapers",
     "A consortium of universities released a searchable open archive of "
     "historical newspapers spanning two centuries, digitized from "
     "collections that were previously available only on microfilm.",
     None, 4.0, 4.0, ["AI & Technology"], 24 * 155 + 17,
     [("Ars Technica", "newspaper-archive"), ("NPR", "newspaper-npr")],
     None, "llm", None),
    ("Study finds microplastic particles in most bottled water samples",
     "Researchers found microplastic particles in the large majority of "
     "bottled water samples they tested, at levels they described as "
     "low, with the health significance still unknown.",
     [{"type": "interpretation",
       "text": "Coverage differs on the takeaway: some outlets stress "
               "that particles were found almost everywhere; the "
               "researchers stress that no harm at these levels has "
               "been shown."}],
     3.5, 4.5, ["Science & Medicine"], 24 * 154 + 12,
     [("Science", "microplastics-study"), ("The Guardian", "microplastics")],
     None, "llm", None),
    ("Grain prices ease after a larger than expected harvest forecast",
     "Global grain prices eased after forecasters raised their harvest "
     "estimates for the coming season, citing good rains across two of "
     "the largest exporting regions.",
     None, 4.0, 3.0, ["Macroeconomics"], 24 * 183 + 9,
     [("Reuters", "grain-prices-reuters"), ("Bloomberg", "grain-prices-bb")],
     None, "extractive", None),
    ("Town completes its switch to warm spectrum street lighting",
     "A town completed a three year programme replacing its streetlights "
     "with warm spectrum lamps, which its council said cut light "
     "pollution and energy use at the same time.",
     None, 3.5, 3.5, ["Climate & Energy"], 24 * 180 + 19,
     [("The Guardian", "street-lighting"), ("NPR", "street-lighting-npr")],
     None, "llm", None),
    ("Court dismisses a challenge to the new lobbying register",
     "A court dismissed a challenge to the new lobbying register, "
     "ruling that disclosure requirements for paid advocates do not "
     "breach free expression protections.",
     None, 3.0, 4.0, ["Policy & Law"], 24 * 177 + 8,
     [("Reuters", "lobbying-register"), ("Associated Press", "lobbying-ap")],
     None, "llm", None),
    ("Leaders agree to hold a summit on regional water sharing next spring",
     "Leaders of four states sharing a river basin agreed to meet next "
     "spring for a summit on water sharing, their first such meeting in "
     "seven years.",
     None, 3.5, 2.5, ["Geopolitics"], 24 * 174 + 14,
     [("Al Jazeera", "water-summit-aj"), ("Associated Press", "water-summit-ap")],
     None, "llm", None),
    ("Messaging app tests disappearing messages as a default for group chats",
     "A widely used messaging app began testing disappearing messages as "
     "the default in group chats, a change it said reflects how people "
     "already use the feature.",
     None, 3.0, 3.0, ["AI & Technology"], 24 * 171 + 20,
     [("Ars Technica", "disappearing-messages"), ("BBC News", "messages-bbc")],
     None, "llm", None),
    ("Researchers publish the genome of an endangered frog species",
     "Researchers published the full genome of an endangered frog "
     "species, a reference they said will help breeding programmes "
     "avoid inbreeding in the remaining population.",
     None, 2.5, 3.5, ["Science & Medicine"], 24 * 168 + 6,
     [("Science", "frog-genome"), ("Nature", "frog-genome-nature")],
     None, "llm", None),
    ("Central bank holds rates steady for a third consecutive meeting",
     "The central bank held its benchmark rate steady for a third "
     "meeting, saying inflation is easing slowly and that it wants more "
     "evidence before moving in either direction.",
     None, 3.0, 2.0, ["Macroeconomics"], 24 * 166 + 15,
     [("Bloomberg", "rates-held-bb"), ("Reuters", "rates-held-reuters")],
     None, "llm", None),
    ("Utility reports a small fall in household energy use",
     "A large utility reported that household energy use fell slightly "
     "last year, a decline it attributed to milder weather and more "
     "efficient appliances.",
     None, 2.5, 2.5, ["Climate & Energy"], 24 * 162 + 11,
     [("Bloomberg", "energy-use-bb"), ("The Guardian", "energy-use")],
     None, "llm", None),
    ("Council votes to rename a square after a former mayor",
     "A city council voted to rename a central square after a former "
     "mayor, ending a local debate that had run, on and off, for most "
     "of a decade.",
     None, 2.0, 3.0, ["Policy & Law"], 24 * 160 + 9,
     [("NPR", "square-rename-npr"), ("The Guardian", "square-rename")],
     None, "llm", None),
    ("Astronomers expect a bright meteor shower this weekend",
     "Astronomers say a meteor shower peaking this weekend could be the "
     "brightest in several years if skies are clear, as the Earth "
     "passes through a dense part of the comet's trail.",
     None, 2.5, 1.5, ["Science & Medicine"], 24 * 157 + 18,
     [("Sky & Telescope", "meteor-shower")],
     None, "llm", None),
    # --- About five months ago ------------------------------------------
    ("Two states sign a peace agreement ending a twelve year border conflict",
     "Two states signed a peace agreement ending a border conflict that "
     "has flared on and off for twelve years, withdrawing heavy weapons "
     "from the frontier and reopening two crossings.",
     [{"type": "framing",
       "text": "Most coverage leads on the signing ceremony; regional "
               "outlets stress that the hardest clause, on water from "
               "the shared river, was deferred to a later protocol."}],
     7.5, 6.5, ["Geopolitics"], 24 * 150 + 10,
     [("Reuters", "peace-agreement-reuters"), ("BBC News", "peace-agreement-bbc"),
      ("Al Jazeera", "peace-agreement-aj")],
     None, "llm", None),
    ("Last coal plant in a major economy closes ahead of schedule",
     "A major economy closed its last coal fired power station two "
     "years ahead of its own deadline, ending a century and a half of "
     "coal power in the country that built the first such plant.",
     None, 7.0, 7.0, ["Climate & Energy", "Geopolitics"], 24 * 147 + 8,
     [("The Guardian", "last-coal-plant"), ("Reuters", "last-coal-reuters"),
      ("BBC News", "last-coal-bbc")],
     None, "llm", None),
    ("Universal flu vaccine passes its first large efficacy trial",
     "A vaccine designed to protect against all influenza strains passed "
     "its first large efficacy trial, cutting confirmed flu cases by "
     "more than half across two seasons and several circulating strains.",
     None, 6.5, 6.5, ["Science & Medicine"], 24 * 144 + 13,
     [("Nature", "flu-vaccine-nature"), ("STAT", "flu-vaccine-stat"),
      ("Reuters", "flu-vaccine-reuters")],
     None, "llm", None),
    ("Regulators on three continents adopt shared rules for AI model audits",
     "Regulators on three continents adopted a shared framework for "
     "auditing large AI models, agreeing common tests for safety and "
     "bias that audited firms can run once and report everywhere.",
     None, 6.0, 6.0, ["AI & Technology"], 24 * 141 + 16,
     [("Ars Technica", "ai-audits"), ("Bloomberg", "ai-audits-bb"),
      ("Reuters", "ai-audits-reuters")],
     None, "llm", None),
    ("Two central banks agree a standing currency swap line",
     "Two central banks made their emergency currency swap line "
     "permanent, a backstop that lets each lend the other's currency to "
     "its banks during market stress.",
     None, 5.5, 5.5, ["Macroeconomics"], 24 * 139 + 7,
     [("Financial Times", "swap-line-ft"), ("Bloomberg", "swap-line-bb")],
     None, "llm", None),
    ("Legislature votes to raise the minimum wage over three years",
     "The legislature voted to raise the minimum wage in three steps "
     "over three years, a compromise between unions that wanted a "
     "faster rise and employers that wanted none.",
     None, 5.0, 5.0, ["Policy & Law"], 24 * 137 + 12,
     [("The Guardian", "minimum-wage"), ("NPR", "minimum-wage-npr"),
      ("Reuters", "minimum-wage-reuters")],
     None, "llm", None),
    ("Regional bloc admits a new observer state",
     "A regional bloc admitted a new observer state, a status that "
     "carries no vote but opens the door to trade talks the observer "
     "has sought for years.",
     None, 5.0, 5.0, ["Geopolitics"], 24 * 135 + 9,
     [("Al Jazeera", "observer-state-aj"), ("Associated Press", "observer-ap")],
     None, "llm", None),
    ("Blood test for early Alzheimer's clears its validation study",
     "A blood test for early Alzheimer's disease cleared a large "
     "validation study, matching far more expensive brain scans closely "
     "enough that regulators are expected to consider approval this year.",
     None, 5.0, 5.0, ["Science & Medicine"], 24 * 133 + 15,
     [("STAT", "alz-blood-test-stat"), ("Nature", "alz-blood-test-nature")],
     None, "llm", None),
    ("Insurers publish the first standard for climate risk disclosure",
     "A group of large insurers published the first shared standard for "
     "disclosing climate risk in their portfolios, giving investors a "
     "common way to compare exposure.",
     None, 4.5, 5.5, ["Climate & Energy"], 24 * 131 + 6,
     [("Bloomberg", "climate-disclosure-bb"),
      ("Financial Times", "climate-disclosure-ft")],
     None, "llm", None),
    ("Open speech model released for forty low resource languages",
     "Researchers released an open speech recognition model covering "
     "forty languages that commercial systems largely ignore, trained "
     "on radio archives donated by public broadcasters.",
     None, 4.5, 4.5, ["AI & Technology"], 24 * 129 + 11,
     [("Ars Technica", "speech-model"), ("The Guardian", "speech-model-guardian")],
     None, "llm", None),
    ("Housing starts rise for a second consecutive quarter",
     "Housing starts rose for a second quarter in a row, the first back "
     "to back increase in four years, driven by apartment building in "
     "the largest cities.",
     None, 4.0, 5.0, ["Macroeconomics"], 24 * 127 + 14,
     [("Bloomberg", "housing-starts-bb"), ("Reuters", "housing-starts-reuters")],
     None, "llm", None),
    ("City council bans single use plastics at municipal venues",
     "A city council voted to ban single use plastics at all municipal "
     "venues, from stadiums to libraries, with vendors given a year to "
     "switch suppliers.",
     None, 4.5, 3.5, ["Policy & Law"], 24 * 126 + 9,
     [("NPR", "plastics-ban-npr"), ("The Guardian", "plastics-ban")],
     None, "llm", None),
    ("Navies agree a code for unplanned encounters at sea",
     "Navies of nine states agreed a code of conduct for unplanned "
     "encounters at sea, setting distances and signals meant to keep "
     "chance meetings from becoming incidents.",
     None, 4.0, 4.0, ["Geopolitics"], 24 * 125 + 17,
     [("Reuters", "naval-code-reuters"), ("Associated Press", "naval-code-ap")],
     None, "llm", None),
    ("Trial finds a cheap blood pressure drug works as well as a newer one",
     "A head to head trial found that a decades old blood pressure drug "
     "costing pennies works as well as a newer patented alternative for "
     "most patients.",
     None, 3.5, 4.5, ["Science & Medicine"], 24 * 124 + 8,
     [("STAT", "bp-drug-stat"), ("Science", "bp-drug-science")],
     None, "llm", None),
    ("Farmers begin planting a drought tolerant maize variety at scale",
     "Farmers across a dry region began planting a drought tolerant "
     "maize variety at scale for the first time, after two seasons of "
     "small trials held yields through poor rains.",
     None, 3.5, 3.5, ["Climate & Energy"], 24 * 152 + 13,
     [("Al Jazeera", "maize-aj"), ("The Guardian", "maize-guardian")],
     None, "llm", None),
    ("Library network finishes digitizing its newspaper archive back to 1900",
     "A national library network finished digitizing its newspaper "
     "archive back to 1900, putting more than ten million pages online "
     "and free to search.",
     None, 3.0, 4.0, ["AI & Technology"], 24 * 149 + 10,
     [("NPR", "library-archive-npr"), ("Ars Technica", "library-archive")],
     None, "llm", None),
    ("Remittances to low income countries rise slightly",
     "Money sent home by migrant workers rose slightly last year, "
     "defying forecasts of a fall, with the largest increases on "
     "corridors into South Asia and East Africa.",
     None, 3.5, 2.5, ["Macroeconomics"], 24 * 146 + 16,
     [("Financial Times", "remittances-ft"), ("Reuters", "remittances-reuters")],
     None, "llm", None),
    ("Court rules officials cannot block critics on public accounts",
     "A court ruled that public officials who use social accounts for "
     "official business cannot block critics, treating the accounts as "
     "public forums under free expression law.",
     None, 3.0, 3.0, ["Policy & Law"], 24 * 143 + 7,
     [("Associated Press", "blocking-ruling-ap"),
      ("The Guardian", "blocking-ruling")],
     None, "llm", None),
    ("Direct flights resume between two capitals after a long suspension",
     "Direct flights resumed between two capitals for the first time in "
     "nine years, after the states restored the air services agreement "
     "suspended during their dispute.",
     None, 2.5, 3.5, ["Geopolitics"], 24 * 140 + 12,
     [("BBC News", "flights-resume-bbc"), ("Al Jazeera", "flights-resume-aj")],
     None, "llm", None),
    ("Study suggests regular napping may aid memory in older adults",
     "A study of older adults found that regular short naps were "
     "associated with better memory scores, an observational result the "
     "authors said needs a controlled trial to confirm.",
     None, 3.0, 2.0, ["Science & Medicine"], 24 * 138 + 15,
     [("Science", "napping-study"), ("NPR", "napping-npr")],
     None, "llm", None),
    ("Beach cleanup removes a record weight of plastic in a single day",
     "Volunteers removed a record weight of plastic from beaches in a "
     "single coordinated day, most of it fishing gear and bottles "
     "washed in over the winter.",
     None, 2.5, 2.5, ["Climate & Energy"], 24 * 136 + 9,
     [("The Guardian", "beach-cleanup"), ("BBC News", "beach-cleanup-bbc")],
     None, "extractive", None),
    ("Game studio places its classic catalogue in the public domain",
     "A game studio placed its classic catalogue in the public domain "
     "on its fortieth anniversary, releasing the source code for "
     "archivists and players to preserve.",
     None, 2.0, 3.0, ["AI & Technology"], 24 * 134 + 18,
     [("Ars Technica", "game-catalogue"), ("NPR", "game-catalogue-npr")],
     None, "llm", None),
    ("Stock index closes at a record for the third time this month",
     "The main stock index closed at a record high for the third time "
     "this month, extending a run driven by bank and energy shares.",
     None, 2.5, 1.5, ["Macroeconomics"], 24 * 130 + 11,
     [("Bloomberg", "index-record-bb"), ("Financial Times", "index-record-ft")],
     None, "llm", None),
    ("Town adopts a four day week for its own offices",
     "A town council adopted a four day week for its own staff, saying "
     "a trial period kept services running while cutting overtime costs.",
     None, 2.0, 2.0, ["Policy & Law"], 24 * 128 + 8,
     [("NPR", "four-day-week-npr"), ("BBC News", "four-day-week-bbc")],
     None, "llm", None),
    # --- About four months ago ------------------------------------------
    ("World health body declares guinea worm disease eradicated",
     "The world health body declared guinea worm disease eradicated, "
     "only the second human disease ever wiped out, after three years "
     "with no confirmed cases anywhere.",
     [{"type": "fact",
       "text": "Coverage agrees on the declaration; outlets differ on "
               "the count of final cases, with one reporting three "
               "suspected cases still under review at the announcement."}],
     8.0, 8.0, ["Science & Medicine"], 24 * 120 + 9,
     [("BBC News", "guinea-worm-bbc"), ("Reuters", "guinea-worm-reuters"),
      ("STAT", "guinea-worm-stat"), ("The Guardian", "guinea-worm-guardian")],
     None, "llm", None),
    ("Nuclear states agree to resume on site weapons inspections",
     "The major nuclear states agreed to resume on site inspections of "
     "each other's arsenals after a four year suspension, restoring the "
     "verification at the heart of their arms control treaty.",
     None, 7.0, 7.0, ["Geopolitics"], 24 * 117 + 14,
     [("Reuters", "inspections-reuters"), ("Associated Press", "inspections-ap"),
      ("BBC News", "inspections-bbc")],
     None, "llm", None),
    ("Countries agree a global levy on shipping emissions",
     "Maritime nations agreed the first global levy on shipping "
     "emissions, charging large vessels per tonne of carbon and "
     "directing the revenue to greener fuels and port upgrades.",
     None, 6.5, 5.5, ["Climate & Energy"], 24 * 114 + 11,
     [("The Guardian", "shipping-levy"), ("Reuters", "shipping-levy-reuters"),
      ("Bloomberg", "shipping-levy-bb")],
     None, "llm", None),
    ("Appeals court rules AI generated works cannot be copyrighted",
     "An appeals court ruled that works generated entirely by AI cannot "
     "be copyrighted, while leaving protection in place for works with "
     "substantial human authorship.",
     None, 6.0, 5.0, ["Policy & Law", "AI & Technology"], 24 * 111 + 16,
     [("Ars Technica", "ai-copyright"), ("Reuters", "ai-copyright-reuters"),
      ("The Guardian", "ai-copyright-guardian")],
     None, "llm", None),
    ("Development banks agree to forgive a tranche of climate debt",
     "A group of development banks agreed to forgive a tranche of debt "
     "for states hit by climate disasters, the first time forgiveness "
     "rather than rescheduling was offered at this scale.",
     None, 5.5, 5.5, ["Macroeconomics"], 24 * 109 + 8,
     [("Financial Times", "climate-debt-ft"), ("Al Jazeera", "climate-debt-aj")],
     None, "llm", None),
    ("New dengue vaccine shows strong results in adolescents",
     "A new dengue vaccine showed strong protection in a trial of "
     "adolescents in endemic countries, where the mosquito borne "
     "disease hospitalizes hundreds of thousands each year.",
     None, 5.0, 5.0, ["Science & Medicine"], 24 * 107 + 13,
     [("Nature", "dengue-vaccine-nature"), ("STAT", "dengue-vaccine-stat")],
     None, "llm", None),
    ("Chipmaker announces a fabrication plant powered entirely by geothermal energy",
     "A chipmaker announced it will build its next fabrication plant "
     "beside a geothermal field, running the energy hungry facility "
     "entirely on geothermal power.",
     None, 4.5, 5.5, ["AI & Technology"], 24 * 105 + 7,
     [("Ars Technica", "geothermal-fab"), ("Bloomberg", "geothermal-fab-bb")],
     None, "llm", None),
    ("States agree a convention to protect undersea cables",
     "Coastal states agreed a convention to protect undersea cables, "
     "setting rules for repair access and penalties for deliberate "
     "damage to the lines that carry most intercontinental data.",
     None, 5.0, 5.0, ["Geopolitics"], 24 * 103 + 15,
     [("Reuters", "cable-convention-reuters"), ("BBC News", "cable-convention-bbc"),
      ("Associated Press", "cable-convention-ap")],
     None, "llm", 2),
    ("River basin states agree drought year water sharing rules",
     "States sharing a major river basin agreed rules for dividing "
     "water in drought years, replacing ad hoc emergency deals that had "
     "repeatedly broken down.",
     None, 4.5, 4.5, ["Climate & Energy"], 24 * 101 + 10,
     [("Al Jazeera", "drought-rules-aj"), ("Reuters", "drought-rules-reuters")],
     None, "llm", None),
    ("Parliament votes to lower the voting age to sixteen",
     "Parliament voted to lower the voting age to sixteen for national "
     "elections, a change supporters said matches the age at which "
     "citizens can work and pay taxes.",
     None, 4.0, 5.0, ["Policy & Law"], 24 * 99 + 12,
     [("The Guardian", "voting-age"), ("BBC News", "voting-age-bbc")],
     None, "llm", None),
    ("Average cost of sending money home falls below three percent",
     "The average cost of sending remittances fell below three percent "
     "for the first time, meeting a long standing international target "
     "as digital services undercut bank fees.",
     None, 4.5, 3.5, ["Macroeconomics"], 24 * 97 + 6,
     [("Financial Times", "remittance-cost-ft"),
      ("Reuters", "remittance-cost-reuters")],
     None, "llm", None),
    ("Hospital network adopts a sepsis early warning system",
     "A hospital network adopted an early warning system for sepsis "
     "across its wards, after a pilot cut the time from first signs to "
     "antibiotics by a third.",
     None, 4.0, 4.0, ["Science & Medicine"], 24 * 96 + 14,
     [("STAT", "sepsis-system-stat"), ("BBC News", "sepsis-system-bbc")],
     None, "llm", None),
    ("Passkey standard reaches final approval",
     "The standards body gave final approval to the passkey "
     "specification, completing the technical work behind the password "
     "replacement already shipping in major platforms.",
     None, 3.5, 4.5, ["AI & Technology"], 24 * 95 + 9,
     [("Ars Technica", "passkey-standard"), ("Reuters", "passkey-reuters")],
     None, "llm", None),
    ("Border towns reopen a weekly market closed since the pandemic",
     "Two border towns reopened their weekly cross border market for "
     "the first time since the pandemic, restoring a trade that "
     "supported hundreds of small traders on both sides.",
     None, 3.5, 3.5, ["Geopolitics"], 24 * 94 + 17,
     [("Al Jazeera", "border-market-aj"), ("NPR", "border-market-npr")],
     None, "llm", None),
    ("Mangrove planting programme passes a million hectares",
     "A coastal planting programme passed a million hectares of "
     "restored mangroves, which its coordinators said now protect "
     "shorelines used by some forty million people.",
     None, 3.0, 4.0, ["Climate & Energy"], 24 * 122 + 11,
     [("The Guardian", "mangroves"), ("Al Jazeera", "mangroves-aj")],
     None, "llm", None),
    ("Regulator fines a data broker for selling location data",
     "A privacy regulator fined a data broker for selling location data "
     "gathered from apps without consent, its largest penalty against "
     "the trade so far.",
     None, 3.5, 2.5, ["Policy & Law"], 24 * 119 + 8,
     [("Reuters", "data-broker-reuters"), ("Ars Technica", "data-broker")],
     None, "llm", None),
    ("Coffee prices steady after two volatile seasons",
     "Coffee prices steadied after two volatile seasons, as a good "
     "harvest in the largest producing country eased fears of a third "
     "year of shortages.",
     None, 3.0, 3.0, ["Macroeconomics"], 24 * 116 + 13,
     [("Bloomberg", "coffee-prices-bb"), ("Financial Times", "coffee-prices-ft")],
     None, "llm", None),
    ("Zoo breeds an endangered tortoise for the first time",
     "A zoo bred one of the world's rarest tortoises for the first "
     "time in captivity, hatching three young from a pair assembled a "
     "decade ago.",
     None, 2.5, 3.5, ["Science & Medicine"], 24 * 113 + 10,
     [("BBC News", "tortoise-bbc"), ("Science", "tortoise-science")],
     None, "llm", None),
    ("Social platform tests a chronological feed as the default",
     "A large social platform began testing a chronological feed as the "
     "default for new accounts, reversing a decade of algorithmic "
     "ordering for that group.",
     None, 3.0, 2.0, ["AI & Technology"], 24 * 110 + 15,
     [("Ars Technica", "chronological-feed"),
      ("The Guardian", "chronological-feed-guardian")],
     None, "llm", None),
    ("School district completes solar panels on forty roofs",
     "A school district completed solar installations on forty school "
     "roofs, a programme its board said will cover a third of the "
     "district's electricity use.",
     None, 2.5, 2.5, ["Climate & Energy"], 24 * 108 + 7,
     [("NPR", "school-solar-npr"), ("The Guardian", "school-solar")],
     None, "llm", None),
    ("Former rival teams play a friendly football match",
     "National football teams from two former rival states played a "
     "friendly match, the first meeting between the sides in twenty "
     "years, arranged as part of their thaw.",
     None, 2.0, 3.0, ["Geopolitics"], 24 * 106 + 12,
     [("BBC News", "friendly-match-bbc"), ("Al Jazeera", "friendly-match-aj")],
     None, "llm", None),
    ("National library system abolishes late fines",
     "A national library system abolished late fines across all its "
     "branches, saying the charges kept the poorest readers away "
     "without bringing books back faster.",
     None, 2.5, 1.5, ["Policy & Law"], 24 * 104 + 9,
     [("NPR", "library-fines-npr"), ("The Guardian", "library-fines")],
     None, "llm", None),
    ("New banknotes enter circulation with tactile features",
     "New banknotes entered circulation with tactile features for blind "
     "users and a design drawn from a public competition, replacing a "
     "series in use for thirty years.",
     None, 2.0, 2.0, ["Macroeconomics"], 24 * 100 + 14,
     [("Reuters", "banknotes-reuters"), ("BBC News", "banknotes-bbc")],
     None, "llm", None),
    ("Observatory opens a new public viewing dome",
     "A mountain observatory opened a new public viewing dome, "
     "restoring night sessions that had been suspended since its old "
     "telescope was retired.",
     None, 1.5, 2.5, ["Science & Medicine"], 24 * 98 + 18,
     [("Sky & Telescope", "viewing-dome"), ("NPR", "viewing-dome-npr")],
     None, "llm", None),
    # --- About three months ago -----------------------------------------
    ("Arctic states sign a binding pact on shipping and oil spills",
     "The Arctic states signed a binding pact on shipping safety and "
     "oil spill response in northern waters, the first agreement "
     "covering the routes opening as the ice retreats.",
     None, 7.5, 6.5, ["Geopolitics", "Climate & Energy"], 24 * 90 + 10,
     [("Reuters", "arctic-pact-reuters"), ("BBC News", "arctic-pact-bbc"),
      ("Al Jazeera", "arctic-pact-aj")],
     None, "llm", None),
    ("First treatment for a fatal childhood disease wins approval",
     "Regulators approved the first treatment for a fatal childhood "
     "genetic disease, a one time therapy that in trials let most "
     "treated children reach milestones the disease had made impossible.",
     [{"type": "fact",
       "text": "Trial coverage reports the share of children meeting "
               "the main milestone as between 60 and 75 percent, "
               "depending on the age group counted."}],
     7.0, 7.0, ["Science & Medicine"], 24 * 87 + 8,
     [("Nature", "childhood-therapy-nature"), ("STAT", "childhood-therapy-stat"),
      ("Reuters", "childhood-therapy-reuters")],
     None, "llm", None),
    ("Finance ministers set a start date for the global minimum corporate tax",
     "Finance ministers agreed the date the global minimum corporate "
     "tax takes effect, ending years of negotiation over how to stop "
     "large firms booking profits in low tax jurisdictions.",
     None, 6.0, 6.0, ["Macroeconomics"], 24 * 84 + 13,
     [("Financial Times", "minimum-tax-ft"), ("Reuters", "minimum-tax-reuters"),
      ("Bloomberg", "minimum-tax-bb")],
     None, "llm", None),
    ("Bloc adopts binding rules for biometric identification in public",
     "A bloc of states adopted binding rules restricting biometric "
     "identification in public spaces, banning real time mass scanning "
     "while allowing narrow exceptions for serious crime.",
     None, 5.5, 5.5, ["AI & Technology", "Policy & Law"], 24 * 81 + 16,
     [("The Guardian", "biometric-rules"), ("Ars Technica", "biometric-rules-at"),
      ("Reuters", "biometric-rules-reuters")],
     None, "llm", None),
    ("Grid operator retires its last oil fired peaker plant",
     "A grid operator retired its last oil fired peaker plant, "
     "replacing the capacity kept for the busiest hours with batteries "
     "and demand response contracts.",
     None, 5.0, 5.0, ["Climate & Energy"], 24 * 79 + 7,
     [("Bloomberg", "peaker-plant-bb"), ("The Guardian", "peaker-plant")],
     None, "llm", None),
    ("Constitutional court strikes down a blanket data retention law",
     "The constitutional court struck down a law requiring providers to "
     "retain all customer data for a year, ruling the blanket "
     "collection disproportionate to its crime fighting aims.",
     None, 4.5, 5.5, ["Policy & Law"], 24 * 77 + 12,
     [("Reuters", "retention-law-reuters"), ("The Guardian", "retention-law")],
     None, "llm", None),
    ("Two states exchange ambassadors after a decade without them",
     "Two states exchanged ambassadors for the first time in a decade, "
     "completing a normalization process that began with trade talks "
     "two years ago.",
     None, 5.0, 5.0, ["Geopolitics"], 24 * 75 + 9,
     [("Associated Press", "ambassadors-ap"), ("BBC News", "ambassadors-bbc")],
     None, "llm", None),
    ("Million patient study links a common drug to lower dementia risk",
     "A study of more than a million patient records found that a "
     "common blood pressure drug was associated with lower dementia "
     "risk, an observational link its authors said justifies a trial.",
     [{"type": "interpretation",
       "text": "Some coverage presents the link as a reason to switch "
               "drugs; the study's authors and independent specialists "
               "stress it is an association that only a trial can settle."}],
     4.5, 4.5, ["Science & Medicine"], 24 * 73 + 15,
     [("STAT", "dementia-link-stat"), ("Science", "dementia-link-science")],
     None, "llm", None),
    ("Postal banks merge into a single public bank",
     "The country's postal banks merged into a single public bank, "
     "keeping branches in every town while combining their back "
     "offices and payment systems.",
     None, 4.0, 5.0, ["Macroeconomics"], 24 * 71 + 10,
     [("Financial Times", "postal-bank-ft"), ("Reuters", "postal-bank-reuters")],
     None, "llm", 1),
    ("Researchers release an open model for sign language translation",
     "Researchers released an open model that translates sign language "
     "to text in real time, trained with deaf communities who will "
     "govern its further development.",
     None, 4.5, 3.5, ["AI & Technology"], 24 * 70 + 14,
     [("Ars Technica", "sign-language-model"), ("BBC News", "sign-language-bbc")],
     None, "llm", None),
    ("Major insurer stops underwriting new coal projects",
     "A major insurer said it will stop underwriting new coal projects, "
     "joining a line of firms that have withdrawn cover from the sector "
     "over the past five years.",
     None, 4.0, 4.0, ["Climate & Energy"], 24 * 69 + 8,
     [("Bloomberg", "coal-insurance-bb"), ("Financial Times", "coal-insurance-ft")],
     None, "llm", None),
    ("Election officials adopt paper ballots across the country",
     "Election officials adopted paper ballots as the standard across "
     "the country, completing a shift meant to leave every vote with a "
     "record that can be recounted by hand.",
     None, 3.5, 4.5, ["Policy & Law"], 24 * 68 + 11,
     [("Associated Press", "paper-ballots-ap"), ("NPR", "paper-ballots-npr")],
     None, "llm", None),
    ("Ferry service resumes between two island states",
     "A ferry service between two island states resumed after an eight "
     "year gap, restoring the cheapest link for passengers and freight "
     "between the islands.",
     None, 3.5, 3.5, ["Geopolitics"], 24 * 67 + 17,
     [("Al Jazeera", "ferry-resumes-aj"), ("BBC News", "ferry-resumes-bbc")],
     None, "llm", None),
    ("Clinics adopt a shorter tuberculosis treatment course",
     "Clinics began adopting a tuberculosis treatment course half the "
     "usual length, after trials showed the shorter regimen cured as "
     "many patients with fewer dropouts.",
     None, 3.0, 4.0, ["Science & Medicine"], 24 * 66 + 6,
     [("STAT", "tb-course-stat"), ("The Guardian", "tb-course")],
     None, "llm", None),
    ("Unemployment falls to its lowest in a decade in a large economy",
     "Unemployment in a large economy fell to its lowest rate in a "
     "decade, with the strongest gains in the regions that had "
     "recovered slowest from the last downturn.",
     None, 3.5, 2.5, ["Macroeconomics"], 24 * 92 + 12,
     [("Bloomberg", "unemployment-bb"), ("Reuters", "unemployment-reuters")],
     None, "llm", None),
    ("National archive releases millions of declassified documents online",
     "A national archive released millions of declassified documents "
     "online, the largest single release in its history, covering "
     "diplomacy and science from the last century.",
     None, 3.0, 3.0, ["AI & Technology"], 24 * 89 + 9,
     [("Ars Technica", "declassified-archive"), ("NPR", "declassified-npr")],
     None, "llm", None),
    ("Wetland restoration project completes its first phase",
     "A wetland restoration project completed its first phase, "
     "reflooding farmland drained a century ago and recording the "
     "return of breeding birds within a season.",
     None, 2.5, 3.5, ["Climate & Energy"], 24 * 86 + 14,
     [("The Guardian", "wetland-restoration"), ("BBC News", "wetland-bbc")],
     None, "llm", None),
    ("Regulator opens a consultation on loot boxes in games",
     "A consumer regulator opened a consultation on loot boxes in video "
     "games, asking whether the paid random rewards should be treated "
     "as gambling.",
     None, 3.0, 2.0, ["Policy & Law"], 24 * 83 + 10,
     [("BBC News", "loot-boxes-bbc"), ("Ars Technica", "loot-boxes")],
     None, "llm", None),
    ("Two cities on different continents sign a twinning agreement",
     "Two port cities on different continents signed a twinning "
     "agreement, planning exchanges on flood defenses, the problem both "
     "were founded to fight.",
     None, 2.5, 2.5, ["Geopolitics"], 24 * 80 + 8,
     [("NPR", "twinning-npr"), ("Al Jazeera", "twinning-aj")],
     None, "llm", None),
    ("Botanists rediscover a plant thought extinct for a century",
     "Botanists rediscovered a flowering plant thought extinct for a "
     "century, finding a small population in a valley that survey teams "
     "had not visited in decades.",
     None, 2.0, 3.0, ["Science & Medicine"], 24 * 78 + 13,
     [("Science", "plant-rediscovered"), ("BBC News", "plant-rediscovered-bbc")],
     None, "llm", None),
    ("Fuel prices dip below a symbolic threshold at the pumps",
     "Fuel prices dipped below a symbolic threshold for the first time "
     "in two years, as weaker demand and fuller storage worked through "
     "to the pumps.",
     None, 2.5, 1.5, ["Macroeconomics"], 24 * 76 + 7,
     [("Bloomberg", "fuel-prices-bb"), ("Reuters", "fuel-prices-reuters")],
     None, "llm", None),
    ("Retro computing fair draws its largest crowd yet",
     "A retro computing fair drew its largest crowd yet, with restored "
     "machines from five decades running software their makers last "
     "updated a generation ago.",
     None, 2.0, 2.0, ["AI & Technology"], 24 * 74 + 16,
     [("Ars Technica", "retro-fair"), ("NPR", "retro-fair-npr")],
     None, "llm", None),
    ("Community wind farm pays its first dividend to residents",
     "A community owned wind farm paid its first dividend to the "
     "residents who funded it, three years after its turbines began "
     "turning.",
     None, 1.5, 2.5, ["Climate & Energy"], 24 * 72 + 11,
     [("The Guardian", "wind-dividend"), ("NPR", "wind-dividend-npr")],
     None, "llm", None),
    ("Post office trials evening opening at city branches",
     "The post office began trialling evening opening at city branches, "
     "a small change aimed at workers who cannot reach a counter during "
     "the day.",
     None, 2.0, 1.0, ["Policy & Law"], 24 * 65 + 9,
     [("NPR", "post-office-npr"), ("BBC News", "post-office-bbc")],
     None, "llm", None),
    # --- About two months ago -------------------------------------------
    ("Nations adopt a binding global treaty on plastic pollution",
     "Negotiators adopted a binding global treaty on plastic pollution, "
     "capping virgin plastic production and setting collection targets, "
     "after a final round that ran two days past its deadline.",
     [{"type": "framing",
       "text": "Most outlets lead on the production cap; industry "
               "coverage stresses that the treaty's targets bind only "
               "after ratification by sixty states."}],
     8.0, 8.0, ["Climate & Energy", "Geopolitics"], 24 * 60 + 10,
     [("Reuters", "plastics-treaty-reuters"), ("The Guardian", "plastics-treaty"),
      ("Al Jazeera", "plastics-treaty-aj"), ("BBC News", "plastics-treaty-bbc")],
     None, "llm", None),
    ("One dose vaccine prevents a major childhood disease in a large trial",
     "A single dose vaccine prevented a major childhood disease in a "
     "large trial across three countries, a result health agencies said "
     "could transform campaigns that struggle to bring children back "
     "for second doses.",
     None, 7.5, 7.5, ["Science & Medicine"], 24 * 57 + 8,
     [("Nature", "one-dose-vaccine-nature"), ("STAT", "one-dose-vaccine-stat"),
      ("BBC News", "one-dose-vaccine-bbc")],
     None, "llm", None),
    ("Two nuclear states agree to halve their tactical arsenals",
     "Two nuclear states agreed to halve their tactical nuclear "
     "arsenals over five years, the first reduction agreement of its "
     "kind in more than a decade.",
     None, 6.5, 5.5, ["Geopolitics"], 24 * 54 + 14,
     [("Reuters", "tactical-cuts-reuters"), ("Associated Press", "tactical-cuts-ap")],
     None, "llm", None),
    ("Regional bloc launches a shared instant payment system",
     "A regional bloc launched a shared instant payment system linking "
     "its member states' banks, letting people send money across "
     "borders in seconds at near zero cost.",
     None, 5.5, 5.5, ["Macroeconomics"], 24 * 51 + 9,
     [("Financial Times", "instant-payments-ft"),
      ("Bloomberg", "instant-payments-bb"), ("Reuters", "instant-payments-reuters")],
     None, "llm", None),
    ("Cloud providers adopt a common standard for reporting outages",
     "The largest cloud providers adopted a common standard for "
     "reporting outages, agreeing to publish causes and durations in a "
     "shared format their customers had demanded for years.",
     None, 5.0, 5.0, ["AI & Technology"], 24 * 49 + 13,
     [("Ars Technica", "outage-standard"), ("Reuters", "outage-standard-reuters")],
     None, "llm", None),
    ("Appeals court upholds a ban on targeted advertising to children",
     "An appeals court upheld a ban on targeted advertising to "
     "children, ruling that profiling minors for marketing is not "
     "protected commercial speech.",
     None, 4.5, 5.5, ["Policy & Law"], 24 * 47 + 7,
     [("The Guardian", "ad-ban-children"), ("Reuters", "ad-ban-reuters")],
     None, "llm", None),
    ("Solar powered desalination plant opens on the coast",
     "A desalination plant powered entirely by solar energy opened on "
     "the coast, supplying a tenth of the region's drinking water "
     "without the usual energy bill.",
     None, 4.5, 4.5, ["Climate & Energy"], 24 * 45 + 16,
     [("Al Jazeera", "desalination-aj"), ("Bloomberg", "desalination-bb")],
     None, "llm", None),
    ("Generic version of a costly cancer drug reaches pharmacies",
     "A generic version of a costly cancer drug reached pharmacies at a "
     "fifth of the branded price, after the patent expired and three "
     "makers entered the market.",
     None, 4.0, 5.0, ["Science & Medicine"], 24 * 44 + 10,
     [("STAT", "generic-cancer-stat"), ("Reuters", "generic-cancer-reuters")],
     None, "llm", None),
    ("River states agree to share flow data in real time",
     "States along a shared river agreed to publish its flow data in "
     "real time, a transparency step negotiators said took longer to "
     "win than any quota.",
     None, 4.5, 3.5, ["Geopolitics"], 24 * 43 + 12,
     [("Al Jazeera", "river-data-aj"), ("Associated Press", "river-data-ap")],
     None, "llm", None),
    ("Credit unions agree to cap overdraft fees",
     "A federation of credit unions agreed to cap overdraft fees for "
     "all members, a move its leaders said would save the lowest income "
     "account holders the most.",
     None, 4.0, 4.0, ["Macroeconomics"], 24 * 42 + 8,
     [("NPR", "overdraft-cap-npr"), ("Financial Times", "overdraft-cap-ft")],
     None, "llm", None),
    ("Public broadcaster releases its archive under an open licence",
     "A public broadcaster released a century of radio and television "
     "archive under an open licence, inviting schools and creators to "
     "reuse it freely.",
     None, 3.5, 4.5, ["AI & Technology"], 24 * 62 + 11,
     [("BBC News", "broadcaster-archive-bbc"), ("Ars Technica", "broadcaster-archive")],
     None, "llm", None),
    ("Ombudsman gains power to order refunds from public agencies",
     "The public ombudsman gained the power to order refunds from "
     "agencies that wrongly charge citizens, replacing a system in "
     "which findings were only recommendations.",
     None, 3.5, 3.5, ["Policy & Law"], 24 * 61 + 15,
     [("The Guardian", "ombudsman-powers"), ("NPR", "ombudsman-npr")],
     None, "llm", None),
    ("Farmers adopt a water saving irrigation standard",
     "Farmers across a dry basin adopted a shared irrigation standard "
     "that its trials showed cuts water use by a quarter without "
     "reducing yields.",
     None, 3.0, 4.0, ["Climate & Energy"], 24 * 59 + 6,
     [("Al Jazeera", "irrigation-aj"), ("The Guardian", "irrigation-standard")],
     None, "llm", None),
    ("Consulates agree shared visa processing for students",
     "Consulates of three states agreed to process student visas "
     "jointly, letting applicants file once for study in any of the three.",
     None, 2.5, 2.5, ["Geopolitics"], 24 * 59 + 18,
     [("BBC News", "student-visas-bbc"), ("Reuters", "student-visas-reuters")],
     None, "llm", None),
    ("Study links gum disease treatment to fewer heart events",
     "A study found that patients treated for gum disease had fewer "
     "heart events in the following years, an association researchers "
     "said fits the known role of inflammation.",
     None, 3.5, 2.5, ["Science & Medicine"], 24 * 58 + 13,
     [("Science", "gum-disease-science"), ("STAT", "gum-disease-stat")],
     None, "llm", None),
    ("Two capitals sign a student exchange pact",
     "Two capitals signed a student exchange pact that will send a "
     "thousand students each way every year, the largest such scheme "
     "between the two countries.",
     None, 3.0, 3.0, ["Geopolitics"], 24 * 56 + 9,
     [("BBC News", "exchange-pact-bbc"), ("Associated Press", "exchange-pact-ap")],
     None, "llm", None),
    ("Night train routes return between three capitals",
     "Night train services returned between three capitals after a "
     "decade away, with the first trains sold out as travellers chose "
     "berths over early flights.",
     None, 2.5, 3.5, ["Macroeconomics"], 24 * 55 + 17,
     [("The Guardian", "night-trains"), ("Reuters", "night-trains-reuters")],
     None, "llm", None),
    ("Phone maker commits to ten years of software updates",
     "A phone maker committed to ten years of software updates for its "
     "new models, the longest pledge in the industry and a direct "
     "answer to regulators pressing on waste.",
     None, 3.0, 2.0, ["AI & Technology"], 24 * 53 + 11,
     [("Ars Technica", "ten-year-updates"), ("BBC News", "ten-year-updates-bbc")],
     None, "llm", None),
    ("Court service publishes judgments with plain language summaries",
     "The court service began publishing plain language summaries "
     "alongside its judgments, written for the parties and the public "
     "rather than for lawyers.",
     None, 2.5, 2.5, ["Policy & Law"], 24 * 52 + 8,
     [("NPR", "judgment-summaries-npr"), ("The Guardian", "judgment-summaries")],
     None, "llm", None),
    ("Rooftop solar passes a million homes in one country",
     "Rooftop solar installations passed a million homes in one "
     "country, a milestone the industry reached a year earlier than its "
     "own forecasts.",
     None, 2.0, 3.0, ["Climate & Energy"], 24 * 50 + 14,
     [("Bloomberg", "rooftop-solar-bb"), ("The Guardian", "rooftop-solar")],
     None, "llm", None),
    ("Citizen scientists classify a million galaxy images",
     "Volunteers in a citizen science project classified their "
     "millionth galaxy image, completing in months a catalogue that "
     "would have taken a small team years.",
     None, 2.5, 1.5, ["Science & Medicine"], 24 * 48 + 10,
     [("Science", "galaxy-images"), ("Sky & Telescope", "galaxy-images-st")],
     None, "llm", None),
    ("Embassies hold a joint open day for the public",
     "Embassies in one capital held a joint open day, with thousands of "
     "visitors touring chanceries that are normally closed to the public.",
     None, 2.0, 2.0, ["Geopolitics"], 24 * 46 + 12,
     [("Associated Press", "embassy-open-day-ap"), ("NPR", "embassy-open-day-npr")],
     None, "llm", None),
]


# The extended summary for every backfill event, keyed by headline,
# in the same manner as SUMMARY_LONG; merged into it below.
BACKFILL_SUMMARY_LONG = {
    "Nations sign the first binding treaty banning autonomous weapons":
        "More than sixty states signed a treaty banning weapons that "
        "select and engage targets without human control. The "
        "negotiation took four years and nearly failed twice over "
        "verification: how inspectors confirm a system cannot fire on "
        "its own is a harder problem than counting missiles. The treaty "
        "answers it with design audits and a standing inspectorate, the "
        "first of its kind for software. One outlet counts 64 "
        "signatories while the depositary's own list names 61. Signing "
        "is not ratification, and several large military powers stayed "
        "outside the room, which is where the treaty's real test will "
        "come.",
    "First recipient of a gene-edited pig kidney leaves hospital well":
        "The first person to receive a kidney from a gene-edited pig "
        "left hospital two months after the transplant. The organ came "
        "from a pig carrying dozens of edits meant to stop the human "
        "immune system rejecting it, and it has worked without the "
        "hyperacute rejection that ended earlier attempts within "
        "minutes. Two months is a milestone, not a verdict: earlier "
        "cross species organs have failed later, and the patient "
        "remains under close monitoring with biopsies on a schedule. "
        "What the case establishes is that the approach can clear its "
        "first and hardest hurdle.",
    "Euro area ministers agree a shared deposit insurance scheme":
        "Finance ministers of the euro area agreed to pool deposit "
        "insurance across the bloc. The scheme means a depositor's "
        "guarantee no longer depends on the finances of their own "
        "state, which was the link that turned bank failures into "
        "sovereign crises a decade ago. It completes the banking union "
        "project in its third and most argued over part: supervision "
        "and resolution were pooled years ago, while insurance stayed "
        "national because richer states feared paying for weaker banks. "
        "The pooled fund builds up over eight years, which is where "
        "arguments about the transition are likely to return.",
    "North Sea wind auction clears at the lowest prices yet recorded":
        "An auction for offshore wind sites in the North Sea cleared at "
        "record low prices. Developers bid the support they need per "
        "unit of power, and the winning bids came in below what the "
        "same sites were expected to fetch two years ago, as turbines "
        "grew larger and installation became routine. Low auction "
        "prices are not the same as low system costs: the grid "
        "connections and backup for still days are paid for elsewhere. "
        "But the direction is consistent across several recent auctions "
        "in different countries, which suggests costs really are "
        "falling rather than one auction going cheap.",
    "Supreme court upholds the right to repair law against industry challenge":
        "The supreme court upheld a law requiring manufacturers to sell "
        "parts and manuals for the products they make. The industry had "
        "argued the law forced disclosure of trade secrets and "
        "conflicted with safety rules; the court held that selling a "
        "part is not publishing a design, and that safety is served by "
        "repair done with proper manuals rather than without them. The "
        "ruling settles three years of litigation and applies the law "
        "as written, including to agricultural machinery, the category "
        "that drove much of the campaign. Manufacturers have a year to "
        "comply fully.",
    "Two states reopen their shared embassy after a six year closure":
        "Two neighboring states reopened their embassies in each "
        "other's capitals after a six year closure. The closure began "
        "with a dispute over fishing rights that escalated through "
        "expulsions; the reopening follows a fisheries settlement "
        "reached last year and months of quiet talks. An open embassy "
        "is infrastructure rather than friendship: it restores the "
        "channel through which incidents get managed before they become "
        "crises, and it restarts visa and consular services that "
        "ordinary travelers and traders had lost. Both sides were "
        "careful to describe the step as practical, not warm.",
    "Browser makers agree to phase out third party tracking cookies by 2028":
        "The makers of the major web browsers agreed a shared timetable "
        "to end third party tracking cookies by 2028. Cookies of this "
        "kind are how advertisers follow people between sites, and they "
        "have been living on borrowed time since the first browser "
        "blocked them by default years ago. What the agreement adds is "
        "a common date and common replacement standards, so sites and "
        "advertisers plan against one transition instead of four. The "
        "advertising industry gets three more years of the old system, "
        "which critics call delay and the browsers call the price of "
        "not breaking the web's funding model.",
    "Large trial finds vitamin D supplements do not prevent fractures":
        "A trial of more than twenty thousand adults found that vitamin "
        "D supplements did not reduce fractures in generally healthy "
        "people. The result is the latest from a large trial programme "
        "that has tested the supplement against several outcomes and "
        "found little, and it matters because vitamin D is among the "
        "most widely taken supplements in the world. The finding "
        "applies to people without a diagnosed deficiency, who were "
        "most of the participants; doctors continue to recommend "
        "supplements for those who are deficient or at high risk. "
        "Guidance bodies are expected to narrow their advice accordingly.",
    "Regional development bank raises its lending ceiling by a fifth":
        "A regional development bank raised its lending ceiling by "
        "twenty percent. The change sounds technical and is: the "
        "ceiling is set by the bank's capital rules, and raising it "
        "required the governor states to accept more risk on the same "
        "capital. The practical effect is more loans for water and "
        "power projects that were queued behind the old limit. "
        "Development banks have been under pressure since the pandemic "
        "to lend more against the same balance sheets, and this is one "
        "of the first to move its ceiling rather than ask shareholders "
        "for new capital.",
    "Transit agency takes delivery of its last diesel bus":
        "A metropolitan transit agency took delivery of its final "
        "diesel bus. The milestone is the end of a procurement era "
        "rather than the end of diesel on the road: the buses already "
        "in the fleet will run for a decade or more, retiring one by "
        "one. From now on every replacement is electric or hydrogen, "
        "which shifts the agency's problem from buying buses to "
        "powering them, since depots need charging capacity sized for a "
        "whole fleet returning at once. The agency says its first depot "
        "conversion finishes next year.",
    "Parliament requires plain language in all public contracts":
        "Parliament passed a law requiring public contracts to be "
        "written in plain language. The law sets a readability standard "
        "and requires agencies to test contracts against it before "
        "signing, a response to cases in which citizens and small firms "
        "signed terms neither side could later explain. Plain language "
        "laws exist elsewhere as guidance; this one has a standard and "
        "an audit, which is what gives it force. It will not shorten "
        "contracts much, since the obligations stay the same, but it "
        "should end the practice of hiding them in syntax.",
    "Island nation signs a fishing access deal with its former colonial power":
        "An island nation signed a five year fishing access agreement "
        "with its former colonial power. The deal sets fees and quotas "
        "for the larger fleet in the island's waters, a question left "
        "open since independence and argued over ever since. For the "
        "island, the fees are a significant share of government "
        "revenue; for the fleet, the waters are among its richest "
        "grounds. Five year terms have replaced the annual rows that "
        "used to follow each season. Whether the quotas hold against "
        "pressure in a good year is the part to watch.",
    "University consortium releases an open archive of historical newspapers":
        "A consortium of universities released a searchable open "
        "archive of historical newspapers spanning two centuries. The "
        "pages were digitized from microfilm collections held by dozens "
        "of libraries, then indexed so names, places, and "
        "advertisements can be searched rather than only read. "
        "Historians get a source that used to require travel; everyone "
        "else gets the small print of ordinary life, which is often the "
        "part formal records leave out. The consortium says local "
        "titles from smaller towns are the next tranche, since "
        "metropolitan papers dominate what has been digitized so far.",
    "Study finds microplastic particles in most bottled water samples":
        "Researchers found microplastic particles in the large majority "
        "of bottled water samples they tested. The particles come "
        "mostly from the bottles and caps themselves, shed during "
        "filling and opening. Coverage differs on the takeaway: some "
        "outlets stress that particles were found almost everywhere, "
        "while the researchers stress that no harm at these levels has "
        "been shown, and that the study measured presence, not risk. "
        "The result adds to a growing list of places microplastics turn "
        "up, and the open question remains what, if anything, the body "
        "does with them over a lifetime.",
    "Grain prices ease after a larger than expected harvest forecast":
        "Global grain prices eased after forecasters raised their "
        "harvest estimates for the coming season. Good rains across two "
        "of the largest exporting regions lifted expected wheat and "
        "maize yields, and futures markets moved within the day. Prices "
        "remain well above their level of five years ago, and the "
        "forecast is a forecast: a dry month in either region would "
        "reverse it, which is why traders treat the first estimate of a "
        "season as the least reliable. For importing countries, even a "
        "small easing matters, since grain is bought in dollars on thin "
        "budgets.",
    "Town completes its switch to warm spectrum street lighting":
        "A town completed a three year programme replacing its "
        "streetlights with warm spectrum lamps. The new lights point "
        "down and burn amber rather than blue white, which the council "
        "said cut both its electricity bill and the sky glow that "
        "washes out stars and disturbs wildlife. The programme began as "
        "an energy measure and became a local cause, with residents "
        "voting on the shade for their own streets. Engineers note the "
        "same lamps make faces and number plates harder for cameras to "
        "read, a trade the town accepted openly.",
    "Court dismisses a challenge to the new lobbying register":
        "A court dismissed a challenge to the new lobbying register. "
        "The register requires paid advocates to disclose whom they "
        "meet and on whose behalf, and the challenge argued that "
        "disclosure burdens free expression. The court held that the "
        "public's interest in knowing who seeks to influence lawmaking "
        "outweighs the burden, which it called modest. Registers of "
        "this kind tend to change behavior quietly: meetings move to "
        "channels the register does not reach, which is why its scope, "
        "covering advisers as well as lobbyists, will be the real test.",
    "Leaders agree to hold a summit on regional water sharing next spring":
        "Leaders of four states sharing a river basin agreed to meet "
        "next spring for a summit on water sharing. It would be their "
        "first such meeting in seven years, after a long freeze that "
        "began when an upstream dam started filling. An agreement to "
        "meet is not an agreement on water, and the basin's allocation "
        "treaty predates both the dam and the region's population "
        "growth. Still, summits of this kind are where technical talks "
        "get political cover, and the announcement alone lowered the "
        "temperature of the public argument between the states.",
    "Messaging app tests disappearing messages as a default for group chats":
        "A widely used messaging app began testing disappearing "
        "messages as the default in group chats. The change would make "
        "messages vanish after a set period unless users turn the "
        "setting off, reversing the current default under which "
        "everything is kept. The company says it reflects how people "
        "already use the feature in one to one chats. Critics note that "
        "defaults are policy: most groups will keep whatever is set for "
        "them, which changes what can later be retrieved in disputes, "
        "journalism, and court cases, in both directions.",
    "Researchers publish the genome of an endangered frog species":
        "Researchers published the full genome of an endangered frog "
        "species. The species survives in a handful of ponds, and its "
        "captive breeding programme has struggled with the quiet "
        "problem of small populations: without a genome, keepers cannot "
        "tell which pairings avoid inbreeding. The reference sequence "
        "lets them plan pairings across zoos and reserves as one "
        "managed population. Genomes of this kind have become routine "
        "to produce; what remains rare is the follow through, turning a "
        "sequence into breeding decisions year after year.",
    "Central bank holds rates steady for a third consecutive meeting":
        "The central bank held its benchmark rate steady for a third "
        "meeting. Its statement said inflation is easing slowly and "
        "that it wants more evidence before moving in either direction, "
        "language markets read as a central bank that is done raising "
        "but in no hurry to cut. A hold is the least informative "
        "decision a bank makes, and this one was expected by nearly "
        "every forecaster. The bank's next move matters more for "
        "borrowers than this one did, and its officials took care to "
        "keep both directions open.",
    "Utility reports a small fall in household energy use":
        "A large utility reported that household energy use fell "
        "slightly last year. The decline is small and the utility "
        "attributes it to milder weather and more efficient appliances "
        "rather than to any change in habits. Reports of this kind are "
        "worth reading carefully: utilities normalize for weather with "
        "models of their own choosing, and a mild winter can be made to "
        "look like an efficiency gain. Even taken at face value, a "
        "slight fall in one service area says little about the national "
        "picture, where electrification is pushing demand the other way.",
    "Council votes to rename a square after a former mayor":
        "A city council voted to rename a central square after a former "
        "mayor. The debate had run for most of a decade, through two "
        "councils and one public consultation that ended in a near tie. "
        "Renamings are small events with long tails: maps, addresses, "
        "and habits all change slowly, and the old name usually "
        "survives in speech for a generation. The mayor in question is "
        "remembered locally for rebuilding the square itself after a "
        "fire, which is the argument that finally carried the vote.",
    "Astronomers expect a bright meteor shower this weekend":
        "Astronomers say a meteor shower peaking this weekend could be "
        "the brightest in several years. The Earth is passing through a "
        "dense part of the parent comet's trail, the geometry that "
        "produces outbursts rather than the usual steady rate. "
        "Forecasts of meteor counts are notoriously unreliable, since "
        "the densest filaments are mapped only roughly, and a bright "
        "moon or cloud will settle the question locally regardless. The "
        "report rests on one observatory's bulletin so far, which is "
        "normal for shower forecasts and a reason to treat the "
        "predicted rate as a hope rather than a promise.",
    "Two states sign a peace agreement ending a twelve year border conflict":
        "Two states signed a peace agreement ending a border conflict "
        "that has flared on and off for twelve years. The agreement "
        "withdraws heavy weapons from the frontier, reopens two "
        "crossings, and sets up a joint patrol for the first year. Most "
        "coverage leads on the signing ceremony; regional outlets "
        "stress that the hardest clause, on water from the shared "
        "river, was deferred to a later protocol, which is where "
        "agreements of this kind usually fail. The weapons withdrawal "
        "is verifiable and scheduled first, deliberately, so both "
        "publics see the change before the hard talks begin.",
    "Last coal plant in a major economy closes ahead of schedule":
        "A major economy closed its last coal fired power station two "
        "years ahead of its own deadline. The country built the world's "
        "first coal plant a century and a half ago, so the closure "
        "closes a longer story than the energy transition alone. The "
        "site will be cleared for a battery plant and a grid connection "
        "hub, keeping some of its workforce. What replaces coal on the "
        "stillest winter evenings remains the open engineering question "
        "for the grid, answered so far with imports, gas, and storage "
        "in roughly that order.",
    "Universal flu vaccine passes its first large efficacy trial":
        "A vaccine designed to protect against all influenza strains "
        "passed its first large efficacy trial. Universal flu vaccines "
        "have been a stated goal for decades because the current ones "
        "must be reformulated each year against guessed strains, and in "
        "a bad match year they barely work. This candidate targets "
        "parts of the virus that do not change, and it cut confirmed "
        "cases by more than half across two seasons. One trial is not a "
        "product: regulators will want durability data, and "
        "manufacturing a vaccine like this at flu scale is its own "
        "problem. But the concept now has evidence behind it.",
    "Regulators on three continents adopt shared rules for AI model audits":
        "Regulators on three continents adopted a shared framework for "
        "auditing large AI models. The framework sets common tests for "
        "safety and bias and, more importantly, mutual recognition: an "
        "audit done under it in one jurisdiction is accepted by the "
        "others, sparing firms three parallel processes and sparing "
        "regulators three parallel inventions. Shared frameworks of "
        "this kind live or die on whether the tests stay current as "
        "models change, and the agreement sets an annual revision cycle "
        "for that reason. It is the first piece of AI governance built "
        "as plumbing rather than proclamation.",
    "Two central banks agree a standing currency swap line":
        "Two central banks made their emergency currency swap line "
        "permanent. Swap lines let one central bank lend another's "
        "currency to its own banks when markets seize, and they were "
        "among the tools that mattered most in past crises. Making the "
        "line standing rather than negotiated under pressure removes a "
        "step at exactly the moment steps are hardest to take. The "
        "amounts involved are small in calm times, which is the point: "
        "the line is insurance, and its value is that nobody has to ask "
        "for it in public.",
    "Legislature votes to raise the minimum wage over three years":
        "The legislature voted to raise the minimum wage in three steps "
        "over three years. The phased shape is the compromise: unions "
        "wanted a faster rise, employers wanted none, and the steps let "
        "both sides claim the schedule bends their way. Economists will "
        "argue about employment effects as they always do, though the "
        "recent literature on phased rises finds them modest. The first "
        "step lands next spring, and the later steps are indexed, which "
        "is the detail that decides whether the rise survives inflation "
        "or quietly evaporates.",
    "Regional bloc admits a new observer state":
        "A regional bloc admitted a new observer state. Observer status "
        "carries no vote and no obligations, which is why it is granted "
        "more freely than membership; what it opens is the corridor, "
        "access to the bloc's trade talks and technical committees. The "
        "observer has sought the status for years as a step toward the "
        "membership it ultimately wants. Blocs use observer seats to "
        "keep neighbors close without committing to them, and the "
        "states inside will read this as the bloc widening its map "
        "rather than deepening its union.",
    "Blood test for early Alzheimer's clears its validation study":
        "A blood test for early Alzheimer's disease cleared a large "
        "validation study. The test measures proteins that track the "
        "disease's brain changes, and in the study it matched far more "
        "expensive scans closely enough that regulators are expected to "
        "consider approval this year. A cheap blood test changes who "
        "gets diagnosed: scanning is rationed to specialists, while a "
        "blood draw can happen in any clinic, which matters because the "
        "new treatments for the disease work only early. Validation is "
        "not the same as usefulness in ordinary clinics, where other "
        "conditions muddy the signal, and that is the next study to watch.",
    "Insurers publish the first standard for climate risk disclosure":
        "A group of large insurers published the first shared standard "
        "for disclosing climate risk in their portfolios. Standards "
        "matter in finance because they decide what can be compared: "
        "until now each insurer described its exposure in its own way, "
        "which made the numbers decorative. A common standard lets "
        "investors and regulators see whose book is concentrated in "
        "flood plains and carbon heavy assets. Insurers are a useful "
        "place for this to start, since they pay for climate damage "
        "directly and have the data to price it.",
    "Open speech model released for forty low resource languages":
        "Researchers released an open speech recognition model covering "
        "forty languages that commercial systems largely ignore. The "
        "languages are spoken by hundreds of millions of people, but "
        "they lack the transcribed audio that training requires, so the "
        "team built the corpus from radio archives donated by public "
        "broadcasters. An open model matters here because the "
        "communities involved can adapt it themselves, for "
        "transcription, education, and access tools, without waiting "
        "for a platform to find their language profitable. Accuracy "
        "still trails the big commercial languages by a wide margin.",
    "Housing starts rise for a second consecutive quarter":
        "Housing starts rose for a second quarter in a row. Two "
        "quarters is the beginning of a trend rather than a recovery, "
        "and forecasters were careful to say so, but the composition is "
        "encouraging: the rise is in apartments in the largest cities, "
        "where shortages are worst, rather than in detached houses at "
        "the fringe. Starts are also not completions, and the gap "
        "between the two has widened as builders struggle for labor. "
        "Even so, a housing shortage ends only one way, and this is "
        "what its ending looks like at the start.",
    "City council bans single use plastics at municipal venues":
        "A city council voted to ban single use plastics at all "
        "municipal venues. The ban covers stadiums, libraries, and "
        "council facilities, with vendors given a year to switch "
        "suppliers. Municipal bans are small in tonnage and large in "
        "signal: they give replacement suppliers a guaranteed first "
        "customer, which is often what a new material needs to reach "
        "scale. The council's own estimate puts the cost to vendors as "
        "modest, and the debate instead turned on exemptions, with food "
        "trucks and medical uses carved out in the final text.",
    "Navies agree a code for unplanned encounters at sea":
        "Navies of nine states agreed a code of conduct for unplanned "
        "encounters at sea. The code sets minimum distances, radio "
        "protocols, and a rule against aiming fire control radar, the "
        "gestures most likely to turn a chance meeting into an "
        "incident. It is not a treaty and binds no one legally; its "
        "value is that watch officers on both sides now share a script. "
        "Codes of this kind are written from near misses, and this one "
        "follows two collisions and a dangerous intercept in the past "
        "three years.",
    "Trial finds a cheap blood pressure drug works as well as a newer one":
        "A head to head trial found that a decades old blood pressure "
        "drug costing pennies works as well as a newer patented "
        "alternative for most patients. Trials like this are rarer than "
        "they should be, because no company profits from proving an old "
        "drug equal, so this one was funded publicly. The result could "
        "move prescribing at scale: blood pressure treatment is one of "
        "the largest drug categories in the world, and even a small "
        "shift saves health systems real money. The newer drug kept an "
        "edge for a subgroup with kidney disease, which the authors are "
        "careful to keep in the headline findings.",
    "Farmers begin planting a drought tolerant maize variety at scale":
        "Farmers across a dry region began planting a drought tolerant "
        "maize variety at scale for the first time. The variety was "
        "bred over fifteen years and tested in small plots through two "
        "poor rainy seasons, in which it held yields that local "
        "varieties lost. Planting at scale is the moment agricultural "
        "innovations usually meet their real obstacles: seed supply, "
        "credit, and whether the grain suits local milling and taste. "
        "Extension workers report waiting lists for seed, which "
        "suggests the first of those, at least, is being met.",
    "Library network finishes digitizing its newspaper archive back to 1900":
        "A national library network finished digitizing its newspaper "
        "archive back to 1900. More than ten million pages are now "
        "online and free to search, completing a project that ran for "
        "over a decade as scanners and funding allowed. Newspaper "
        "archives are the raw material of social history, and putting "
        "them online changes who can write that history: a student "
        "anywhere can now read a century of a town's arguments with "
        "itself. The network notes the gaps honestly; wartime years and "
        "small regional titles remain patchy, and fundraising for them "
        "continues.",
    "Remittances to low income countries rise slightly":
        "Money sent home by migrant workers rose slightly last year, "
        "defying forecasts of a fall. Remittances are among the most "
        "stable flows in the world economy, larger than foreign aid and "
        "steadier than investment, and they held up through downturns "
        "that cut most other transfers. The largest increases ran on "
        "corridors into South Asia and East Africa, helped by cheaper "
        "digital sending, which keeps more of each transfer out of "
        "fees. Forecasters had expected tighter labor markets in "
        "wealthy countries to bite; the flows suggest migrant workers "
        "cut their own spending first.",
    "Court rules officials cannot block critics on public accounts":
        "A court ruled that public officials who use social accounts "
        "for official business cannot block critics. The reasoning "
        "treats such accounts as public forums: once an official opens "
        "one to announce policy and take comment, the comment space "
        "belongs to the public, including the hostile parts of it. The "
        "ruling follows similar decisions elsewhere and extends them to "
        "accounts that mix personal and official posts, which is most "
        "of them. Officials can still mute, moderate threats, and run "
        "separate personal accounts, lines the judgment draws with some "
        "care.",
    "Direct flights resume between two capitals after a long suspension":
        "Direct flights resumed between two capitals for the first time "
        "in nine years. The air services agreement behind them was "
        "suspended during the states' dispute and restored as part of "
        "the same thaw that reopened their embassies. A direct route is "
        "a small thing with outsized effects: it cuts a day of "
        "connections into hours, which is what makes family visits, "
        "funerals, and small trade practical again. The first flights "
        "were full, and the airlines say a second weekly rotation "
        "depends on whether that demand holds past the novelty.",
    "Study suggests regular napping may aid memory in older adults":
        "A study of older adults found that regular short naps were "
        "associated with better memory scores. The study is "
        "observational: it watched people's habits and tested their "
        "memory, so it cannot say whether naps protect memory or "
        "whether people with healthier brains nap more comfortably. The "
        "authors are explicit about that limit and call for a "
        "controlled trial, which for sleep habits is harder to run than "
        "it sounds. The finding joins a mixed literature in which the "
        "length of the nap seems to matter, with short naps helping and "
        "long ones tracking worse health.",
    "Beach cleanup removes a record weight of plastic in a single day":
        "Volunteers removed a record weight of plastic from beaches in "
        "a single coordinated day. Most of what they collected was "
        "fishing gear and bottles washed in over the winter, which is "
        "the cleanup's quiet finding: the plastic arriving on these "
        "shores is mostly not local litter but the sea's return of what "
        "went in elsewhere. Cleanups do not solve that, and their "
        "organizers do not claim otherwise. What the day produces, "
        "besides cleaner beaches, is a weighed and catalogued record of "
        "what the ocean carries, which researchers use to track sources.",
    "Game studio places its classic catalogue in the public domain":
        "A game studio placed its classic catalogue in the public "
        "domain on its fortieth anniversary. The release includes "
        "source code, which is the part archivists value most: games "
        "preserved only as playable files rot as hardware vanishes, "
        "while code can be carried forward. Studios almost never do "
        "this, since old catalogues are usually mined for remasters, so "
        "the decision drew attention beyond the retro community. The "
        "studio keeps its trademarks and its newer titles; what it has "
        "given away is the work that made its name, on the stated "
        "ground that it belongs to the people who grew up with it.",
    "Stock index closes at a record for the third time this month":
        "The main stock index closed at a record high for the third "
        "time this month. Records in a rising market are arithmetic "
        "rather than news: an index that trends upward sets them "
        "regularly, and this run has been driven by bank and energy "
        "shares on strong earnings. The broader measures of the market "
        "are less exuberant, with smaller companies lagging, which is "
        "why analysts describe the rally as narrow. For most households "
        "the index matters through pension funds, and there the honest "
        "summary is a good month in a long series, not a turning point.",
    "Town adopts a four day week for its own offices":
        "A town council adopted a four day week for its own staff. The "
        "decision follows a trial in which services stayed open by "
        "staggering days off, and the council says overtime costs fell "
        "while waiting times held steady. Small public employers have "
        "become the testing ground for shorter weeks because their "
        "results are legible: residents notice quickly if a service "
        "slips. The council's report is candid that two departments, "
        "both facing backlogs, are excluded for now, which is the "
        "detail that makes the rest of the claim credible.",
    "World health body declares guinea worm disease eradicated":
        "The world health body declared guinea worm disease "
        "eradicated. It is only the second human disease ever wiped "
        "out, after smallpox, and the campaign took nearly four "
        "decades, village by village, with cloth water filters and "
        "health education rather than any vaccine or drug. Coverage "
        "agrees on the declaration; outlets differ on the count of "
        "final cases, with one reporting three suspected cases still "
        "under review at the announcement. Eradication is a permanent "
        "claim that must be defended permanently: surveillance "
        "continues, because a single missed case in a remote area "
        "could restart the count.",
    "Nuclear states agree to resume on site weapons inspections":
        "The major nuclear states agreed to resume on site inspections "
        "of each other's arsenals after a four year suspension. "
        "Inspections are the verification machinery of arms control: "
        "treaties limit what inspectors can count, and without them "
        "every limit is an assertion. The suspension had become the "
        "symbol of the treaty's decay, so resuming visits restores the "
        "habit even before it restores the numbers. The agreement "
        "covers the schedule and the inspector lists; the harder "
        "questions, about newer weapon types the treaty predates, were "
        "left to a commission that has not yet met.",
    "Countries agree a global levy on shipping emissions":
        "Maritime nations agreed the first global levy on shipping "
        "emissions. Shipping has sat outside national climate pledges "
        "for decades because no state owns the high seas fleet, which "
        "made this sector wide charge a long shot that finally landed. "
        "Large vessels will pay per tonne of carbon, with revenue "
        "directed to greener fuels and port upgrades in poorer "
        "countries, the bargain that brought the flag states and the "
        "island nations into the same text. The rate starts low and "
        "rises on a schedule, which is where future arguments will "
        "concentrate.",
    "Appeals court rules AI generated works cannot be copyrighted":
        "An appeals court ruled that works generated entirely by AI "
        "cannot be copyrighted. The judgment draws the line at human "
        "authorship: protection survives where a person selected, "
        "arranged, or substantially shaped the work, and vanishes where "
        "the machine did everything. That middle ground is where most "
        "commercial use actually lives, so the ruling settles the easy "
        "case and maps the hard one rather than deciding it. Publishers "
        "and studios get some certainty for their catalogues; the flood "
        "of fully generated work gets none, which was rather the point.",
    "Development banks agree to forgive a tranche of climate debt":
        "A group of development banks agreed to forgive a tranche of "
        "debt for states hit by climate disasters. Forgiveness rather "
        "than rescheduling is the novelty: past practice lent disaster "
        "struck states more money to repay the old money, deepening the "
        "hole the storm dug. The tranche is modest against total "
        "climate debt, and the banks present it as a template, with "
        "eligibility tied to the disaster's measured scale so the next "
        "case does not need a new negotiation. Whether finance "
        "ministries treat it as precedent or exception is the question "
        "that follows.",
    "New dengue vaccine shows strong results in adolescents":
        "A new dengue vaccine showed strong protection in a trial of "
        "adolescents in endemic countries. Dengue has resisted vaccine "
        "makers for decades because its four strains interact "
        "dangerously: a vaccine that protects unevenly can make a later "
        "infection worse, which ended earlier candidates. This one was "
        "tested where the disease circulates, in the age group that "
        "fills hospitals, and protection held across the strains "
        "present. Regulators in endemic countries are expected to move "
        "first, and supply, priced for public programmes rather than "
        "travelers, is the constraint everyone names.",
    "Chipmaker announces a fabrication plant powered entirely by geothermal energy":
        "A chipmaker announced it will build its next fabrication plant "
        "beside a geothermal field. Chip plants are among the most "
        "energy hungry factories ever built, and their power supply has "
        "become the binding constraint on where they can go. Geothermal "
        "offers what wind and solar cannot easily give a fab: the same "
        "output every hour of the year. The site also brings water for "
        "cooling and a government eager to host. Construction is years "
        "long, and the announcement is a commitment of intent and land "
        "rather than of the full investment, which boards typically "
        "confirm in stages.",
    "States agree a convention to protect undersea cables":
        "Coastal states agreed a convention to protect undersea "
        "cables. The cables carry most intercontinental data and are "
        "cut regularly by anchors and trawlers, and occasionally, "
        "officials suspect, on purpose. The convention sets repair "
        "access rules so ships can fix breaks without weeks of permits, "
        "and penalties for deliberate damage, the clause that took "
        "longest to draft because it touches on state behavior at sea. "
        "Three of the cable's landing states sent observers rather than "
        "signatories, which limits the map the convention covers but "
        "not the norm it sets.",
    "River basin states agree drought year water sharing rules":
        "States sharing a major river basin agreed rules for dividing "
        "water in drought years. The agreement replaces ad hoc "
        "emergency deals that repeatedly broke down, usually at the "
        "worst moment, when reservoirs were already low. Its core is a "
        "formula agreed in advance, when no one knows who the drought "
        "will hurt, which negotiators describe as the only time such "
        "formulas can be written. Triggers are tied to measured flows "
        "rather than declarations, so the rules start themselves. The "
        "test will be the first dry year, and everyone at the signing "
        "said so.",
    "Parliament votes to lower the voting age to sixteen":
        "Parliament voted to lower the voting age to sixteen for "
        "national elections. Supporters argued from consistency: "
        "sixteen year olds can work, pay taxes, and in some cases "
        "marry, so the franchise was the anomaly. Opponents argued from "
        "maturity and lost on numbers rather than on the strength of "
        "feeling, which ran high on both sides. The change takes effect "
        "at the next election, adding a cohort whose turnout will be "
        "studied closely; in places that have done this, young voters "
        "who start at sixteen, while still in school and at home, vote "
        "at higher rates for life.",
    "Average cost of sending money home falls below three percent":
        "The average cost of sending remittances fell below three "
        "percent for the first time. The three percent figure was set "
        "as an international target years ago, when the average fee was "
        "more than double that, and it has been approached slowly as "
        "digital services undercut the bank and agent networks. Fees "
        "are not evenly spread: the cheapest corridors are a fraction "
        "of the target while the most expensive, often into small "
        "island and landlocked states, remain several times it. "
        "Averages crossing the line is a milestone for the system, not "
        "yet for every sender.",
    "Hospital network adopts a sepsis early warning system":
        "A hospital network adopted an early warning system for sepsis "
        "across its wards. Sepsis kills through delay: the infection is "
        "survivable early and often not later, so the system's value is "
        "measured in hours, and the pilot cut the time from first signs "
        "to antibiotics by a third. The tool watches vital signs and "
        "lab results for the pattern nurses are trained to catch, and "
        "raises it sooner and without tiring. Alert fatigue is the "
        "known failure mode of such systems, and the network says it "
        "tuned the threshold on the pilot wards before rolling it out.",
    "Passkey standard reaches final approval":
        "The standards body gave final approval to the passkey "
        "specification. Passkeys replace passwords with cryptographic "
        "keys held on a user's devices, unlocked by face or "
        "fingerprint, and they have been shipping in major platforms "
        "while the standard finished its formal path. Approval matters "
        "less for the technology, which already works, than for the "
        "long tail of banks, governments, and employers that adopt only "
        "finished standards. Passwords will not vanish; they will "
        "retreat to the corners where passkeys do not reach, which is "
        "still a transformation of everyday security.",
    "Border towns reopen a weekly market closed since the pandemic":
        "Two border towns reopened their weekly cross border market for "
        "the first time since the pandemic. The market was the economic "
        "hinge of the area: farmers on one side, processors and traders "
        "on the other, and hundreds of small livelihoods built on the "
        "crossing. Its closure was a pandemic measure that outlasted "
        "the emergency by years because reopening required the two "
        "administrations to agree on inspections again. The first "
        "market day drew crowds from both sides, and the mayors used it "
        "to announce a joint application for a permanent crossing post.",
    "Mangrove planting programme passes a million hectares":
        "A coastal planting programme passed a million hectares of "
        "restored mangroves. Mangroves protect shorelines from storm "
        "surge, nurse the fish stocks coastal towns eat, and store "
        "carbon in their mud at rates few ecosystems match, which is "
        "why their restoration drew money from climate funds and "
        "fishing communities alike. Planting is the easy part and the "
        "programme's own reports say so: survival rates, not planting "
        "counts, decide success, and this programme publishes them, "
        "which is rarer than it should be. Its coordinators estimate "
        "the restored belt now shelters some forty million people.",
    "Regulator fines a data broker for selling location data":
        "A privacy regulator fined a data broker for selling location "
        "data gathered from apps without consent. The data traced "
        "people's visits to clinics, places of worship, and shelters, "
        "assembled from ordinary apps whose users had no reason to "
        "think their movements were a product. The fine is the "
        "regulator's largest against the location trade, and its order "
        "goes further than money: the broker must delete the data and "
        "is barred from selling sensitive location information at all. "
        "Brokers operate in chains, so the case's discovery, naming the "
        "apps upstream, may matter more than the penalty.",
    "Coffee prices steady after two volatile seasons":
        "Coffee prices steadied after two volatile seasons. A good "
        "harvest in the largest producing country eased fears of a "
        "third year of shortages, and the roasters who had been buying "
        "defensively at any price stood down. Steady is a relative "
        "term: prices remain high by the standards of a decade ago, and "
        "the costs growers face, for fertilizer and labor, have risen "
        "with them. The calm also has a season's length at most, since "
        "coffee's next forecast argument, about flowering and rain, "
        "begins within months.",
    "Zoo breeds an endangered tortoise for the first time":
        "A zoo bred one of the world's rarest tortoises for the first "
        "time in captivity. Three young hatched from a pair assembled a "
        "decade ago, which is the timescale tortoise breeding works on: "
        "the animals mature slowly, court reluctantly, and incubate for "
        "months. The species survives in the wild in one valley, "
        "threatened by collection and habitat loss, so a captive "
        "population that actually breeds is an insurance policy rather "
        "than a display. The young will not breed for twenty years, "
        "which is the other timescale everyone involved has accepted.",
    "Social platform tests a chronological feed as the default":
        "A large social platform began testing a chronological feed as "
        "the default for new accounts. For a decade the industry moved "
        "the other way, ordering posts by predicted interest, so the "
        "test reads as a response to regulators and to users who say "
        "they cannot tell why they see what they see. Defaults are "
        "where platforms keep their real opinions, since most users "
        "never change them. The test is limited and the company has not "
        "promised to keep it, but even running it concedes the argument "
        "that ranking is a choice with public consequences, not a law "
        "of nature.",
    "School district completes solar panels on forty roofs":
        "A school district completed solar installations on forty "
        "school roofs. The programme will cover a third of the "
        "district's electricity use, and its board chose schools "
        "deliberately: the buildings are public, their roofs are large "
        "and unshaded, and the savings land in a budget residents can "
        "inspect. Districts elsewhere have used the same roofs as "
        "teaching material, with generation data in classrooms. The "
        "panels went up over three summers to avoid closing schools, "
        "which stretched the programme but kept it popular, a trade the "
        "board says it would make again.",
    "Former rival teams play a friendly football match":
        "National football teams from two former rival states played a "
        "friendly match. It was the first meeting between the sides in "
        "twenty years, arranged as part of the thaw between their "
        "governments, and it carried the weight such fixtures do: "
        "anthems, a minute of handshakes, and a crowd determined to be "
        "on its best behavior. The match itself was unremarkable, which "
        "everyone agreed was the best possible outcome. Sporting "
        "contacts of this kind are usually the second step in a thaw, "
        "after trade and before summits, and their success is measured "
        "in boredom.",
    "National library system abolishes late fines":
        "A national library system abolished late fines across all its "
        "branches. The evidence behind the move has accumulated for "
        "years: fines fall hardest on the poorest readers, they do not "
        "measurably bring books back faster, and they keep away exactly "
        "the people libraries exist to reach. Systems that abolished "
        "fines generally report returns holding steady and lapsed "
        "readers coming back, sometimes with books years overdue, now "
        "that return carries no charge. The system will still bill for "
        "books never returned, a line it draws between late and lost.",
    "New banknotes enter circulation with tactile features":
        "New banknotes entered circulation with tactile features for "
        "blind users. The design came from a public competition, the "
        "first time the issuing authority has opened its currency to "
        "one, and the winning entry uses local landscapes rather than "
        "portraits, sidestepping the argument about whose face belongs "
        "on money. The tactile marks, raised patterns that differ by "
        "denomination, were tested with blind users' organizations, "
        "which had campaigned for them through two previous redesigns. "
        "The old series remains valid and will leave circulation as "
        "notes wear out, over years.",
    "Observatory opens a new public viewing dome":
        "A mountain observatory opened a new public viewing dome. The "
        "dome restores night sessions suspended since the old telescope "
        "was retired, and its instrument is deliberately modest: the "
        "point is the site, high and dark, rather than the glass. "
        "Public astronomy runs on such places, where a first look at "
        "Saturn's rings does more for science funding than any "
        "brochure. The observatory sits in a dark sky reserve, and its "
        "sessions book out weeks ahead, which its director cites "
        "whenever the observatory's budget is questioned.",
    "Arctic states sign a binding pact on shipping and oil spills":
        "The Arctic states signed a binding pact on shipping safety and "
        "oil spill response in northern waters. As the ice retreats, "
        "traffic through the Arctic is growing faster than the rescue "
        "and cleanup capacity along its coasts, and the pact is the "
        "first agreement written for the routes as they will be rather "
        "than as they were. It sets reporting duties, shared response "
        "equipment, and rules for heavy fuel, the spill that would be "
        "hardest to clean in ice. Binding is the operative word: "
        "earlier Arctic agreements were declarations, and this one's "
        "obligations survive changes of government.",
    "First treatment for a fatal childhood disease wins approval":
        "Regulators approved the first treatment for a fatal childhood "
        "genetic disease. The one time therapy delivers a working copy "
        "of the faulty gene, and in trials most treated children "
        "reached milestones, sitting, standing, first words, that the "
        "disease had made impossible. Trial coverage reports the share "
        "meeting the main milestone as between 60 and 75 percent, "
        "depending on the age group counted, with the youngest treated "
        "children doing best. Approval raises the questions that follow "
        "every one time therapy: a price in the millions, and "
        "durability that only years of follow up can prove.",
    "Finance ministers set a start date for the global minimum corporate tax":
        "Finance ministers agreed the date the global minimum corporate "
        "tax takes effect. The tax sets a floor of fifteen percent on "
        "the profits of large multinationals wherever they are booked, "
        "ending the era in which a firm could owe almost nothing by "
        "routing income through a small jurisdiction. Agreeing the "
        "start date was the last collective step; collection is "
        "national, and the first assessments will be argued over in "
        "detail. The agreement's real significance is that it exists at "
        "all: tax was the field where international coordination was "
        "said to be impossible.",
    "Bloc adopts binding rules for biometric identification in public":
        "A bloc of states adopted binding rules restricting biometric "
        "identification in public spaces. The rules ban real time mass "
        "scanning, the practice of identifying everyone passing a "
        "camera, while allowing narrow exceptions for serious crime "
        "under judicial order. Delayed identification, from recorded "
        "footage in a specific investigation, is regulated rather than "
        "banned, a distinction the drafters defended as the line "
        "between surveillance and policing. Technology rules date "
        "quickly, and this one carries a review clause and a list of "
        "covered techniques meant to be extended as the methods change.",
    "Grid operator retires its last oil fired peaker plant":
        "A grid operator retired its last oil fired peaker plant. "
        "Peakers run only in the busiest hours, a few dozen a year, and "
        "oil fired ones are the dirtiest capacity on most grids, kept "
        "because they start fast and sit cheaply. The replacement is a "
        "portfolio rather than a plant: batteries for the first hours "
        "of a peak and demand response contracts that pay large users "
        "to ease off. Whether that portfolio holds through the longest "
        "heat wave is the question the operator's own planners flag, "
        "and the plant is being mothballed rather than demolished for "
        "its first two winters.",
    "Constitutional court strikes down a blanket data retention law":
        "The constitutional court struck down a law requiring providers "
        "to retain all customer data for a year. Blanket retention has "
        "been struck down by several courts now, on a consistent "
        "reasoning: collecting everyone's data to investigate a few "
        "people's crimes reverses the presumption the law is built on. "
        "The court left targeted retention standing, where a judge "
        "orders a specific person's data preserved, which investigators "
        "say covers most real cases anyway. The legislature has a year "
        "to write a narrower law if it wants one, and the interior "
        "ministry says it will try.",
    "Two states exchange ambassadors after a decade without them":
        "Two states exchanged ambassadors for the first time in a "
        "decade. The exchange completes a normalization that began with "
        "trade talks two years ago and proceeded through the usual "
        "sequence: a liaison office, then consulates, then this. "
        "Ambassadors matter less for ceremony than for access; an "
        "ambassador can get a meeting in a crisis that a charge "
        "d'affaires cannot, and crises are when the channel earns its "
        "keep. Both foreign ministries published identical statements, "
        "a small choreographed detail that old hands read as the surest "
        "sign the process is being managed carefully.",
    "Million patient study links a common drug to lower dementia risk":
        "A study of more than a million patient records found that a "
        "common blood pressure drug was associated with lower dementia "
        "risk. Studies of this size can find small associations "
        "reliably, and this one is large enough that the link is "
        "unlikely to be chance; what it cannot do is show the drug "
        "caused the protection, since doctors chose who received it for "
        "reasons that may themselves track dementia risk. Some coverage "
        "presents the link as a reason to switch drugs; the authors and "
        "independent specialists stress it is an association that only a "
        "trial can settle, and one is now being designed.",
    "Postal banks merge into a single public bank":
        "The country's postal banks merged into a single public bank. "
        "Postal banking survives because post offices are everywhere "
        "banks are not, and the merged bank keeps a branch in every "
        "town while combining the back offices and payment systems that "
        "made the regional banks expensive to run. Mergers of public "
        "banks are usually where branch closures hide, so the "
        "commitment to keep every branch is written into the merger law "
        "for five years. The new bank starts as one of the country's "
        "largest by customers and smallest by lending, a combination "
        "its charter is meant to preserve.",
    "Researchers release an open model for sign language translation":
        "Researchers released an open model that translates sign "
        "language to text in real time. The model was trained with deaf "
        "communities, who will govern its further development, an "
        "arrangement the researchers describe as the difference between "
        "a tool for deaf people and a tool about them. Sign languages "
        "are full languages with their own grammars, and they differ by "
        "country, so the model covers one sign language well and is "
        "honest about the rest. Its first uses are likely to be "
        "practical ones: counters, classrooms, and emergency calls, "
        "where a rough translation now beats none.",
    "Major insurer stops underwriting new coal projects":
        "A major insurer said it will stop underwriting new coal "
        "projects. Insurance is the quiet chokepoint of the energy "
        "transition: a mine or plant that cannot be insured cannot be "
        "financed, whatever governments permit. This insurer joins a "
        "line of firms that have withdrawn from coal over five years, "
        "usually citing risk rather than principle, since coal assets "
        "concentrate exactly the transition and liability exposures "
        "insurers are paid to avoid. Existing policies run to their "
        "terms, so the effect arrives project by project, at the moment "
        "each new mine looks for cover.",
    "Election officials adopt paper ballots across the country":
        "Election officials adopted paper ballots as the standard "
        "across the country. The shift completes a retreat from "
        "paperless electronic voting driven by a simple argument: "
        "software can be recounted only by trusting software, while "
        "paper can be recounted by hand in front of observers. The "
        "standard keeps scanners for counting, with the paper as the "
        "record of truth, and requires audits that sample ballots "
        "against machine totals. It is a deliberately conservative "
        "technology choice, made by officials who concluded that in "
        "elections, verifiability outranks convenience.",
    "Ferry service resumes between two island states":
        "A ferry service between two island states resumed after an "
        "eight year gap. The route is the cheapest link for passengers "
        "and freight between the islands, and its absence pushed trade "
        "onto small aircraft and informal boats, at prices that shaped "
        "what islanders ate and built with. The service stopped over a "
        "dispute about port fees and restarted when a new port authority "
        "split the difference. The first sailings carried a waiting "
        "list, and the operator, a public company, has promised the "
        "timetable will survive the winter schedule review.",
    "Clinics adopt a shorter tuberculosis treatment course":
        "Clinics began adopting a tuberculosis treatment course half "
        "the usual length. Tuberculosis treatment fails socially before "
        "it fails medically: six months of daily pills is a regimen "
        "many patients, feeling better at two months, quietly abandon, "
        "breeding resistance. Trials showed the shorter course cured as "
        "many patients with fewer dropouts, which is why clinics are "
        "moving before every guideline has caught up. Supply of the "
        "drug combination is the practical limit, and the global fund "
        "that buys most of it has begun shifting orders.",
    "Unemployment falls to its lowest in a decade in a large economy":
        "Unemployment in a large economy fell to its lowest rate in a "
        "decade. The strongest gains came in the regions that recovered "
        "slowest from the last downturn, which economists note is the "
        "usual pattern late in an expansion, when employers finally "
        "hire in the places they passed over first. A low rate is not "
        "the whole story: wage growth and the share of working age "
        "people in work at all tell the rest, and both improved more "
        "slowly. Still, a decade low is a milestone for the workers it "
        "counts, whatever the qualifications.",
    "National archive releases millions of declassified documents online":
        "A national archive released millions of declassified documents "
        "online. It is the largest single release in the archive's "
        "history, covering diplomacy and science from the last century, "
        "and it arrives because digitization finally outpaced the "
        "backlog that kept releases small. Historians will mine it for "
        "years; the immediate effect is on arguments already running, "
        "where claims that rested on absent documents can now be "
        "checked. The archive redacted names of living people and a "
        "small share of pages, and publishes its redaction rules with "
        "the release, which researchers say is nearly as valuable.",
    "Wetland restoration project completes its first phase":
        "A wetland restoration project completed its first phase, "
        "reflooding farmland drained a century ago. The drained land "
        "had been sinking as its peat dried, so the project is as much "
        "about stopping a slow loss as creating a habitat. Breeding "
        "birds returned within a season, which ecologists expected and "
        "still recorded with some ceremony, since return is the metric "
        "the project's funders will judge it by. Later phases depend on "
        "buying out more farms at prices the first phase's publicity "
        "has, awkwardly, raised.",
    "Regulator opens a consultation on loot boxes in games":
        "A consumer regulator opened a consultation on loot boxes in "
        "video games. The question is whether paid random rewards are "
        "gambling in substance: they cost money, their outcome is "
        "chance, and their prizes can sometimes be sold, the three "
        "elements gambling law usually requires. The games industry "
        "argues the prizes have no cash value and the boxes are "
        "entertainment. Consultations of this kind precede regulation "
        "more often than not, and several countries have already "
        "answered the question in law, in both directions, which gives "
        "the regulator a worked set of examples.",
    "Two cities on different continents sign a twinning agreement":
        "Two port cities on different continents signed a twinning "
        "agreement. Twinning is often ceremonial, an exchange of "
        "plaques and school trips, but these two cities have a working "
        "subject in common: both were founded behind flood defenses and "
        "both are rebuilding them for a higher sea. Their engineers "
        "will exchange staff, and their mayors were careful to announce "
        "the technical programme before the cultural one. Agreements of "
        "this kind live or die on whether anyone's job depends on them, "
        "and here, unusually, someone's does.",
    "Botanists rediscover a plant thought extinct for a century":
        "Botanists rediscovered a flowering plant thought extinct for a "
        "century. A small population was found in a valley that survey "
        "teams had not visited in decades, which is how many "
        "rediscoveries happen: the species was not hiding, merely "
        "unlooked for. The find matters beyond sentiment, since a "
        "living population carries genetic variety that herbarium "
        "specimens cannot return to the wild. The team is keeping the "
        "location quiet, the standard precaution, because the collector "
        "trade that helped empty such valleys still exists.",
    "Fuel prices dip below a symbolic threshold at the pumps":
        "Fuel prices dipped below a symbolic threshold for the first "
        "time in two years. The threshold is symbolic in the precise "
        "sense: nothing mechanical changes at it, but drivers notice it "
        "on the signs, and governments that take credit for prices will "
        "take this one. Behind it sit weaker demand and fuller storage, "
        "the unglamorous mechanics that actually set pump prices, along "
        "with a lag of weeks between wholesale and retail that "
        "motorists suspect, correctly, of being quicker in one "
        "direction than the other.",
    "Retro computing fair draws its largest crowd yet":
        "A retro computing fair drew its largest crowd yet. Restored "
        "machines from five decades ran software their makers last "
        "updated a generation ago, kept alive by a hobby that has "
        "become an archive: the exhibitors repair, document, and "
        "emulate because no institution was doing it. The crowd skews "
        "younger than the machines, which the organizers cite as the "
        "point. Computing is the first technology whose entire history "
        "is at risk of becoming unreadable within living memory, and "
        "fairs like this are part of how that loss is being prevented, "
        "one power supply at a time.",
    "Community wind farm pays its first dividend to residents":
        "A community owned wind farm paid its first dividend to the "
        "residents who funded it. The farm was financed by local "
        "subscription, an ownership model meant to answer the usual "
        "objection to turbines, that their profits leave the area that "
        "hosts them. Three years of turning produced a modest dividend, "
        "which was always the honest scale of the promise. The model's "
        "real return may be the planning lesson: the turbines were "
        "approved with little opposition in a district that had fought "
        "commercial schemes, and other villages have begun copying the "
        "structure.",
    "Post office trials evening opening at city branches":
        "The post office began trialling evening opening at city "
        "branches. It is a small change aimed at workers who cannot "
        "reach a counter during the day, which in practice means most "
        "of the people who still need counters, for parcels, forms, and "
        "payments that have not moved online for them. Post offices "
        "have been closing branches for decades as mail volumes fall; "
        "evening hours are the opposite bet, that the network's value "
        "is its presence and its hours should match the lives around "
        "it. The trial runs for six months in twelve branches.",
    "Nations adopt a binding global treaty on plastic pollution":
        "Negotiators adopted a binding global treaty on plastic "
        "pollution after a final round that ran two days past its "
        "deadline. The treaty caps virgin plastic production and sets "
        "collection targets, addressing the material at its source "
        "rather than only at the shoreline where it is photographed. "
        "Most outlets lead on the production cap; industry coverage "
        "stresses that the targets bind only after ratification by "
        "sixty states, which is the treaty's soft underbelly and its "
        "drafters' deliberate choice, since a weaker text that enters "
        "into force beats a stronger one that waits. The petrochemical "
        "states that resisted the cap signed in the end, in exchange "
        "for the timeline.",
    "One dose vaccine prevents a major childhood disease in a large trial":
        "A single dose vaccine prevented a major childhood disease in a "
        "large trial across three countries. The result matters as much "
        "for logistics as for medicine: the children vaccination "
        "campaigns miss are usually missed at the second visit, so a "
        "vaccine that finishes in one visit reaches the places multi "
        "dose schedules cannot. Health agencies said the result could "
        "transform campaigns in remote regions, and manufacturers will "
        "now face the production question, since a one dose product "
        "used worldwide is needed in quantities few plants can make. "
        "Pricing for public programmes was pledged in principle at the "
        "announcement.",
    "Two nuclear states agree to halve their tactical arsenals":
        "Two nuclear states agreed to halve their tactical nuclear "
        "arsenals over five years. Tactical weapons, the shorter range "
        "kind meant for battlefields, have sat outside most arms "
        "control, counted loosely or not at all, which makes an "
        "agreement to halve them a first in more than a decade. "
        "Verification will lean on declared stockpiles and inspections "
        "whose details are still being written, the part of every such "
        "agreement where good intentions go to be tested. Even so, a "
        "signed reduction reverses a long drift in which these arsenals "
        "only grew and only grew quieter.",
    "Regional bloc launches a shared instant payment system":
        "A regional bloc launched a shared instant payment system "
        "linking its member states' banks. People in the bloc can now "
        "send money across its internal borders in seconds at near zero "
        "cost, where the same transfer took days and a percentage not "
        "long ago. Payment rails are unglamorous and foundational: they "
        "decide what small trade is worth doing, and cross border fees "
        "had quietly taxed the bloc's own single market. The system was "
        "built by the bloc's central banks as public infrastructure, a "
        "model other regions are watching because private networks had "
        "not closed the gap.",
    "Cloud providers adopt a common standard for reporting outages":
        "The largest cloud providers adopted a common standard for "
        "reporting outages. Customers have complained for years that "
        "each provider describes failures in its own language, on its "
        "own clock, making it impossible to compare reliability or even "
        "to reconstruct what happened. The standard fixes the format: "
        "start and end times, affected services, and a cause published "
        "within a set period. It exists because the largest customers, "
        "governments among them, demanded it in contracts, which is how "
        "most useful standards actually arrive. Reliability marketing "
        "will now have numbers it cannot choose.",
    "Appeals court upholds a ban on targeted advertising to children":
        "An appeals court upheld a ban on targeted advertising to "
        "children. The ruling holds that profiling minors for marketing "
        "is not protected commercial speech, because children cannot "
        "meaningfully consent to the tracking the targeting rests on. "
        "Advertisers may still advertise to children in the older "
        "sense, placing ads by context rather than by profile, and the "
        "judgment draws exactly that line. The case is expected to be "
        "appealed once more, but platforms operating in the "
        "jurisdiction have already begun adjusting their systems, which "
        "is often how such rulings take effect before they are final.",
    "Solar powered desalination plant opens on the coast":
        "A desalination plant powered entirely by solar energy opened "
        "on the coast. Desalination has always been an energy decision "
        "disguised as a water decision: the water is there, the power "
        "to extract it was the cost. Pairing the plant with solar, and "
        "running it hardest when the sun is strongest, brings its water "
        "to a price the region's utility can carry, supplying a tenth "
        "of drinking water. The brine, desalination's other product, "
        "goes to a salt works rather than back to the sea in "
        "concentrated form, a detail the operators emphasize because it "
        "answers the standard objection.",
    "Generic version of a costly cancer drug reaches pharmacies":
        "A generic version of a costly cancer drug reached pharmacies "
        "at a fifth of the branded price. Three makers entered the "
        "market as the patent expired, which is the condition under "
        "which generics actually cut prices rather than shadowing them. "
        "The drug's branded price had become a public argument about "
        "access, with patients rationing doses in some health systems; "
        "at the generic price, the same systems can treat everyone the "
        "guidelines cover. Oncologists note the molecule is identical "
        "and the trials are not rerun, which is the quiet machinery by "
        "which most medicine becomes affordable.",
    "River states agree to share flow data in real time":
        "States along a shared river agreed to publish its flow data in "
        "real time. It sounds like a technicality and negotiators say "
        "it took longer to win than any quota, because data is power in "
        "a water dispute: the state that measures the river frames the "
        "argument about it. Shared gauges, published openly, mean "
        "droughts and releases can no longer be described differently in "
        "each capital. The agreement grew out of a flood season in "
        "which contradictory numbers from two states hampered the "
        "response, a failure specific enough to build a rule on.",
    "Credit unions agree to cap overdraft fees":
        "A federation of credit unions agreed to cap overdraft fees for "
        "all members. Overdraft fees fall overwhelmingly on the account "
        "holders with the least money, a pattern regulators have "
        "documented for years and banks have defended as the price of "
        "the service. Credit unions, owned by their members, are "
        "positioned to move first, and their federation says the cap "
        "will save its lowest income members the most, which is "
        "arithmetic rather than altruism: those members pay most of the "
        "fees. Whether the cap pressures the large banks is the "
        "question consumer advocates are now pressing.",
    "Public broadcaster releases its archive under an open licence":
        "A public broadcaster released a century of radio and "
        "television archive under an open licence. Schools and creators "
        "may reuse it freely, ending the era in which the nation's "
        "recorded memory sat behind rights windows and per clip fees. "
        "The release is partial in the honest ways: music rights and "
        "some contributors' contracts keep a share of the catalogue "
        "closed, and the broadcaster publishes the gaps. Even so, it is "
        "among the largest cultural releases ever made, and its first "
        "effects are likely to be in classrooms, where teachers have "
        "waited longest for legal access.",
    "Ombudsman gains power to order refunds from public agencies":
        "The public ombudsman gained the power to order refunds from "
        "agencies that wrongly charge citizens. Until now the "
        "ombudsman's findings were recommendations, and agencies could "
        "and did decline them, leaving citizens right in principle and "
        "out of pocket in fact. An order power changes the office from "
        "a critic of administration into a small court of last resort, "
        "which is why the change was debated for years. The first "
        "orders will be watched for their size and their targets; "
        "ombudsmen elsewhere say the power is used rarely and obeyed "
        "almost always, which is the combination the office wants.",
    "Farmers adopt a water saving irrigation standard":
        "Farmers across a dry basin adopted a shared irrigation "
        "standard that trials showed cuts water use by a quarter "
        "without reducing yields. The standard is mostly about timing "
        "and measurement: soil moisture read before watering rather "
        "than after, and deliveries scheduled by need across the basin "
        "instead of by rotation. Its adoption was voluntary and spread "
        "farm to farm, which agronomists say is why it is holding. In a "
        "basin where every user's saving is another's supply, a shared "
        "standard also gives the river authority numbers it can plan "
        "against.",
    "Consulates agree shared visa processing for students":
        "Consulates of three states agreed to process student visas "
        "jointly. An applicant files once, at any of the three "
        "consulates, for study in any of the three, replacing parallel "
        "applications with different forms, fees, and queues. The "
        "agreement grew out of the three states' shared university "
        "programmes, whose students move between campuses and were "
        "being re vetted at every border. Joint processing requires "
        "shared standards for refusal, which is the sensitive part the "
        "negotiators say took longest. Universities in the three states "
        "expect applications to rise now that the paperwork has halved.",
    "Study links gum disease treatment to fewer heart events":
        "A study found that patients treated for gum disease had fewer "
        "heart events in the following years. The association fits a "
        "known mechanism, chronic inflammation, and it has appeared in "
        "smaller studies before; this one follows a large group long "
        "enough for heart events to accumulate in countable numbers. It "
        "remains an association: people who get their gums treated "
        "differ from those who do not in habits and income, and the "
        "authors say a randomized trial, difficult here, would be "
        "needed to prove the treatment itself protects the heart. "
        "Dentists and cardiologists are, unusually, citing the same paper.",
    "Two capitals sign a student exchange pact":
        "Two capitals signed a student exchange pact that will send a "
        "thousand students each way every year. It is the largest such "
        "scheme between the two countries, and its symmetry is the "
        "point: exchange programmes that run one way become a form of "
        "departure, while two way flows build the alumni networks both "
        "governments say they want. The pact covers tuition recognition "
        "and visas, the two frictions that kill exchanges in practice. "
        "Its first cohort leaves next autumn, chosen, the ministries "
        "say, by lottery among qualified applicants rather than by the "
        "usual interviews.",
    "Night train routes return between three capitals":
        "Night train services returned between three capitals after a "
        "decade away. The first trains sold out, carrying travellers "
        "who chose berths over early flights, a market that revived as "
        "rail operators relearned an old trade: selling sleep and a "
        "city centre arrival instead of speed. The routes were cut when "
        "low cost flights made them look obsolete, and their return "
        "owes something to carbon accounting and something to the "
        "simple misery of the dawn airport run. Whether the economics "
        "hold outside the first season of enthusiasm is the operator's "
        "stated test.",
    "Phone maker commits to ten years of software updates":
        "A phone maker committed to ten years of software updates for "
        "its new models. It is the longest pledge in the industry, and "
        "it answers regulators pressing on electronic waste with the "
        "mechanism that actually retires most phones: not broken "
        "hardware but abandoned software, after which banking and "
        "messaging apps stop working. A decade of updates changes the "
        "economics of a phone, making an old device a rational purchase "
        "rather than a compromise. The pledge covers security and "
        "system updates; whether the maker's successors honor it in "
        "year nine is a question only time and competition can answer.",
    "Court service publishes judgments with plain language summaries":
        "The court service began publishing plain language summaries "
        "alongside its judgments. The summaries are written for the "
        "parties and the public rather than for lawyers, and they state "
        "the decision, the reasons in ordinary words, and what happens "
        "next. Judgments have always been public in principle and "
        "unreadable in practice, which made court reporting a "
        "translation exercise with errors. Lawyers keep the full text, "
        "which remains the law; the summary is the door into it. The "
        "service says summaries will follow judgments within a day, and "
        "backfill the major cases of recent years.",
    "Rooftop solar passes a million homes in one country":
        "Rooftop solar installations passed a million homes in one "
        "country. The milestone arrived a year earlier than the "
        "industry's own forecasts, driven less by subsidy than by "
        "arithmetic: panels grew cheap enough that a roof earns its "
        "cost back within a mortgage's early years. A million roofs "
        "also change the grid's shape, since generation now sits behind "
        "a million meters, peaking at midday when the houses under it "
        "are often empty. The distribution companies' next problem, "
        "storing or shifting that noon surplus, is the sequel this "
        "milestone guarantees.",
    "Citizen scientists classify a million galaxy images":
        "Volunteers in a citizen science project classified their "
        "millionth galaxy image. The catalogue, built by eye because "
        "galaxy shapes resist tidy algorithms, would have taken a small "
        "professional team years; volunteers did it in months of spare "
        "minutes. Citizen science works where the task is human shaped, "
        "and morphology is exactly that. The completed catalogue feeds "
        "studies of how galaxies evolve, and the project has already "
        "moved its volunteers to a harder classification the "
        "professionals need next, which is the pattern by which these "
        "projects keep their people.",
    "Embassies hold a joint open day for the public":
        "Embassies in one capital held a joint open day. Thousands of "
        "visitors toured chanceries that are normally closed to the "
        "public, in an exercise diplomats describe as soft power at its "
        "most literal: queues, gardens, and national food stands. The "
        "open day began years ago with a handful of missions and now "
        "includes most of the diplomatic corps, partly because "
        "embassies noticed the goodwill and partly because no mission "
        "wants to be the closed door on the street. For residents it is "
        "a peculiar holiday, a walk through other countries without "
        "leaving their own.",
}

SUMMARY_LONG.update(BACKFILL_SUMMARY_LONG)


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


def load_tags_module():
    """The pipeline's deterministic tagger (app/src/pipeline/tags.py),
    loaded the same way as the feed list, so fixture events carry the
    same regions and subtopics a live run would compute."""
    tags_path = ROOT / "app" / "src" / "pipeline" / "tags.py"
    spec = importlib.util.spec_from_file_location("fixture_tags", tags_path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


TAGS = load_tags_module()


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
        # Region and subtopic tags from the pipeline's own rules
        # (tags.py), so the Pro subfilters have something honest to
        # bite on in the fixture too. Fixture outlets are names, not
        # feed ids, so only the gazetteer signal applies.
        "regions": TAGS.regions_for(headline, summary, []),
        "subtopics": TAGS.subtopics_for(domains, headline, summary),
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


def score_bands(events):
    """The pipeline's band arithmetic, mirrored: the run's scored
    events counted into one point bands, [0,1) through [9,10], for
    the Scoring page's distribution histogram (iteration 12)."""
    counts = [0] * 10
    for e in events:
        idx = int(e["composite"])
        if idx < 0:
            idx = 0
        elif idx > 9:
            idx = 9
        counts[idx] += 1
    return [
        {"min": float(i), "max": float(i + 1), "count": counts[i]}
        for i in range(10)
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
        "score_bands": score_bands(events),
        "feeds": load_feed_list(),
        # The run's funnel stages, in the pipeline's shape (iteration
        # 13): the fixture models one wide run, so its stage counts
        # are fixed, plausible, and internally chained: every stage
        # holds no more than the stage before it, and the last stage
        # is the published set itself.
        "funnel": {
            "feeds_read": len(load_feed_list()),
            "items_read": sum(RAW_ITEMS.values()),
            "items_after_dedup": 1502,
            "events_grouped": 1180,
            "candidates_eligible": 236,
            "candidates_taken": len(events),
            "events_scored": len(events),
            "events_published": len(events),
        },
    }


def main():
    # The backfill rides after the showcase window so the original 32
    # events keep their ids (fixture-01 to fixture-32) and the recent
    # window the reader opens on is unchanged.
    events = [build_event(i + 1, row)
              for i, row in enumerate(EVENTS + BACKFILL_EVENTS)]
    # The individual stories read behind each event (iteration 13):
    # every event carries at least one article per outlet it names,
    # and the rest of the run's raw intake lands in proportion to
    # how big the story is (its score times its outlets), allocated
    # by largest remainder so the counts sum exactly to the stats'
    # raw total. The feed's status line sums these per window, so
    # the fixture's denominators reconcile with its funnel counts.
    total_items = sum(RAW_ITEMS.values())
    mins = [e["outlet_count"] for e in events]
    weights = [e["composite"] * e["outlet_count"] for e in events]
    rest = total_items - sum(mins)
    raw_shares = [rest * w / sum(weights) for w in weights]
    extras = [int(x) for x in raw_shares]
    by_remainder = sorted(
        range(len(events)),
        key=lambda i: raw_shares[i] - extras[i],
        reverse=True,
    )
    for i in by_remainder[: rest - sum(extras)]:
        extras[i] += 1
    for e, minimum, extra in zip(events, mins, extras):
        e["item_count"] = minimum + extra
    assert sum(e["item_count"] for e in events) == total_items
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
