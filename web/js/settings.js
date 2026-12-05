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

  function renderSchemesClassic() {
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

  // Scheme tiles (2026-12-04): each scheme shown as a small live preview of
  // a story card in that scheme's own colors. The tile carries data-scheme
  // and data-theme itself, so the stylesheet's own scheme blocks color it:
  // there is no second copy of the palettes to keep in step. The classic
  // dot picker above stays in this file; set <html data-ui="classic"> to
  // get it back.
  function currentMode() {
    var saved = null;
    try { saved = localStorage.getItem("theme"); } catch (e) { /* ignore */ }
    return saved === "light" || saved === "system" ? saved : (saved === "dark" ? "dark" : "dark");
  }

  function shownTheme() {
    return document.documentElement.getAttribute("data-theme") === "light"
      ? "light" : "dark";
  }

  var SCHEME_MOODS = {
    dusk: "The default. Deep blue, quiet.",
    mist: "Soft sage grey. Restful.",
    dawn: "Warm paper. Easy in daylight.",
    lagoon: "Clear teal. Fresh and calm.",
    slate: "Neutral graphite. Serious.",
    midnight: "Deep indigo. For late nights.",
    forest: "Muted green.",
    ember: "Warm terracotta.",
    plum: "Soft violet.",
    rose: "Dusty rose.",
    white: "Plain white.",
    black: "True black."
  };

  function renderSchemeTiles() {
    var host = el("scheme-list");
    if (!host) return;
    var locked = A ? !A.canUse("color-schemes") : true;
    var current = storedScheme();
    var theme = shownTheme();
    host.textContent = "";
    host.classList.add("scheme-tiles");
    cfg.COLOR_SCHEMES.forEach(function (scheme) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "scheme-tile" + (scheme.id === current ? " is-selected" : "");
      btn.setAttribute("data-scheme", scheme.id);
      btn.setAttribute("data-theme", theme);
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", scheme.id === current ? "true" : "false");
      btn.setAttribute("aria-label", scheme.name + ". " + (SCHEME_MOODS[scheme.id] || ""));
      btn.disabled = locked;
      var preview = document.createElement("span");
      preview.className = "scheme-preview";
      preview.setAttribute("aria-hidden", "true");
      preview.innerHTML =
        '<span class="sp-top"><i class="sp-tag"></i><i class="sp-score"></i></span>' +
        '<span class="sp-line sp-l1"></span><span class="sp-line sp-l2"></span>' +
        '<span class="sp-meter"><i></i></span>';
      var name = document.createElement("span");
      name.className = "scheme-name";
      name.textContent = scheme.name;
      var mood = document.createElement("span");
      mood.className = "scheme-mood";
      mood.textContent = SCHEME_MOODS[scheme.id] || "";
      btn.appendChild(preview);
      btn.appendChild(name);
      btn.appendChild(mood);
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

  var MODE_OPTIONS = [
    { id: "light", name: "Light" },
    { id: "dark", name: "Dark" },
    { id: "system", name: "Match my device" }
  ];

  function renderModes() {
    var host = el("mode-list");
    if (!host) return;
    var current = currentMode();
    host.textContent = "";
    MODE_OPTIONS.forEach(function (option) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "scheme-option" + (option.id === current ? " is-selected" : "");
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", option.id === current ? "true" : "false");
      button.appendChild(document.createTextNode(option.name));
      button.addEventListener("click", function () {
        try { localStorage.setItem("theme", option.id); } catch (e) { /* ignore */ }
        var chrome = window.EssentialistChrome;
        var resolved = option.id === "system"
          ? (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
          : option.id;
        if (chrome && chrome.applyTheme) chrome.applyTheme(resolved);
        else document.documentElement.setAttribute("data-theme", resolved);
        if (A) A.noteViewChanged();
        var note = el("mode-note");
        if (note) note.textContent = "Mode: " + option.name + ".";
        renderModes();
        renderSchemes();
      });
      host.appendChild(button);
    });
  }

  // Home view (2026-12-04): Cards (the deck, the default) or Field.
  var HOME_OPTIONS = [
    { id: "deck", name: "Cards" },
    { id: "field", name: "Field" }
  ];

  function renderHomeView() {
    var host = el("home-view-list");
    if (!host) return;
    var current = "deck";
    try {
      current = localStorage.getItem(cfg.HOME_VIEW_KEY || "home_view") === "field" ? "field" : "deck";
    } catch (e) { /* default */ }
    host.textContent = "";
    HOME_OPTIONS.forEach(function (option) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "scheme-option" + (option.id === current ? " is-selected" : "");
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", option.id === current ? "true" : "false");
      button.appendChild(document.createTextNode(option.name));
      button.addEventListener("click", function () {
        try { localStorage.setItem(cfg.HOME_VIEW_KEY || "home_view", option.id); } catch (e) { /* ignore */ }
        var note = el("home-view-note");
        if (note) note.textContent = "Home view: " + option.name + ".";
        renderHomeView();
      });
      host.appendChild(button);
    });
    var bars = el("field-bars");
    if (bars) bars.hidden = current !== "field";
    if (current !== "field") return;
    var saved = { scale: 5.5, permanence: 5.5 };
    try {
      var raw = JSON.parse(localStorage.getItem(cfg.FIELD_BARS_KEY || "field_bars") || "null");
      if (raw) { saved.scale = +raw.scale || 5.5; saved.permanence = +raw.permanence || 5.5; }
    } catch (e) { /* defaults */ }
    [["field-bar-scale", "scale"], ["field-bar-perm", "permanence"]].forEach(function (pair) {
      var input = el(pair[0]);
      var out = el(pair[0] + "-out");
      if (!input || input.getAttribute("data-wired")) return;
      input.setAttribute("data-wired", "1");
      input.value = String(saved[pair[1]]);
      if (out) out.textContent = Number(input.value).toFixed(1);
      input.addEventListener("input", function () {
        saved[pair[1]] = parseFloat(input.value);
        if (out) out.textContent = saved[pair[1]].toFixed(1);
        // One shared bar without Pro: the Scale slider moves both.
        if (!canSplitBars()) {
          saved.permanence = saved.scale = parseFloat(input.value);
        }
        try { localStorage.setItem(cfg.FIELD_BARS_KEY || "field_bars", JSON.stringify(saved)); } catch (e) { /* ignore */ }
      });
    });
    // Without Pro the field has one shared bar; the second slider belongs to
    // Pro, and says so in one line, never with a banner.
    var split = canSplitBars();
    var permLabel = document.querySelector('label[for="field-bar-perm"]');
    var permInput = el("field-bar-perm");
    var scaleLabel = document.querySelector('label[for="field-bar-scale"]');
    if (permLabel) permLabel.hidden = !split;
    if (permInput) permInput.hidden = !split;
    if (scaleLabel) scaleLabel.firstChild.textContent = split ? "Scale bar: " : "Your bar: ";
    var proNote = el("field-bars-pro-note");
    if (proNote) proNote.hidden = split;
    var replay = el("field-tour-replay");
    if (replay && !replay.getAttribute("data-wired")) {
      replay.setAttribute("data-wired", "1");
      replay.addEventListener("click", function () {
        try { localStorage.removeItem(cfg.FIELD_COACH_KEY || "field_coach_seen"); } catch (e) { /* ignore */ }
        var note = el("home-view-note");
        if (note) note.textContent = "The tour will play the next time you open the field.";
      });
    }
  }

  function canSplitBars() {
    return !!(window.EssentialistAccount && window.EssentialistAccount.canUse("split-bars"));
  }

  var UI_OPTIONS = [
    { id: "refreshed", name: "Refreshed" },
    { id: "classic", name: "Classic" }
  ];

  function renderUiLooks() {
    var host = el("ui-list");
    if (!host) return;
    var current = document.documentElement.getAttribute("data-ui") === "classic"
      ? "classic" : "refreshed";
    host.textContent = "";
    UI_OPTIONS.forEach(function (option) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "scheme-option" + (option.id === current ? " is-selected" : "");
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", option.id === current ? "true" : "false");
      button.appendChild(document.createTextNode(option.name));
      button.addEventListener("click", function () {
        try { localStorage.setItem(cfg.UI_KEY || "ui_style", option.id); } catch (e) { /* ignore */ }
        if (window.EssentialistChrome && window.EssentialistChrome.applyUi) {
          window.EssentialistChrome.applyUi(option.id);
        } else {
          document.documentElement.setAttribute("data-ui", option.id);
        }
        var note = el("ui-note");
        if (note) note.textContent = "Look: " + option.name + ".";
        renderUiLooks();
        renderSchemes();
      });
      host.appendChild(button);
    });
  }

  function renderSchemes() {
    if (document.documentElement.getAttribute("data-ui") === "classic") {
      renderSchemesClassic();
    } else {
      renderSchemeTiles();
    }
  }

  // Reader text size (iteration 15, gap G8): the same picker
  // shape as the color schemes, but free for every reader:
  // reading comfort is not a paid extra, and the choice is a
  // plain local preference like the theme. Choosing applies at
  // once (chrome.js owns the attribute the stylesheet reads) and
  // persists under the config's key, so every page renders at
  // the reader's size from then on.
  // --- Navigation layout (iteration 23; ungated Dec 1) -----------------
  // The bars' shape, a free choice for every reader stored on
  // device by chrome.js: the owner's order is that the standard
  // view has everything at the bottom, so bottom bar only is
  // where every reader starts and picking a shape is not a paid
  // extra. Choosing one saves the value and reloads, so the
  // shell rebuilds in the new shape rather than rearranging
  // itself live.
  var LAYOUT_OPTIONS = [
    { id: "bottom", name: "Bottom bar only" },
    { id: "top-bottom", name: "Top and bottom" },
    { id: "top", name: "Top bar only" }
  ];

  function storedLayout() {
    var chrome = window.EssentialistChrome;
    if (chrome && chrome.currentLayout) return chrome.currentLayout();
    var saved = null;
    try {
      saved = localStorage.getItem("essentialist_layout");
    } catch (e) { /* storage unavailable */ }
    return LAYOUT_OPTIONS.some(function (o) { return o.id === saved; })
      ? saved : "bottom";
  }

  function renderLayouts() {
    var host = el("layout-list");
    if (!host) return;
    var current = storedLayout();
    host.textContent = "";
    LAYOUT_OPTIONS.forEach(function (option) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "scheme-option" +
        (option.id === current ? " is-selected" : "");
      button.setAttribute("role", "radio");
      button.setAttribute(
        "aria-checked", option.id === current ? "true" : "false");
      button.appendChild(document.createTextNode(option.name));
      button.addEventListener("click", function () {
        try {
          localStorage.setItem("essentialist_layout", option.id);
        } catch (e) { /* the reload below still applies it if stored */ }
        var note = el("layout-note");
        if (note) note.textContent = "Layout: " + option.name + ".";
        window.location.reload();
      });
      host.appendChild(button);
    });
  }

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

  // --- Personalization (iteration 21, gap G9) -------------------
  // One stored object (personalize.js owns its shape and its
  // parsing) under the config's key. Every control writes the
  // whole object back. The section is Pro: while locked, its
  // controls stay disabled and the lock rides the section head
  // through account.js's gate decoration. Density and font apply
  // at once through chrome.js, like the text size.

  var PL = window.PersonalLogic;

  function loadPers() {
    var raw = null;
    try {
      raw = localStorage.getItem(cfg.PERSONAL_KEY || "personalization");
    } catch (e) { /* storage unavailable */ }
    return PL ? PL.parsePersonalization(raw) : null;
  }

  function savePers(pers) {
    try {
      localStorage.setItem(
        cfg.PERSONAL_KEY || "personalization", JSON.stringify(pers));
    } catch (e) { /* the controls re-render from the stored copy */ }
  }

  function persLocked() {
    return A ? !A.canUse("personalization") : true;
  }

  function chipRow(host, values, locked, onChange) {
    host.textContent = "";
    values.forEach(function (value) {
      var chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip chip-active";
      chip.textContent = value + " \u00D7";
      chip.disabled = locked;
      chip.setAttribute("aria-label", "Remove " + value);
      chip.addEventListener("click", function () {
        onChange(values.filter(function (v) { return v !== value; }));
      });
      host.appendChild(chip);
    });
  }

  function addRow(host, label, placeholder, locked, onAdd) {
    var row = document.createElement("div");
    row.className = "subfilter-add-row";
    var input = document.createElement("input");
    input.type = "text";
    input.className = "subfilter-input";
    input.placeholder = placeholder;
    input.setAttribute("aria-label", label);
    input.disabled = locked;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "filters-button";
    btn.textContent = "Add";
    btn.disabled = locked;
    function submit() {
      var value = input.value.trim();
      if (!value) return;
      onAdd(value);
      input.value = "";
    }
    btn.addEventListener("click", submit);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); submit(); }
    });
    row.appendChild(input);
    row.appendChild(btn);
    host.appendChild(row);
  }

  function listEditor(hostId, key, label, placeholder) {
    var host = el(hostId);
    if (!host || !PL) return;
    var pers = loadPers();
    var locked = persLocked();
    host.textContent = "";
    chipRow(host, pers[key], locked, function (next) {
      var p = loadPers();
      p[key] = next;
      savePers(p);
      renderPersonalization();
    });
    addRow(host, label, placeholder, locked, function (value) {
      var p = loadPers();
      if (p[key].indexOf(value) === -1) p[key].push(value);
      savePers(p);
      renderPersonalization();
    });
  }

  function renderSubjectBars() {
    var host = el("subject-bars");
    if (!host || !PL) return;
    var pers = loadPers();
    var locked = persLocked();
    host.textContent = "";
    cfg.DOMAINS.forEach(function (domain) {
      var row = document.createElement("p");
      row.className = "settings-line";
      var has = typeof pers.subjectBars[domain] === "number";
      var label = document.createElement("label");
      label.textContent = domain + ": ";
      var out = document.createElement("output");
      out.textContent = has
        ? Number(pers.subjectBars[domain]).toFixed(1)
        : "your bar";
      var range = document.createElement("input");
      range.type = "range";
      range.min = "0";
      range.max = "10";
      range.step = "0.5";
      range.value = has ? pers.subjectBars[domain] : 5.5;
      range.disabled = locked;
      range.setAttribute("aria-label", "Bar for " + domain);
      range.addEventListener("input", function () {
        var p = loadPers();
        p.subjectBars[domain] = parseFloat(range.value);
        savePers(p);
        out.textContent = Number(range.value).toFixed(1);
      });
      label.appendChild(out);
      row.appendChild(label);
      row.appendChild(range);
      host.appendChild(row);
    });
    var reset = el("subject-bars-reset");
    if (reset) {
      reset.disabled = locked;
      reset.onclick = function () {
        var p = loadPers();
        p.subjectBars = {};
        savePers(p);
        var note = el("subject-bars-note");
        if (note) note.textContent = "Every subject uses your feed's bar again.";
        renderPersonalization();
      };
    }
  }

  function renderPinnedSubjects() {
    var host = el("pinned-subjects");
    if (!host || !PL) return;
    var pers = loadPers();
    var locked = persLocked();
    host.textContent = "";
    cfg.DOMAINS.forEach(function (domain) {
      var chip = document.createElement("button");
      chip.type = "button";
      var pinned = pers.pinnedSubjects.indexOf(domain) !== -1;
      chip.className = "chip" + (pinned ? " chip-active" : "");
      chip.textContent = pinned
        ? domain + " \u00B7 " + (pers.pinnedSubjects.indexOf(domain) + 1)
        : domain;
      chip.disabled = locked;
      chip.setAttribute("aria-pressed", pinned ? "true" : "false");
      chip.addEventListener("click", function () {
        var p = loadPers();
        var i = p.pinnedSubjects.indexOf(domain);
        if (i === -1) p.pinnedSubjects.push(domain);
        else p.pinnedSubjects.splice(i, 1);
        savePers(p);
        renderPersonalization();
      });
      host.appendChild(chip);
    });
  }

  function renderChoiceList(hostId, options, current, locked, onPick) {
    var host = el(hostId);
    if (!host) return;
    host.textContent = "";
    options.forEach(function (option) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "scheme-option" +
        (option.id === current ? " is-selected" : "");
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", option.id === current ? "true" : "false");
      btn.disabled = locked;
      btn.appendChild(document.createTextNode(option.name));
      btn.addEventListener("click", function () { onPick(option.id); });
      host.appendChild(btn);
    });
  }

  function renderPersonalization() {
    if (!PL) return;
    var pers = loadPers();
    var locked = persLocked();
    var chrome = window.EssentialistChrome;
    renderSubjectBars();
    listEditor("watch-words", "watchWords", "Watch word", "A word or phrase");
    var outlets = el("outlet-controls");
    if (outlets) {
      outlets.textContent = "";
      var muteHost = document.createElement("div");
      var boostHost = document.createElement("div");
      outlets.appendChild(muteHost);
      outlets.appendChild(boostHost);
      // Two editors share one host; render each into its own div.
      renderOutletEditor(muteHost, "mutedOutlets", "Muted outlet", "Outlet to mute");
      renderOutletEditor(boostHost, "boostedOutlets", "Boosted outlet", "Outlet to boost");
    }
    renderPinnedSubjects();
    renderChoiceList("density-list", cfg.DENSITIES || [],
      chrome ? chrome.currentDensity() : pers.density, locked,
      function (id) {
        var p = loadPers();
        p.density = id;
        savePers(p);
        if (chrome) chrome.applyDensity(id);
        var note = el("density-note");
        if (note) note.textContent = "Density: " + id + ".";
        renderPersonalization();
      });
    renderChoiceList("font-list", cfg.READING_FONTS || [],
      chrome ? chrome.currentReadingFont() : pers.readingFont, locked,
      function (id) {
        var p = loadPers();
        p.readingFont = id;
        savePers(p);
        if (chrome) chrome.applyReadingFont(id);
        var note = el("font-note");
        if (note) note.textContent = "Reading font: " + id + ".";
        renderPersonalization();
      });
    var toggle = el("front-page-toggle");
    if (toggle) {
      toggle.checked = pers.frontPage === true;
      toggle.disabled = locked;
      toggle.onchange = function () {
        var p = loadPers();
        p.frontPage = toggle.checked;
        savePers(p);
        var note = el("front-page-note");
        if (note) {
          note.textContent = toggle.checked
            ? "Your front page is on."
            : "Your front page is off.";
        }
      };
    }
  }

  function renderOutletEditor(host, key, label, placeholder) {
    var pers = loadPers();
    var locked = persLocked();
    chipRow(host, pers[key], locked, function (next) {
      var p = loadPers();
      p[key] = next;
      savePers(p);
      renderPersonalization();
    });
    addRow(host, label, placeholder, locked, function (value) {
      var p = loadPers();
      if (p[key].indexOf(value) === -1) p[key].push(value);
      savePers(p);
      renderPersonalization();
    });
  }

  // Dismissed stories (iteration 21, owner ruling): the way
  // back for everything the reader has dismissed, with the
  // count beside it. The dismissed list is the feed's own
  // device store (feed_dismissed); restoring clears it whole.
  // The feed's undo still covers the most recent dismissal.
  function dismissedIds() {
    try {
      var parsed = JSON.parse(
        localStorage.getItem(cfg.DISMISSED_KEY || "feed_dismissed") || "[]"
      );
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function renderDismissed() {
    var count = el("dismissed-count");
    var btn = el("restore-dismissed");
    if (!count || !btn) return;
    var n = dismissedIds().length;
    count.textContent =
      n === 0
        ? "No stories are dismissed."
        : n === 1
          ? "1 story is currently dismissed."
          : n + " stories are currently dismissed.";
    btn.disabled = n === 0;
  }

  function initDismissed() {
    renderDismissed();
    var btn = el("restore-dismissed");
    if (btn) {
      btn.addEventListener("click", function () {
        try {
          localStorage.setItem(
            cfg.DISMISSED_KEY || "feed_dismissed",
            "[]"
          );
        } catch (e) { /* storage unavailable */ }
        renderDismissed();
      });
    }
    var tour = el("view-tour-open");
    if (tour) {
      tour.addEventListener("click", function () {
        try {
          localStorage.setItem("view_tour_request", "1");
        } catch (e) { /* storage unavailable */ }
        window.location.href = "index.html";
      });
    }
  }

  // --- Side feeds (2026-12-01) -----------------------------------
  //
  // The ZIP and region half is free (it chooses which yearly
  // snapshot the Local tab shows); the fold into the main feed
  // half is Pro, gated like every other Pro control: visible,
  // greyed by the gate decoration, and disabled while locked.
  // Choices live in the side_feeds store beside the other device
  // preferences (sidefeeds.js owns the shape).
  var sideRegionsDoc = null;

  function sidePrefs() {
    if (!window.SideFeedLogic) return null;
    try {
      return window.SideFeedLogic.parsePrefs(
        localStorage.getItem(window.SideFeedLogic.PREFS_KEY));
    } catch (e) {
      return null;
    }
  }

  function saveSidePrefs(prefs) {
    try {
      localStorage.setItem(
        window.SideFeedLogic.PREFS_KEY, JSON.stringify(prefs));
    } catch (e) { /* storage unavailable */ }
  }

  function renderSideFeeds() {
    var S = window.SideFeedLogic;
    var prefs = sidePrefs();
    if (!S || !prefs) return;
    var zipInput = el("side-zip-input");
    if (zipInput && document.activeElement !== zipInput) {
      zipInput.value = prefs.zip || "";
    }
    var note = el("side-zip-note");
    if (note) {
      var region = prefs.regionId
        ? S.regionById(sideRegionsDoc, prefs.regionId)
        : (prefs.zip ? S.regionForZip(sideRegionsDoc, prefs.zip) : null);
      note.textContent = region
        ? "Your region: " + region.name + ", " + region.state + "."
        : (sideRegionsDoc ? "" : "");
    }
    var A = window.EssentialistAccount;
    var locked = A ? !A.canUse("side-feeds") : true;
    var localBox = el("side-include-local");
    var ideasBox = el("side-include-ideas");
    if (localBox) {
      localBox.checked = prefs.includeLocalInFeed;
      localBox.disabled = locked;
    }
    if (ideasBox) {
      ideasBox.checked = prefs.includeIdeasInFeed;
      ideasBox.disabled = locked;
    }
  }

  function initSideFeeds() {
    var S = window.SideFeedLogic;
    if (!S) return;
    fetch("data/side/regions.json")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (doc) {
        sideRegionsDoc = doc;
        renderSideFeeds();
      })
      .catch(function () { /* no regions file; the form still stores the ZIP */ });
    var form = el("side-zip-form");
    if (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var prefs = sidePrefs() || S.defaultPrefs();
        var zip = (el("side-zip-input").value || "").trim();
        var region = S.regionForZip(sideRegionsDoc, zip);
        var note = el("side-zip-note");
        if (!region) {
          if (note) {
            note.textContent =
              "That does not look like a US ZIP code. Check it and try again.";
          }
          return;
        }
        prefs.zip = zip;
        prefs.regionId = region.id;
        saveSidePrefs(prefs);
        renderSideFeeds();
      });
    }
    [["side-include-local", "includeLocalInFeed"],
     ["side-include-ideas", "includeIdeasInFeed"]].forEach(function (pair) {
      var box = el(pair[0]);
      if (!box) return;
      box.addEventListener("change", function () {
        var prefs = sidePrefs() || S.defaultPrefs();
        prefs[pair[1]] = box.checked;
        saveSidePrefs(prefs);
        var note = el("side-include-note");
        if (note) {
          note.textContent = box.checked
            ? "Saved. It joins your feed on its next load."
            : "Saved.";
        }
      });
    });
    renderSideFeeds();
  }

  function init() {
    renderAccountLine();
    initDismissed();
    initSideFeeds();
    renderSavedLine();
    renderBars();
    initBars();
    initExport();
    renderSchemes();
    renderUiLooks();
    renderHomeView();
    renderModes();
    if (window.MutationObserver) {
      new MutationObserver(function () { renderSchemes(); renderModes(); })
        .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    }
    renderTextSizes();
    renderLayouts();
    renderPersonalization();
    document.addEventListener("essentialist-state-changed", function () {
      renderAccountLine();
      renderSavedLine();
      renderBars();
      renderUiLooks();
      renderHomeView();
      renderModes();
      renderSchemes();
      renderTextSizes();
      renderLayouts();
      renderPersonalization();
      renderSideFeeds();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
