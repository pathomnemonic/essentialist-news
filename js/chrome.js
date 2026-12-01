// Shared page chrome for every view: product name from the single config
// constant, light/dark theme (system by default, manual toggle), the
// hamburger menu that carries the navigation (iteration 12: navigation
// leaves the top row; the top bar is the menu button, the wordmark,
// and the page's own quiet controls), and service worker registration.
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

  function systemTheme() {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    document.querySelectorAll("[data-theme-toggle]").forEach(function (b) {
      // The toggle is an icon now (sun and moon marks in the page);
      // the stylesheet shows the mark for the theme a tap brings.
      // The accessible label keeps the words.
      b.setAttribute(
        "aria-label",
        theme === "dark" ? "Light mode" : "Dark mode"
      );
      b.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
    });
  }

  function initTheme() {
    var saved = null;
    try {
      saved = localStorage.getItem("theme");
    } catch (e) {
      /* storage unavailable */
    }
    applyTheme(saved || systemTheme());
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

  function initMenu() {
    var toggle = document.querySelector("[data-menu-toggle]");
    var menu = document.getElementById("site-menu");
    if (!toggle || !menu) return;

    function setOpen(open) {
      menu.hidden = !open;
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    }
    function isOpen() {
      return !menu.hidden;
    }

    toggle.addEventListener("click", function () {
      setOpen(!isOpen());
    });
    // A choice inside the menu ends the menu: links navigate away,
    // and the Introduction button hands over to the introduction,
    // which closes the menu behind it here.
    menu.addEventListener("click", function (e) {
      var n = e.target;
      while (n && n !== menu) {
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
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(function () {
        /* offline support is progressive enhancement */
      });
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    applyBrand();
    initTheme();
    initMenu();
    registerServiceWorker();
  });
})();
