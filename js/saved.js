// Saved view (iteration 12): the stories the reader kept, by a
// swipe right or the Save button, reviewable here. The stories are
// the snapshots the gesture saved on this device, most recently
// saved first, each in its full form. The save control on each
// card is the way back out: tapping Saved lets the story go.
(function () {
  "use strict";

  var cfg = window.AppConfig;
  var F = window.Filters;
  var C = window.Cards;

  function loadStories() {
    try {
      return F.parseSavedStories(localStorage.getItem(cfg.SAVED_KEY));
    } catch (e) {
      return [];
    }
  }

  function storeStories(stories) {
    try {
      localStorage.setItem(cfg.SAVED_KEY, JSON.stringify(stories));
    } catch (e) {
      /* storage unavailable; the view still renders */
    }
  }

  function render() {
    var list = document.getElementById("saved-list");
    var empty = document.getElementById("saved-empty");
    if (!list) return;
    var stories = loadStories();
    list.textContent = "";
    if (empty) empty.hidden = stories.length > 0;
    stories.forEach(function (ev) {
      var node = C.eventCard(ev, {
        full: true,
        saved: true,
        now: Date.now(),
        onSave: function (target) {
          storeStories(F.removeSavedStory(loadStories(), target.id));
          render();
        },
      });
      node.setAttribute("data-event-id", ev.id);
      list.appendChild(node);
    });
  }

  document.addEventListener("DOMContentLoaded", render);
})();
