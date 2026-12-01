"""Curated starter feed list: about 60 high-signal open RSS feeds.

Rules for this list: wire services, public broadcasters, primary sources
(central banks, statistics offices, health bodies, journals) and established
specialist outlets only. No aggregators, no invented URLs — every entry is a
well-known public feed. Feeds die occasionally; ingest treats a dead feed as
a soft failure and moves on, and this file is the one place to prune it.

Tier: 1 = primary/wire/public source, 2 = major outlet, 3 = specialist.
Domain: one of config.DOMAINS (the feed's home vertical; the LLM may still
tag an event differently).
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Feed:
    id: str
    name: str
    url: str
    domain: str
    tier: int


FEEDS: list[Feed] = [
    # --- Geopolitics -------------------------------------------------------
    Feed("bbc-world", "BBC World", "http://feeds.bbci.co.uk/news/world/rss.xml", "Geopolitics", 2),
    Feed("guardian-world", "The Guardian World", "https://www.theguardian.com/world/rss", "Geopolitics", 2),
    Feed("aljazeera", "Al Jazeera", "https://www.aljazeera.com/xml/rss/all.xml", "Geopolitics", 2),
    Feed("dw", "Deutsche Welle", "https://rss.dw.com/rdf/rss-en-all", "Geopolitics", 2),
    Feed("france24", "France 24", "https://www.france24.com/en/rss", "Geopolitics", 2),
    Feed("npr-news", "NPR News", "https://feeds.npr.org/1001/rss.xml", "Geopolitics", 2),
    Feed("un-news", "UN News", "https://news.un.org/feed/subscribe/en/news/all/rss.xml", "Geopolitics", 1),
    Feed("nhk-world", "NHK World", "https://www3.nhk.or.jp/rss/news/cat0.xml", "Geopolitics", 2),
    Feed("cbc-top", "CBC Top Stories", "https://www.cbc.ca/webfeed/rss/rss-topstories", "Geopolitics", 2),
    Feed("euronews", "Euronews", "https://www.euronews.com/rss?format=mrss&level=theme&name=news", "Geopolitics", 2),
    Feed("the-hindu", "The Hindu", "https://www.thehindu.com/news/national/feeder/default.rss", "Geopolitics", 3),
    Feed("scmp", "South China Morning Post", "https://www.scmp.com/rss/91/feed", "Geopolitics", 3),
    Feed("abc-au", "ABC News Australia", "https://www.abc.net.au/news/feed/51120/rss.xml", "Geopolitics", 2),
    Feed("pbs-newshour", "PBS NewsHour", "https://www.pbs.org/newshour/feeds/rss.php", "Geopolitics", 2),

    # --- Science & Medicine --------------------------------------------------
    Feed("nature-news", "Nature News", "https://www.nature.com/nature.rss", "Science & Medicine", 1),
    Feed("sciencedaily", "ScienceDaily", "https://www.sciencedaily.com/rss/all.xml", "Science & Medicine", 3),
    Feed("bbc-science", "BBC Science", "http://feeds.bbci.co.uk/news/science_and_environment/rss.xml", "Science & Medicine", 2),
    Feed("guardian-science", "The Guardian Science", "https://www.theguardian.com/science/rss", "Science & Medicine", 2),
    Feed("sciam", "Scientific American", "https://rss.sciam.com/ScientificAmerican-Global", "Science & Medicine", 2),
    Feed("stat-news", "STAT News", "https://www.statnews.com/feed/", "Science & Medicine", 2),
    Feed("bbc-health", "BBC Health", "http://feeds.bbci.co.uk/news/health/rss.xml", "Science & Medicine", 2),
    Feed("who-news", "WHO News", "https://www.who.int/rss-feeds/news-english.xml", "Science & Medicine", 1),
    Feed("physorg", "Phys.org", "https://phys.org/rss-feed/", "Science & Medicine", 3),
    Feed("new-scientist", "New Scientist", "https://www.newscientist.com/feed/home/", "Science & Medicine", 2),
    Feed("mit-news", "MIT News", "https://news.mit.edu/rss/feed", "Science & Medicine", 3),

    # --- AI & Technology -------------------------------------------------------
    Feed("ars-technica", "Ars Technica", "https://feeds.arstechnica.com/arstechnica/index", "AI & Technology", 2),
    Feed("the-verge", "The Verge", "https://www.theverge.com/rss/index.xml", "AI & Technology", 2),
    Feed("mit-tech-review", "MIT Technology Review", "https://www.technologyreview.com/feed/", "AI & Technology", 2),
    Feed("wired", "Wired", "https://www.wired.com/feed/rss", "AI & Technology", 2),
    Feed("techcrunch", "TechCrunch", "https://techcrunch.com/feed/", "AI & Technology", 3),
    Feed("hacker-news", "Hacker News", "https://news.ycombinator.com/rss", "AI & Technology", 3),
    Feed("bbc-tech", "BBC Technology", "http://feeds.bbci.co.uk/news/technology/rss.xml", "AI & Technology", 2),
    Feed("guardian-tech", "The Guardian Technology", "https://www.theguardian.com/technology/rss", "AI & Technology", 2),
    Feed("arxiv-cs-ai", "arXiv cs.AI", "https://export.arxiv.org/rss/cs.AI", "AI & Technology", 1),
    Feed("openai-news", "OpenAI News", "https://openai.com/news/rss.xml", "AI & Technology", 1),
    Feed("google-research", "Google Research Blog", "https://research.google/blog/rss/", "AI & Technology", 1),
    Feed("venturebeat", "VentureBeat", "https://venturebeat.com/feed/", "AI & Technology", 3),

    # --- Macroeconomics ---------------------------------------------------------
    Feed("fed-press", "Federal Reserve Press Releases", "https://www.federalreserve.gov/feeds/press_all.xml", "Macroeconomics", 1),
    Feed("bbc-business", "BBC Business", "http://feeds.bbci.co.uk/news/business/rss.xml", "Macroeconomics", 2),
    Feed("guardian-business", "The Guardian Business", "https://www.theguardian.com/business/rss", "Macroeconomics", 2),
    Feed("economist-finance", "The Economist Finance", "https://www.economist.com/finance-and-economics/rss.xml", "Macroeconomics", 2),
    Feed("economist-business", "The Economist Business", "https://www.economist.com/business/rss.xml", "Macroeconomics", 2),
    Feed("cnbc-top", "CNBC Top News", "https://www.cnbc.com/id/100003114/device/rss/rss.html", "Macroeconomics", 2),
    Feed("boe-news", "Bank of England News", "https://www.bankofengland.co.uk/rss/news", "Macroeconomics", 1),
    Feed("bls-latest", "Bureau of Labor Statistics", "https://www.bls.gov/feed/bls_latest.rss", "Macroeconomics", 1),

    # --- Climate & Energy ---------------------------------------------------------
    Feed("carbon-brief", "Carbon Brief", "https://www.carbonbrief.org/feed/", "Climate & Energy", 2),
    Feed("guardian-environment", "The Guardian Environment", "https://www.theguardian.com/environment/rss", "Climate & Energy", 2),
    Feed("inside-climate", "Inside Climate News", "https://insideclimatenews.org/feed/", "Climate & Energy", 2),
    Feed("grist", "Grist", "https://grist.org/feed/", "Climate & Energy", 3),
    Feed("mongabay", "Mongabay", "https://news.mongabay.com/feed/", "Climate & Energy", 3),
    Feed("nasa-news", "NASA Breaking News", "https://www.nasa.gov/rss/dyn/breaking_news.rss", "Climate & Energy", 1),
    Feed("cleantechnica", "CleanTechnica", "https://cleantechnica.com/feed/", "Climate & Energy", 3),
    Feed("yale-climate", "Yale Climate Connections", "https://yaleclimateconnections.org/feed/", "Climate & Energy", 3),

    # --- Policy & Law ---------------------------------------------------------------
    Feed("politico", "Politico", "https://rss.politico.com/politics-news.xml", "Policy & Law", 2),
    Feed("scotusblog", "SCOTUSblog", "https://www.scotusblog.com/feed/", "Policy & Law", 2),
    Feed("propublica", "ProPublica", "https://www.propublica.org/feeds/propublica/main", "Policy & Law", 2),
    Feed("brookings", "Brookings", "https://www.brookings.edu/feed/", "Policy & Law", 3),
    Feed("govuk", "GOV.UK Announcements", "https://www.gov.uk/government/announcements.atom", "Policy & Law", 1),
    Feed("guardian-politics", "The Guardian Politics", "https://www.theguardian.com/politics/rss", "Policy & Law", 2),
    Feed("the-hill", "The Hill", "https://thehill.com/feed/", "Policy & Law", 3),
]


def feeds_by_domain(domain: str) -> list[Feed]:
    return [f for f in FEEDS if f.domain == domain]
