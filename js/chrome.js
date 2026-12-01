// Shared page chrome for every view: product name from the single config
// constant, light/dark theme (dark by default since iteration 13; a
// stored choice wins), the reader's color scheme (Pro personalization;
// the stored choice applies on every page, the picking itself is gated
// in Settings), the hamburger menu as a side drawer carrying
// the navigation and the theme control (iteration 12: navigation
// leaves the top row; iteration 13: the drawer and the theme move),
// and service worker registration. Loaded on all pages.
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
    applyTheme(saved || "dark");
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

  window.EssentialistChrome = {
    applyScheme: applyScheme,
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
    applyBrand();
    initTheme();
    initScheme();
    initTextSize();
    initPersonalAppearance();
    initMenu();
    registerServiceWorker();
  });
})();
