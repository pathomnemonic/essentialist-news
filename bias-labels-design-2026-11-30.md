# Bias labels design, 2026-11-30

Owner ruling (Nov 30, 2026, 10:46 PM MST): we do not invent our own bias
scoring for outlets. Labels come from a publicly reputed ratings source we
can cite, and the presentation learns from Ground News while staying calm
and minimal. This file is the survey, the Ground News study, and the exact
UI and data proposal. Status: DESIGN ONLY. No ratings table has been built,
because the chosen source's terms are not clear enough for our case yet;
the one permission step is named at the end.

## Part 1: the sources

### AllSides (recommended primary)

- What it is: AllSides Media Bias Ratings. A five word scale: Left,
  Lean Left, Center, Lean Right, Right (a sixth word, Mixed, exists but is
  rare). Ratings describe an outlet's online written content, in the
  context of US politics, and measure perspective only. AllSides states
  plainly that its ratings do not measure accuracy or credibility.
- How ratings are produced: a multi method process, run since 2012.
  Multipartisan editorial reviews by a panel trained to spot named bias
  types (spin, slant, sensationalism, bias by omission, and others); Blind
  Bias Surveys, where Americans across the spectrum rate articles and
  headlines without being told the source, with results normalized to the
  country's political makeup; independent reviews; occasionally third
  party academic data; community feedback is published but does not set
  the rating. Each outlet's page states which methods produced its rating
  and a confidence level. The stated aim is the average judgment of
  Americans, not of one expert group.
- How many outlets: over 2,400 ratings inform the current Media Bias
  Chart (AllSides' own chart text, version 12, late 2026); about 1,400 of
  those are outlets and writers in the public ratings directory. It is
  the largest of the free to read rating sets, and the only one of the
  three Ground News uses whose methodology is built for citation.
- Terms for display, and the catch: AllSides publishes its ratings under
  a Creative Commons statement that licensees reproduce verbatim:
  "AllSides Media Bias Ratings by AllSides.com are licensed under a
  Creative Commons Attribution-NonCommercial 4.0 International License.
  These ratings may be used for research or noncommercial purposes with
  attribution." (Wording as carried by the Firefox add on Opinionated,
  which draws on AllSides' own curated list, and by the credits pages of
  two live apps, Piksol News and Minds Feed, both of which display one
  AllSides rating per outlet with that credit.) Two limits matter for us:
  1. NonCommercial. Essentialist News is free today but has an approved
     Pro tier. A paid tier makes the use arguably commercial, and CC
     BY-NC would no longer plainly cover it.
  2. AllSides also sells data services and a Bias Checker API to
     organizations (its services business), and its general site terms
     restrict reproduction of site content. Columbia Journalism Review
     reported in 2025 that Ground News used AllSides ratings without
     formal permission or compensation, and AllSides treats that as a
     grievance. We will not repeat that pattern.
  Verification note: allsides.com could not be fetched directly from this
  environment (the fetch tool blocks the domain), so the license wording
  above is verified from licensees reproducing AllSides' own notice, not
  from an AllSides page read firsthand. That is one more reason the
  permission step below is a written confirmation, not an assumption.

### Ad Fontes Media (fallback, paid)

- What it is: the Media Bias Chart. Two axes per outlet: bias (about
  minus 48 to plus 48) and reliability (0 to 64), produced by trained
  analyst teams rating sampled articles and episodes, with machine
  ratings trained on the human ones at scale.
- How many outlets: data on 14,000+ sources; 4,500+ shown in the
  interactive chart.
- Terms for display: licensing only, priced on their own B2B page
  (read firsthand, Nov 30, 2026). Cheapest entry: Interactive Media Bias
  Chart Pro, Startup / Small Biz / Nonprofit, $250 per month, $3,000
  billed annually. Standalone data license: $3,600 per year for research
  and nonprofit source scores; $6,000 per year for a startup under $5M
  revenue, source scores only. The static chart image is free for
  personal, educational, and noncommercial use only; their terms bar
  copying or republishing content without prior written consent.
  Verdict: the richest data and the clearest terms, but every route
  breaks the standing $0 rule. Fallback only if the owner ever approves
  spend.

### Media Bias / Fact Check (not usable without a license)

- What it is: bias labels (Extreme Left through Extreme Right, with
  Least Biased in the middle) plus a factual reporting grade, produced
  by human reviewers scoring wording, sourcing, story choice, and
  political affiliation, from a minimum sample of headlines and stories
  per outlet.
- How many outlets: the largest directory of the three, roughly 9,000+
  active rated sources (per a browser extension dataset built on it,
  Dec 2025).
- Terms for display: no public license and no public API terms were
  found. The data is treated as proprietary by everyone who touches it:
  a Drupal project removed its bundled MBFC dataset (about 8,700
  ratings) from its repository in 2026 expressly because "MBFC's data is
  not GPL and cannot be redistributable"; extension authors display it
  only with disclaimers that MBFC retains full copyright. Verdict: do
  not build on it without a written license, and no free path exists.

