/* Service worker: cache the app shell cache-first, and the feed and
 * archive data network-first with a cache fallback, so the last feed you
 * loaded stays readable offline. Data fetches revalidate (no-cache), so
 * the browser's own HTTP cache never serves a stale feed over a fresh
 * one. Bump VERSION when the shell changes. */
var VERSION = "shell-v33";
var SHELL = [
  "./",
  "index.html",
  "archive.html",
  "settings.html",
  "about.html",
  "saved.html",
  "bias.html",
  "digest.html",
  "account.html",
  "local.html",
  "ideas.html",
  "css/styles.css",
  "css/account.css",
  "js/config.js",
  "js/filters.js",
  "js/cards.js",
  "js/bias.js",
  "js/bias-breakdown.js",
  "js/chrome.js",
  "js/stats.js",
  "js/app.js",
  "js/archive.js",
  "js/settings.js",
  "js/digest.js",
  "js/saved.js",
  "js/intro.js",
  "js/pro.js",
  "js/personalize.js",
  "js/sidefeeds.js",
  "js/sidefeeds-page.js",
  "js/supabase.js",
  "js/account.js",
  "js/account-page.js",
  "favicon.svg",
  "favicon.ico",
  "assets/logo.svg",
  "assets/logo-light.svg",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(VERSION)
      .then(function (cache) {
        return cache.addAll(SHELL);
      })
      .then(function () {
        return self.skipWaiting();
      })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (k) {
              return k !== VERSION;
            })
            .map(function (k) {
              return caches.delete(k);
            })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

/* Web push alerts (accounts task): arc resolutions and followed
 * topic surfaces, sent by app/src/pipeline/push_send.py. The
 * payload is { title, body }; tapping the notification opens the
 * feed. */
self.addEventListener("push", function (event) {
  var data = { title: "Essentialist News", body: "" };
  try {
    if (event.data) data = Object.assign(data, event.data.json());
  } catch (e) {
    if (event.data) data.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "icons/icon-192.png",
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(function (windows) {
        for (var i = 0; i < windows.length; i++) {
          if ("focus" in windows[i]) return windows[i].focus();
        }
        return self.clients.openWindow("index.html");
      })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  var isData = url.pathname.indexOf("/data/") !== -1;
  if (isData) {
    // Network first: fresh news when online, last copy when not.
    // The fetch revalidates against the origin (cache: "no-cache"),
    // so the HTTP cache's own freshness window cannot hand back a
    // stale feed while the network is right there.
    event.respondWith(
      fetch(request, { cache: "no-cache" })
        .then(function (response) {
          var copy = response.clone();
          caches.open(VERSION).then(function (cache) {
            cache.put(request, copy);
          });
          return response;
        })
        .catch(function () {
          return caches.match(request);
        })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(function (cached) {
      return (
        cached ||
        fetch(request).then(function (response) {
          var copy = response.clone();
          caches.open(VERSION).then(function (cache) {
            cache.put(request, copy);
          });
          return response;
        })
      );
    })
  );
});
