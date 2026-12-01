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
