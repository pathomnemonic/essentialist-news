#!/usr/bin/env python3
"""Local static-server smoke test for the web app. No external network:
serves web/ on a loopback port and checks every page, data file, and
asset the app needs, plus a few content markers.

    python3 tools/smoke_test.py
"""
import json
import re
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen

WEB = Path(__file__).resolve().parent.parent


def product_name():
    config = (WEB.parent / "app" / "src" / "pipeline" / "config.py").read_text()
    return re.search(r'^PRODUCT_NAME\s*=\s*"([^"]+)"', config, re.M).group(1)


CHECKS = [
    ("/", ["feed-list", "domain-chips", 'name="timeframe"',
           "filter-toggle", "Filters", "feed-updated",
           "filter-close", "filter-backdrop", 'name="sort"',
           "Everything so far",
           "view-reset", "view-toggle-btn", "bottom-bar", "deck-counter", "feed-funnel", "subject-bar",
           # The bottom bar's update times and the Simple
           # toggle (Dec 2, 2026).
           "feed-times", "feed-times-updated", "feed-times-next",
           "simple-toggle", "icon-crayon", "icon-pen",
           "data-menu-toggle", "site-menu", "dismiss-bar",
           'value="all"', "saved.html", "digest.html", "js/intro.js",
           "pro-subfilters", "account.html", 'data-pro-gate="domains"',
           'data-pro-gate="everything"', "filter-glyph",
           "part of the paid tier",
           # The bias ratings module the page loads (the picker
           # itself was removed in iteration 21; the pill rides
           # the cards the module feeds).
           "js/bias.js",
           # The first paint theme bootstrap and the deferred
           # library scripts (iteration 18).
           "First paint theme", 'js/config.js" defer']),
    ("/index.html", ["arc-drawer", "min-score",
                     # The Layout control in the Filters sheet and
                     # no breathing dot anywhere (iteration 21).
                     "density-control",
                     'data-pro-gate="personalization"']),
    ("/archive.html", ["archive-list", "site-menu",
                       "archive-search-input", "account.html",
                       # The bias module rides the archive's cards too.
                       "js/bias.js",
                       # The lede names what the archive is: the
                       # scored record, not digests (iteration 19).
                       "Every event the pipeline scored"]),
    ("/settings.html", ["settings-section", "site-menu",
                        "data-intro-open", "digest.html",
                        "settings-account-line", "bars-list",
                        "export-week", "account.html", "scheme-list",
                        "restore-dismissed", "dismissed-count", "view-tour-open",
                        'data-pro-gate="color-schemes"',
                        # The reader text size picker (iteration 15).
                        "text-size-list",
                        # The personalization section (iteration 21).
                        "subject-bars", "watch-words",
                        "outlet-controls", "front-page-toggle"]),
    ("/digest.html", ["prefs-form", "rss-link", "noise-floor",
                      "site-menu", "Digest", 'value="daily"',
                      "digest-domains-error", "account.html",
                      # The digest background picker (iteration 21).
                      "digest-backgrounds",
                      # The honest cadence and storage words:
                      # daily means daily, weekly means weekly
                      # (2026-12-01 cadence refinement), no schema
                      # name in reader copy.
                      "a digest every week",
                      "Closest to your bar"]),
    ("/pro.html", ["plan-free-list", "plan-pro-list", "plan-cta"]),
    ("/account.html", ["auth-form", "auth-google", "auth-apple",
                       "account-rss-link", "site-menu",
                       "js/account-page.js"]),
    ("/saved.html", ["saved-list", "saved-empty", "site-menu",
                     "js/saved.js", "js/bias.js"]),
    ("/about.html", ["How scoring works", "Scale", "Permanence",
                     "What the feed saw", "feed-stats", "funnel-walk",
                     "top 48 candidates",
                     "A story clears the bar when its significance "
                     "score is at or above it",
                     # The bias ratings section and its outlets
                     # list (iteration 16).
                     "Outlet bias ratings", "bias-outlets",
                     "js/bias.js", "js/bias-breakdown.js",
                     # The hostile reviewer fixes (iteration 19):
                     # the run scale the funnel on this page
                     # proves, and the rated set's smallness
                     # stated where the ratings are explained.
                     "tens of thousands of articles",
                     "The rated set is still small"]),
    ("/bias.html", ["Why this rating?", "bias-breakdown",
                    "js/bias.js", "js/bias-breakdown.js"]),
    # The side feeds (2026-12-01): both tabs carry the lane's
    # list host and the shared page script, and state the free
    # cadence in plain words on the page itself.
    ("/local.html", ["side-list", "zip-form", "side-cadence",
                     "js/sidefeeds.js", "js/sidefeeds-page.js",
                     "once a year",
                     # The shared bottom bar (Dec 1, owner
                     # ruling): the feed's controls, same IDs.
                     "bottom-bar", "view-reset", "view-toggle-btn",
                     "deck-counter"]),
    ("/ideas.html", ["side-list", "side-cadence",
                     "js/sidefeeds.js", "js/sidefeeds-page.js",
                     "once a year",
                     "bottom-bar", "view-reset", "view-toggle-btn",
                     "deck-counter"]),
    ("/js/sidefeeds.js", ["visibleItems", "regionForZip", "toFeedEvent",
                          "cadenceLine", "FREE_SET_SIZE", "snapshotHeadline"]),
    ("/css/styles.css", ["--bg", ":focus-visible", '[data-theme="dark"]',
                         '[data-scheme="forest"]', '[data-scheme="ember"]',
                         '[data-scheme="plum"]', '[data-scheme="rose"]',
                         ".scheme-option",
                         ".card-headline a::after", "button.tag::after",
                         ".site-menu", ".card-actions", ".histogram",
                         ".intro-word", ".swipe-stamp", ".score-tile",
                         ".heat-red", ".reveal-button", ".filter-bar",
                         ".bias-pill", ".source-bias", ".coverage-bar",
                         # Iteration 22: the bottom bar, the deck's
                         # throw, the lean slot's plain state, and
                         # the root overscroll rule that keeps pull
                         # to refresh out of the card's gestures.
                         # Iteration 23 removed the focus fade and
                         # added the bar layouts, the information
                         # sheet, and the brand splash.
                         ".bottom-bar", ".deck-counter", "data-layout",
                         ".info-sheet", ".brand-splash", ".save-confirmation",
                         ".deck-dismissing", ".card-progress",
                         ".deck-throwing", ".lean-bar-empty",
                         "overscroll-behavior-y: none",
                         ".card-below-bar", '[data-text-size="large"]',
                         "--reader-scale",
                         # The side feeds (2026-12-01): the lane
                         # badge and the ZIP form row.
                         ".tag-lane", ".zip-row",
                         # The discovery dot and the first visit
                         # panel (Dec 1, owner ruling).
                         ".menu-dot", ".side-intro",
                         ".breakdown-verdict", ".bias-outlets",
                         ".bias-pop", ".lean-bar", ".view-icon-button",
                         ".card-bottom-meta", "[data-scheme=\"white\"]",
                         "[data-scheme=\"black\"]", ".sourcing-flag",
                         # The accessibility fixes (iteration 18):
                         # the deepened Ember accent and tag inks,
                         # and the below bar surface step down.
                         "#b04f2c", "#157347", "#0d6e8a",
                         "card-below-bar { background: var(--bg)"]),
    ("/js/config.js", ["PRODUCT_NAME", "COLOR_SCHEMES", "SCHEME_KEY",
                       "BIAS_RATINGS_URL", "TEXT_SIZES", "TEXT_SIZE_KEY",
                       # The Ember swatch matches its deepened
                       # accent token (iteration 18).
                       "#b04f2c"]),
    ("/js/filters.js", ["filterEvents", "filtersControlText", "funnelLine",
                        "biasBand", "biasByEvent", "windowFunnelLine",
                        "completionRunLine", "subjectCriteria",
                        "parseViewState", "restoreView",
                        "initialDigestDomains", "digestDomainsError",
                        "parseDismissed", "parseSavedStories",
                        "scoreHistogram", "statusWindowWord",
                        "bandBelow", "revealLabel", "floorOverride",
                        "windowStoryTotal", "scoredInScope",
                        "timeframeGate", "windowVolumeLine",
                        "sortEvents"]),
    ("/js/cards.js", ["eventCard", "formatRelative", "card-seen",
                                            "breakdownUrlFor", "openBiasPop", "pillColors",
                      "attachDeckGestures", "continuationText", "openSourcesPop",
                      # Iteration 22: the lean slot's plain state
                      # on every card, below the bar threshold.
                      "lean-bar", "lean-bar-empty",
                      "Not enough rated sources yet", "notWellSourced",
                      "setCardExpanded", "summary_long",
                      "attachSwipe", "card-actions", "setSavedState",
                      "swipe-stamp", "score-tile", "scoreHeatClass",
                      "expand-word", "Unsaved", "flashStamp",
                      # The Scoring page named in the why-score
                      # text is a real link (iteration 19).
                      "scoringLink", "showSaveConfirmation", "setStageProgress",
                        "attachStageRipple", "throwOutSlow", "atBoundary",
                        "showDeckBoundary", "ideas-num"]),
    ("/js/app.js", ["arc_follows", "filtersControlText",
                    "renderCardView", "restoreView",
                    "floorOverride", "sortEvents", "EssentialistFeed",
                    "subjectRevealBlock", "BIAS_RATINGS_URL",
                    # Iteration 22: the stepped tour's first
                    # step, the counter, and the focus fade.
                    "Welcome to list view", "showDeckBoundary",
                    "syncFeedInfo",
                    "feed-updated",
                    # The follow note tells the truth about
                    # accounts and push (iteration 19).
                    "push alert to signed in readers"]),
    ("/js/archive.js", ["ARCHIVE_INDEX_URL", "BIAS_RATINGS_URL",
                        # The archive is the judged record, not
                        # digests (iteration 19).
                        "No days in the archive yet."]),
    ("/js/settings.js", ["settings-account-line", "listBars",
                         "exportWeekText", "bar-form", "renderSchemes",
                         "renderTextSizes", "renderPersonalization", "subject-bars",
                         "color-schemes"]),
    ("/js/digest.js", ["user_preferences", "digest_cadence",
                       "initialDigestDomains", "digestDomainsError",
                       # No placeholder RSS address offered as a
                       # link while signed out (iteration 19).
                       "Sign in to see your personal RSS address", "digest_length", "digest_format", "digest_background", "DIGEST_BACKGROUNDS"]),
    ("/js/personalize.js", ["PersonalLogic", "watchWordHit",
                            "orderEvents", "applyOutletControls"]),
    ("/js/pro.js", ["canUse", "applySubfilters", "accountPlan",
                    "stateFromPrefsRow", "prefsRowFromState",
                    "color-schemes", "color_scheme"]),
    ("/js/account.js", ["get_my_pro", "get_my_supporter", "user_preferences", "pro-lock",
                        "subscribePush", "syncSavedStories", "color_scheme"]),
    ("/js/account-page.js", ["signInOAuth", "signInMagic", "rss_token"]),
    ("/js/supabase.js", ["essentialist-auth", "slow_news"]),
    ("/js/chrome.js", ["data-theme", "data-scheme", "data-menu-toggle", "menu-backdrop",
                        "data-text-size", "applyTextSize", "data-density", "applyReadingFont",
                        # Iteration 23: the bar layouts, the
                        # fullscreen button, the information
                        # sheet, and the splash.
                        "data-layout", "essentialist_layout", "data-fullscreen",
                        "info-sheet", "brand-splash", "setInfo",
                        # The discovery dots (Dec 1): menu marks
                        # for the unvisited side lanes.
                        "menu-dot", "side_visited_local",
                        "EssentialistChrome"]),
    ("/js/bias.js", ["BiasLogic", "primaryRating", "coverage",
                     "coverageCounts",
                     "faceBiasText", "sourceBiasLabel",
                     "breakdownView", "breakdownUrl", "ratedOutlets"]),
    ("/js/bias-breakdown.js", ["bias-breakdown", "bias-outlets",
                               "breakdownView", "ratedOutlets",
                               "Why this rating?",
                               # The index says the rated set is
                               # partial (iteration 19).
                               "rated so far"]),
    ("/data/bias-ratings.json", ["ratings", "agreement", "position"]),
    ("/data/bias-breakdowns/reuters.json", ["raters", "evidence",
                                            "aggregation"]),
    # A post pilot outlet's generated breakdown (Dec 2, 2026
    # fix): the why page must find a file for every rated
    # outlet, carrying the verdict and the evidence summary.
    ("/data/bias-breakdowns/the-economist.json", ["Lean Right",
                                                  "evidence_basis",
                                                  "aggregation"]),
    ("/js/stats.js", ["STATS_URL", "feed-stats", "scoreHistogram",
                      "candidates_eligible", "renderFunnelWalk"]),
    ("/js/saved.js", ["parseSavedStories", "saved-list"]),
    ("/js/intro.js", ["Welcome", "significance score", "double tap saves",
                      "Restore dismissed stories", "intro_autostart",
                      "intro_seen", "intro-orient", "practice-story",
                      # The discovery prompt (Dec 1): the tour
                      # ends pointing at the menu; the shelves
                      # step is gone.
                      "intro-discover", "to discover more"]),
    ("/js/sidefeeds-page.js", ["visibleItems",
                               # The first visit explanation and
                               # the shared bar wiring (Dec 1).
                               "side_intro_", "updateSideViewControl",
                               "renderList"]),
    ("/sw.js", ["shell-v55", "no-cache"]),
    ("/sw.js", ["addEventListener"]),
    ("/favicon.svg", ["<svg"]),
    ("/favicon.ico", []),
    ("/icons/icon-192.png", []),
    ("/icons/icon-512.png", []),
    ("/icons/apple-touch-icon.png", []),
    ("/assets/logo.svg", ["<svg"]),
    ("/assets/logo-light.svg", ["<svg"]),
    ("/assets/og-image.png", []),
]


