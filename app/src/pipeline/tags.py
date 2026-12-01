"""Deterministic region and subtopic tagging for event records.

The Pro subfilters (owner ruling, 2026-11-30) filter the feed by
region and by subtopic within a domain. Those filters ride fields on
the event record, and the fields are computed here, in the pipeline,
with rules a reader could in principle audit: no model call, no
hidden judgment.

Regions come from two honest signals, unioned and capped:

  1. A gazetteer of place names matched against the headline and the
     consensus summary (the story is about the place it names).
  2. The home region of the cluster's feeds, when every feed in the
     cluster is a national or regional outlet with a known home
     (a story carried only by the Indian national press is an Asia
     story even when its headline names no place).

Subtopics come from keyword rules per domain, matched against the
headline and summary. The taxonomy is small on purpose: a subtopic
exists only where a domain genuinely splits that way in the news.
The web app's filter list mirrors SUBTOPICS and REGIONS from here
(web/js/config.js carries the same lists, marked as mirrors).

Both functions return sorted lists, possibly empty. An empty region
list means the tagging found no region worth claiming; the filters
treat untagged events as not matching a region choice, which is the
honest reading of a filter.
"""

from __future__ import annotations

import re

REGIONS = [
    "Africa",
    "Asia",
    "Europe",
    "Latin America",
    "Middle East",
    "North America",
    "Oceania",
]

# Place name -> region. Headline-sized geography: countries, capitals,
# and the regions themselves. Kept to names that appear in headlines
# without ambiguity (no Georgia-the-state problem: bare "Georgia" in
# this app's world news context is the country, and the gazetteer is
# only ever applied to world news copy).
GAZETTEER: dict[str, str] = {
    # Europe
    "europe": "Europe", "european union": "Europe", "eu ": "Europe",
    "britain": "Europe", "ukraine": "Europe", "kyiv": "Europe",
    "russia": "Europe", "moscow": "Europe", "france": "Europe",
    "paris": "Europe", "germany": "Europe", "berlin": "Europe",
    "italy": "Europe", "rome": "Europe", "spain": "Europe",
    "madrid": "Europe", "poland": "Europe", "warsaw": "Europe",
    "netherlands": "Europe", "amsterdam": "Europe",
    "sweden": "Europe", "norway": "Europe", "finland": "Europe",
    "denmark": "Europe", "greece": "Europe", "athens": "Europe",
    "portugal": "Europe", "hungary": "Europe", "london": "Europe",
    "brussels": "Europe", "nato": "Europe",
    # Asia
    "asia": "Asia", "china": "Asia", "beijing": "Asia",
    "india": "Asia", "delhi": "Asia", "japan": "Asia",
    "tokyo": "Asia", "south korea": "Asia", "seoul": "Asia",
    "taiwan": "Asia", "hong kong": "Asia", "pakistan": "Asia",
    "bangladesh": "Asia", "vietnam": "Asia", "thailand": "Asia",
    "indonesia": "Asia", "philippines": "Asia", "myanmar": "Asia",
    "sri lanka": "Asia", "nepal": "Asia", "singapore": "Asia",
    "malaysia": "Asia", "cambodia": "Asia",
    # Middle East
    "middle east": "Middle East", "israel": "Middle East",
    "gaza": "Middle East", "iran": "Middle East",
    "tehran": "Middle East", "iraq": "Middle East",
    "saudi arabia": "Middle East", "yemen": "Middle East",
    "syria": "Middle East", "lebanon": "Middle East",
    "qatar": "Middle East", "dubai": "Middle East",
    "turkey": "Middle East", "ankara": "Middle East",
    # Africa
    "africa": "Africa", "nigeria": "Africa", "kenya": "Africa",
    "ethiopia": "Africa", "sudan": "Africa", "egypt": "Africa",
    "cairo": "Africa", "south africa": "Africa", "ghana": "Africa",
    "morocco": "Africa", "algeria": "Africa", "libya": "Africa",
    "somalia": "Africa", "congo": "Africa", "mozambique": "Africa",
    # North America
    "north america": "North America", "united states": "North America",
    "washington": "North America", "canada": "North America",
    "ottawa": "North America", "mexico city": "North America",
    # Latin America (Mexico the country sits here in news usage)
    "latin america": "Latin America", "mexico": "Latin America",
    "brazil": "Latin America", "argentina": "Latin America",
    "chile": "Latin America", "peru": "Latin America",
    "colombia": "Latin America", "venezuela": "Latin America",
    "cuba": "Latin America", "haiti": "Latin America",
    # Oceania
    "australia": "Oceania", "sydney": "Oceania",
    "new zealand": "Oceania", "pacific islands": "Oceania",
    "papua new guinea": "Oceania", "fiji": "Oceania",
}

# Feed id -> home region, for national and regional outlets whose
# coverage is anchored in one region. Global wires (Reuters, AP, BBC
# World, Al Jazeera, Euronews) are deliberately absent: their home
# says nothing about a story's region.
FEED_HOME_REGION: dict[str, str] = {
    "the-hindu": "Asia", "scmp": "Asia", "nhk-world": "Asia",
    "abc-au": "Oceania", "cbc-top": "North America",
    "npr-news": "North America", "pbs-newshour": "North America",
}

