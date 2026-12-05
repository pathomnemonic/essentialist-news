/* The field view (2026-12-04): a second way to read the feed, off by default.
 *
 * Every story is a dot: how many people it touches (up) against how long it
 * lasts (right). Two bars, Scale and Permanence, cut a bright corner; a story
 * has to clear both. The dots are optional: a caption card under the field
 * shows one full headline at a time, cycles slowly by itself, glows its dot,
 * and can be swiped or tapped. The bars can be moved with two large grips,
 * with the arrow keys, or with the sliders in Settings.
 *
 * Additive: nothing here runs unless the reader chose Home view "Field".
 * The deck and list are untouched; Settings, Home view, Cards returns to them.
 */
(function () {
  "use strict";

  var cfg = window.AppConfig || {};
  var F = window.Filters;
  var NS = "http://www.w3.org/2000/svg";

  var BAR_MIN = 3.0;
  var BAR_MAX = 9.0;
  var BAR_STEP = 0.5;
  var DEFAULT_BARS = { scale: 5.5, permanence: 5.5 };
  var LO = 3.0, HI = 9.5, SIZE = 320, PAD = 20;
  var CYCLE_MS = 6500;
  var HOLD_MS = 20000;
  var DOMAIN_COLORS = {
    "Geopolitics": "#b3a5f5",
    "Science & Medicine": "#6fd3a2",
    "AI & Technology": "#8ab4ff",
    "Macroeconomics": "#e8c56a",
    "Climate & Energy": "#4fd2e8",
    "Policy & Law": "#eda0c8",
  };

  function key(name, fallback) {
    return cfg[name] || fallback;
  }

  function clampBar(v) {
    var n = parseFloat(v);
    if (!isFinite(n)) return null;
    return Math.min(BAR_MAX, Math.max(BAR_MIN, Math.round(n / BAR_STEP) * BAR_STEP));
  }

  function loadBars() {
    var out = { scale: DEFAULT_BARS.scale, permanence: DEFAULT_BARS.permanence };
    try {
      var raw = JSON.parse(localStorage.getItem(key("FIELD_BARS_KEY", "field_bars")) || "null");
      if (raw) {
        var s = clampBar(raw.scale), p = clampBar(raw.permanence);
        if (s != null) out.scale = s;
        if (p != null) out.permanence = p;
      }
    } catch (e) { /* storage unavailable or malformed: defaults */ }
    return out;
  }

  function saveBars(bars) {
    try {
      localStorage.setItem(
        key("FIELD_BARS_KEY", "field_bars"),
        JSON.stringify({ scale: bars.scale, permanence: bars.permanence })
      );
    } catch (e) { /* ignore */ }
  }

  function homeView() {
    try {
      return localStorage.getItem(key("HOME_VIEW_KEY", "home_view")) === "field" ? "field" : "deck";
    } catch (e) {
      return "deck";
    }
  }

  function clears(ev, bars) {
    return ev.scale >= bars.scale && ev.permanence >= bars.permanence;
  }

  // The count of stories that clear both bars at one shared value, and the
  // shared value whose count is nearest n (ratio terms, lowest bar on a tie).
  function barsForCount(events, n) {
    var best = null;
    for (var t = BAR_MIN; t <= BAR_MAX + 1e-9; t += BAR_STEP) {
      var count = events.filter(function (ev) {
        return ev.scale >= t && ev.permanence >= t;
      }).length;
      if (count < 1) continue;
      var off = Math.abs(Math.log(count / n));
      if (!best || off < best.off - 1e-9) best = { bar: t, count: count, off: off };
    }
    return best ? { bar: best.bar, count: best.count } : { bar: BAR_MIN, count: 0 };
  }

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function svg(tag, attrs) {
    var n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }

  function X(v) { return PAD + (Math.min(HI, Math.max(LO, v)) - LO) / (HI - LO) * (SIZE - 2 * PAD); }
  function Y(v) { return SIZE - PAD - (Math.min(HI, Math.max(LO, v)) - LO) / (HI - LO) * (SIZE - 2 * PAD); }
  function valueFromX(px) { return LO + (px - PAD) / (SIZE - 2 * PAD) * (HI - LO); }
  function valueFromY(py) { return LO + (SIZE - PAD - py) / (SIZE - 2 * PAD) * (HI - LO); }

  function jitter(ev) {
    var h = 0;
    for (var i = 0; i < ev.id.length; i++) h = (h * 31 + ev.id.charCodeAt(i)) % 9973;
    return { x: ((h % 7) - 3) * 0.08, y: (((h / 7) | 0) % 7 - 3) * 0.08 };
  }

  function dateLabel() {
    return new Date().toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });
  }

  var timer = null;
  var cleanup = null;

  function unmount() {
    if (timer) { clearInterval(timer); timer = null; }
    if (cleanup) { cleanup(); cleanup = null; }
  }

  // ctx: { pool: events in scope (any score), scopeLabel, onOpen(ev), onBars(bars) }
  function mount(host, ctx) {
    unmount();
    host.textContent = "";
    var bars = loadBars();
    if (ctx.splitBars === false) bars = { scale: bars.scale, permanence: bars.scale };
    var sel = 0;
    var holdUntil = 0;
    var root = el("section", "field-view");
    root.setAttribute("aria-label", "Your field");
    host.appendChild(root);

    var head = el("header", "field-head");
    var kick = el("p", "field-kick");
    var title = el("h2", "field-title");
    var sub = el("p", "field-sub");
    head.appendChild(kick); head.appendChild(title); head.appendChild(sub);
    root.appendChild(head);

    var wrap = el("div", "field-wrap");
    var canvas = svg("svg", { viewBox: "0 0 " + SIZE + " " + SIZE, class: "field-svg", role: "img" });
    canvas.setAttribute("aria-label", "Each dot is a story. Up is more people. Right is longer lasting.");
    wrap.appendChild(canvas);
    var gripScale = el("div", "field-grip field-grip-scale");
    var gripPerm = el("div", "field-grip field-grip-perm");
    [[gripScale, "Scale bar", "scale"], [gripPerm, "Permanence bar", "permanence"]].forEach(function (g) {
      g[0].setAttribute("role", "slider");
      g[0].setAttribute("tabindex", "0");
      g[0].setAttribute("aria-label", g[1]);
      g[0].setAttribute("aria-valuemin", String(BAR_MIN));
      g[0].setAttribute("aria-valuemax", String(BAR_MAX));
      wrap.appendChild(g[0]);
    });
    root.appendChild(wrap);

    var chips = el("div", "count-chips field-chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "Or choose how much to read");
    [["A few", 3], ["A handful", 6], ["Plenty", 12]].forEach(function (c) {
      var b = el("button", "chip", c[0]);
      b.type = "button";
      b.addEventListener("click", function () {
        var pick = barsForCount(ctx.pool, c[1]);
        setBars({ scale: pick.bar, permanence: pick.bar }, true);
      });
      chips.appendChild(b);
    });
    root.appendChild(chips);

    var reel = el("article", "field-reel");
    reel.setAttribute("aria-live", "off");
    root.appendChild(reel);

    var quiet = el("div", "field-quiet");
    quiet.hidden = true;
    root.appendChild(quiet);

    function cleared() {
      return F.sortEvents(ctx.pool.filter(function (ev) { return clears(ev, bars); }), "significance-desc");
    }

    function colorOf(ev) {
      return DOMAIN_COLORS[(ev.domains || [])[0]] || "#8ab4ff";
    }

    function paintField(list) {
      while (canvas.firstChild) canvas.removeChild(canvas.firstChild);
      var defs = svg("defs");
      var grad = svg("linearGradient", { id: "fieldq", x1: "0", y1: "1", x2: "1", y2: "0" });
      grad.appendChild(svg("stop", { offset: "0", "stop-color": "var(--accent)", "stop-opacity": ".05" }));
      grad.appendChild(svg("stop", { offset: "1", "stop-color": "var(--accent)", "stop-opacity": ".22" }));
      defs.appendChild(grad);
      canvas.appendChild(defs);
      canvas.appendChild(svg("rect", {
        x: X(bars.permanence), y: PAD, width: X(HI) - X(bars.permanence),
        height: Y(bars.scale) - PAD, rx: 10, fill: "url(#fieldq)",
      }));
      for (var g = 4; g <= 9; g++) {
        canvas.appendChild(svg("line", { x1: X(g), y1: PAD, x2: X(g), y2: SIZE - PAD, class: "field-grid" }));
        canvas.appendChild(svg("line", { x1: PAD, y1: Y(g), x2: SIZE - PAD, y2: Y(g), class: "field-grid" }));
      }
      canvas.appendChild(svg("line", { x1: X(bars.permanence), y1: PAD, x2: X(bars.permanence), y2: SIZE - PAD, class: "field-bar" }));
      canvas.appendChild(svg("line", { x1: PAD, y1: Y(bars.scale), x2: SIZE - PAD, y2: Y(bars.scale), class: "field-bar" }));
      var ids = {};
      list.forEach(function (ev) { ids[ev.id] = true; });
      ctx.pool.forEach(function (ev) {
        if (ids[ev.id] || ev.composite < 3.5) return;
        var j = jitter(ev);
        canvas.appendChild(svg("circle", { cx: X(ev.permanence + j.x), cy: Y(ev.scale + j.y), r: 3, class: "field-dot-faint" }));
      });
      list.forEach(function (ev, i) {
        var j = jitter(ev);
        var cx = X(ev.permanence + j.x), cy = Y(ev.scale + j.y), on = i === sel;
        if (on) {
          canvas.appendChild(svg("circle", { cx: cx, cy: cy, r: 22, fill: colorOf(ev), opacity: ".16" }));
          canvas.appendChild(svg("circle", { cx: cx, cy: cy, r: 13, fill: "none", stroke: colorOf(ev), "stroke-width": 1.5, opacity: ".85" }));
        }
        canvas.appendChild(svg("circle", { cx: cx, cy: cy, r: on ? 7.5 : 5.5, fill: colorOf(ev), stroke: "var(--bg)", "stroke-width": 2 }));
        // A generous invisible target: the dot is a shortcut, never the only way.
        var hit = svg("circle", { cx: cx, cy: cy, r: 17, fill: "transparent", class: "field-hit" });
        hit.addEventListener("click", function () { hold(); sel = i; paintAll(); });
        canvas.appendChild(hit);
      });
      canvas.appendChild(svg("text", { x: SIZE - PAD, y: SIZE - 4, "text-anchor": "end", class: "field-axis" })).textContent = "Permanence: lasts longer →";
      canvas.appendChild(svg("text", { x: PAD, y: 12, class: "field-axis" })).textContent = "↑ Scale: touches more people";
      // Grips ride the lines.
      gripScale.style.top = (Y(bars.scale) / SIZE * 100) + "%";
      gripPerm.style.left = (X(bars.permanence) / SIZE * 100) + "%";
      gripScale.textContent = "⇅ " + bars.scale.toFixed(1);
      gripPerm.textContent = "⇄ " + bars.permanence.toFixed(1);
      gripScale.setAttribute("aria-valuenow", String(bars.scale));
      gripPerm.setAttribute("aria-valuenow", String(bars.permanence));
    }

    function paintReel(list) {
      reel.textContent = "";
      if (!list.length) { reel.hidden = true; return; }
      reel.hidden = false;
      sel = ((sel % list.length) + list.length) % list.length;
      var ev = list[sel];
      reel.style.setProperty("--reel-accent", colorOf(ev));
      var tag = el("span", "field-reel-tag", (ev.domains || [])[0] || "");
      var h = el("h3", "field-reel-headline", ev.headline);
      var meta = el("p", "field-reel-meta",
        "Scale " + ev.scale.toFixed(1) + " · Permanence " + ev.permanence.toFixed(1) +
        (ev.outlet_count ? " · " + ev.outlet_count + " outlets" : ""));
      var foot = el("div", "field-reel-foot");
      var prev = el("button", "field-step", "‹");
      prev.type = "button"; prev.setAttribute("aria-label", "Previous story");
      var next = el("button", "field-step", "›");
      next.type = "button"; next.setAttribute("aria-label", "Next story");
      var pager = el("div", "field-pager");
      pager.setAttribute("aria-hidden", "true");
      var shown = Math.min(list.length, 9);
      var start = Math.max(0, Math.min(sel - 4, list.length - shown));
      for (var i = start; i < start + shown; i++) pager.appendChild(el("i", i === sel ? "on" : ""));
      var open = el("button", "field-open", "Swipe up \u2191");
      open.setAttribute("aria-label", "Read this story");
      open.type = "button";
      open.addEventListener("click", function () { hold(); ctx.onOpen(ev); });
      prev.addEventListener("click", function () { hold(); step(-1); });
      next.addEventListener("click", function () { hold(); step(1); });
      foot.appendChild(prev); foot.appendChild(pager); foot.appendChild(next); foot.appendChild(open);
      reel.appendChild(tag); reel.appendChild(h); reel.appendChild(meta); reel.appendChild(foot);
    }

    function paintHead(list) {
      kick.textContent = (ctx.scopeLabel ? ctx.scopeLabel + " · " : "") + dateLabel();
      title.textContent = list.length === 0 ? "Nothing cleared your bars"
        : list.length + (list.length === 1 ? " story mattered" : " stories mattered");
      sub.textContent = list.length === 0
        ? "Faint dots are stories that did not clear. The corner is empty where it matters."
        : "Drag either line to set what matters to you.";
      quiet.hidden = list.length !== 0;
      if (list.length === 0) {
        quiet.textContent = "";
        quiet.appendChild(el("p", "field-quiet-line", "That is everything."));
        var lower = el("button", "field-lower", "Lower my bars");
        lower.type = "button";
        lower.addEventListener("click", function () {
          var pick = barsForCount(ctx.pool, 5);
          if (pick.count) setBars({ scale: pick.bar, permanence: pick.bar }, true);
        });
        quiet.appendChild(lower);
      }
    }

    function paintAll() {
      var list = cleared();
      paintHead(list);
      paintField(list);
      paintReel(list);
    }

    function hold() { holdUntil = Date.now() + HOLD_MS; }

    function step(d) {
      var list = cleared();
      if (!list.length) return;
      sel = (sel + d + list.length) % list.length;
      paintAll();
    }

    // Without Pro the two bars move together: one shared bar. Pro sets them
    // apart. The reader's bar itself is never locked (VISION.md).
    function setBars(next, persist) {
      var changed = next.scale !== bars.scale ? "scale" : "permanence";
      if (ctx.splitBars === false) next = { scale: next[changed], permanence: next[changed] };
      bars = { scale: clampBar(next.scale), permanence: clampBar(next.permanence) };
      sel = 0;
      if (persist) saveBars(bars);
      paintAll();
    }

    // Dragging a grip: the pointer's position in the field's own coordinates.
    function dragGrip(grip, axis) {
      grip.addEventListener("pointerdown", function (e) {
        e.preventDefault();
        hold();
        try { grip.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        var rect = canvas.getBoundingClientRect();
        function move(ev) {
          var px = (ev.clientX - rect.left) / rect.width * SIZE;
          var py = (ev.clientY - rect.top) / rect.height * SIZE;
          var next = { scale: bars.scale, permanence: bars.permanence };
          if (axis === "scale") next.scale = valueFromY(py); else next.permanence = valueFromX(px);
          var snapped = { scale: clampBar(next.scale), permanence: clampBar(next.permanence) };
          if (snapped.scale !== bars.scale || snapped.permanence !== bars.permanence) setBars(snapped, false);
        }
        function up() {
          grip.removeEventListener("pointermove", move);
          grip.removeEventListener("pointerup", up);
          grip.removeEventListener("pointercancel", up);
          saveBars(bars);
        }
        grip.addEventListener("pointermove", move);
        grip.addEventListener("pointerup", up);
        grip.addEventListener("pointercancel", up);
      });
      grip.addEventListener("keydown", function (e) {
        var d = 0;
        if (e.key === "ArrowUp" || e.key === "ArrowRight") d = BAR_STEP;
        if (e.key === "ArrowDown" || e.key === "ArrowLeft") d = -BAR_STEP;
        if (!d) return;
        e.preventDefault();
        var next = { scale: bars.scale, permanence: bars.permanence };
        next[axis] = bars[axis] + d;
        setBars(next, true);
        var again = root.querySelector(axis === "scale" ? ".field-grip-scale" : ".field-grip-perm");
        if (again) again.focus();
      });
    }
    dragGrip(gripScale, "scale");
    dragGrip(gripPerm, "permanence");

    // Swipe the caption to browse.
    // Swipe sideways to browse; swipe up to open the story (the same
    // gesture the deck uses to expand a card). A tap on the card also opens.
    var sx = null, sy = null;
    reel.addEventListener("pointerdown", function (e) {
      if (e.target.closest("button")) return;
      sx = e.clientX; sy = e.clientY; hold();
    });
    reel.addEventListener("pointerup", function (e) {
      if (sx == null) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      sx = sy = null;
      if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx) && dy < 0) {
        var list = cleared();
        if (list.length) ctx.onOpen(list[sel]);
      } else if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
        step(dx < 0 ? 1 : -1);
      } else if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
        var tapped = cleared();
        if (tapped.length) ctx.onOpen(tapped[sel]);
      }
    });
    reel.addEventListener("pointercancel", function () { sx = sy = null; });

    // The slow cycle: off for reduced motion, paused while the reader acts
    // or the page is hidden. It only turns the page; it never opens anything.
    if (!reducedMotion()) {
      timer = setInterval(function () {
        if (document.hidden || Date.now() < holdUntil) return;
        step(1);
      }, CYCLE_MS);
    }

    var onStorage = function () {
      bars = loadBars();
      if (ctx.splitBars === false) bars = { scale: bars.scale, permanence: bars.scale };
      paintAll();
    };
    window.addEventListener("field-bars-changed", onStorage);
    cleanup = function () { window.removeEventListener("field-bars-changed", onStorage); };

    paintAll();
    return { bars: function () { return bars; } };
  }

  window.FieldView = {
    mount: mount,
    unmount: unmount,
    homeView: homeView,
    loadBars: loadBars,
    saveBars: saveBars,
    clampBar: clampBar,
    clears: clears,
    barsForCount: barsForCount,
    DEFAULT_BARS: DEFAULT_BARS,
    BAR_MIN: BAR_MIN,
    BAR_MAX: BAR_MAX,
    BAR_STEP: BAR_STEP,
  };
})();
