# Big bets: who builds what

Owner approved all six on 2026-12-04. Store fees are paid (exempt from $0).

| Bet | Owner | Status |
|---|---|---|
| 1 Score field (the day as a plot) | me, web, after owner reviews the mockup | mockup in `design/mockups` |
| 2 Closing ritual | me | shipped: end card says how many you read and that the day is done |
| 3 Arcs as the hero | me | blocked on arc persistence; see `arcs-feasibility-2026-12-04.md` |
| 4 Public track record | me design, Orion data | needs a few weeks of archive; page lists what scored high and what happened next |
| 5 Ambient surfaces | fleet | G0 resolved. WP-C Wear OS, WP-D Apple Watch, WP-E and WP-F widgets and lock screen, per `watch/SPEC.md`. Phone app: Capacitor shell around the PWA |
| 6 Native app | fleet, reviewed by me | Capacitor iOS and Android, store listings, push via native channels |
| Extras | | Voice briefing via platform speech; corroboration view (same-story outlets side by side, `merged_event_ids` already carries them); the bar as a draggable dial on the score field |

Rules for the fleet: screenshots for every UI claim, no scoring changes without review.

## Round 2 decisions (owner feedback, 2026-12-04)

- **No tiny targets.** The score field is an overview, not the control. Primary path: a caption card shows one full headline at a time, cycles slowly, glows the matching dot, swipe to browse, tap to read. Dots stay tappable but nothing needs them. Reduced motion turns cycling off. A List and a Cards mode exist for readers who want no field.
- **Two bars** (Scale, Permanence), replacing the single composite bar. A story must clear both. Two large grips on the field and two sliders in Settings. Mockups: `design/mockups/4-two-bars.png`, `5-coach.png`, `6-settings.png`.
- **Open question on defaults:** on the last 4 days of judged, deduped events, both bars at 5.5 yields about 2 stories a day, the old single bar at 5.5 about 5, and 5.0 on both about 18. Scores sit on half steps, so there is a cliff between 5.0 and 5.5. Default needs an owner decision (see the reply that accompanied this file).
- **Tutorial:** three-step coach, shown once, replayable from Settings.
- **Arcs:** wait for about 14 days of history, as agreed.
- **Archive:** hidden behind `ARCHIVE_MIN_DAYS` (14) until it looks full; `?all` previews it.