def main():
    handler = partial(SimpleHTTPRequestHandler, directory=str(WEB))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{port}"
    failures = []

    def get(path):
        with urlopen(base + path, timeout=10) as r:
            return r.status, r.read()

    for path, markers in CHECKS:
        try:
            status, body = get(path)
            assert status == 200, f"HTTP {status}"
            text = body.decode("utf-8", "replace")
            for marker in markers:
                assert marker in text, f"missing marker {marker!r}"
            print(f"ok   {path}")
        except Exception as e:  # noqa: BLE001 - report and continue
            failures.append(f"{path}: {e}")
            print(f"FAIL {path}: {e}")

    try:
        _, body = get("/manifest.webmanifest")
        manifest = json.loads(body)
        assert manifest["name"] == product_name(), "manifest name mismatch"
        assert manifest["display"] == "standalone"
        print("ok   /manifest.webmanifest (name matches pipeline config)")
    except Exception as e:  # noqa: BLE001
        failures.append(f"manifest: {e}")
        print(f"FAIL /manifest.webmanifest: {e}")

    # Iteration 12: the feed opening carries no manifesto heading;
    # the header and one status line are all that stand above the
    # first story.
    try:
        _, body = get("/")
        text = body.decode("utf-8", "replace")
        assert "What actually happened" not in text, \
            "the manifesto heading is still on the feed"
        assert 'class="page-title"' not in text, \
            "the feed still carries a page title block"
        print("ok   / (no manifesto heading above the feed)")
    except Exception as e:  # noqa: BLE001
        failures.append(f"shell: {e}")
        print(f"FAIL / shell: {e}")

    for logo_path in ("/assets/logo.svg", "/assets/logo-light.svg"):
        try:
            _, body = get(logo_path)
            assert product_name() in body.decode("utf-8", "replace"), \
                "logo wordmark does not carry the product name"
            print(f"ok   {logo_path} (wordmark matches pipeline config)")
        except Exception as e:  # noqa: BLE001
            failures.append(f"logo: {e}")
            print(f"FAIL {logo_path}: {e}")

    try:
        _, body = get("/data/stats.json")
        stats = json.loads(body)
        assert len(stats["domains"]) == 6, "stats must cover six domains"
        for entry in stats["domains"]:
            for key in ("domain", "raw_items", "events_published",
                        "above_bar"):
                assert key in entry, f"stats domain missing {key}"
        assert stats["feeds"], "stats feed list empty"
        for feed_entry in stats["feeds"]:
            assert "name" in feed_entry and "domain" in feed_entry
        print(f"ok   /data/stats.json "
              f"({len(stats['feeds'])} feeds, "
              f"{stats['totals']['events_published']} events)")
    except Exception as e:  # noqa: BLE001
        failures.append(f"stats: {e}")
        print(f"FAIL /data/stats.json: {e}")

    try:
        _, body = get("/data/feed.json")
        feed = json.loads(body)
        assert feed["events"], "feed has no events"
        _, body = get("/data/archive/index.json")
        index = json.loads(body)
        assert index, "archive index empty"
        _, body = get("/" + index[0]["file"])
        day = json.loads(body)
        assert day["date"] == index[0]["date"]
        print(f"ok   /data/feed.json + archive ({len(index)} days)")
    except Exception as e:  # noqa: BLE001
        failures.append(f"data: {e}")
        print(f"FAIL data files: {e}")

    server.shutdown()
    if failures:
        print(f"\n{len(failures)} check(s) failed")
        raise SystemExit(1)
    print("\nAll smoke checks passed.")


if __name__ == "__main__":
    main()
