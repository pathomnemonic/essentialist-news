# Gesture fix (Dec 1, 2026): swipe up expansion and swipe down dismissal dead on the deck

Owner report, live on his phone, Dec 1, 11:03 PM MST: on the first
card of the main deck, the read further gesture does not expand the
card (no scrolling into more content), and swiping down does not
dismiss it. Iteration 23 claimed both work; those claims were
verified at file level only, and phone verification was still owed.

## The proven cause

Not the gesture logic. The JavaScript in `attachDeckGestures`
(cards.js) is correct, and the new synthetic event tests below pass
against it unchanged: expansion fires mid gesture at 56px and the
same drag then scrolls, an expanded card's vertical drag scrolls and
never dismisses, a card with nothing more to show still dismisses,
and a pointercancel fires nothing.

The failure is one level down, in the stylesheet cascade, and it is
total for vertical drags:

- The only two `touch-action` declarations in styles.css were
  `.card-stage { touch-action: none }` (line ~708) and, much later,
  `.card { touch-action: pan-y }` (line ~2029).
- Every stage card carries both classes (`card card-stage`: cards.js
  appends ` card-stage` to the card it builds; the completion card
  in app.js is built with both literally).
- Both selectors have equal specificity (one class each), so the
  later rule won: the stage card's computed touch-action was
  `pan-y`, not `none`. A cascade test (below) reproduces this
  mechanically: before the fix it resolves the stage card's
  touch-action to "pan-y" via `.card`.

With `pan-y`, the browser natively owns any vertical pan. On a real
touch drag upward or downward, Firefox and Chrome claim the gesture
for scrolling, stop delivering `pointermove`, and fire
`pointercancel`. The gesture layer's `onCancel` then settles the
card and fires nothing, exactly as it is designed to. Horizontal
drags are not claimed under `pan-y`, so sideways paging kept
working, which is why only the two vertical gestures were dead.

Scope: every stage card, not just the first (the first is simply
where the owner met it), in both decks that use stage cards (the
main feed and the Local and Ideas pages, which share `eventCard`
and `attachDeckGestures`). A card with expandable content and one
without fail identically, because the moves never arrive. The
dismissal handler, the expansion trigger, and the axis lock were
all exonerated by the passing logic tests; the stage fit does not
intercept gestures.

Why file level verification missed it: synthetic pointer events are
delivered by the test, not claimed by a browser. No test computed
the cascade the phone actually applies. One now does.

## The fix

One selector in web/css/styles.css: the stage card block's selector
`.card-stage` becomes `.card.card-stage`, raising its specificity
above `.card` so `touch-action: none` wins regardless of source
order. The block's comment now records the trap. Nothing else in
the stylesheet or the gesture code changed; the iteration 23 feel
rules are untouched (expansion still fires mid gesture and settles
on the house ease via the existing `.card-more` animation, dismissal
is still the 430ms breath out, reduced motion still makes both
plain cuts, the first card's rubber band and "You've reached the
first card" path are unchanged and covered by a test). A plain list
card still computes to `pan-y`, so the list keeps its native
vertical scrolling.

## Tests

New file web/tests/deck-gestures.test.mjs, 10 tests:

- Swipe down on an unexpanded card dismisses (after the breath
  out's 430ms, not at release).
- Swipe down under reduced motion dismisses at once, a plain cut.
- Swipe down on a `_noExpand` card (nothing more to show) still
  dismisses.
- The read further drag opens the card mid gesture at the
  threshold, the same drag then scrolls the opened story, and the
  release never toggles it shut.
- A vertical drag on an expanded card scrolls and never dismisses.
- A browser claimed gesture (pointercancel mid drag) fires nothing.
- A backward drag at the first card settles home and names the
  edge once; no navigation.
- A sideways drag past the threshold pages the deck.
- Cascade: the stage card's computed touch-action is `none`
  (this is the test that failed before the fix, resolving to
  "pan-y" via `.card`, and passes after it).
- Cascade: a plain list card's computed touch-action stays `pan-y`.

Full web node suite: 134 passed, 0 failed (run as
`node --test tests/*.test.mjs`; the bare directory form errors on
this node build). Smoke: all checks passed, with the shell pin
moved to v32.

## Push and live verification

Pushed via push_essentialist.py: main af824d472d (677 files),
gh-pages 249507e291 (173 files, 369 live data files preserved),
shell v32. The layout leg pushed immediately after from the same
tree, so the live shell now reads v33. Verified against the live
site itself, not the local tree: the served sw.js reports the new
shell, and the served css/styles.css carries
`.card.card-stage { touch-action: none }` ahead of
`.card { touch-action: pan-y }` at winning specificity.

## Still owed: phone verification

The one check no build pass can do from here, and the one whose
absence let this ship broken: on the owner's phone, on the first
card and on a later card, swipe up and read more of the story with
the same drag continuing as a scroll; swipe down on an unexpanded
card and watch it dismiss with the breath out; swipe down on an
Ideas card (nothing more to show) and watch it dismiss too. The
service worker updates the shell on next load, so the fixed build
is what the phone gets.
