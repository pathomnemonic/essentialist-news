# Parity audit: Essentialist News against News Minimalist

Date: 2026-11-30. Requested by the owner: ensure parity with News Minimalist.
Our side: the web app in web/ and the pipeline in app/, working tree after
iteration 8. Their side: newsminimalist.com and its public pages, plus
credible third party coverage. One honesty note on dates: the fetched copy
of their homepage was crawled on 2025-12-26 and the pricing page on
2026-03-16, while the review coverage was crawled in November 2026. Where
the copies disagree, the newer coverage wins and the disagreement is noted.
A second honesty note on our side: our pipeline and digest are built but
not yet live. The public site serves fixture data until the owner creates
the API keys. Parity below is judged on the built product, and the one
place where being not live is itself the gap is called out as such.

## 1. What News Minimalist is

News Minimalist is a one person product (founder Vadim Yakhin) that reads
roughly 30,000 news articles a day across 12 languages, scores each story
for global significance on a 0 to 10 scale with an AI model, and publishes
only the handful that clear the bar. Recent coverage says the model is now
Gemini; the December 2025 homepage copy still said ChatGPT, which matches
its history: it launched on ChatGPT and moved models over time.

Sources: https://www.newsminimalist.com/ ,
https://www.newsminimalist.com/pricing ,
https://aitools.fyi/news-minimalist ,
https://daddycoding.club/discover-news-minimalist-the-ai-powered-way-to-cut-through-news-noise/ ,
and the founder's own scoring posts on
https://newsletter.newsminimalist.com/ .

### Scoring

One composite number per story, one decimal place, shown in brackets
before the headline, like [6.4]. The score is built from factors the model
rates per article. The set has changed over the product's life. The widely
reported set is scale, impact (also called magnitude), novelty, potential,
legacy, positivity, and credibility. The founder later removed potential,
because it rewarded speculative and sensational wording and because it
correlated too strongly with scale and magnitude, and added probability,
a rating of how likely the events speculated in a story are to occur. He
also reduced the weight of credibility after it let one wire service
dominate the top, and gave positivity a deliberately small weight to
counter the negativity skew of high scoring news. The published meaning
of the scale, from coverage of the product: 0 to 3 is sports,
entertainment, local news, and gossip; 4 to 5 is regional and industry
news; 5 to 6 is national events and significant policy; 6 to 7 is major
international developments and scientific breakthroughs; 7 to 10 is world
changing events. The per factor numbers are not shown per story. The
reader sees the one composite and nothing else.

### Presentation

The homepage is a single page and a single list. Its first line is the
filter stated as a sentence: today the model read 27,762 news articles
and gave 9 of them a significance score over 5.5 (the numbers vary by
day). Under it sit a significance range control (the URL carries from and
to values, default 5.0 to 10.0), a category choice, and a sort choice
(significance, latest, or coverage). A Trending section groups the
current stories; each story is one line: the bracketed score, a headline
rewritten by the model to be clear and free of clickbait, the lead
source domain with a count of the other outlets covering it (for example
apnews.com + 12), and a relative age (1h, 2h, 1d 4h). There are no
summaries on the free web feed, no images, no comments, and no cards.
The list on the crawled day carried roughly forty stories at the 5.0
floor across about two days. The free feed only shows stories covered by
at least 3 sources. Deduplication removes events already covered, so a
story appears once and is not followed up on the page.

### Cadence and the digest

The web feed updates through the day, as the relative ages show. The
free newsletter sends 2 to 3 emails a week with summaries of the top
stories (5.5 and above, about ten stories a week) and has over 10,000
readers. Premium, at 15 dollars a month, adds a personal feed: per
category significance thresholds, country filters, blocking of topics,
keywords, and sources, access to stories covered by a single source,
summaries for every story, and delivery by email once a day at a chosen
time, on the web, and by RSS. Pro, at 49 dollars a month, adds agents:
the reader describes a topic in plain words and the system scores each
article for relevance to that description as well as significance, with
both thresholds adjustable.

### What it deliberately omits, and its register

No images, no video, no comments, no sharing furniture, no popularity
ranking on the default sort, no infinite scroll of everything: the list
is short because the day was short, and the product says so. The visual
register is as plain as a web page can be: white ground, black text, one
accent of structure (the bracketed score), no cards, no shadows, no
color system to speak of. The tone is terse and factual. Headlines are
rewritten flat. The only sentence with any voice is the funnel sentence
at the top.

## 2. Parity table

Verdicts: parity means we match the substance; ahead means we do more in
the direction of the shared promise; behind means News Minimalist does
something material that we do not.