# Subtopic -> keywords, per domain. A subtopic is claimed when any of
# its keywords appears in the headline or summary (word-boundary
# match, case-insensitive). One event may carry several subtopics,
# across several of its domains.
SUBTOPICS: dict[str, dict[str, list[str]]] = {
    "Geopolitics": {
        "Diplomacy": ["summit", "talks", "envoy", "treaty", "ceasefire",
                      "negotiat", "ambassador", "foreign minister"],
        "Conflict": ["war", "missile", "airstrike", "troops", "invasion",
                     "offensive", "bombardment", "militia", "front line"],
        "Elections": ["election", "vote", "ballot", "campaign", "referendum"],
        "Trade": ["tariff", "trade deal", "exports", "imports", "sanctions"],
        "Migration": ["migrant", "refugee", "asylum", "border crossing"],
    },
    "Science & Medicine": {
        "Medicine": ["trial", "vaccine", "therapy", "patients", "disease",
                     "cancer", "treatment", "clinical"],
        "Public Health": ["outbreak", "epidemic", "who ", "public health",
                          "virus", "infection"],
        "Space": ["spacecraft", "orbit", "telescope", "asteroid", "moon",
                  "mars", "satellite launch"],
        "Climate Science": ["emissions", "warming", "ice sheet", "sea level",
                            "carbon dioxide", "methane"],
        "Biology": ["species", "gene", "evolution", "ecosystem", "fossil"],
        "Physics": ["fusion", "particle", "quantum", "reactor", "neutrino"],
    },
    "AI & Technology": {
        "Artificial Intelligence": ["ai model", "artificial intelligence",
                                    "language model", "machine learning",
                                    "chatbot", "neural"],
        "Chips": ["chip", "semiconductor", "gpu", "foundry", "transistor"],
        "Cybersecurity": ["hack", "breach", "ransomware", "cyberattack",
                          "malware", "phishing"],
        "Policy & Regulation": ["regulat", "antitrust", "ban", "lawsuit",
                                "privacy law", "copyright"],
        "Consumer Tech": ["iphone", "android", "smartphone", "app store",
                          "social media", "streaming"],
    },
    "Macroeconomics": {
        "Central Banks": ["central bank", "interest rate", "federal reserve",
                          "ecb", "bank of england", "rate cut", "rate rise"],
        "Inflation": ["inflation", "consumer prices", "cost of living"],
        "Jobs": ["jobs", "unemployment", "wages", "hiring", "labour market",
                 "labor market"],
        "Markets": ["stocks", "shares", "bond", "market rally", "index"],
        "Trade": ["tariff", "trade deficit", "exports", "imports"],
        "Housing": ["housing", "mortgage", "rent", "house prices"],
    },
    "Climate & Energy": {
        "Renewables": ["solar", "wind farm", "renewable", "hydroelectric",
                       "geothermal"],
        "Fossil Fuels": ["oil", "natural gas", "coal", "opec", "pipeline"],
        "Climate Policy": ["climate summit", "cop3", "cop2", "paris agreement",
                           "net zero", "climate law"],
        "Extreme Weather": ["heatwave", "flood", "wildfire", "hurricane",
                            "drought", "storm"],
        "Nuclear": ["nuclear", "reactor", "uranium"],
        "Batteries & Storage": ["battery", "batteries", "storage", "lithium"],
    },
    "Policy & Law": {
        "Courts": ["court", "judge", "ruling", "verdict", "trial", "appeal"],
        "Legislation": ["bill", "lawmakers", "parliament", "congress",
                        "legislation", "senate", "statute"],
        "Regulation": ["regulat", "agency", "oversight", "compliance",
                       "watchdog"],
        "Civil Rights": ["civil rights", "discrimination", "protest",
                         "free speech", "voting rights"],
        "Immigration": ["immigration", "deportation", "asylum", "visa",
                        "border policy"],
    },
}

ALL_SUBTOPICS = sorted(
    {name for per_domain in SUBTOPICS.values() for name in per_domain}
)


def _contains(text: str, phrase: str) -> bool:
    return re.search(r"\b" + re.escape(phrase.strip()) + r"\b", text) is not None


def regions_for(headline: str, summary: str, feed_ids: list[str]) -> list[str]:
    """The regions an event belongs to, from its words and its feeds."""
    text = (headline + " " + (summary or "")).lower()
    found = {
        region for name, region in GAZETTEER.items() if _contains(text, name)
    }
    homes = {FEED_HOME_REGION[f] for f in feed_ids if f in FEED_HOME_REGION}
    if homes and len(homes) == 1:
        found |= homes
    return sorted(found)[:3]


def subtopics_for(domains: list[str], headline: str, summary: str) -> list[str]:
    """The subtopics an event carries, from the keyword rules."""
    text = (headline + " " + (summary or "")).lower()
    found = set()
    for domain in domains:
        for name, keywords in SUBTOPICS.get(domain, {}).items():
            if any(_contains(text, kw) for kw in keywords):
                found.add(name)
    return sorted(found)
