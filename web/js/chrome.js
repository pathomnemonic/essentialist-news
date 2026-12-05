// Shared page chrome for every view: product name from the single config
// constant, light/dark theme (dark by default since iteration 13; a
// stored choice wins), the reader's color scheme (Pro personalization;
// the stored choice applies on every page, the picking itself is gated
// in Settings), the hamburger menu as a side drawer carrying
// the navigation and the theme control (iteration 12: navigation
// leaves the top row; iteration 13: the drawer and the theme move),
// the reader's bar layout (iteration 23; default corrected Dec 1:
// bottom bar only for every reader, the owner's standing order;
// top bar only and top and bottom remain free choices in
// Settings), the fullscreen button, the shared information
// sheet, the brand splash, and service worker registration.
// Loaded on all pages.
(function () {
  "use strict";

  var cfg = window.AppConfig;

  function applyBrand() {
    document.querySelectorAll("[data-product-name]").forEach(function (n) {
      n.textContent = cfg.PRODUCT_NAME;
    });
    var suffix = document.body.getAttribute("data-title-suffix");
    document.title = suffix
      ? cfg.PRODUCT_NAME + " — " + suffix
      : cfg.PRODUCT_NAME;
  }

  // --- Bar layout (iteration 23; default corrected Dec 1) --------------
  // A free choice in Settings, stored on device like the theme.
  // The standard view is bottom bar only for every reader, Free
  // and Pro alike: the owner ordered everything at the bottom,
  // so the default is "bottom" and the choice is not gated. The
  // stored value becomes a data-layout attribute on <html> (the
  // first paint script in each page's head sets it before the
  // stylesheet, so the bars never flash in the wrong shape), and
  // styles.css keys the shell's shape on it: the wordmark shows
  // only in top-bottom, the header is gone in bottom, and the
  // body's bottom padding reserves exactly the fixed bar that
  // exists. chrome.js owns moving the controls between the bars;
  // the elements keep their IDs and listeners wherever they land.
  var LAYOUT_KEY = "essentialist_layout";
  var DEFAULT_LAYOUT = "bottom";
  var LAYOUTS = ["top", "top-bottom", "bottom"];

  function normalizeLayout(value) {
    return LAYOUTS.indexOf(value) !== -1 ? value : DEFAULT_LAYOUT;
  }

  function currentLayout() {
    return normalizeLayout(
      document.documentElement.getAttribute("data-layout"));
  }

  function applyLayout(value) {
    var layout = normalizeLayout(value);
    document.documentElement.setAttribute("data-layout", layout);
    return layout;
  }

  function storedLayout() {
    try {
      return localStorage.getItem(LAYOUT_KEY);
    } catch (e) {
      return null;
    }
  }

  function initLayout() {
    return applyLayout(storedLayout());
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    document.querySelectorAll("[data-theme-toggle]").forEach(function (b) {
      // The toggle carries the sun and moon marks; the stylesheet
      // shows the mark for the theme a tap brings. The accessible
      // label keeps the words, and the visible label beside the
      // marks (the toggle lives in the menu now) names the same
      // mode a tap brings.
      b.setAttribute(
        "aria-label",
        theme === "dark" ? "Light mode" : "Dark mode"
      );
      b.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
    });
    document.querySelectorAll("[data-theme-label]").forEach(function (n) {
      n.textContent = theme === "dark" ? "Light mode" : "Dark mode";
    });
  }

  // The look: html[data-ui="classic"] switches css/refresh.css off.
  function applyUi(ui) {
    var v = ui === "classic" ? "classic" : "refreshed";
    document.documentElement.setAttribute("data-ui", v);
    return v;
  }

  function initUi() {
    var saved = null;
    try {
      saved = localStorage.getItem((cfg && cfg.UI_KEY) || "ui_style");
    } catch (e) { /* storage unavailable */ }
    applyUi(saved || (cfg && cfg.DEFAULT_UI) || "refreshed");
  }

  function initTheme() {
    var saved = null;
    try {
      saved = localStorage.getItem("theme");
    } catch (e) {
      /* storage unavailable */
    }
    // Dark is the default (iteration 13, owner ruling): a new
    // visitor who has never chosen meets the dark room. A stored
    // choice still wins, either way it was made.
    // "system" (added 2026-12-04, Settings, Mode) follows the device's
    // light or dark setting and keeps following it while the page is open.
    // The menu's toggle still flips to an explicit light or dark.
    var media = window.matchMedia
      ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    if (saved === "system" && media) {
      applyTheme(media.matches ? "dark" : "light");
      var follow = function (e) {
        var now = null;
        try { now = localStorage.getItem("theme"); } catch (err) { /* ignore */ }
        if (now === "system") applyTheme(e.matches ? "dark" : "light");
      };
      if (media.addEventListener) media.addEventListener("change", follow);
      else if (media.addListener) media.addListener(follow);
    } else {
      applyTheme(saved && saved !== "system" ? saved : "dark");
    }
    document.querySelectorAll("[data-theme-toggle]").forEach(function (b) {
      b.addEventListener("click", function () {
        var next =
          document.documentElement.getAttribute("data-theme") === "dark"
            ? "light"
            : "dark";
        try {
          localStorage.setItem("theme", next);
        } catch (e) {
          /* ignore */
        }
        applyTheme(next);
      });
    });
  }

  // --- Color scheme -----------------------------------------------------
  // The scheme rides beside the theme: a data-scheme attribute the
  // stylesheet's override blocks key on, stored under its own key.
  // chrome.js owns applying it because it loads on every page,
  // including the ones with no account wiring; the Settings picker
  // owns choosing it (Pro), and account.js syncs the stored value
  // to the reader's account like the theme.
  function schemeIds() {
    var list = (cfg && cfg.COLOR_SCHEMES) || [];
    var ids = list.map(function (s) { return s.id; });
    return ids.length ? ids : ["dusk"];
  }

  function normalizeScheme(id) {
    return schemeIds().indexOf(id) !== -1
      ? id
      : (cfg && cfg.DEFAULT_SCHEME) || "dusk";
  }

  function currentScheme() {
    return normalizeScheme(
      document.documentElement.getAttribute("data-scheme")
    );
  }

  function applyScheme(id) {
    document.documentElement.setAttribute("data-scheme", normalizeScheme(id));
  }

  function initScheme() {
    var saved = null;
    try {
      saved = localStorage.getItem((cfg && cfg.SCHEME_KEY) || "color_scheme");
    } catch (e) {
      /* storage unavailable */
    }
    applyScheme(saved);
  }

  // Reader text size (iteration 15, gap G8): the reader's chosen
  // preset, applied as data-text-size on <html> on every page, so
  // the story text renders at the reader's size. styles.css maps
  // each id to the scale the story text sizes multiply by. The
  // default size sets no attribute, so a reader who never chooses
  // gets the app exactly as it always rendered. An unknown stored
  // value falls back to the default, the way an unknown scheme
  // does.
  function normalizeTextSize(id) {
    var known = ((cfg && cfg.TEXT_SIZES) || []).some(function (s) {
      return s.id === id;
    });
    return known ? id : (cfg && cfg.DEFAULT_TEXT_SIZE) || "standard";
  }

  function currentTextSize() {
    return normalizeTextSize(
      document.documentElement.getAttribute("data-text-size")
    );
  }

  function applyTextSize(id) {
    var size = normalizeTextSize(id);
    if (size === ((cfg && cfg.DEFAULT_TEXT_SIZE) || "standard")) {
      document.documentElement.removeAttribute("data-text-size");
    } else {
      document.documentElement.setAttribute("data-text-size", size);
    }
    return size;
  }

  function initTextSize() {
    var saved = null;
    try {
      saved = localStorage.getItem((cfg && cfg.TEXT_SIZE_KEY) || "text_size");
    } catch (e) {
      /* storage unavailable */
    }
    applyTextSize(saved);
  }

  // Density and reading font (iteration 21, gap G9): two more
  // appearance choices in the text size's shape, applied as
  // attributes on <html> that styles.css reads. They live inside
  // the reader's personalization object (personalize.js owns its
  // shape; config.js names the storage key), so chrome reads the
  // two fields plainly and validates them against the config's
  // lists, the way an unknown scheme or size falls back.
  function storedPersonalization() {
    try {
      var raw = localStorage.getItem(
        (cfg && cfg.PERSONAL_KEY) || "personalization");
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function normalizeDensity(id) {
    var known = ((cfg && cfg.DENSITIES) || []).some(function (s) {
      return s.id === id;
    });
    return known ? id : "standard";
  }

  function normalizeReadingFont(id) {
    var known = ((cfg && cfg.READING_FONTS) || []).some(function (s) {
      return s.id === id;
    });
    return known ? id : "sans";
  }

  function applyDensity(id) {
    var density = normalizeDensity(id);
    if (density === "standard") {
      document.documentElement.removeAttribute("data-density");
    } else {
      document.documentElement.setAttribute("data-density", density);
    }
    return density;
  }

  function applyReadingFont(id) {
    var font = normalizeReadingFont(id);
    if (font === "sans") {
      document.documentElement.removeAttribute("data-font");
    } else {
      document.documentElement.setAttribute("data-font", font);
    }
    return font;
  }

  function currentDensity() {
    return normalizeDensity(
      document.documentElement.getAttribute("data-density"));
  }

  function currentReadingFont() {
    return normalizeReadingFont(
      document.documentElement.getAttribute("data-font"));
  }

  function initPersonalAppearance() {
    var pers = storedPersonalization();
    applyDensity(pers ? pers.density : null);
    applyReadingFont(pers ? pers.readingFont : null);
  }

  // --- The bars (iteration 23) -------------------------------------------
  // The shell moves the page's own controls into the bars the
  // layout calls for. Nothing is cloned: an element lives in
  // exactly one bar, with its listeners intact. The fullscreen
  // button is the shell's own, created here; the information
  // button rides the reading pages (the feed and both side
  // lanes), each of which fills the sheet with its own lines.
  function makeIconButton(label, attribute, markup) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "view-icon-button";
    button.setAttribute(attribute, "");
    button.setAttribute("aria-label", label);
    button.title = label;
    button.innerHTML = markup;
    return button;
  }

  function initBars() {
    var header = document.querySelector(".site-header");
    var topbar = document.querySelector(".topbar");
    if (!header || !topbar) return;
    var layout = currentLayout();

    var topControls = topbar.querySelector(".topbar-controls");
    if (!topControls) {
      topControls = document.createElement("div");
      topControls.className = "topbar-controls";
      topbar.appendChild(topControls);
    }
    var menuToggle = topbar.querySelector("[data-menu-toggle]") ||
      document.querySelector("[data-menu-toggle]");
    var menu = document.getElementById("site-menu");
    var filter = document.getElementById("filter-toggle");
    var themeToggle = menu ? menu.querySelector("[data-theme-toggle]") : null;

    var bottom = document.getElementById("bottom-bar");
    if (!bottom) {
      bottom = document.createElement("div");
      bottom.id = "bottom-bar";
      bottom.className = "bottom-bar";
      document.body.appendChild(bottom);
    }

    // The feed's own controls, in their standing order. The
    // update times and the Simple toggle (Dec 2, 2026) ride
    // with them, so they land in whichever bar the layout
    // gives the feed's controls, beside the view toggle.
    var feedControls = [];
    ["view-reset", "deck-counter", "view-toggle-btn", "feed-times",
     "simple-toggle"].forEach(function (id) {
      var node = document.getElementById(id);
      if (node) feedControls.push(node);
    });

    var fullscreen = makeIconButton(
      "Fullscreen", "data-fullscreen",
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ' +
      'aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5"/>' +
      "</svg>");
    // The information button rides every reading page (Dec 1,
    // owner ruling): the feed and both side lanes share the
    // shell, so the button and its sheet exist wherever the
    // deck does; each page fills the sheet with its own lines
    // through setInfo.
    var info = null;
    if (document.getElementById("feed-list") ||
        document.getElementById("side-list")) {
      info = makeIconButton(
        "About this page", "data-info-open",
        '<span aria-hidden="true" class="info-glyph">i</span>');
    }

    if (layout === "top") {
      // The full set in the top bar, no wordmark (the stylesheet
      // hides the brand outside top-bottom), no bottom bar. The
      // theme toggle leaves the menu for the bar here; it is the
      // same element, so its binding from initTheme still holds.
      if (menuToggle) topbar.insertBefore(menuToggle, topbar.firstChild);
      if (filter) topControls.appendChild(filter);
      if (themeToggle) topControls.appendChild(themeToggle);
      feedControls.forEach(function (node) {
        topControls.appendChild(node);
      });
      topControls.appendChild(fullscreen);
      if (info) topControls.appendChild(info);
      bottom.hidden = true;
    } else if (layout === "bottom") {
      // The full set in the bottom bar, no top bar at all. The
      // drawer leaves the header before the stylesheet hides the
      // header, or it would be hidden with it; the theme toggle
      // stays inside it, as the ruling puts it.
      if (menu && menu.parentNode !== document.body) {
        document.body.appendChild(menu);
      }
      if (menuToggle) bottom.appendChild(menuToggle);
      feedControls.forEach(function (node) {
        bottom.appendChild(node);
      });
      bottom.appendChild(fullscreen);
      if (info) bottom.appendChild(info);
      // The filter stands at the far end of the bar (Dec 2,
      // owner ruling): the last control in the row, after the
      // information button. The other controls keep the order
      // they have always had among themselves.
      if (filter) bottom.appendChild(filter);
      bottom.hidden = false;
    } else {
      // Top and bottom: the iteration 22 split, plus fullscreen
      // and the information button in the bottom bar.
      if (menuToggle && menuToggle.parentNode !== topbar) {
        topbar.insertBefore(menuToggle, topbar.firstChild);
      }
      if (filter && filter.parentNode !== topControls) {
        topControls.appendChild(filter);
      }
      feedControls.forEach(function (node) {
        bottom.appendChild(node);
      });
      bottom.appendChild(fullscreen);
      if (info) bottom.appendChild(info);
      bottom.hidden = false;
    }
    initFullscreen();
  }

  // Fullscreen is always the reader's explicit tap, never
  // automatic; the button's state follows the document's.
  function initFullscreen() {
    var buttons = document.querySelectorAll("[data-fullscreen]");
    if (!buttons.length) return;
    function sync() {
      var active = !!document.fullscreenElement;
      // Fullscreen reached by any route retires the invitation.
      if (active) markFsDropDone();
      buttons.forEach(function (button) {
        button.setAttribute("aria-pressed", active ? "true" : "false");
        button.setAttribute(
          "aria-label", active ? "Exit fullscreen" : "Fullscreen");
        button.title = active ? "Exit fullscreen" : "Fullscreen";
      });
    }
    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        if (document.fullscreenElement) {
          if (document.exitFullscreen) document.exitFullscreen();
        } else if (document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen();
        }
      });
    });
    document.addEventListener("fullscreenchange", sync);
    sync();
    startFsNudge(buttons);
  }

  // A soft, recurring pulse on the fullscreen button (Dec 5, owner ask):
  // the one-time raindrop is easy to miss, so while a reader has never
  // gone fullscreen the button breathes twice, about every 75 seconds,
  // at most four times a visit. It stops for good once the reader taps
  // the button or reaches fullscreen by any route; it never runs under
  // reduced motion, in a hidden tab, or where the browser has no
  // fullscreen to offer (so no pointing at a button that cannot work).
  var FS_ENTERED_KEY = "fs_entered";
  var FS_NUDGE_FIRST_MS = 15000;
  var FS_NUDGE_EVERY_MS = 75000;
  var FS_NUDGE_MAX = 4;

  function startFsNudge(buttons) {
    if (!document.documentElement.requestFullscreen) return;
    if (fsStore(FS_ENTERED_KEY) === "1" || fsReducedMotion()) return;
    var shown = 0;
    var timer = null;
    function retire() {
      fsStoreSet(FS_ENTERED_KEY, "1");
      if (timer) window.clearTimeout(timer);
      timer = null;
    }
    buttons.forEach(function (b) { b.addEventListener("click", retire); });
    document.addEventListener("fullscreenchange", function () {
      if (document.fullscreenElement) retire();
    });
    function tick() {
      if (fsStore(FS_ENTERED_KEY) === "1" || document.fullscreenElement) return;
      if (!document.hidden) {
        buttons.forEach(function (b) {
          if (!b.offsetParent) return;
          b.classList.add("fs-pulse");
          window.setTimeout(function () { b.classList.remove("fs-pulse"); }, 3400);
        });
        shown += 1;
      }
      if (shown < FS_NUDGE_MAX) timer = window.setTimeout(tick, FS_NUDGE_EVERY_MS);
    }
    timer = window.setTimeout(tick, FS_NUDGE_FIRST_MS);
  }

  // --- The information sheet (iteration 23) ------------------------------
  // A half screen sheet that rises from the bottom, shell owned.
  // The feed fills it through EssentialistChrome.setInfo with the
  // status, funnel, and Updated lines and the scoring link that
  // used to sit under the deck; the shell invents none of it.
  var infoApi = null;

  function initInfoSheet() {
    var sheet = document.createElement("section");
    sheet.id = "info-sheet";
    sheet.className = "info-sheet";
    sheet.hidden = true;
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-labelledby", "info-sheet-title");
    sheet.innerHTML =
      '<div class="info-sheet-head">' +
      '<h2 id="info-sheet-title">About your feed</h2>' +
      '<button type="button" class="info-sheet-close" data-info-close ' +
      'aria-label="Close">Close</button></div>' +
      '<p id="info-status" hidden></p>' +
      '<p id="info-funnel" hidden></p>' +
      '<p id="info-updated" hidden></p>' +
      '<p id="info-scoring" hidden></p>' +
      '<p id="info-share" hidden>' +
      '<button type="button" class="info-share-btn"></button></p>';
    var backdrop = document.createElement("div");
    backdrop.className = "info-backdrop";
    backdrop.hidden = true;
    document.body.appendChild(backdrop);
    document.body.appendChild(sheet);

    function close() {
      sheet.hidden = true;
      backdrop.hidden = true;
    }
    function open() {
      sheet.hidden = false;
      backdrop.hidden = false;
      var closer = sheet.querySelector("[data-info-close]");
      if (closer) closer.focus();
    }
    document.querySelectorAll("[data-info-open]").forEach(function (b) {
      b.addEventListener("click", open);
    });
    sheet.querySelector("[data-info-close]")
      .addEventListener("click", close);
    backdrop.addEventListener("click", close);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !sheet.hidden) close();
    });

    function setText(id, value) {
      var node = document.getElementById(id);
      if (!node) return;
      node.textContent = value || "";
      node.hidden = !value;
    }
    function setInfo(data) {
      data = data || {};
      var title = document.getElementById("info-sheet-title");
      if (title && data.title) title.textContent = data.title;
      setText("info-status", data.status);
      setText("info-funnel", data.funnel);
      setText("info-updated", data.updated);
      var scoring = document.getElementById("info-scoring");
      if (!scoring) return;
      scoring.textContent = "";
      if (data.scoringUrl) {
        var link = document.createElement("a");
        link.href = data.scoringUrl;
        link.textContent = data.scoringLabel || "How scoring works";
        scoring.appendChild(link);
        scoring.hidden = false;
      } else {
        scoring.hidden = !data.scoringText;
        scoring.textContent = data.scoringText || "";
      }
      // Edition share (Dec 2, 2026): when the page hands the
      // sheet a share action, one quiet button carries it; the
      // sheet owns no share logic of its own. The handler rides
      // the button's onclick, so a later setInfo replaces it
      // rather than stacking handlers.
      var shareRow = document.getElementById("info-share");
      if (shareRow) {
        var shareBtn = shareRow.querySelector(".info-share-btn");
        if (data.onShare && shareBtn) {
          shareBtn.textContent = data.shareLabel || "Share this view";
          shareBtn.onclick = function () {
            close();
            data.onShare();
          };
          shareRow.hidden = false;
        } else {
          if (shareBtn) shareBtn.onclick = null;
          shareRow.hidden = true;
        }
      }
    }
    infoApi = { open: open, close: close, setInfo: setInfo };
    return infoApi;
  }

  // --- The splash (iteration 23) ------------------------------------------
  // The brand mark, briefly, as a page loads: a calm fade over
  // the room, never blocking a tap (pointer events pass through),
  // gone on its own, and skipped whole under reduced motion.
  function initSplash() {
    if (window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    var splash = document.createElement("div");
    splash.className = "brand-splash";
    splash.setAttribute("aria-hidden", "true");
    var image = document.createElement("img");
    image.src =
      document.documentElement.getAttribute("data-theme") === "dark"
        ? "assets/logo-light.svg"
        : "assets/logo.svg";
    image.alt = "";
    splash.appendChild(image);
    document.body.appendChild(splash);
    window.setTimeout(function () {
      splash.classList.add("is-gone");
      window.setTimeout(function () {
        if (splash.parentNode) splash.parentNode.removeChild(splash);
      }, 550);
    }, 650);
  }

  // --- The fullscreen invitation (Dec 2, owner ruling) -------------------
  // Entering fullscreen takes a reader's own tap: the browser
  // only allows it inside a user gesture, so no page can put a
  // reader there on load or on a timer. What the app can do is
  // point, once, quietly. While the reader swipes the deck, at
  // one card early in the deck (a whole index in the 2 to 4
  // range, chosen at random once per device and stored), the
  // fullscreen button gets the raindrop treatment: a gentle
  // series of drops, the animation Cathology makes when a drop
  // falls into still water (three concentric rings expanding
  // and fading; the stylesheet carries it as .fs-drop). The
  // series runs a few seconds and stops on its own; it never
  // blocks, delays, or alters a swipe, and the button works
  // normally throughout. It fires once per device. A reader
  // who has entered fullscreen by any route never sees it
  // again, and a reader who prefers reduced motion never sees
  // it at all, exactly as in Cathology.
  var FS_DROP_INDEX_KEY = "fs_drop_index";
  var FS_DROP_DONE_KEY = "fs_drop_done";
  var FS_DROP_COUNT = 4;
  var FS_DROP_GAP_MS = 1500;

  function fsStore(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function fsStoreSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      /* storage unavailable: the hint simply stays unfired */
    }
  }

  // The stored card index, chosen on first need: a whole
  // number in the 2 to 4 range, picked once and kept, so the
  // invitation's place in the deck never re rolls between
  // sessions.
  function fsDropIndex() {
    var stored = parseInt(fsStore(FS_DROP_INDEX_KEY), 10);
    if (stored >= 2 && stored <= 4) return stored;
    var picked = 2 + Math.floor(Math.random() * 3);
    fsStoreSet(FS_DROP_INDEX_KEY, String(picked));
    return picked;
  }

  function fsDropDone() {
    return fsStore(FS_DROP_DONE_KEY) === "1";
  }

  function markFsDropDone() {
    fsStoreSet(FS_DROP_DONE_KEY, "1");
  }

  function fsReducedMotion() {
    return !!(
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  // One drop on the button: three rings from its center, the
  // Cathology shape, appended to the body at the point like
  // Cathology's own dropAt. The stylesheet animates it; the
  // element removes itself when the rings are done.
  function fsDropOnce(button) {
    if (!button || document.fullscreenElement) return;
    var rect = button.getBoundingClientRect();
    var wrap = document.createElement("span");
    wrap.className = "fs-drop";
    wrap.setAttribute("aria-hidden", "true");
    wrap.style.left = rect.left + rect.width / 2 + "px";
    wrap.style.top = rect.top + rect.height / 2 + "px";
    for (var i = 0; i < 3; i++) {
      wrap.appendChild(document.createElement("i"));
    }
    document.body.appendChild(wrap);
    window.setTimeout(function () {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    }, 1400);
  }

  // Called by the decks as each card is shown, with the card's
  // index. Fires the series when the card is the stored one;
  // returns how many drops the series holds, or 0 when it does
  // not fire.
  function fsDropHint(cardIndex) {
    if (fsDropDone()) return 0;
    if (document.fullscreenElement) {
      // Fullscreen reached by any route retires the hint.
      markFsDropDone();
      return 0;
    }
    if (cardIndex !== fsDropIndex()) return 0;
    if (fsReducedMotion()) return 0;
    if (!document.querySelector("[data-fullscreen]")) return 0;
    markFsDropDone();
    var fired = 0;
    var tick = function () {
      if (document.fullscreenElement) return;
      fsDropOnce(document.querySelector("[data-fullscreen]"));
      fired += 1;
      if (fired < FS_DROP_COUNT) window.setTimeout(tick, FS_DROP_GAP_MS);
    };
    tick();
    return FS_DROP_COUNT;
  }

  window.EssentialistChrome = {
    fsDropHint: fsDropHint,
    fsDropIndex: fsDropIndex,
    applyScheme: applyScheme,
    applyTheme: applyTheme,
    applyUi: applyUi,
    currentScheme: currentScheme,
    normalizeScheme: normalizeScheme,
    applyTextSize: applyTextSize,
    currentTextSize: currentTextSize,
    normalizeTextSize: normalizeTextSize,
    applyDensity: applyDensity,
    currentDensity: currentDensity,
    normalizeDensity: normalizeDensity,
    applyReadingFont: applyReadingFont,
    currentReadingFont: currentReadingFont,
    normalizeReadingFont: normalizeReadingFont,
    applyLayout: applyLayout,
    currentLayout: currentLayout,
    normalizeLayout: normalizeLayout,
    setInfo: function (data) {
      if (infoApi) infoApi.setInfo(data);
    },
    openInfo: function () {
      if (infoApi) infoApi.open();
    },
    closeInfo: function () {
      if (infoApi) infoApi.close();
    },
  };

  function initMenu() {
    var toggle = document.querySelector("[data-menu-toggle]");
    var menu = document.getElementById("site-menu");
    if (!toggle || !menu) return;

    // The drawer (iteration 13, owner ruling): the menu pulls
    // out from the left over a dimmed backdrop, on every page.
    var backdrop = document.createElement("div");
    backdrop.className = "menu-backdrop";
    backdrop.hidden = true;
    document.body.appendChild(backdrop);

    function setOpen(open) {
      menu.hidden = !open;
      backdrop.hidden = !open;
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    }
    function isOpen() {
      return !menu.hidden;
    }

    toggle.addEventListener("click", function () {
      setOpen(!isOpen());
    });
    backdrop.addEventListener("click", function () {
      setOpen(false);
    });
    // A choice inside the menu ends the menu: links navigate away,
    // and the Introduction button hands over to the introduction,
    // which closes the menu behind it here. The theme control is
    // the one button that does not close it: the reader stays to
    // see the room change.
    menu.addEventListener("click", function (e) {
      var n = e.target;
      while (n && n !== menu) {
        if (n.hasAttribute && n.hasAttribute("data-theme-toggle")) return;
        if (n.tagName === "A" || n.tagName === "BUTTON") {
          setOpen(false);
          return;
        }
        n = n.parentNode;
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && isOpen()) {
        setOpen(false);
        toggle.focus();
      }
    });
    document.addEventListener("pointerdown", function (e) {
      if (!isOpen()) return;
      if (menu.contains(e.target) || toggle.contains(e.target)) return;
      setOpen(false);
    });
  }

  // --- Discovery dots (Dec 1, owner ruling) ------------------------------
  // The tutorial no longer explains Local and Ideas in text; it
  // ends by pointing at the menu, and the menu marks the two
  // lanes with a red dot until the reader has visited each.
  // The visited state lives on device, one key per lane. Being
  // on a lane's page is the visit: the shell records it here,
  // so the dot clears even before the page's own script runs.
  var SIDE_VISITED_KEYS = {
    local: "side_visited_local",
    ideas: "side_visited_ideas",
  };

  function sideVisited(lane) {
    try {
      return localStorage.getItem(SIDE_VISITED_KEYS[lane]) === "1";
    } catch (e) {
      return true; // storage unavailable: never nag
    }
  }

  function initDiscoverDots() {
    var here = document.body.getAttribute("data-side-lane");
    if (here && SIDE_VISITED_KEYS[here]) {
      try {
        localStorage.setItem(SIDE_VISITED_KEYS[here], "1");
      } catch (e) { /* ignore */ }
    }
    var menu = document.getElementById("site-menu");
    if (!menu) return;
    Object.keys(SIDE_VISITED_KEYS).forEach(function (lane) {
      if (sideVisited(lane)) return;
      var link = menu.querySelector('a[href="' + lane + '.html"]');
      if (!link) return;
      var dot = document.createElement("span");
      dot.className = "menu-dot";
      dot.setAttribute("aria-hidden", "true");
      link.appendChild(dot);
    });
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    // When a new shell takes over (iteration 13): if this page
    // was already under a worker's control, reload once, so what
    // the reader is looking at is the new build, not the old
    // shell quietly holding its cached pages. A first install
    // has no previous controller and never reloads; the guard
    // keeps the reload to one.
    var hadController = !!navigator.serviceWorker.controller;
    var reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!hadController || reloaded) return;
      reloaded = true;
      window.location.reload();
    });
    navigator.serviceWorker.register("sw.js").catch(function () {
      /* offline support is progressive enhancement */
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initLayout();
    applyBrand();
    initUi();
    initTheme();
    initScheme();
    initTextSize();
    initPersonalAppearance();
    initBars();
    initInfoSheet();
    initMenu();
    initDiscoverDots();
    initSplash();
    registerServiceWorker();
  });

  // The Zen ripple reaches the bars and sheets (iteration 23):
  // one soft ripple from the tap point on a bar or sheet
  // control, felt rather than watched. It never delays the
  // control, never stacks, and reduced motion removes it.
  document.addEventListener("pointerup", function (e) {
    if (
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    var host = e.target && e.target.closest
      ? e.target.closest(
          ".topbar-controls button, .bottom-bar button, " +
          ".site-menu button, .site-menu a, .sheet button, " +
          ".info-sheet button, .bias-pop button"
        )
      : null;
    if (!host) return;
    host.classList.add("ripple-host");
    var old = host.querySelector(".control-ripple");
    if (old) old.remove();
    var rect = host.getBoundingClientRect();
    var ripple = document.createElement("span");
    ripple.className = "control-ripple";
    ripple.setAttribute("aria-hidden", "true");
    ripple.style.left = e.clientX - rect.left + "px";
    ripple.style.top = e.clientY - rect.top + "px";
    host.appendChild(ripple);
    window.setTimeout(function () {
      ripple.remove();
    }, 700);
  });
})();