### Others considered

- NewsGuard: credibility scores (0 to 100) from journalist analysts.
  Commercial API and licensing only; no free display terms. Out under
  the $0 rule.
- Open research datasets (for example the Idiap / Hugging Face set of
  about 3,920 domains with bias and factuality labels, Apache 2.0):
  the labels derive from MBFC's published categories, partly model
  predicted. Building on them would launder a source we cannot license
  directly, and a research dataset is not a publicly reputed ratings
  source a reader can check. Rejected.

### Recommendation

Primary: AllSides. It is the only reputed source with a stated
noncommercial license, the simplest scale (five words, which suits a
calm UI far better than Ad Fontes' two numeric axes), published methods
per outlet, and a citation a reader can follow. Fallback: Ad Fontes, if
the owner ever approves its $3,000 a year entry price. The exact
attribution AllSides' license requires, verbatim:

"AllSides Media Bias Ratings™ by AllSides.com are licensed under a
Creative Commons Attribution-NonCommercial 4.0 International License."

## Part 2: how Ground News presents bias, and what transfers

From Ground News' own Rating System and Bias Bar pages (read firsthand,
Nov 30, 2026), plus its Blindspot definition on the Rating System page.

- Their ratings: each outlet's Ground News rating is the average of the
  three organizations above (AllSides, Ad Fontes, MBFC), mapped onto a
  seven point scale: Far Left, Left, Lean Left, Center, Lean Right,
  Right, Far Right. Unrated outlets are simply excluded. A separate
  Factuality Score averages Ad Fontes and MBFC, and ownership categories
  are Ground News' own hand coded research (2,276 outlets).
- The coverage bar (their Bias Bar): one slim horizontal bar per story.
  Percentages are calculated from the number of bias rated sources
  reporting on the story: the share of rated outlets in each group,
  counted per outlet, not weighted by reach, traffic, or article count.
  The bar renders three segments, Left, Center, Right (the lean groups
  fold into their side), in US party colors, blue, white, red, which
  flip for non US editions. Letters L, C, R sit on the segments.
- The per outlet label: every source row and publisher profile carries
  its rating word; profiles add factuality and ownership, partly behind
  their paywall.
- The blindspot badge: a story qualifies for their Blindspot feed when
  coverage is heavily one sided. Their published formula for a Blindspot
  for the Left: fewer than 10 left leaning sources reporting; right
  leaning coverage at or above 33 percent; left leaning coverage at or
  below (R/L% minus 33) times (30/37); and no more than 35 percent low
  factuality coverage. The mirror image defines a Blindspot for the
  Right.
- Their bias chart page: a full landscape diagram of outlets across the
  spectrum, a reference poster rather than a reading surface.

What earns its place here:

- The coverage bar itself. One slim bar, three segments, shares of rated
  coverage. It answers "who is covering this" at a glance and needs no
  new vocabulary. This is the single transferable element.
- The rating word on each source row. Quiet, factual, and it makes the
  bar auditable: the reader can count the rows and check the bar.
- The one sided note, in spirit. A story carried almost entirely by one
  side is worth one plain sentence. Their formula is theirs; ours is a
  simple stated threshold (below), in plain words, and we do not use
  their trademarked name Blindspot.

What is clutter for us:

- Factuality scores and ownership panels: second and third rating
  systems, a second source to license, and profile pages we do not
  have. Out.
- Seven point granularity: AllSides gives us five words; the bar needs
  three segments. Out.
- The landscape bias chart page and per publisher profiles: reference
  furniture for a different product. Out.
- Personal bias analytics (their My News Bias): engagement machinery,
  against VISION. Out.
- US party colors at full strength: our bar uses muted tints of blue
  and red with a neutral middle, in our tokens, so it sits inside the
  calm register instead of shouting over it.

## Part 3: coverage of our feed outlets

Our intake is 214 feeds (feeds.py), 110 in English and 104 in 28 other
languages, 38 of them tier 1 primary sources. AllSides rates online US
political content, so coverage concentrates in our English general news
outlets and thins fast elsewhere. Counts below are estimates from
AllSides' public chart and directory as of late 2026; every row gets
verified by hand against the directory when the table is built.

