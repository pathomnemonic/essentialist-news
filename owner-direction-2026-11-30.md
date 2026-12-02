# Owner direction, 2026-11-30, 5:24 PM MST

Mathews, on seeing the live site: "Make it look more like an aesthetic app and not something that opens onto a bunch of filters."

Direction: the app opens onto the reading experience, not the controls. The filter summary bar and panel must not lead the page. The masthead and the stories lead; filters live behind one quiet control. This is the headline scope of iteration 8, ahead of any other candidate item. It converges with the panel's own repeated direction (iteration 5 and 6 reviews: keep filter chrome out of the reading flow; the filter panel is the most dashboard like surface in the app), and the owner has now ruled it directly.

Clarification, 5:32 PM MST the same day: "You can have people adjust filters on startup but that's it." Filters adjustable from the start screen are fine; that is the whole allowance. One quiet control on the opening screen, nothing more anywhere: no summary bar, no panel opening on its own, no repeated filter chrome. Iteration 8 as built matches this (panel starts closed, one Filters control on the status row, "Filters · set" when the view differs from defaults).

Second instruction, 5:32 PM MST: "Also ensure parity with news minimalist." A parity audit against News Minimalist was commissioned the same evening (~/workspace/slow-news/parity-news-minimalist-2026-11-30.md); its gaps fold into the iteration plan, with deliberate VISION.md differences recorded as differences, not gaps.

Density ruling, 6:01 PM MST: "I don't want only one story to be visible when I'm on there. You should really be able to compress all the stuff on the top so that I'm able to see multiple stories and also adjust the size of the text to match." The feed gets denser at his word: the top stack (masthead, heading, status row, funnel line, updated line) compresses, card text sizes come down to match, and multiple stories must be visible on one phone screen. This supersedes the panel's breathing room direction from iterations 5 and 6 where the two conflict; the calm register and the tokens stay. This is the headline scope of iteration 10.

Title link ruling, 6:04 PM MST: "I should be able to click the title to bring up the article." Each card's headline links to the lead source's article, new tab, headline keeps its rest styling. Folded into iteration 10.