| Dimension | News Minimalist | Essentialist News today | Verdict |
| --- | --- | --- | --- |
| Scoring scale | One composite, 0 to 10, one decimal | Composite 0 to 10, one decimal, the average of Scale and Permanence (app/src/pipeline/score.py, web/js/config.js) | Parity |
| What the number means | Anchors published in coverage; factors named publicly; per story only the composite shows | Full rubric with numeric anchors for both axes on the Scoring page (web/about.html), including the at or above rule and the honesty rules | Ahead on explanation |
| Score shown per story | Bracketed number leading the line, [6.4] | Quiet text "Significance 6.0 of 10" with a dot, in the assessment block under the summary (web/js/cards.js, scoreFaceText) | Parity, different placement |
| Why this score | Not shown per story; the method is described in general posts | A "Why this score?" disclosure on every card with both axis meters, outlet and independent report counts, and score history (cards.js, scoreBreakdown) | Ahead |
| Story format | One line: score, headline, lead source plus coverage count, relative age | A card: domain tags, date and time, headline, consensus summary, assessment block, differ block, sources (cards.js, eventCard) | Ahead on substance, behind on scannability |
| Headline style | Model rewritten to remove clickbait and sensationalism | Model written under the synthesis contract (app/src/pipeline/llm.py); no explicit plain style rule for headlines was found | Slightly behind |
| Summary | None on the free web feed; summaries are a premium and newsletter feature | Consensus summary on every card, free; fixture summaries run 23 to 36 words, median about 30 (web/data/feed.json) | Ahead |
| Source attribution | Lead domain plus a count of other outlets; the count is the trust signal | Named source links, primary first, first two on the face and the rest behind "Show N more sources"; "Primary document" label for tier 1 sources; wire copies counted once in the lineage count (cards.js) | Ahead |
| Where sources disagree | Not shown | A "Where sources differ" block with typed entries (fact, framing, interpretation, forecast) when the pipeline finds disagreement | Ahead |
| Page structure | One page, one list, day sections, a Trending group | Masthead, heading, lede on first visit, status line, one quiet Filters control, cards grouped by day with a since last visit split; separate Archive, Scoring, and Settings pages (web/index.html after iteration 8) | Parity in spirit; ours is more built out |
| The funnel, stated | The first line of the page: articles read today, how many scored over 5.5 | The status line counts only what clears the reader's bar in the window; the run totals live on the Scoring page under "What the feed saw" (web/js/stats.js, stats.json carries raw items and above bar counts) | Behind |
| Volume shown | About forty lines at the 5.0 floor over two days on the crawled day; newsletter about ten stories a week | Default view (7 days, bar 5.5) shows 13 stories on the fixture feed; the handful principle holds | Parity |
| Reader threshold control | Range control on the free page; per category thresholds on Premium | One bar slider, 0 to 10 in half steps, behind the Filters control; domains on or off; timeframe choices including an all time major view (web/index.html) | Parity on the bar; behind on per category thresholds |
| Other reader controls | Country filters, topic and source blocking, single source access (all Premium) | None of these; domains are the only selection (settings.html, index.html filter panel) | Behind |
| Minimum coverage rule | Free feed hides stories covered by fewer than 3 sources | Events are scored when they have at least 2 independent sources or a high pre score; a single source event can appear, capped at 6.0 and flagged "Single source" (about.html rules, cards.js trustLineText) | Deliberate difference, see section 3 |
| Update rhythm | Through the day; ages in hours on the page | Pipeline every 6 hours (ARCHITECTURE.md section 1c); cards show full date and time, no relative age | Slightly behind |
| Input scale and languages | About 30,000 articles a day, 12 languages | 60 curated RSS feeds, all English language editions (app/src/pipeline/feeds.py) | Behind, the largest gap |
| Email and digest | Free newsletter 2 to 3 a week; Premium daily email at a chosen time; RSS on paid tiers | Threshold driven digest (send only when at least N stories, default 5, clear the reader's bar) or a weekly Sunday digest; email via Brevo, web push, and personal RSS designed and built; settings saved locally because accounts are not live yet (web/settings.html, ARCHITECTURE.md section 1e) | Parity in design; behind in fact, because ours is not live |
| Story follow up | None; duplicates of covered events are removed | Arcs: stories are followed over time, with a timeline drawer, lifecycle states, and resolution text (VISION.md, cards.js arc elements) | Ahead, deliberate |
| Tone | Terse, flat, factual | Warm and calm editorial voice ("What actually happened", the quiet state copy), still factual in the cards | Deliberate difference, see section 3 |
| Visual minimalism | Near zero styling: white page, text lines, no cards, no images, no ads | Designed calm: dusk blue palette, cards with generous space, dark mode, a breathing dot, no images, no ads, no tracking (styles.css, iteration 3 onward) | Parity on restraint; deliberate difference on richness, see section 3 |
| Business model | Free tier plus Premium at 15 dollars and Pro at 49 dollars a month | Free, zero dollars a month forever, no paid tier (VISION.md) | Deliberate difference, see section 3 |

## 3. Deliberate differences, not gaps

These are places we do not match News Minimalist on purpose. Each is
recorded with the vision line that justifies it, per the standing rule
that the vision is the gate.

1. The reader sets the bar, singular, and it is free. News Minimalist
   reserves per category thresholds and most control for paying readers.
   Our bar, domains, timeframe, and digest settings are the product's
   core and are not paywalled. Vision: "The reader sets the bar. Digests
   arrive only when enough clears the reader's own threshold." (The per
   category refinement of that control is still listed as a gap in
   section 4, because it deepens reader control rather than gating it.)
