# Monetization build, 2026-12-05

## What readers get
**Free, always:** every story that clears the bar with score and reasons; short and long summaries; every source link; a bar (one shared bar for Scale and Permanence); the card deck, list and Field view; the archive and its search; the two most significant story arcs in full; light/dark and default colors.

**Pro ($5/month or $40/year, panel proposal, owner must confirm):** every story arc; two separate bars (Scale and Permanence apart); digest/push filtered by subject; subject filters; saved bars; front page personalization; history beyond a month; color schemes; export; local and Ideas feeds.

**Never paywalled:** summaries, scores, reasoning, source links. No ads, tracking, streaks or nudges. Lock marks only. One Pro page (`pro.html`), with no countdowns or pop-ups.

The perk list lives in one place, `ProLogic.PLAN` in `web/js/pro.js`. The Pro page, the gates and the tests all read it. A test fails if a perk is not a real gate or a gate is not listed.

## Free arcs rule
`ProLogic.freeArcIds`: the 2 arcs with the highest story composite win; the newest breaks ties. Locked arcs show their summary, a note and a link to the Pro page.

## Owner setup (nothing below is done yet)
1. Create a Stripe account, one product, a $5/month price and a $40/year price.
2. Create a Payment Link for each. The app adds `client_reference_id` (the user id) and `prefilled_email`.
3. Enable the Customer Portal so "cancel any time" is true.
4. Deploy `supabase/functions/stripe-webhook` with JWT verification off. Set the secret `STRIPE_WEBHOOK_SECRET`. Point a Stripe webhook at it for `checkout.session.completed`, `invoice.paid`, `charge.refunded`, `charge.dispute.created`.
5. Review and apply `app/migrations/2026-12-05-stripe-billing.sql`.
6. Put the two links in `CHECKOUT_URL_MONTH` and `CHECKOUT_URL_YEAR` in `web/js/config.js`. Until then the Pro page says "Pro is not open for purchase yet" and nothing is sold.
7. Run one test-mode purchase end to end before going live.

## Verified
- Python 336 pass; web tests 219 pass, the same 6 old fixture-feed failures as before; webhook signature and plan tests 3 pass; smoke test passes (includes `/pro.html`).
- In a browser: the Pro page renders at phone width; the signed-out CTA with links shows "Sign in to upgrade"; arcs 1 and 2 open in full and arcs 3 and 4 show the lock note (fixture feed).
- Found and fixed while checking: three files read `window.EssentialistConfig`, which does not exist (the global is `AppConfig`), so the Pro page would have shown undefined prices.

- Added 2026-12-13, in a browser: free readers' two grips move together (4 and 4) and Settings shows one "Your bar" slider with the Pro note; with Pro simulated they move apart (4 and 5.5).

## Not verified
- The SQL migration: syntax-checked only, no Postgres here.
- The Stripe flow and the webhook function end to end (needs real Stripe and Supabase).
- Signed-in CTA buttons and Pro-user state in a browser.

## Caveats
- Stripe fees are not zero.
- Apple and Google require in-app purchase for digital subscriptions in native apps; the native apps need a separate plan (for example RevenueCat or StoreKit). The web path here is Stripe only.
- Prices are proposals.

## For Orion
Apply the migration after review, deploy the function, run the test-mode purchase, then flip the config links. Do not land to main before Mathews confirms the prices.