Four rulings, 6:06 PM MST, the iteration 11 scope:
1. Scores run too high. It seems like really significant stuff happens every single day, which is often not the case. Calibration tightens: high scores get rarer, most days few stories clear the bar. (Part of what he is seeing is the fixture feed's invented distribution; the rubric calibration audit covers both the fixture and the live rubric anchors.)
2. Stories he has read disappear when he comes back to catch up; he cannot find a story he just read. Read stories must stay in place and turn gray (muted) instead of vanishing from the feed. This replaces the disappearing behavior of the seen state and the since last visit split where they conflict: the list stays stable, what he has scrolled past grays.
3. A card style view option: full screen cards, one story per display, swipe through them. A second view mode beside the list.
4. The list view gets leaner: headline at the top, the extraneous information collapsed. Nuts and bolts on the face while scrolling; disclaimers and context stay behind the existing disclosures.

Subject reading ruling, 6:07 PM MST: "There should also be an intuitive way for me to just read news articles that are under one specific subject." Subjects become a reading path, not only a filter setting: tapping a story's subject label (and subject names where they appear) reads just that subject, with the subject view naming the subject and one clear way back to all subjects. Entry is through the content itself, not new chrome on the opening, so it sits inside the startup ruling. Also iteration 11.

Weekly default ruling, 6:14 PM MST: "In order for there to be enough stories, we can have the default view be the weekly view." With calibration tightened, a single day may clear very few stories, so the default timeframe is the week (7 days). The day and month windows stay available in Filters; the default state, the quiet titles, and the status line all key off the week. The calibration distribution target is judged per week: a handful clearing per week is the right scale. Iteration 11.

Expansion ruling, 6:19 PM MST: for a lot of stories he wants a little more context without going to the article. The card model is now: by default the card shows the headline and the little blurb; a down arrow on the card expands it in place to show all the elements the card has now PLUS a longer version of the story. The earlier rulings stand inside this model: title click opens the article, subject click reads the subject, the lean face is headline and blurb (with the significance line). The longer version means the pipeline writes two lengths per story: the short blurb and an extended summary, carried on the event record. Iteration 11, both legs.

App shell and gestures vision, 6:24 PM MST (his words in substance; he names this as the direction the app should ultimately take):
1. Homepage shell: the Essentialist News logo at the top with a hamburger menu beside it. The hamburger holds what the top row holds now: Feed, Archive, Scoring, Settings. Navigation leaves the top row.
2. Under the header, no extraneous text (no manifesto heading like "What actually matters"). One line only, on the pattern of: "5 stories cleared your bar this week · about 10 minutes of reading." (The status line becomes the subheading; weekly per the 6:14 ruling.)
3. Swipe on cards in BOTH views: swipe right saves the story for later; swipe left dismisses it from the feed. In card view you can go back to a card you just dismissed. Saved stories are reviewable later (a Saved view, reached from the menu). Non touch equivalents are required: the same actions as buttons or keys on devices where swipe is awkward.
4. Introduction: first run opens on a very zen screen, the word Welcome appearing in a zen fashion, then a short spiel (news today is mostly noise; this app filters it to only the headlines that matter), then a basic hands on tutorial: the significance score, expanding a card to see sources and contradictory information, swipe right to save, swipe left to dismiss. First run only by default; the same introduction stays reachable afterward from the hamburger menu and from Settings.
5. Feel: animations and gestures throughout, so it reads as an app, not a page. Responsive across all devices; the phone is the design template because its space is the hardest constraint, but every view must work well on larger screens too.
This is iteration 12, built on iteration 11's card view and lean cards.

Shell layout addition, 6:26 PM MST: with the hamburger on the left, the Filters control sits on the right of the top bar.

Bug reported 6:26 PM MST: refreshing the page loses his settings (bar, domains, timeframe, theme reset instead of persisting). Persistence of reader settings across refresh is a requirement, and the same store carries the saved stories, view mode, and introduction seen state in iteration 12. Fix lands in iteration 11, whose web leg owns the state code.

Digest domains ruling, 6:28 PM MST: in the digest settings, the domain checkboxes default to all checked, and submitting with none selected gives the user an error message. The current "none selected means all" semantics and its parenthetical note go away.

Accounts direction, 6:28 PM MST: set up the account feature for Essentialist News so people can sign up with the same methods used across the other apps: the shared Supabase project, the fleet's sign in methods, digest preferences carried on the account. He asked why it was not already set up; it is now scheduled work, landing after iteration 11 and alongside iteration 12.

Monetization consult, 6:28 PM MST: he directed a panel consult on the best way to monetize this app. Panel runs on raw product facts without Orion's plan, per the standing framing rule.

Affordance ruling, 6:31 PM MST: the clickable things (the story title, the subject label) do not need to look like hyperlinks, but there must be something that indicates the reader can interact with them. The exact form is open; he named it as possibly a panel question too. A tasteful cue lands in iteration 11, and the question goes to the next panel review for refinement.

Distribution visual direction, 6:32 PM MST: he likes News Minimalist's standard deviation curve style visualization of scored stories, because it lends credibility by showing how few stories cross the threshold. He wants something like it for Essentialist News, with explicit latitude to skip it if it would backfire because our funnel reads fewer articles and the curve might look thin. Orion's judgment, given to him the same evening: it helps rather than backfires if drawn honestly. Our unit is clustered events, not raw articles, so a smooth fitted curve would overstate the data; the honest form is a histogram of scored events by score band with the bar drawn on it and real counts labeled, fed by a score histogram the pipeline adds to stats. Home: the Scoring page's What the feed saw section, where the funnel counts already live. Iteration 12 scope.

Archive backfill direction, 6:38 PM MST: the archive needs backfilling more; it currently spans only the fixture's six weeks. Extend the fixture archive so the Archive and the All time view carry real depth, at the calibrated distribution (high scores rarer still over the longer span).

Monetization ruling, 6:40 PM MST: filtering by domain goes behind the paywall, and the digest's ability to select topics goes behind the paywall. These are the first two named Pro features, his pick of the easiest wins. They take effect when accounts and the fleet Pro plumbing land; until then nothing is gated. Consistent with the Claude and Gemini panel passes, which both put topic filtering in Pro. The reader set bar stays free per VISION; he did not gate it.

Monetization ruling, 6:42 PM MST: filtering by time range goes behind the paywall as well. The free reader gets the default view (the week, per the 6:14 PM ruling); choosing another range (day, month, all time, the all time major preset) is Pro. Presentation rule, his words in substance: do not make it annoying; just a small lock symbol on the gated control. No banners, no modals, no nagging, which matches the panel's calm upsell advice.

Pro build out ruling, 6:50 PM MST: build all of the Pro features Orion proposed, as long as none of it costs money. The list: digest delivery scheduling (daily, weekly, or when enough clears the bar); arc resolution alerts over web push; the personal RSS feed (the schema's rss_token); deep archive access and full archive search for Pro (free readers get the recent stretch); saved stories synced across devices through the account; follow a topic (surfaced the day it clears the bar); export of a week or a story; multiple bars or profiles with their own domains. Kept free on purpose, his list as proposed: the score distribution chart and the quiet scorecard. Cost condition verified against the stack: every item runs on existing free tiers (shared Supabase, GitHub Actions, Brevo under its coded 280 per day cap, browser web push), so the build out is $0. Sequence: accounts first (Pro needs to know who the reader is), then the gates with the small lock mark, then the Pro features.

Funnel wording ruling, 6:55 PM MST: the run line as written misleads by skipping the middle step. It must state all three stages in one breath: how many items were read, how many events they covered, and how many of those scored at or above the bar. His suggested shape: "1,560 stories covering 32 events" carries the middle step. Part of the current mismatch is fixture stitching (the items number is per run, the events span six weeks); live runs draw both from the same run and reconcile on their own, but the wording fix stands regardless.

All time view gap, 6:55 PM MST (his "why don't I see 32"): no current view can show every scored event. The windows are 24 hours, 7 days, and 30 days, and the fixture spans 41 days, so even 30 days misses the oldest events; the only all time option is the major preset, which forces the bar to 8.0. Add a plain All time timeframe that keeps the reader's own bar. As a timeframe choice it is Pro under the 6:42 PM ruling.

All time bar behavior, 6:59 PM MST: when the reader picks All time, the bar moves to 8.0 and stays fully adjustable from there. The preset is a starting position, not a lock; adjusting the bar afterward does not leave the All time view.

Pro filters expansion, 6:55 PM MST: he asked for more filters and subfilters for Pro users. Set to build with the gates: region filtering (the parity audit's region tag), subtopics within a domain, a hide list (the parity audit's "Hide stories about"), well sourced only (a minimum independent lineage count), and language selection. Region and subtopics need a pipeline tagging addition; the hide list, lineage floor, and language ride data the events already carry.

Swipe behavior ruling, 2026-11-30, about 10:11 PM MST: when you swipe, the card itself should actually move. Right now it just highlights the words Save or Dismiss; instead the behavior should be the dating app kind: the card travels with the swipe, and on a completed right swipe a little saved icon appears briefly telling you it was saved, and on a completed left swipe a little X icon appears briefly telling you it was dismissed. The words Save and Dismiss go away as the swipe affordance. The card face buttons stay as the non touch equivalents, and the iteration 12 semantics stand: right saves, left dismisses, dismissals persist, the Undo bar, card view Undo returning to the restored story. Iteration 13.

Introduction wording ruling, about 10:11 PM MST: the beginning is more verbose than necessary. Shorten the wording, and make it sound personal and human, the one to one warmth of the app's developer writing to one reader, without impersonating a human and without many words. The Welcome spiel and the tutorial captions are rewritten in that register; the structure (Welcome, short spiel, hands on tutorial) and every fact the introduction teaches stay. Iteration 13.

Filters button and tutorial orientation ruling, about 10:11 PM MST: where it says Filters at the top it looks clunky as text; the Filters control should be just a button, so people naturally click on it. Its settled behavior and wording logic (iteration 8) stay; only the presentation becomes a button. And the tutorial has a flaw: it should show people where the Filters button is and where the hamburger menu is, and only then should people be able to start reading. An orientation step pointing at the actual controls in the actual header goes at the front of the introduction flow, ahead of the score, expand, and swipe lessons. Iteration 13.

One level below ruling, about 10:13 PM MST: when people reach the end of the articles, they should have an option to click a button to show articles one level of significance below what they selected. One level is the next score band below the reader's bar (a bar of 7.0 reveals the stories scored 6.0 to 6.9). Pressing it extends the current view in place to include that band, keeping everything already shown; it can be pressed again to go one more level down, until nothing remains below. It appears only when stories actually exist in the band below within the view's other criteria (timeframe, domains, subject), it never changes the reader's saved bar, and its label names plainly what it will show. Iteration 13.

Run line removal ruling, 2026-11-30, about 10:14 PM MST: the line under the status line (the "In the latest run, 1,560 items were read, covering 150 events; 35 of them scored at or above 5.5. Updated Nov 30, 2026 · Fixture" line) is removed from the feed opening entirely. All of that text needs to go away; it only confuses people. The Updated stamp and the Fixture word leave the feed opening with it. The three stage funnel wording survives only where it already lives outside the feed opening: the completion line and the Scoring page facts keep their honest counts. The feed opening keeps only the single status line, as amended by the next ruling. Iteration 13.

Status line ruling, about 10:14 PM MST: the status line reads on the pattern "6 out of 1,560 stories cleared your bar this week · about a minute of reading." The denominator is the total number of stories for the time range the reader selected, counted as individual stories read: the articles that were read and clustered into the events inside that window, not the event count. It must be a true count derived from the data the events and stats actually carry for that window; never invent or pad a number. The denominator shows the real volume that was filtered, so a small cleared count reads as strong filtering, never as a lack of data. For every timeframe, All time included. Iteration 13.

Theme ruling, about 10:15 PM MST: the light and dark mode toggle leaves the top bar and moves into the hamburger menu. Dark mode becomes the default for a new visitor who has never chosen a theme; a stored choice still wins over the default. Iteration 13.

Menu drawer ruling, about 10:15 PM MST: the hamburger menu currently opens weirdly. It must pull out from the side of the screen as a drawer, sliding in from the left over a dimmed backdrop, on every page. Its contents and close behaviors stand: Escape, a tap on the backdrop, and choosing an item closes it. Iteration 13.

Broken links ruling and report, about 10:16 PM MST: clicking a headline link lands on a page saying the website does not exist. His screenshot shows his phone still rendering the fixture build (the word Fixture in the removed line), whose links point at fixture.example. Two halves to diagnose and fix: verify the live feed's headline links are real URLs that resolve, and work out why his device still shows fixture data after two live pushes (the service worker's caching is the prime suspect) and fix the update path so a new build and new data actually reach an installed client, without breaking offline behavior. The diagnosis is reported plainly in the iteration 13 report. Iteration 13.

Card view ruling, 2026-11-30, about 10:18 PM MST: card view becomes a true full screen card. When the reader switches to card view, each story is one full screen card that fits exactly on one page, Tinder like, and swiping left or right is the primary way through the stories. The card's face holds the whole story at that size (headline, blurb, significance, sources line) without needing scroll; scrolling inside a card stays possible only after the reader taps to expand, and the UI subtly discourages scrolling (the unexpanded card simply fits, nothing peeks or invites a scroll). This replaces the iteration 11 deck behavior, where the deck card was the full expanded form. The iteration 12 and 13 swipe model applies here in its purest form: the card follows the drag, the saved icon on the right, the X on the left, and Undo returns to the just dismissed card. Iteration 13.

List density ruling, about 10:18 PM MST: list view density is still not there; on his phone he still sees only one story and barely the second. The list card face must compress until at least two full stories and the start of a third are visible on a phone screen, proven by measurement and proof frames at real phone viewports (412x915 and 390x844). Levers, in his order: the Save and Dismiss buttons stop occupying their own row on the face and become compact icon buttons in the existing meta row (they stay present as the non touch equivalents); the face blurb clamps to fewer lines, with the full text behind the existing expansion; card padding and gaps tighten; the significance line and the meta line merge where they honestly can. Text does not shrink below readable size, and the headline, subject line, blurb, and significance stay on the face: the expansion model (the 6:19 PM ruling) still defines what the face carries, only tighter. Before and after measurements are reported: first card top, the heights of the first three cards, how many full stories fit in the first viewport. Iteration 13.

Read word ruling, about 10:18 PM MST: the word Read comes off the card face entirely. He tapped the word Read on a read story and it does nothing, which reads as a broken control. The muted gray treatment of a read story (iteration 11) carries the meaning on its own. The seen state and its persistence stay exactly as they are. Iteration 13.

Card face ruling, 2026-11-30, about 10:21 PM MST: the card face is now exactly three things. (1) One small line at the top, never more than one line, holding the subject, how long ago the story was published, and the significance score as a small tile (just the number, like 7.0; no Significance word, no of 10 section). The subject in that line stays a subtle small tile that invites a tap. (2) The title under it. (3) The short description under that, in smaller text. Everything else appears only when the story is expanded. Save and Dismiss buttons come off the card face entirely: swiping covers them. Mouse and keyboard equivalents move into the expanded view (the Save and Dismiss actions live there), and the keyboard shortcuts stay. This supersedes the list density ruling's compact icon buttons and the swipe ruling's buttons on the face. Default text sizes on cards are small enough that multiple cards fit in one view; the density target (two full stories plus a third starting, measured) stands, and this face is how it is reached. Iteration 13.

Tutorial in the feed ruling, about 10:23 PM MST: the tutorial teaches on a real card in the real feed. The first run no longer performs on a simulated card on a stage. Instead the reader lands in the actual home feed with a first practice card, and the tutorial highlights real elements on that real card in place: the score tile (what the number means), the subject tile (tap it to read only that subject), the title (tap it to open the article), expanding the card (the longer story, where sources disagree, and the full list of sources reporting it), and a practice swipe. The chrome orientation (Filters button top right, hamburger menu) still comes before reading. The shortened warm wording stands. The practice card is a real story from the feed, marked read like any other when practiced on; nothing about it is a separate fake surface. Iteration 13.

All time rename ruling, about 10:25 PM MST: All time is misleading because the app only started logging recently. That timeframe is renamed to honest wording that says it covers everything logged so far (for example Everything so far; plain words in the app's voice). Its behavior stays (choosing it moves the bar to 8.0 and leaves it adjustable). Every surface that names it is updated, including Filters and the histogram wording if it references it. Iteration 13.

Filters pop up ruling, about 10:26 PM MST: Filters becomes a pop up. The Filters control in the top right opens a pop up (a modal sheet) where the reader filters the stories, closed with an X in the pop up. The inline expanding panel and the Filters/Close wording toggle go away; the button keeps the set state indication. Everything inside (bar, domains, timeframe, and the sort) is unchanged in behavior. Iteration 13.

Sort order ruling, about 10:27 PM MST: inside Filters, an order option: by time (chronological) or by significance, each low to high or high to low. The default is significance, high to low, applied across the selected timeframe. The choice persists with the other filter settings, like the rest of the view. Iteration 13.

Settings and Digest ruling, about 10:28 PM MST: Settings and Digest are separate. Nothing is labeled Digest settings. The Digest (the email digest preferences) is its own page or section with its own name; Settings is a separate page for everything else (the theme lives in the menu; introduction replay, account, and general preferences live in Settings). The menu entries and page titles are updated accordingly. Iteration 13.

Updated line ruling, about 10:29 PM MST: a small quiet relative line on the feed, Updated 4 hours ago style, computed from the feed's generated time. No counts, no stamp, no Fixture word; this is the one line the run line removal makes room for. If the data is under an hour old it reads in minutes; the app's relative time voice stays consistent with the card timestamps. Iteration 13.

Completion block ruling, about 10:31 PM MST, with his screenshot of the block (You are all caught up. 146 stories sit below your bar. In the latest run, 1,560 items were read, covering 150 events; 35 of them cleared the default bar of 5.5.): the completion block must count only the reader's current view. He calls it misleading, the same defect class as the 26 versus 13 confusion: every number in that block counts a different scope than the view he is looking at. Three fixes: (1) the run totals sentence leaves the completion block entirely (the funnel's three stages live on the Scoring page only); (2) the below your bar count counts only the stories inside the reader's current view criteria (their timeframe, domains, and subject) that scored below their bar, so the block, the status line's out of count, and the visible feed all describe the same set; (3) the one level below button sits directly under that line, since this block is exactly where it belongs. The You are all caught up title stays. Iteration 13.

Practice card ruling, 2026-11-30, about 10:34 PM MST: the tutorial's practice card is a meta news story. It is a playful fake news article about the app's own promise, written to read like a real news story on a real card: a headline in the vein of a reader getting their time back by reading only the essential headlines (his seed idea, in substance: a person gets their time back by reading only essential headlines). It gets the full real card treatment: subject tile, time, a score tile, a blurb in news voice, and an expansion with a longer summary, sources that playfully differ, and the full source list, so every tutorial highlight (score, subject, title link, expansion, swipe) practices on it naturally. It is clearly the practice story once read, but visually indistinguishable from a real card. It lives only in the tutorial flow on the client; it never enters the feed data, the archive, or any count (status line, below bar count, completion block). After the tutorial, it does not stay in the reader's feed. Iteration 13.

Color ruling, 2026-11-30, about 10:36 PM MST: color enters the app in two systems. (1) The score tile is colored on a green to yellow to red scale as significance rises: low scores green, middle yellow, the highest scores red. The tile keeps just the number; the color carries the heat. The scale steps are chosen so the color is honest to the score bands (for example under 4 green, 4 to 5.9 yellow green through yellow, 6 to 7.9 orange leaning, 8 and above red; tuned within that spirit and pinned in a pure builder with tests). The scale works in dark mode (the default) and light mode both. (2) Each subject has its own color for its tag in the card's top line (his example: Climate reads cyan). Subtopics within a subject take variations of that subject's color (lighter, deeper, or shifted shades of the same family). A distinct, tasteful color is assigned per each of the six domains, defined once in the design tokens, used everywhere the subject tag appears (card face, subject view header, Filters domain rows where tasteful). Text on colored tags stays readable in both modes. The practice card and tutorial highlights keep working with the colored tiles, and the tutorial's score tile highlight now teaches the color as well as the number (redder means bigger). Iteration 13.

Story database expansion ruling, 2026-11-30, about 10:26 PM MST: our database of stories that we go through needs to be vastly more expansive in order to be believable and trustworthy to the average user. Expand the feed corpus well beyond the current 214 feeds and raise per run intake, within the free tiers. Cadence ruling, same message: the feed updates at least every 6 hours (the standing cron), and when a choice is forced between updating more often and reading more stories, reading more stories wins.

Archive honesty ruling, 2026-11-30, about 10:29 PM MST: the archive right now looks weird and embarrassing, because it has a bunch of days that show just one story, on days that look random. Days always need to have a substantial number of stories. Either backfill it properly, or the archive should just include the most recent day, as in today when our app started, so the archive is at least substantial. The fixture backfill (150 invented events spread thinly over 138 days, about one per day) is exactly the sparse look he is rejecting, so the ruling lands on his second option for the live site: the live archive begins at the first live run, Nov 30, 2026, and contains only real runs, each archive day carrying every event scored that day. The fixture archive stays in the repo for tests and demo mode but is no longer what the live site serves.

Freshness display direction, about 10:30 PM MST: it would be more useful, and builds more trust, to show how long ago the feed last updated ("updated 4 hours ago") than a bare date at the top of the screen. Noted here; the feed opening keeps only the single status line per the 10:14 PM ruling, so any freshness display must fit that discipline or live elsewhere.

Archive definition clarification, 2026-11-30, 10:34 PM MST: he opened the archive for today and found about five articles, which confused him, because far more than five articles were published today. His definition, recorded exactly: an archive day shows EVERY event the pipeline scored that day, at every score, not only the ones above any bar; it is the day's full judged record. A day accumulates all of that day's runs combined, not just the latest run. The archive page says so in one plain line at the top: what this is (everything scored that day) with the day's funnel counts: items read that day, events scored, and how many cleared a 5.5 bar as a neutral reference. If the current day files carry only a subset, fix the build so a day accumulates all of that day's runs.

Panel bias rating ruling, 2026-11-30, 10:53 PM MST (supersedes the 10:46 PM MST bias labels ruling below): on reflection he reversed the no proprietary scoring rule. Rather than licensing a public source's ratings, our own AI panel researches each outlet's bias, aggregates what it finds across the panel, and gives each outlet our own unique bias rating. Where the panel agrees, the rating stands; where the panel disagrees substantially, that outlet goes back for a second look rather than being quietly averaged. AllSides and the other public ratings become evidence the panel weighs and a cross check on our results, not the answer. The design is recorded in ~/workspace/slow-news/bias-rating-system-2026-11-30.md; the AllSides design at ~/workspace/slow-news/bias-labels-design-2026-11-30.md stays on file as the fallback and as a cross check source, and the settled UI and data model from that design (labels only inside the expansion's source list, one slim coverage bar, unrated outlets show nothing, a static ratings file keyed by feed id) carry over unchanged.

Bias labels ruling, 2026-11-30, 10:46 PM MST: he ruled against inventing a proprietary way to score the bias of news outlets. Bias labels come from a publicly reputed ratings source we can cite, with attribution, and the UI learns from how Ground News presents bias (the per story coverage bar, the per outlet label, the one sided coverage note) while staying simple and calm. Nothing new goes on the card face; labels live in the expansion's source list and one slim coverage bar per story. The survey, the Ground News study, and the design are recorded in ~/workspace/slow-news/bias-labels-design-2026-11-30.md: AllSides is the recommended source (CC BY-NC 4.0 with attribution), Ad Fontes the paid fallback, and one written permission check with AllSides (the planned Pro tier strains the NonCommercial term) stands between the design and building the ratings table.

Funnel explanation ruling, 2026-11-30, about 10:42 PM MST: explain the funnel honestly on the Scoring page. He could not tell from the current how scoring works text how about 11,000 articles become 20 scored events, and he is right that the reduction is where important stories can drop out. The how scoring works explanation (the Scoring page's main text and anything the footer link points to) is rewritten in plain reader language, walking the real stages with the latest live run's real numbers at each stage: articles read from the feeds; duplicates removed; grouped into events (one event per story, however many outlets covered it); every event gets a quick first estimate from how widely and independently it was covered, plus signal words; events carried by at least two independent outlets, or with a high first estimate, become candidates; the top candidates get the full careful scoring; those are what get published and archived. The honest limit is stated in plain words: today only the top 20 candidates each run get the full scoring, an important story covered by few outlets can wait or be missed, and the gate is being widened (toward a few hundred a day as the batch scoring work lands, without promising a date). No jargon: no lineage, no composite, no rubric shorthand without a plain gloss. The score distribution histogram and the funnel counts on the page stay consistent with this text and with each other (the iteration 11 and 12 counting rules still bind: every number on the page counts the same set it names). Iteration 13.

Subject depth requirement, 2026-11-30, 10:36 PM MST: a reader who taps a subject, or a subtopic within it, must be surfaced a good number of articles; a thin subject makes the app look empty and subject browsing fails. The expansion and its live run verification report the per domain yield: scored events per domain per day, and how many sit above the 5.5 bar per domain. If any of the six domains is starved relative to the others, the feed list is rebalanced toward it within the same expansion (more credible feeds in that domain), and what was added is stated. The target: no subject a reader can tap feels empty on a normal day.

Scale plan, 2026-11-30, 10:39 PM MST (owner asked for the exact plan and approved its direction in substance): scoring throughput is the real bottleneck, not reading: a live run reads about 11,000 items but scores only 20 events. Levers, in priority order. (1) Batch scoring: several events scored per Gemini call, rubric unchanged, per event scores parsed from one response, so scored events per run rises from 20 toward 150 to 200 within the same free tier request budget. If batching risks rubric fidelity, run a fixture A/B: score the same 30 events singly and batched, report the score drift, and only ship batching if drift is small. (2) GDELT as a firehose source per domain (the free global news index, no key), plus Google News RSS topic feeds for the six domains, deduped against the RSS intake at clustering; report how many net new unique items per run they add after dedupe. (3) Per domain scoring floors: a minimum share of each run's scoring slots is reserved per domain so no subject starves (this is the subject depth requirement's mechanism). Targets to verify against after the live run: raw intake per day; scored events per day (goal 600 or more across four runs); scored per domain per day; above bar per domain per day. If a target cannot be met inside the free tiers, report the binding limit exactly (which quota, what number) rather than quietly missing it.

Depth monetization rejected, 2026-11-30, 10:49 PM MST: the monetization comparison's recommendation to charge for depth (deep archive, full archive search, arcs as accumulated judgment over time) is rejected. His words in substance: the archive is not detailed enough to justify charging for it, and building competitor scale depth would require compute we do not have; the same goes for search and arcs, without the millions of articles the big platforms process we have to monetize somewhere else. The revised ladder: monetization rides on the single central scoring pass already computed once for everyone, as personalization and delivery over those already computed scores. Pro keeps what was built on that basis: the gates on domain filtering, time range selection, and digest topic selection; digest scheduling; arc resolution alerts and follow a topic (matching against centrally scored events only); personal RSS; saved sync; export; multiple bars; the Pro subfilters. Archive access and full archive search are FREE for whatever archive exists: the free readers get the most recent 30 days boundary and every lock mark on archive and search surfaces are removed. A Supporter account state is added beside Pro in the data model (same representation pattern as Pro, no payment wiring): Pro included, patron framing, gates nothing extra.

Cheap personalization ruling, 2026-11-30, 10:53 PM MST: make Pro more appealing with personalization that costs almost nothing, his named example being that readers can pick their own color scheme. Built the same night: five curated color schemes (Dusk, the settled default, plus Forest, Ember, Plum, and Rose), each recoloring the chrome and accent in light and dark mode; picking is Pro with the small lock, in Settings under Appearance; the choice applies instantly on every page and persists on device and on the account beside the theme (user_preferences.color_scheme). The score heat colors and the subject colors are functional and never change with the scheme. The rest of the cheap personalization roadmap (per subject bars, watch words, outlet controls, subject ordering, density and text size presets, reading font choice, digest styling, a personal front page) is specced in monetization-comparison-2026-11-30.md, each item with its cost basis. No engagement mechanics anywhere in it.

Bias scale ruling, 2026-11-30, 10:59 PM MST: the panel bias rating scale gets finer. Nine points instead of five, from the left: Strong Left, Left, Lean Left, Slight Left, Center, Slight Right, Lean Right, Right, Strong Right (positions minus 4 to plus 4 for aggregation). The published rating is the panel median; one step of spread is normal noise resolving to the median; two or more steps sends the outlet to the second round with shared evidence; a split that persists is published as a split showing the spread. Reader facing agreement labels: Agreed (same step), Near (one step), Split (two or more after round two). The pilot success bar recalibrates to the new grain: at least 8 of the 10 pilot outlets within one step across models in round one, no more than 1 still a published split after round two. Updated in ~/workspace/slow-news/bias-rating-system-2026-11-30.md.

Bias breakdown ruling, 2026-11-30, 10:59 PM MST: because the panel does so much work per outlet, tapping a bias label gives the reader the full breakdown of how that rating was decided: the aggregate label and when it was last rated; each AI model's own label with its cited reasons; how the aggregate was reached (the median, and the agreement level); and the underlying data behind it, ownership, funding and sponsorships, endorsement history, corrections practice. The breakdown hangs off the source row label in the story expansion and off a per outlet page reachable from the Scoring page, and the data model gains a per outlet breakdown file published beside the ratings file. Specced in the design file, section 7.

No outside names ruling, 2026-11-30, 10:59 PM MST: nothing public ever names or references AllSides, Ad Fontes, or MBFC: not in the breakdown, not in the methodology text, not anywhere a reader can see. The ratings must read as our own work, because they are; the outside ratings are used only as an internal sanity check on our own results (a difference of two steps or more flags an outlet for a human look), never copied and never credited in public. The methodology wording for the Scoring page describes only our own process: evidence packs, the blind panel, published disagreement. Internal records keep the names; the rule binds public surfaces only. Recorded as section 9 of the design file.

Digest sender ruling, 2026-12-01 (final form; supersedes the earlier same night note): earlier tonight he ruled out a Brevo account and directed that the digest ride Supabase's built in sender instead. He then asked for one of the email services to be set up after all, and confirmed Brevo after a comparison: Resend free caps at 100 sends a day and wants a verified domain; SES starts sandboxed; SendGrid has no real free plan. Final design: Brevo is the digest sending service, called from the digest-mailer Edge Function on the shared Supabase project (the stack used for everything else); the pipeline's digest runner computes who is due and invokes the function per reader. The API key is that function's BREVO_API_KEY secret, set when the Brevo signup under the PathoMnemonic identity completes. The coded ceiling stands at 280 sends a day under Brevo free's 300, enforced by the runner from digest_logs, refusing loudly rather than dropping anyone. Supabase's built in mailer stays documented as a fallback note only: it sends Auth mail only, at a documented 2 emails per hour across the whole project, to organization team addresses; it is not a digest sending path. Newsletter design requirement, same date: the digest email we send is extremely beautifully formatted and visually appealing, in the app's own design language (dusk blue, the score heat colors, the subject colors), and contains all the information in the ideal way: wordmark header, one quiet line with the reader's bar and the period, the stories that cleared the bar as full story blocks (score tile in its heat color, subject in its subject color, headline in full, never truncated, the short telling, where sources differ in one line where it exists, the source link), followed by followed stories that moved, an honest unpadded quiet day state when nothing cleared the bar, and a one line footer with why they received it, the digest settings link, and the unsubscribe path. Built as app/src/pipeline/email_template.py; the sender work and proof renders are recorded in ~/workspace/slow-news/newsletter-2026-12-01.md, with renders in proof/newsletter/.

Timeframe ruling, 2026-12-01 (addendum; supersedes the time range part of the 2026-11-30 gate list): Day, Week, and Month are free for every reader, signed out included. Only "Everything so far" is Pro, gated as its own feature ("everything"), carrying the lock and the word Pro, grayed, still tappable to the same quiet path as other gated controls. The whole timeframe control is no longer locked as a unit; the earlier "time range selection is Pro" formulation is retired. Built and verified in iteration 14 (~/workspace/slow-news/iteration-14-2026-12-01.md). One point the ruling did not name, flagged there for his word: the separate "All-time major" preset (an all time window with an 8.0 floor) was left free, following the ruling's letter that Everything so far is the only locked option.

Status line ruling, 2026-12-01 (addendum; supersedes iteration 13 ruling 6's denominator): the status line compares like with like. It now reads "N out of M scored stories cleared your bar", where M is the scored stories inside the reader's current view criteria and N is those at or above the bar, so at a bar of 0.0 the line truthfully shows every scored story (his screenshot: bar 0.0 reading "47 out of 1,507 stories", where the 1,507 counted every article read in the window, most never scored). The read count moves to the completion block as one quiet funnel line, "1,507 articles read in this window · 48 scored", computed from the same window stats; the completion block keeps its view only below bar count and the one level below button. Units stay honest end to end: events are the stories; articles are reported as read, never as stories. Built and verified in iteration 14.

## Addendum, Dec 1, 2026, 11:47 AM MST: fade out, fullscreen button in

- The zen focus fade (iteration 22) is REMOVED. Owner, on using
  it live: it does not look as good as expected. No replacement
  dimming behavior.
- In its place: a small fullscreen button at the bottom (in the
  bottom bar) that puts the reader into a genuine fullscreen
  view (the browser Fullscreen API), and out again.
- Swipe down to dismiss is still not working reliably on the
  owner's phone and is to be fixed in the same pass.
- The stage fit defect stands independently of the fade: the
  card must never run under the fixed bottom bar, and the
  sticky spectrum footer must sit at the card's visible bottom
  edge. See iteration-22-defect-2026-12-01.md.

## Addendum, Dec 1, 2026, 11:48 AM MST: one bottom bar, no top bar

- The hamburger menu and the Filters button move DOWN into the
  bottom bar. There is now a single bottom bar and nothing at
  the top: the top bar is removed, and it no longer says
  Essentialist News at the top.
- The Essentialist News logo becomes a splash: it flashes on
  screen as the page loads, and as a brief animation between
  page loads. It is a loading and transition moment, not a
  persistent header.
- The bottom bar therefore carries: hamburger, Filters, Reset,
  the deck counter, the view toggle, and the fullscreen button
  (see the 11:47 AM addendum). All targets stay at least 44px.

## Addendum, Dec 1, 2026, 11:49 AM MST: layout is a Pro setting

- The bar layout becomes a Settings option with three choices:
  top bar only; the current setup (top bar plus bottom bar);
  bottom bar only. Do not delete any of them.
- Only the current setup carries Essentialist News at the top:
  the wordmark in the header exists in that layout alone.
- Choosing a layout is a Pro feature. Free readers keep the
  current setup. The setting shows locked for Free in the
  established greyed pattern.

## Addendum, Dec 1, 2026, 11:50 AM MST: save feedback front and center

- Double tap to save feedback changes: the save icon no longer
  appears small in a corner. On double tap, a large save icon
  shows front and center over the card for a moment, the way
  dating apps and social apps confirm a like, so it is
  unmistakable what happened to the article. Unsaving by double
  tap gets the same centered treatment in its unsaved state.

Side feeds design and build, 2026-12-01 (owner design 9:59 AM MST, following the morning's feasibility analysis): two new shelves join the menu. LOCAL: the reader's ZIP maps to a rough region (a metro where one covers it, else the state) through a static prefix table; the lane ingests the region's coverage through free Google News RSS queries and scores by significance inside the locality times proximity, never the global composite; region pools are built once per region and shared. IDEAS: a curated blog and Substack shelf plus Hacker News as breakout signal; discovery ranks by resonance relative to the source (a post far beyond its own blog's norm, or picked up independently across the shelf), never raw attention; clustering removes near duplicates; Gemini applies only the final bar to a shortlist, Permanence heavy. Both are Pro: Local refreshes every 6 hours with the normal cycle, Ideas daily. The free taste is a baked snapshot of the top 10 of the past year per feed (per region for Local), regenerated only once a year, shipped as data, never a live query; no filter, endpoint, or region switch can widen a free reader past the snapshot's 10, and the cadence is stated plainly in the UI. The introduction covers both feeds through the snapshot path only (Ideas shows the fixed yearly ten; Local offers the optional ZIP). Pro readers get per feed toggles folding side items into the main feed with lane badges, joining their chosen order by lane score with the bar never removing them, and a digest option adding Local and Ideas sections to the email under the same badges. Built and live the same day; full record, including the region table's coverage limits (68 metros named, every other ZIP gets its state; Google News' year window is relevance ranked, so the snapshot is the year's most covered stories by a six angle harvest, not a complete archive; GDELT rejected for metro noise and its 5 second rate limit), in ~/workspace/slow-news/side-feeds-2026-12-01.md. One piece waits on the owner's word like the personalization migration before it: app/migrations/2026-12-01-side-feeds.sql (digest inclusion columns plus the reader's region) is written, not applied, so digest inclusion is device stored until then.

## Addendum, Dec 1, 2026, 11:51 AM MST: the bottom information goes

- All the information under the deck in card view is removed:
  the status line, the funnel line, the Updated line, and the
  Show stories below your bar button. Two scrolling behaviors
  (page and card) are a bug farm; the deck is the only scroll
  surface in card view.
- Progress moves onto the card itself, Kindle style, in a
  corner of the card: where you are in the deck and how much
  reading time is left.
- The information itself is not deleted. A small i button in
  the bottom bar opens it in a half screen sheet that rises
  from the bottom and does not dominate the screen.
- The end of deck card still carries its completion
  information, as before.

## Addendum, Dec 1, 2026, 11:53 AM MST: first card stays, subject gets an X

- Bug: swiping back past the first card lands on a blank
  screen and the deck misbehaves from there. The first card
  must not be swipeable away. It may move a little in that
  direction for the feel of the gesture, then settle back.
  Repeated attempts flash a brief message on screen, "You've
  reached the first card", in the spirit of the centered save
  flash.
- The subject tab in Reading mode gets a small X on it, so a
  reader can leave the single subject and return to all
  subjects in one tap.

## Addendum, Dec 1, 2026, 11:58 AM MST: expansion gets a Zen motion

- Getting to the full story must be intuitive: the read
  further gesture on a card expands it in place, the card
  grows longer under the finger, and the same motion flows
  into scrolling the story. No separate mode to discover.
- The motion gets a Zen register, owner delegated the exact
  animation to Orion: growing is a slow breath in (the card
  lengthens on a calm ease, the continuation fading in as it
  arrives); leaving is a breath out (the card sinks, softens,
  and dissolves as the next card rises into its place).

## Addendum, Dec 1, 2026, 12:00 PM MST: Zen touches, creative freedom

- Owner delegates creative freedom on Zen touches across the
  app: animation and vibe details of Orion's choosing, tested
  in the build, owner's veto on anything that feels like too
  much. His example: the Catholic app's raindrop feel, a soft
  ripple where a tap lands. His caution, standing: never
  overwhelming.
- First set Orion will test in iteration 23: a single soft
  ripple from the tap point on cards and bar controls, one
  per tap, gone in under a second; the breath in and breath
  out card motions already ruled; the info sheet and filter
  sheet rising and settling on the same calm ease; the splash
  fading like a breath rather than cutting. All of it off
  under reduced motion.

## Addendum, Dec 1, 2026, 12:04 PM MST: Local page declutter and honest labels

Owner, after visiting the Local page live:
- Too much text at the top; it breaks the Zen feel. The page
  should open on stories, not paragraphs.
- The Pro nature is buried in that text: a reader who does
  not stop and read will not know why their stories are not
  updating. The cadence must read as a state, not a paragraph.
- The free set says "top stories of the past year" but the
  headlines are recent, because the bank of data is young.
  The label must match what the bank actually holds.

Orion's fixes, to build:
- Both side pages open on the stories. The explainer shrinks
  to one short line; the rest moves behind a quiet "How this
  works" disclosure.
- Cadence becomes a chip attached to the content: free reads
  "Yearly snapshot" on the set itself, with one plain line,
  "Pro refreshes every 6 hours" (Ideas: daily), and the menu
  entries carry a small Pro tag. No paragraph required.
- Honest window: the free set is labeled by the span the bank
  truly covers, generated from the data ("Top stories of the
  year so far, since October"), until the bank holds a full
  year, when "past year" becomes true on its own. No backfill
  theater.

## Addendum, Dec 1, 2026, 12:05 PM MST: one design language everywhere

- The design language is consistent across the whole app.
  Local and Ideas read as the main feed reads: card view by
  default, the same card, the same gestures, the same calm
  register. Their lane differences stay (cadence chip, lane
  why line, no sourcing flag on Ideas), the language does
  not change.
- Form pages (Settings, Account, Digest) keep their function
  and inherit the shell and the surfaces: the bar layouts,
  the splash, the Zen touches, the same spacing and type.

## Addendum Dec 1, 2026, 1:31 PM MST: language of stories (owner ruling, from live use)

Owner evidence: a card whose headline and summary are entirely in Spanish (the Eisenkot story, from DW's Spanish edition and other Spanish outlets), shown with no indication. Verified against the live feed: the same story also exists in the feed as a separate English event; the Spanish cluster never merged with it (clustering is token based and the pipeline's own comment notes the same event in different languages shares few tokens), and the Spanish event's summary is the primary source's own lead, untranslated and unmarked.

Ruling: when a story has an English source, the English source is the one we present. When it has none, the story is read and translated by us, and the card says so plainly (a "Translated from Spanish" style indication). Foreign language text is never shown to the reader as if it were our English summary.

## Addendum Dec 1, 2026, 11:05 PM MST: view toggle, side page chrome, tutorial discovery (owner rulings, from live use)

Owner evidence: the card and list view toggle shows both icons at once; on Local and Ideas, buttons that should match the main feed sometimes disappear; the tutorial's Local and Ideas introduction is a wall of text nobody will read.

Rulings:
- The view toggle shows ONE icon: the view it switches to. In card view, the list icon; in list view, the card icon. Never both at once. Everywhere the toggle appears.
- Local and Ideas carry the same chrome as the main feed: menu, view toggle, refresh, fullscreen, info, and the bottom bar set, in the same places, from the same shared shell, not a forked one. Lane differences that were ruled stay ruled (Ideas cards have no Sources button; filter and bar controls never apply to lane items, so the free set cannot widen). Buttons must not drop out by page or by layout.
- The tutorial stops introducing Local and Ideas in text. Those steps come out. At the tutorial's conclusion, one short prompt tells the reader to open the hamburger menu to discover more. The Local and Ideas menu entries carry red dots, like his other apps mark unvisited features, and each dot clears once the reader has visited that page. On a reader's first visit to Local and to Ideas, that page explains itself there, once only, dismissible, in the app's calm register; after that the page opens on the stories as it does now, with its short line and "How this works" disclosure unchanged.

## Addendum Dec 1, 2026, 11:10 PM MST: rate the unrated tail in parallel batches (owner ruling)

Owner direction, in substance: the bias rating grind goes much faster by parallelizing it across GenAI chats, each chat taking a different batch of the small unrated outlets. For these smaller outlets the GenAI pair alone (Claude Opus 4.6 and GPT 6.1 Sol) does the rating; no Gemini leg, so nothing waits on a third rater.

Ruling: the unrated outlets that appear in the feed get rated individually, in parallel batches of 10, judged only by the GenAI pair. Parent brand inheritance is NOT adopted: an unrated outlet never borrows a rated parent's rating. It earns its own rating from the panel, or stays unrated where the panel cannot rate it honestly.
