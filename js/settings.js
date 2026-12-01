// The Settings page: account status, multiple bars, the week
// export, the color scheme picker, and the saved stories line. The
// Digest has its own page and its own script (digest.js); nothing
// here is labeled digest settings, by the owner's structure ruling.
//
// Bars and export are Pro (the Pro feature list, 2026-11-30): the
// sections carry the small lock while the reader is not Pro, and
// their controls stay disabled. Signed out, bars have nowhere to
// live yet, and the section says so in one plain line.
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var A = window.EssentialistAccount;
  var P = window.ProLogic;

  function el(id) { return document.getElementById(id); }

  function download(filename, text) {
    var blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  function renderAccountLine() {
    var line = el("settings-account-line");
    if (!line) return;
    if (A && A.state.user) {
      var planName = P.accountPlan(A.state.pro, A.state.supporter);
      line.textContent =
        "Signed in as " + (A.state.email || "your account") +
        (planName === "supporter" ? ". Plan: Supporter (Pro included)." :
          planName === "pro" ? ". Plan: Pro." : ". Plan: Free.") +
        " Your bar, filters, and digest settings follow your account.";
    } else {
      line.textContent =
        "Not signed in. Everything is saved in this browser only.";
    }
  }

  function renderSavedLine() {
    var line = el("settings-saved-line");
    if (!line) return;
    var stories = [];
    try {
      stories = JSON.parse(localStorage.getItem(cfg.SAVED_KEY) || "[]");
    } catch (e) { stories = []; }
    if (!stories.length) {
      line.textContent = "No saved stories on this device.";
      return;
    }
    var sync = A && A.state.user && A.state.pro.active
      ? " They sync across your devices through your account."
      : A && A.state.user
        ? " Saved story sync is part of Pro; on this device they are all here."
        : "";
    line.textContent =
      stories.length + (stories.length === 1 ? " story" : " stories") +
      " saved on this device." + sync;
  }

  // --- Bars ------------------------------------------------------------------

  var barDomains = cfg.DOMAINS.slice();

  function renderBarDomainChips(locked) {
    var host = el("bar-domains");
    if (!host) return;
    host.textContent = "";
    cfg.DOMAINS.forEach(function (domain) {
      var label = document.createElement("label");
      label.className = "check-row";
      var box = document.createElement("input");
      box.type = "checkbox";
      box.value = domain;
      box.checked = barDomains.indexOf(domain) !== -1;
      box.disabled = locked;
      box.addEventListener("change", function () {
        barDomains = Array.prototype.slice
          .call(host.querySelectorAll("input:checked"))
          .map(function (b) { return b.value; });
      });
      label.appendChild(box);
      label.appendChild(document.createTextNode(" " + domain));
      host.appendChild(label);
    });
  }

  function renderBars() {
    var list = el("bars-list");
    if (!list || !A) return;
    var locked = !A.canUse("bars");
    var form = el("bar-form");
    if (form) {
      form.querySelectorAll("input, button").forEach(function (node) {
        node.disabled = locked || !A.state.user;
      });
    }
    renderBarDomainChips(locked || !A.state.user);
    if (!A.state.user) {
      list.innerHTML = "";
      var p = document.createElement("p");
      p.className = "settings-note";
      p.textContent = "Sign in to keep more than one bar.";
      list.appendChild(p);
      return;
    }
    A.listBars().then(function (bars) {
      list.textContent = "";
      if (!bars.length) {
        var p = document.createElement("p");
        p.className = "settings-note";
        p.textContent = "No extra bars yet. Your feed's bar is the one in the Filters.";
        list.appendChild(p);
        return;
      }
      bars.forEach(function (bar) {
        var row = document.createElement("p");
        row.className = "settings-line";
        var text = document.createElement("span");
        text.textContent =
          bar.name + " — bar " + Number(bar.noise_floor).toFixed(1) +
          ((bar.domains || []).length
            ? ", " + bar.domains.join(", ")
            : ", all domains") + ". ";
        row.appendChild(text);
        var apply = document.createElement("button");
        apply.type = "button";
        apply.className = "filters-button";
        apply.textContent = "Use this bar";
        apply.addEventListener("click", function () { A.applyBar(bar); });
        row.appendChild(apply);
        var del = document.createElement("button");
        del.type = "button";
        del.className = "filters-button";
        del.textContent = "Remove";
        del.addEventListener("click", function () {
          A.deleteBar(bar.id).then(renderBars);
        });
        row.appendChild(del);
        list.appendChild(row);
      });
    });
  }

  function initBars() {
    var form = el("bar-form");
    if (!form) return;
    var floor = el("bar-floor");
    var out = el("bar-floor-value");
    floor.addEventListener("input", function () {
      out.textContent = Number(floor.value).toFixed(1);
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var name = el("bar-name").value.trim();
      var note = el("bar-note");
      if (!name) {
        if (note) note.textContent = "Give the bar a name first.";
        return;
      }
      A.addBar(name, parseFloat(floor.value), barDomains.slice()).then(function () {
        if (note) note.textContent = "Bar added.";
        el("bar-name").value = "";
        renderBars();
      });
    });
  }

  // --- Export ------------------------------------------------------------------

  function initExport() {
    var btn = el("export-week");
    if (!btn) return;
    function syncLock() {
      btn.disabled = A ? !A.canUse("export") : true;
    }
    syncLock();
    document.addEventListener("essentialist-state-changed", syncLock);
    btn.addEventListener("click", function () {
      var note = el("export-note");
      fetch(cfg.FEED_URL)
        .then(function (res) { return res.json(); })
        .then(function (feed) {
          var seen = {};
          try {
            seen = JSON.parse(localStorage.getItem("feed_seen_state") || "{}");
          } catch (e) { seen = {}; }
          var bar = (seen.view && seen.view.minScore) || cfg.DEFAULT_MIN_SCORE;
          var week = P.weekEvents(feed.events || [], Date.now()).filter(
            function (ev) { return ev.composite >= bar; }
          );
          if (!week.length) {
            if (note) note.textContent = "Nothing cleared your bar this week; there is nothing to export.";
            return;
          }
          download(
            "essentialist-week.txt",
            P.exportWeekText(week, "the last 7 days")
          );
          if (note) note.textContent = "Exported " + week.length + " stories.";
        })
        .catch(function () {
          if (note) note.textContent = "The export could not be built just now.";
        });
    });
  }

  // --- Color scheme ------------------------------------------------------
  // Picking a scheme is Pro (the gate list in pro.js); the small
  // lock rides the picker through account.js's gate decoration,
  // and the buttons stay disabled while it is locked. The choice
  // itself is plain device state beside the theme: chrome.js
  // applies it on every page, and account.js syncs it to the
  // account with the rest of the preferences.

  function storedScheme() {
    var saved = null;
    try {
      saved = localStorage.getItem(cfg.SCHEME_KEY);
    } catch (e) { /* storage unavailable */ }
    var ids = cfg.COLOR_SCHEMES.map(function (s) { return s.id; });
    return ids.indexOf(saved) !== -1 ? saved : cfg.DEFAULT_SCHEME;
  }

  function renderSchemes() {
    var host = el("scheme-list");
    if (!host) return;
    var locked = A ? !A.canUse("color-schemes") : true;
    var current = storedScheme();
    host.textContent = "";
    cfg.COLOR_SCHEMES.forEach(function (scheme) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "scheme-option" +
        (scheme.id === current ? " is-selected" : "");
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", scheme.id === current ? "true" : "false");
      btn.disabled = locked;
      var dot = document.createElement("span");
      dot.className = "scheme-swatch";
      dot.style.background =
        "linear-gradient(90deg, " + scheme.light + " 50%, " +
        scheme.dark + " 50%)";
      dot.setAttribute("aria-hidden", "true");
      btn.appendChild(dot);
      btn.appendChild(document.createTextNode(scheme.name));
      btn.addEventListener("click", function () {
        try {
          localStorage.setItem(cfg.SCHEME_KEY, scheme.id);
        } catch (e) { /* the attribute below still recolors this page */ }
        if (window.EssentialistChrome) {
          window.EssentialistChrome.applyScheme(scheme.id);
        } else {
          document.documentElement.setAttribute("data-scheme", scheme.id);
        }
        if (A) A.noteViewChanged();
        var note = el("scheme-note");
        if (note) note.textContent = "Color scheme: " + scheme.name + ".";
        renderSchemes();
      });
      host.appendChild(btn);
    });
  }

  // Reader text size (iteration 15, gap G8): the same picker
  // shape as the color schemes, but free for every reader:
  // reading comfort is not a paid extra, and the choice is a
  // plain local preference like the theme. Choosing applies at
  // once (chrome.js owns the attribute the stylesheet reads) and
  // persists under the config's key, so every page renders at
  // the reader's size from then on.
  function renderTextSizes() {
    var host = el("text-size-list");
    if (!host) return;
    var chrome = window.EssentialistChrome;
    var current = chrome
      ? chrome.currentTextSize()
      : cfg.DEFAULT_TEXT_SIZE;
    host.textContent = "";
    (cfg.TEXT_SIZES || []).forEach(function (size) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "scheme-option" +
        (size.id === current ? " is-selected" : "");
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", size.id === current ? "true" : "false");
      btn.appendChild(document.createTextNode(size.name));
      btn.addEventListener("click", function () {
        try {
          localStorage.setItem(cfg.TEXT_SIZE_KEY, size.id);
        } catch (e) { /* the attribute below still resizes this page */ }
        if (chrome) chrome.applyTextSize(size.id);
        var note = el("text-size-note");
        if (note) note.textContent = "Text size: " + size.name + ".";
        renderTextSizes();
      });
      host.appendChild(btn);
    });
  }

  function init() {
    renderAccountLine();
    renderSavedLine();
    renderBars();
    initBars();
    initExport();
    renderSchemes();
    renderTextSizes();
    document.addEventListener("essentialist-state-changed", function () {
      renderAccountLine();
      renderSavedLine();
      renderBars();
      renderSchemes();
      renderTextSizes();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