| Group | Feeds | With an AllSides rating |
| --- | --- | --- |
| English general news outlets (BBC, The Guardian, NPR, PBS, Al Jazeera English, The Economist, CNBC, Politico, ProPublica, The Hill, Financial Times, MarketWatch, CBC, France 24 English, DW English, SCMP, and peers) | about 45 | about 35 to 40 |
| English specialist and trade outlets (ScienceDaily, Phys.org, CleanTechnica, pv magazine, Utility Dive, InfoQ, and peers) | about 40 | about 3 to 6 |
| English regional outlets outside the US (Bangkok Post, Dawn, Rappler, The Hindu, The Japan Times, and peers) | about 25 | about 2 to 5 |
| Tier 1 primary sources (central banks, WHO, IAEA, NASA, GOV.UK, statistics offices, arXiv, Nature, Science) | 38, overlapping the rows above | essentially none: institutions and journals are not rated news outlets |
| Non English feeds (104, 28 languages) | 104 | essentially none, beyond a few English editions counted above |

Net estimate: about 40 to 50 of our 214 feeds, belonging to roughly 30
to 38 unique outlets (the BBC and The Guardian account for 11 feeds
between them), carry an AllSides rating. That is about one feed in
five. Per story, the picture is better than the feed count suggests:
the rated outlets are the big English wires and papers that appear in
most events' source lists, so most stories with several sources will
have at least a few rated ones. The honest limits, stated for the UI:
the bar describes rated coverage only, and an unrated outlet shows
nothing, never a guess, never a house estimate.

## Part 4: the UI proposal

Nothing changes on the card face. The face stays the three parts the
owner settled (the one line with subject, time, and score tile; the
title; the short description). All bias UI lives inside the expansion,
in the Sources section that already exists (cards.js, sourcesList).

1. Rating word on each source row. In the expansion's source list, a
   rated outlet's row gains its AllSides word in small muted text after
   the outlet name, on the pattern: "The Guardian · Lean Left". Unrated
   rows render exactly as today. No color coding on the word; the word
   is the label.
2. One slim coverage bar per story, at the top of the Sources section,
   above the list. Three segments: Left (Left plus Lean Left), Center,
   Right (Lean Right plus Right). Widths are each group's share of the
   story's rated sources, counted per outlet, the same math as Ground
   News, stated in our own words next to it. Muted blue, neutral gray,
   muted red from our tokens; small percentages under the bar in the
   app's quiet voice ("Left 20% · Center 60% · Right 20% of rated
   sources"). The bar appears only when at least 3 rated sources cover
   the story; below that it would pretend to a precision the data does
   not have, so it is omitted entirely.
3. A one sided note, only when earned. When one side holds at least
   70 percent of the rated coverage and the opposite side holds at most
   10 percent, one quiet line under the bar: "Covered mostly by left
   leaning outlets. Few right leaning outlets have reported this yet."
   (mirrored for the right). No badge, no name, no feed of its own.
4. The citation, wherever labels appear. One small line under the bar,
   and the full credit on the Scoring page: "Bias ratings: AllSides
   Media Bias Ratings™ by AllSides.com, licensed under a Creative
   Commons Attribution-NonCommercial 4.0 International License. A
   rating describes an outlet's general lean in US politics. It says
   nothing about this article." The Scoring page gains one short
   paragraph explaining the bar in the same plain register as the
   funnel explanation, linking to AllSides' methodology.

## Part 5: the data model

- One static file, web/data/bias-ratings.json, beside feed.json, read
  by the web app at render time. No pipeline change, no database.
- Shape: an object keyed by feed id (the stable id in feeds.py), one
  entry per rated feed: { "outlet": "The Guardian", "rating":
  "lean-left", "checked": "2026-11-30" }. Rating values are AllSides'
  five words in slug form: left, lean-left, center, lean-right, right
  (mixed if it ever appears). Multiple feeds of one outlet (BBC World,
  BBC Science) each carry the outlet's rating, since AllSides rates the
  outlet, not the section.
- The join: event sources carry outlet names; the web app matches a
  source's name against the table's outlet names to find its rating and
  to count the bar. Unmatched sources are unrated by definition.
- Refresh: by hand, quarterly, and whenever AllSides publishes a new
  chart version. Each refresh rechecks every row against the AllSides
  directory, updates changed ratings, and bumps the checked dates. The
  file header (a sibling note in this design's repo record) states the
  source, the license, and the last refresh date.
- The citation renders from the same file's metadata, so the credit can
  never drift from the data.

## The permission step (why no table was built)

The CC BY-NC statement covers noncommercial display with attribution,
but our approved Pro tier puts the app on a commercial footing, and
AllSides' own terms and services business cut the other way. Before any
table is built, one email to AllSides (through its services and
licensing contact) needs a written answer to two questions: does the
CC BY-NC 4.0 license cover displaying one rating word per outlet plus
per story coverage percentages in a free app, and what changes when
that app adds a paid tier (a no cost small app license, or their
commercial terms). If the answer is yes for the free app only, labels
ship free only and come out, or get licensed, before Pro launches. If
the answer is no throughout, the fallback is Ad Fontes at $3,000 a
year, which needs the owner's spend approval. Either way, the UI and
data model above do not change; only the table's contents wait.
