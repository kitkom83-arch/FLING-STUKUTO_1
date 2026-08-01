/* PG77 Member PWA service worker.
 *
 * Goals:
 *  - Make the site installable as an app (required for PWA + future TWA/APK).
 *  - Keep DATA fresh: API calls + HTML are always network-first (never serve a
 *    stale wallet balance / deposit list from cache).
 *  - Make it feel instant offline for the shell: cache the static app assets
 *    (app.js / style.css / fonts / icons) and fall back to them when offline.
 *
 * Bump CACHE_VERSION whenever the cached shell files change so old caches are
 * cleaned up on activate.
 */
const CACHE_VERSION = "pg77-member-v2-push";
const SHELL_CACHE = CACHE_VERSION + "-shell";

// Precache the minimal app shell so the app opens even with no network.
const SHELL_ASSETS = [
  "/member/",
  "/member/index.html",
  "/member/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  // Activate the new SW immediately (don't wait for old tabs to close).
  self.skipWaiting();
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k.startsWith("pg77-member-") && k !== SHELL_CACHE).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

// Helpers -----------------------------------------------------------------
function isApiRequest(url) {
  return url.pathname.startsWith("/api/");
}
function isMemberAsset(url) {
  return url.pathname.startsWith("/member/");
}
function isHtmlNavigation(request) {
  return request.mode === "navigate" ||
    (request.headers.get("accept") || "").includes("text/html");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return; // never touch POST/PUT (deposits etc.)

  let url;
  try { url = new URL(request.url); } catch (_e) { return; }

  // Only manage our own origin.
  if (url.origin !== self.location.origin) return;

  // 1) API -> always network-first, NEVER cache (realtime wallet/deposit data).
  if (isApiRequest(url)) {
    event.respondWith(fetch(request).catch(() => new Response(
      JSON.stringify({ success: false, message: "ออฟไลน์ กรุณาเชื่อมต่ออินเทอร์เน็ต" }),
      { status: 503, headers: { "Content-Type": "application/json" } }
    )));
    return;
  }

  // 2) HTML navigation -> network-first so the SPA shell is always fresh, with
  //    a cached fallback when offline.
  if (isHtmlNavigation(request)) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put("/member/index.html", copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match("/member/index.html").then((r) => r || caches.match("/member/")))
    );
    return;
  }

  // 3) Static member assets (app.js/style.css/fonts/icons) -> stale-while-
  //    revalidate: serve fast from cache, refresh in the background.
  if (isMemberAsset(url)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const network = fetch(request)
            .then((res) => { if (res && res.ok) cache.put(request, res.clone()); return res; })
            .catch(() => cached);
          return cached || network;
        })
      )
    );
    return;
  }

  // 4) Everything else (fonts.gstatic, uploads, etc.) -> cache-first best-effort.
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).catch(() => cached))
  );
});

// ---- Web Push (แจ้งเตือนทะลุเว็บถึงมือถือ) ----
// The server sends a JSON body {title, body, icon, url}. Show it as a system
// notification even when the site is closed.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_e) { data = { title: "ประกาศใหม่", body: (event.data && event.data.text()) || "" }; }
  const title = data.title || "PG77";
  const options = {
    body: data.body || "",
    icon: data.icon || "/member/icons/icon-192.png",
    badge: "/member/icons/icon-192.png",
    data: { url: data.url || "/member/" },
    vibrate: [120, 60, 120],
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// Tapping the notification focuses an open member tab or opens a new one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/member/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) { if (c.url.indexOf("/member") >= 0 && "focus" in c) return c.focus(); }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
