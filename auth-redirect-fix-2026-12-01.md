# Auth redirect fix, 2026-12-01

The owner's live report: Continue with Google in Essentialist News first
landed on a GitHub 404 page; back, click again, and it landed on Dx Dash.
Diagnosed, fixed, pushed, and verified live the same night.

## The cause, with evidence

Two defects, each sufficient on its own to break the return:

1. **The app built a return address that does not exist.**
   `web/js/account.js` passed, for both OAuth and the magic link,
   `window.location.origin + "/account.html"`. The origin of the live
   account page is `https://pathomnemonic.github.io`, and the app lives
   under the `/essentialist-news/` subpath, so the constructed address
   was `https://pathomnemonic.github.io/account.html`. Verified live:
   that URL returns GitHub's 404; the real page,
   `https://pathomnemonic.github.io/essentialist-news/account.html`,
   returns 200. Any return that honors the address the code asked for
   lands on the 404. This is the GitHub 404 half.

2. **No Essentialist address was on the shared project's allow list,
   so Supabase fell back to Dx Dash.** The live auth config for project
   replaqmcwynrxclunkck, read before the fix:
   - Site URL: `https://pathomnemonic.github.io/buzzword-dash-v2/`
     (Dx Dash's home. It is the shared fallback every app on the
     project inherits when its own return address is not accepted.)
   - `uri_allow_list` (verbatim, before): `https://pathomnemonic.github.io/buzzword-dash-v2/,https://pathomnemonic.github.io/buzzword-dash-v2/**,http://localhost:5173/**,com.pathomnemonic.dxdash://auth,https://pathomnemonic.github.io/StudyBible/,https://pathomnemonic.github.io/MedDaily/,https://pathomnemonic.github.io/Language-Dash/,https://pathomnemonic.github.io/Language-Dash/**,com.pathomnemonic.languagedash://auth,com.pathomnemonic.roundsy://auth,com.improvitinerary.app://auth,https://pathomnemonic.github.io/improv-itinerary/,com.pathomnemonic.cathology://auth`
   - No `essentialist-news` entry anywhere. A probe of the auth
     callback with a bad state confirmed the fallback behavior: the
     redirect went to `https://pathomnemonic.github.io/buzzword-dash-v2/?error=...`.
     This is the Dx Dash half. Sharing one database and one auth
     project is not itself the problem; relying on the shared default
     return address is.

   One honest limit: which of the two branches fired on the first
   click versus the second cannot be distinguished from outside the
   owner's browser. The authorize step passes the requested
   redirect_to through to Google unchecked (verified in the authorize
   response's Location header), and the allow list decision happens
   at the callback. Both branches trace to the same two defects, and
   the fix closes both.

3. **A third, quieter instance of the same defect:** email sign up
   passed no `emailRedirectTo` at all, so the confirmation email's
   return would also have fallen back to the Site URL (Dx Dash).
   Fixed in the same change.

## The fleet pattern

Dx Dash and Language Dash both return through
`getAuthRedirectUrl()`: on web, `window.location.origin +
window.location.pathname` — origin plus the full path of the page
the reader is on, subpath included — and both apps' addresses are
on the allow list. Essentialist now follows the same shape.

## The fix

Code (`web/js/pro.js`, `web/js/account.js`):
- New pure helper `ProLogic.authReturnUrl(origin, pathname)`: the
  account page inside the directory the reader is actually in,
  e.g. `https://pathomnemonic.github.io/essentialist-news/account.html`.
- `account.js` routes every redirect bearing flow through it:
  Google and Apple OAuth (`redirectTo`), the magic link
  (`emailRedirectTo`), and email sign up (`emailRedirectTo`, new).
- Service worker bumped to shell-v18 (account.js is precached), and
  the smoke test's version pin updated to match.

Config (Management API, string surgery on the comma joined
`uri_allow_list`; the Site URL and every other app's entry
untouched). Appended:
- `https://pathomnemonic.github.io/essentialist-news/`
- `https://pathomnemonic.github.io/essentialist-news/**`

Verified by re GET after the PATCH: the read back list ends
`...,com.pathomnemonic.cathology://auth,https://pathomnemonic.github.io/essentialist-news/,https://pathomnemonic.github.io/essentialist-news/**`
with all prior entries intact and in order.

## Proof

- Node tests: 84 of 84 passed, including a new test pinning the
  return address for the live subpath, for other pages in the app,
  and for localhost.
- Smoke: all checks passed.
- The Google authorize URL the flow now constructs carries
  `redirect_to=https://pathomnemonic.github.io/essentialist-news/account.html`
  into Google's authorize URL (read from the live authorize
  endpoint's Location header), and that address is on the allow
  list per the re GET above.
- Push: main commit 56ba31309d, gh-pages commit f77306cc44, with
  the 52 live data files preserved. Live read back: the served
  account.js and pro.js carry the new redirect logic, the served
  sw.js reads shell-v18, and the served feed is still the Dec 1
  06:35Z live run. (The POST /pages 403 in the push output is the
  known harmless already-on case; Pages reported status building
  and then served the new files.)
- Coordination: the iteration 14 leg shares this tree. Before
  editing and again before pushing, the tree was checked; the only
  files modified in the preceding hour were this fix's five files,
  so nothing of that leg's was carried half finished. Only this
  fix's files were staged by this leg; the push itself publishes
  the tree as the established driver always does.

What remains unproven, honestly: the final click through needs a
human completing a real Google sign in. Everything up to Google's
consent screen and everything after the return is verified; the
consent step itself is the owner's account and cannot be exercised
by tooling.
