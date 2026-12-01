"""Curated feed list: 214 high-signal open RSS feeds.

The first 60 are English-language wires, public broadcasters, primary
sources and major outlets. Iteration 9 (2026-11-30)
added 154 more: the major wires and national outlets in 28 other
languages, and regional English editions the first list missed. Every
added URL was fetch verified before it landed here: it had to answer,
parse as a feed, and carry entries. Candidates that failed the check
(bot walls, dead addresses, and hosts this network cannot reach, the
French national press among them) were left out rather than guessed
at; the iteration 9 report lists them for a later round.

Rules for this list: wire services, public broadcasters, primary sources
(central banks, statistics offices, health bodies, journals) and established
specialist outlets only. No aggregators, no invented URLs — every entry is a
well-known public feed. Feeds die occasionally; ingest treats a dead feed as
a soft failure and moves on, and this file is the one place to prune it.

Tier: 1 = primary/wire/public source, 2 = major outlet, 3 = specialist.
Domain: one of config.DOMAINS (the feed's home vertical; the LLM may still
tag an event differently).
Language: the feed's publication language as an ISO 639-1 code. It rides
on every item the feed produces, so an event knows which languages its
reporting arrived in; clustering and scoring stay language blind for now
(see iteration 9's notes in textutil.py and cluster.py).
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
    language: str = "en"


FEEDS: list[Feed] = [
    # --- Geopolitics -------------------------------------------------------
    Feed("bbc-world", "BBC World", "http://feeds.bbci.co.uk/news/world/rss.xml", "Geopolitics", 2),
    Feed("guardian-world", "The Guardian World", "https://www.theguardian.com/world/rss", "Geopolitics", 2),
    Feed("aljazeera", "Al Jazeera", "https://www.aljazeera.com/xml/rss/all.xml", "Geopolitics", 2),
    Feed("dw", "Deutsche Welle", "https://rss.dw.com/rdf/rss-en-all", "Geopolitics", 2),
    Feed("france24", "France 24", "https://www.france24.com/en/rss", "Geopolitics", 2),
    Feed("npr-news", "NPR News", "https://feeds.npr.org/1001/rss.xml", "Geopolitics", 2),
    Feed("un-news", "UN News", "https://news.un.org/feed/subscribe/en/news/all/rss.xml", "Geopolitics", 1),
    Feed("nhk-world", "NHK News", "https://www3.nhk.or.jp/rss/news/cat0.xml", "Geopolitics", 2, language="ja"),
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
    # Iteration 9 expansion, Geopolitics: the major wires and
    # national outlets in other languages, and regional
    # English editions the first list missed.
    Feed("anadolu-en", "Anadolu Agency", "https://www.aa.com.tr/en/rss/default?cat=world", "Geopolitics", 1),
    Feed("rnz", "RNZ", "https://www.rnz.co.nz/rss/national.xml", "Geopolitics", 1),
    Feed("xinhua-en", "Xinhua", "http://www.xinhuanet.com/english/rss/worldrss.xml", "Geopolitics", 1),
    Feed("yonhap-en", "Yonhap News", "https://en.yna.co.kr/RSS/news.xml", "Geopolitics", 1),
    Feed("arab-news", "Arab News", "https://www.arabnews.com/rss.xml", "Geopolitics", 2),
    Feed("bangkok-post", "Bangkok Post", "https://www.bangkokpost.com/rss/data/topstories.xml", "Geopolitics", 2),
    Feed("cna", "CNA", "https://www.channelnewsasia.com/rssfeeds/8395986", "Geopolitics", 2),
    Feed("dawn", "Dawn", "https://www.dawn.com/feeds/home", "Geopolitics", 2),
    Feed("el-pais-en", "El País (English)", "https://feeds.elpais.com/mrss-s/pages/ep/site/english.elpais.com/portada", "Geopolitics", 2),
    Feed("haaretz-en", "Haaretz", "https://www.haaretz.com/srv/haaretz-latest-headlines", "Geopolitics", 2),
    Feed("malaymail", "Malay Mail", "https://www.malaymail.com/feed/rss/malaysia", "Geopolitics", 2),
    Feed("meduza-en", "Meduza (English)", "https://meduza.io/rss/en/all", "Geopolitics", 2),
    Feed("rappler", "Rappler", "https://www.rappler.com/feed/", "Geopolitics", 2),
    Feed("indian-express", "The Indian Express", "https://indianexpress.com/feed/", "Geopolitics", 2),
    Feed("japantimes", "The Japan Times", "https://www.japantimes.co.jp/feed/", "Geopolitics", 2),
    Feed("punch-ng", "The Punch", "https://punchng.com/feed/", "Geopolitics", 2),
    Feed("smh", "The Sydney Morning Herald", "https://www.smh.com.au/rss/feed.xml", "Geopolitics", 2),
    Feed("pravda-en", "Ukrainska Pravda (English)", "https://www.pravda.com.ua/eng/rss/", "Geopolitics", 2),
    Feed("dailymaverick", "Daily Maverick", "https://www.dailymaverick.co.za/dmrss/", "Geopolitics", 3),
    Feed("foreign-policy", "Foreign Policy", "https://foreignpolicy.com/feed/", "Geopolitics", 3),
    Feed("hongkongfp", "Hong Kong Free Press", "https://hongkongfp.com/feed/", "Geopolitics", 3),
    Feed("myanmar-now", "Myanmar Now", "https://myanmar-now.org/en/feed/", "Geopolitics", 3),
    Feed("aljazeera-ar", "Al Jazeera (Arabic)", "https://www.aljazeera.net/rss", "Geopolitics", 1, language="ar"),
    Feed("bbc-arabic", "BBC Arabic", "https://www.bbc.com/arabic/index.xml", "Geopolitics", 2, language="ar"),
    Feed("cnn-arabic", "CNN Arabic", "https://arabic.cnn.com/rss", "Geopolitics", 2, language="ar"),
    Feed("dw-ar", "Deutsche Welle (Arabic)", "https://rss.dw.com/rdf/rss-ar-all", "Geopolitics", 2, language="ar"),
    Feed("independent-arabia", "Independent Arabia", "https://www.independentarabia.com/rss.xml", "Geopolitics", 2, language="ar"),
    Feed("sky-arabia", "Sky News Arabia", "https://www.skynewsarabia.com/rss.xml", "Geopolitics", 2, language="ar"),
    Feed("bbc-bangla", "BBC Bangla", "https://www.bbc.com/bengali/index.xml", "Geopolitics", 2, language="bn"),
    Feed("prothom-alo", "Prothom Alo", "https://www.prothomalo.com/feed", "Geopolitics", 2, language="bn"),
    Feed("ct24", "ČT24", "https://ct24.ceskatelevize.cz/rss/hlavni-zpravy", "Geopolitics", 1, language="cs"),
    Feed("idnes", "iDNES.cz", "https://servis.idnes.cz/rss.aspx?c=zpravy", "Geopolitics", 2, language="cs"),
    Feed("dr-dk", "DR Nyheder", "https://www.dr.dk/nyheder/service/feeds/allenyheder", "Geopolitics", 1, language="da"),
    Feed("orf", "ORF", "https://rss.orf.at/news.xml", "Geopolitics", 1, language="de"),
    Feed("zdf-heute", "ZDF heute", "https://www.zdf.de/rss/zdf/nachrichten", "Geopolitics", 1, language="de"),
    Feed("tagesschau", "tagesschau", "https://www.tagesschau.de/xml/rss2", "Geopolitics", 1, language="de"),
    Feed("spiegel", "Der Spiegel", "https://www.spiegel.de/schlagzeilen/index.rss", "Geopolitics", 2, language="de"),
    Feed("dw-de", "Deutsche Welle (Deutsch)", "https://rss.dw.com/rdf/rss-de-all", "Geopolitics", 2, language="de"),
    Feed("welt", "Die Welt", "https://www.welt.de/feeds/latest.rss", "Geopolitics", 2, language="de"),
    Feed("zeit", "Die Zeit", "https://newsfeed.zeit.de/index", "Geopolitics", 2, language="de"),
    Feed("faz", "Frankfurter Allgemeine", "https://www.faz.net/rss/aktuell/", "Geopolitics", 2, language="de"),
    Feed("sueddeutsche", "Süddeutsche Zeitung", "https://rss.sueddeutsche.de/rss/Topthemen", "Geopolitics", 2, language="de"),
    Feed("taz", "taz", "https://taz.de/rss.xml", "Geopolitics", 3, language="de"),
    Feed("ert", "ERT News", "https://www.ertnews.gr/feed/", "Geopolitics", 1, language="el"),
    Feed("naftemporiki", "Naftemporiki", "https://www.naftemporiki.gr/rss", "Geopolitics", 2, language="el"),
    Feed("tovima", "To Vima", "https://www.tovima.gr/feed/", "Geopolitics", 2, language="el"),
    Feed("andina", "Andina", "https://andina.pe/agencia/rss.aspx", "Geopolitics", 1, language="es"),
    Feed("abc-es", "ABC (España)", "https://www.abc.es/rss/feeds/abcPortada.xml", "Geopolitics", 2, language="es"),
    Feed("abc-color", "ABC Color", "https://www.abc.com.py/arc/outboundfeeds/rss/?outputType=xml", "Geopolitics", 2, language="es"),
    Feed("bbc-mundo", "BBC Mundo", "https://www.bbc.com/mundo/index.xml", "Geopolitics", 2, language="es"),
    Feed("clarin", "Clarín", "https://www.clarin.com/rss/lo-ultimo/", "Geopolitics", 2, language="es"),
    Feed("dw-es", "Deutsche Welle (Español)", "https://rss.dw.com/rdf/rss-sp-all", "Geopolitics", 2, language="es"),
    Feed("el-comercio-ec", "El Comercio (Ecuador)", "https://www.elcomercio.com/feed/", "Geopolitics", 2, language="es"),
    Feed("el-comercio-pe", "El Comercio (Perú)", "https://elcomercio.pe/arc/outboundfeeds/rss/?outputType=xml", "Geopolitics", 2, language="es"),
    Feed("elheraldo", "El Heraldo", "https://www.elheraldo.co/arc/outboundfeeds/rss/?outputType=xml", "Geopolitics", 2, language="es"),
    Feed("el-mundo", "El Mundo", "https://e00-elmundo.uecdn.es/elmundo/rss/portada.xml", "Geopolitics", 2, language="es"),
    Feed("el-nuevo-dia", "El Nuevo Día", "https://www.elnuevodia.com/arc/outboundfeeds/rss/?outputType=xml", "Geopolitics", 2, language="es"),
    Feed("el-pais", "El País", "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada", "Geopolitics", 2, language="es"),
    Feed("el-tiempo", "El Tiempo", "https://www.eltiempo.com/rss/politica.xml", "Geopolitics", 2, language="es"),
    Feed("el-universal-mx", "El Universal", "https://www.eluniversal.com.mx/arc/outboundfeeds/rss/?outputType=xml", "Geopolitics", 2, language="es"),
    Feed("infobae", "Infobae", "https://www.infobae.com/arc/outboundfeeds/rss/?outputType=xml", "Geopolitics", 2, language="es"),
    Feed("jornada", "La Jornada", "https://www.jornada.com.mx/rss/edicion.xml", "Geopolitics", 2, language="es"),
    Feed("la-nacion-ar", "La Nación", "https://www.lanacion.com.ar/arc/outboundfeeds/rss/?outputType=xml", "Geopolitics", 2, language="es"),
    Feed("la-tercera", "La Tercera", "https://www.latercera.com/arc/outboundfeeds/rss/?outputType=xml", "Geopolitics", 2, language="es"),
    Feed("lavanguardia", "La Vanguardia", "https://www.lavanguardia.com/rss/home.xml", "Geopolitics", 2, language="es"),
    Feed("20minutos", "20minutos", "https://www.20minutos.es/rss/", "Geopolitics", 3, language="es"),
    Feed("semana-co", "Semana", "https://www.semana.com/arc/outboundfeeds/rss/?outputType=xml", "Geopolitics", 3, language="es"),
    Feed("eldiario-es", "elDiario.es", "https://www.eldiario.es/rss/", "Geopolitics", 3, language="es"),
    Feed("bbc-persian", "BBC Persian", "https://www.bbc.com/persian/index.xml", "Geopolitics", 2, language="fa"),
    Feed("yle-fi", "Yle Uutiset", "https://feeds.yle.fi/uutiset/v1/majorHeadlines/YLE_UUTISET.rss", "Geopolitics", 1, language="fi"),
    Feed("bbc-afrique", "BBC Afrique", "https://www.bbc.com/afrique/index.xml", "Geopolitics", 2, language="fr"),
    Feed("la-presse", "La Presse", "https://www.lapresse.ca/actualites/rss", "Geopolitics", 2, language="fr"),
    Feed("le-devoir", "Le Devoir", "https://www.ledevoir.com/rss/le-devoir.xml", "Geopolitics", 3, language="fr"),
    Feed("aaj-tak", "Aaj Tak", "https://www.aajtak.in/rssfeeds/?id=home", "Geopolitics", 2, language="hi"),
    Feed("amarujala", "Amar Ujala", "https://www.amarujala.com/rss/breaking-news.xml", "Geopolitics", 2, language="hi"),
    Feed("bbc-hindi", "BBC Hindi", "https://www.bbc.com/hindi/index.xml", "Geopolitics", 2, language="hi"),
    Feed("hvg", "HVG", "https://hvg.hu/rss", "Geopolitics", 2, language="hu"),
    Feed("cnn-indonesia", "CNN Indonesia", "https://www.cnnindonesia.com/rss", "Geopolitics", 2, language="id"),
    Feed("republika", "Republika", "https://www.republika.co.id/rss", "Geopolitics", 2, language="id"),
    Feed("detik", "detikNews", "https://news.detik.com/rss", "Geopolitics", 2, language="id"),
    Feed("tribunnews", "Tribunnews", "https://www.tribunnews.com/rss", "Geopolitics", 3, language="id"),
    Feed("ansa", "ANSA", "https://www.ansa.it/sito/ansait_rss.xml", "Geopolitics", 1, language="it"),
    Feed("corriere", "Corriere della Sera", "https://xml2.corriereobjects.it/rss/homepage.xml", "Geopolitics", 2, language="it"),
    Feed("repubblica", "la Repubblica", "https://www.repubblica.it/rss/homepage/rss2.0.xml", "Geopolitics", 2, language="it"),
    Feed("il-fatto", "Il Fatto Quotidiano", "https://www.ilfattoquotidiano.it/feed/", "Geopolitics", 3, language="it"),
    Feed("asahi", "The Asahi Shimbun", "https://www.asahi.com/rss/asahi/newsheadlines.rdf", "Geopolitics", 2, language="ja"),
    Feed("yonhap-ko", "Yonhap News (Korean)", "https://www.yna.co.kr/rss/news.xml", "Geopolitics", 1, language="ko"),
    Feed("nrk", "NRK", "https://www.nrk.no/toppsaker.rss", "Geopolitics", 1, language="nb"),
    Feed("nos", "NOS", "https://feeds.nos.nl/nosnieuwsalgemeen", "Geopolitics", 1, language="nl"),
    Feed("nu-nl", "NU.nl", "https://www.nu.nl/rss/Algemeen", "Geopolitics", 2, language="nl"),
    Feed("tvn24", "TVN24", "https://tvn24.pl/najnowsze.xml", "Geopolitics", 2, language="pl"),
    Feed("wp-pl", "Wirtualna Polska", "https://wiadomosci.wp.pl/rss.xml", "Geopolitics", 2, language="pl"),
    Feed("interia", "Interia Fakty", "https://fakty.interia.pl/feed", "Geopolitics", 3, language="pl"),
    Feed("onet", "Onet", "https://wiadomosci.onet.pl/rss", "Geopolitics", 3, language="pl"),
    Feed("rtp", "RTP Notícias", "https://www.rtp.pt/noticias/rss", "Geopolitics", 1, language="pt"),
    Feed("bbc-brasil", "BBC Brasil", "https://www.bbc.com/portuguese/index.xml", "Geopolitics", 2, language="pt"),
    Feed("dw-pt", "Deutsche Welle (Português)", "https://rss.dw.com/rdf/rss-br-all", "Geopolitics", 2, language="pt"),
    Feed("observador", "Observador", "https://observador.pt/feed/", "Geopolitics", 2, language="pt"),
    Feed("cmjornal", "Correio da Manhã", "https://www.cmjornal.pt/rss", "Geopolitics", 3, language="pt"),
    Feed("metropoles", "Metrópoles", "https://www.metropoles.com/feed", "Geopolitics", 3, language="pt"),
    Feed("poder360", "Poder360", "https://www.poder360.com.br/feed/", "Geopolitics", 3, language="pt"),
    Feed("digi24", "Digi24", "https://www.digi24.ro/rss", "Geopolitics", 2, language="ro"),
    Feed("hotnews", "HotNews", "https://www.hotnews.ro/rss", "Geopolitics", 2, language="ro"),
    Feed("bbc-russian", "BBC Russian", "https://www.bbc.com/russian/index.xml", "Geopolitics", 2, language="ru"),
    Feed("meduza-ru", "Meduza", "https://meduza.io/rss/all", "Geopolitics", 2, language="ru"),
    Feed("svt", "SVT Nyheter", "https://www.svt.se/nyheter/rss.xml", "Geopolitics", 1, language="sv"),
    Feed("anadolu-tr", "Anadolu Ajansı", "https://www.aa.com.tr/tr/rss/default?cat=guncel", "Geopolitics", 1, language="tr"),
    Feed("bbc-turkce", "BBC Türkçe", "https://www.bbc.com/turkce/index.xml", "Geopolitics", 2, language="tr"),
    Feed("hurriyet", "Hürriyet", "https://www.hurriyet.com.tr/rss/anasayfa", "Geopolitics", 2, language="tr"),
    Feed("pravda-uk", "Ukrainska Pravda", "https://www.pravda.com.ua/rss/", "Geopolitics", 2, language="uk"),
    Feed("bbc-urdu", "BBC Urdu", "https://www.bbc.com/urdu/index.xml", "Geopolitics", 2, language="ur"),
    Feed("vnexpress", "VnExpress", "https://vnexpress.net/rss/tin-moi-nhat.rss", "Geopolitics", 2, language="vi"),
    Feed("bbc-zhongwen", "BBC Chinese", "https://www.bbc.com/zhongwen/simp/index.xml", "Geopolitics", 2, language="zh"),
    Feed("zaobao", "Lianhe Zaobao", "https://www.zaobao.com.sg/rss/realtime.xml", "Geopolitics", 2, language="zh"),
    # Iteration 9 expansion, Science & Medicine: the major wires and
    # national outlets in other languages, and regional
    # English editions the first list missed.
    Feed("science-org", "Science", "https://www.science.org/rss/news_current.xml", "Science & Medicine", 1),
    Feed("quanta", "Quanta Magazine", "https://www.quantamagazine.org/feed/", "Science & Medicine", 2),
    Feed("live-science", "Live Science", "https://www.livescience.com/feeds.xml", "Science & Medicine", 3),
    Feed("smithsonian", "Smithsonian Magazine", "https://www.smithsonianmag.com/rss/latest_articles/", "Science & Medicine", 3),
    Feed("the-conversation", "The Conversation", "https://theconversation.com/global/articles.atom", "Science & Medicine", 3),
    # Iteration 9 expansion, AI & Technology: the major wires and
    # national outlets in other languages, and regional
    # English editions the first list missed.
    Feed("nvidia-blog", "NVIDIA Blog", "https://blogs.nvidia.com/feed/", "AI & Technology", 1),
    Feed("ieee-spectrum", "IEEE Spectrum", "https://spectrum.ieee.org/feeds/feed.rss", "AI & Technology", 2),
    Feed("zdnet", "ZDNet", "https://www.zdnet.com/news/rss.xml", "AI & Technology", 2),
    Feed("bleepingcomputer", "BleepingComputer", "https://www.bleepingcomputer.com/feed/", "AI & Technology", 3),
    Feed("infoq", "InfoQ", "https://feed.infoq.com/", "AI & Technology", 3),
    Feed("the-register", "The Register", "https://www.theregister.com/headlines.atom", "AI & Technology", 3),
    Feed("heise", "heise online", "https://www.heise.de/rss/heise-atom.xml", "AI & Technology", 2, language="de"),
    Feed("golem", "Golem.de", "https://rss.golem.de/rss.php?feed=RSS2.0", "AI & Technology", 3, language="de"),
    Feed("xataka", "Xataka", "https://www.xataka.com/feedburner.xml", "AI & Technology", 3, language="es"),
    Feed("habr", "Habr", "https://habr.com/ru/rss/all/all/", "AI & Technology", 3, language="ru"),
    # Iteration 9 expansion, Macroeconomics: the major wires and
    # national outlets in other languages, and regional
    # English editions the first list missed.
    Feed("bis", "Bank for International Settlements", "https://www.bis.org/doclist/all_pressrels.rss", "Macroeconomics", 1),
    Feed("boj", "Bank of Japan", "https://www.boj.or.jp/en/rss/whatsnew.xml", "Macroeconomics", 1),
    Feed("ecb", "European Central Bank", "https://www.ecb.europa.eu/rss/press.xml", "Macroeconomics", 1),
    Feed("business-standard", "Business Standard", "https://www.business-standard.com/rss/home_page_top_stories.rss", "Macroeconomics", 2),
    Feed("ft", "Financial Times", "https://www.ft.com/rss/home", "Macroeconomics", 2),
    Feed("marketwatch", "MarketWatch", "https://feeds.marketwatch.com/marketwatch/topstories/", "Macroeconomics", 2),
    Feed("nikkei-asia", "Nikkei Asia", "https://asia.nikkei.com/rss/feed/nar", "Macroeconomics", 2),
    Feed("livemint", "Mint", "https://www.livemint.com/rss/news", "Macroeconomics", 3),
    Feed("handelsblatt", "Handelsblatt", "https://www.handelsblatt.com/contentexport/feed/schlagzeilen/", "Macroeconomics", 2, language="de"),
    Feed("expansion", "Expansión", "https://e00-expansion.uecdn.es/rss/portada.xml", "Macroeconomics", 2, language="es"),
    Feed("gestion", "Gestión", "https://gestion.pe/arc/outboundfeeds/rss/?outputType=xml", "Macroeconomics", 2, language="es"),
    Feed("ambito", "Ámbito", "https://www.ambito.com/rss/ultimas-noticias.xml", "Macroeconomics", 2, language="es"),
    # Iteration 9 expansion, Climate & Energy: the major wires and
    # national outlets in other languages, and regional
    # English editions the first list missed.
    Feed("iaea", "IAEA", "https://www.iaea.org/feeds/topnews", "Climate & Energy", 1),
    Feed("canary-media", "Canary Media", "https://www.canarymedia.com/feed/", "Climate & Energy", 3),
    Feed("dialogue-earth", "Dialogue Earth", "https://dialogue.earth/en/feed/", "Climate & Energy", 3),
    Feed("utility-dive", "Utility Dive", "https://www.utilitydive.com/feeds/news/", "Climate & Energy", 3),
    Feed("pv-magazine", "pv magazine", "https://www.pv-magazine.com/feed/", "Climate & Energy", 3),
    Feed("efe-verde", "EFE Verde", "https://www.efeverde.com/feed/", "Climate & Energy", 3, language="es"),
    Feed("mongabay-es", "Mongabay (Español)", "https://es.mongabay.com/feed/", "Climate & Energy", 3, language="es"),
    Feed("mongabay-br", "Mongabay (Brasil)", "https://brasil.mongabay.com/feed/", "Climate & Energy", 3, language="pt"),
    # Iteration 9 expansion, Policy & Law: the major wires and
    # national outlets in other languages, and regional
    # English editions the first list missed.
    Feed("doj", "US Department of Justice", "https://www.justice.gov/feeds/justice-news.xml", "Policy & Law", 1),
    Feed("politico-eu", "Politico Europe", "https://www.politico.eu/feed/", "Policy & Law", 2),
    Feed("courthouse-news", "Courthouse News Service", "https://www.courthousenews.com/feed/", "Policy & Law", 3),
    Feed("euobserver", "EUobserver", "https://euobserver.com/rss", "Policy & Law", 3),
    Feed("justsecurity", "Just Security", "https://www.justsecurity.org/feed/", "Policy & Law", 3),
]


def feeds_by_domain(domain: str) -> list[Feed]:
    return [f for f in FEEDS if f.domain == domain]
