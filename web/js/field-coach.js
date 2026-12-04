/* First-use coach for the field view (2026-12-04). Three short steps, shown
 * once, replayable from Settings. Each step points at the real control and the
 * card never traps the reader: Skip is always there, Escape closes it. */
(function () {
  "use strict";
  var cfg = window.EssentialistConfig || {};
  var KEY = cfg.FIELD_COACH_KEY || "field_coach_seen";

  var STEPS = [
    { target: ".field-wrap", title: "Every dot is a story",
      body: "Higher means it touches more people. Further right means it lasts longer. You never have to tap a dot." },
    { target: ".field-grip-scale", title: "Two lines are your bar",
      body: "Drag the lines, or use the arrow keys. A story has to clear both, so the bright corner is what matters to you. Both start at 5.5." },
    { target: ".field-reel", title: "Headlines come to you",
      body: "This card shows one story at a time and turns on its own. Swipe it sideways to browse, or up to read the story." },
  ];

  function seen() {
    try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; }
  }
  function markSeen() {
    try { localStorage.setItem(KEY, "1"); } catch (e) { /* ignore */ }
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function start() {
    var old = document.querySelector(".field-coach");
    if (old) old.remove();
    var i = 0;
    var shade = el("div", "field-coach");
    shade.setAttribute("role", "dialog");
    shade.setAttribute("aria-modal", "true");
    shade.setAttribute("aria-label", "How the field works");
    var card = el("div", "field-coach-card");
    shade.appendChild(card);
    document.body.appendChild(shade);

    function close() {
      markSeen();
      document.removeEventListener("keydown", onKey);
      shade.remove();
      document.querySelectorAll(".field-coach-target").forEach(function (n) {
        n.classList.remove("field-coach-target");
      });
    }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);

    function paint() {
      document.querySelectorAll(".field-coach-target").forEach(function (n) {
        n.classList.remove("field-coach-target");
      });
      var s = STEPS[i];
      var t = document.querySelector(s.target);
      if (t) t.classList.add("field-coach-target");
      card.textContent = "";
      card.appendChild(el("h3", "field-coach-title", s.title));
      card.appendChild(el("p", "field-coach-body", s.body));
      var nav = el("div", "field-coach-nav");
      var skip = el("button", "field-coach-skip", "Skip");
      skip.type = "button";
      skip.addEventListener("click", close);
      var dots = el("div", "field-pager");
      dots.setAttribute("aria-hidden", "true");
      STEPS.forEach(function (_, k) { dots.appendChild(el("i", k === i ? "on" : "")); });
      var next = el("button", "field-coach-next", i === STEPS.length - 1 ? "Got it" : "Next");
      next.type = "button";
      next.addEventListener("click", function () {
        if (i === STEPS.length - 1) close(); else { i += 1; paint(); }
      });
      nav.appendChild(skip); nav.appendChild(dots); nav.appendChild(next);
      card.appendChild(nav);
      next.focus();
    }
    paint();
  }

  window.FieldCoach = { start: start, seen: seen, reset: function () {
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  } };
})();