2. Scoring transparency. News Minimalist shows one number and explains
   the method only in general writing. We show the two axes, the counts
   behind the card, and the score history, on the card. Vision: "Every
   event is scored on Scale and Permanence, and the scoring is shown,
   not hidden. The reader can always ask why something is in front of
   them." Also a listed may not: "It may not hide the scoring or make
   importance a black box."
3. Arcs. News Minimalist deletes yesterday's version of a story. We
   follow stories to resolution. Vision: "Stories are followed over
   time. An arc shows what happened before and says when it resolves."
4. Single source handling. News Minimalist hides stories with thin
   coverage on the free tier. We cap a single source event at 6.0, flag
   it on the face, and let the reader judge. This is the rubric's own
   honesty rule (about.html: "An event reported by only one outlet can
   never score above 6.0"), and it serves the same vision line as item
   2: the reader can always ask why.
5. Where sources differ. News Minimalist presents one consensus line
   and a coverage count. We state disagreements plainly and typed.
   Vision: "One event, one card, however many outlets covered it.
   Consensus first, and where sources differ, that is stated plainly."
6. Visual register. News Minimalist is plain to the point of austerity.
   The owner has directed an aesthetic, calm app that opens onto the
   reading experience (owner-direction-2026-11-30.md), and the vision's
   look and feel paragraph asks for the register of a meditation app:
   soft color, generous space, quiet typography. We match their
   restraint (no images, no ads, no clutter, a short list) and differ
   in finish on purpose.
7. Tone of voice. Their copy is terse to the point of silence. Ours
   speaks a little more, in a calm editorial voice, because the quiet
   states and the promise need words ("A quiet week."). The vision's
   calm paragraph covers this: the surface should feel peaceful, not
   merely empty.
8. Price. Their personalization is a subscription business. Ours is
   free on free tiers forever. Vision: "Zero dollars per month,
   forever, on free tiers only."

## 4. Gaps, ranked, each with a one iteration fix

Ranked by how much the gap matters to the product's promise: thousands
in, a handful out, scored in the open, calmly.

### Gap 1. Input scale and language coverage

Theirs reads about 30,000 articles a day in 12 languages. Ours reads 60
curated RSS feeds, every one an English language edition, so our
thousands in is closer to fifteen hundred items on the fixture run's
shape (stats.json raw items total 1,560) and our world view is the
English speaking press's world view. For a product whose claim is
global significance, this is the deepest shortfall: events that the
English wires ignore cannot clear our bar because they never reach it.
Fix, one iteration: expand feeds.py from 60 feeds to roughly 200,
adding the major non English wires and regional leaders (the Spanish,
French, German, Portuguese, Arabic, and Hindi flagship feeds of outlets
we already trust in English, plus regional papers of record), tag each
feed with its language in the Feed record, and carry the language into
clustering so a story covered only in Spanish can still form an event.
The LLM budget rules already in ARCHITECTURE.md keep the cost at zero;
the deterministic pre scoring gate decides what earns a call.

### Gap 2. The product is not live, and the digest has never been sent

News Minimalist's newsletter is its main surface, with over 10,000
readers. Our digest is designed, built, and unproven: accounts are not
live, settings save to the browser, the site serves fixture data, and
no Brevo send has ever happened. Until the pipeline runs on real feeds
and one digest lands in a real inbox, every other parity claim is
about a prototype. Fix, one iteration, once the owner supplies the
keys listed in the deployment checklist: run the pipeline live, verify
the first real feed against the rubric distribution on the Scoring
page (about one in a hundred events at 8.5 or above), send the first
threshold digest to the owner, and read back the digest log row. This
is the only gap that needs the owner; the rest are ours alone.

### Gap 3. The funnel is not stated where the reader lands

Their first line is the whole pitch in numbers: how much was read, how
little survived. Our feed's status line counts only the reader's own
view, and the run totals sit one page away on the Scoring page, even
though stats.json already carries raw items read and above bar counts
per run. The filter is the product, and its scale should be visible at
the point of reading, in one quiet line. Fix, one iteration: add one
line under the status row, fed by stats.json, in the app's own words:
"In the latest run, 1,560 items were read and 26 events scored at or
above 5.5." It must empty gracefully when stats are missing, as the
Scoring page section already does, and it must use the run's own
numbers, never the reader's window counts.

### Gap 4. Per category thresholds

Their Premium lets a reader hold science at 4 and politics at 6. Our
reader gets one bar for all six domains, plus domain on and off
switches, which is a cruder version of the same control: the only way
to see more science today is to lower the bar for everything. Fix, one
iteration, digest side first: give each domain its own bar in Settings
(the digest preferences already store per user state in the right
shape), defaulting every domain to the reader's main bar so nothing
changes until touched. The feed panel keeps the single bar this round;
the digest is where a personal threshold matters most, because it
decides what earns an email.

### Gap 5. Geography is missing entirely

Their Premium filters by country, which lets a reader follow a region
closely or keep a feed global. Our events carry six topical domains
and no place dimension at all: a reader cannot tell, from the card,
whether an event is local to them or on another continent, and cannot
ask for more of one region. Fix, one iteration: have the synthesis
contract emit a primary region tag per event (a short controlled list:
the continent scale regions plus the event's country when one country
dominates), show it as a quiet tag on the card beside the domains, and
store it. Filtering by region is a later iteration; the tag alone
restores the information parity and makes the later filter possible.

### Gap 6. No way to block a topic or a source

Their Premium lets a reader block topics, keywords, and sources,
including for wellbeing reasons, and names that use openly. Our reader
can only exclude whole domains. A reader who never wants war coverage,
or never wants one outlet, has no tool. This is reader control, which
the vision protects, and it costs no engagement mechanics. Fix, one
iteration: a "Hide stories about" list in Settings, plain text lines,
matched client side against headline, summary, and source names, with
the count of hidden stories stated in the no matches style copy when
the list is what empties a view. Nothing is sent anywhere; the list
lives with the other local preferences.

### Gap 7. Freshness reads heavy, and the rhythm is slower

Their page ages stories in hours (1h, 2h) and updates through the day.
Our cards print a full date and time, which reads like a records
system, and our pipeline runs every 6 hours. For slow news the 6 hour
rhythm is defensible, and the vision prefers calm over freshness, so
this ranks last; but the timestamp format is pure cost. Fix, one
iteration: show relative age for events under 24 hours old ("3 hours
ago"), the short date inside the first week, and the full date only
beyond that, in the card meta line and nowhere else. Leave the 6 hour
cadence as it is.

## 5. What News Minimalist does that we should not copy

1. A positivity factor inside the significance score. Their formula
   rewards positive news and punishes negative news, at a small weight,
   to fight negativity bias. Our rubric scores what an event is: how
   much of the world it touches and how long it lasts. A cheerful small
   event is still small, and a grim large one is still large; tilting
   the number toward comfort would make the score mean something other
   than significance, and the reader could no longer ask why and get a
   straight answer. If balance is ever wanted, it belongs in selection
   for the digest, never inside the score.
2. A probability factor that discounts speculative stories inside the
   score. Their reason was real: models reward big claims. Our rubric
   already handles the same risk in the open, by scoring announcements
   as announcements and capping single source drama. Folding a
   likelihood guess into the composite would hide a second judgment
   inside the number. Keep the two judgments separate and visible.
3. Sort by coverage, and a Trending section. A coverage count used as
   a ranking is popularity wearing the clothes of importance: the most
   covered story rises because it is covered. The vision forbids this
   by name ("popularity ranking dressed up as importance"). Our
   coverage counts exist as evidence inside the card, which is their
   honest place; they must never order the feed.
4. Paywalled summaries and gated personalization. Their model charges
   for the summary, the per category bar, and the blocking tools. Our
   zero dollar rule and the reader sets the bar line both forbid
   recreating that ladder. Parity with their free tier is the target;
   their paid tiers are a business we are not in.
5. Rewriting history away. Their deduplication removes previously
   covered events, so the page never shows a story twice and never
   says what became of it. That is tidy and wrong for our promise: an
   arc that resolves is some of the most significant news there is.
   Vision: stories are followed over time and say when they resolve.
6. Austerity as the visual goal. Their page is plain because plain was
   enough for a list of lines. Copying the austerity would break the
   owner's direction and the vision's look and feel paragraph. The
   lesson to take from their design is restraint, not bareness.

## 6. Verdict

On the core promise, we are at parity or ahead: the same 0 to 10
significance idea, a stricter and more open scoring method, summaries
and disagreement on every card for free, arcs they do not attempt, and
a calmer surface that still shows a short list. The real shortfalls
are reach and proof: they read the world in 12 languages while we read
60 English feeds, their digest reaches thousands of inboxes while ours
has never been sent, and their first line states the funnel while ours
keeps the numbers a page away. Close gaps 1 to 3 and the parity claim
is honest; gaps 4 to 7 are refinements of reader control that their
paid tier has and our free one should.
