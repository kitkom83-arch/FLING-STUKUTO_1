/* FLING77 Home service worker — Web Push + minimal PWA shell.
 * Scope: /fling-home/ . Data (API + HTML) stays network-first; static assets
 * are stale-while-revalidate. Push shows system notifications sent by the API.
 */
const CACHE_VERSION = "fling-home-v1";
const SHELL_CACHE = CACHE_VERSION + "-shell";
const SHELL_ASSETS = ["/fling-home/", "/fling-home/index.html"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL_ASSETS).catch(() => {})));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith("fling-home-") && k !== SHELL_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  let url;
  try { url = new URL(request.url); } catch (_e) { return; }
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(fetch(request).catch(() => new Response(
      JSON.stringify({ success: false, message: "ออฟไลน์ กรุณาเชื่อมต่ออินเทอร์เน็ต" }),
      { status: 503, headers: { "Content-Type": "application/json" } }
    )));
    return;
  }

  const isHtml = request.mode === "navigate" || (request.headers.get("accept") || "").includes("text/html");
  if (isHtml) {
    event.respondWith(
      fetch(request).then((res) => {
        const copy = res.clone();
        caches.open(SHELL_CACHE).then((c) => c.put("/fling-home/index.html", copy)).catch(() => {});
        return res;
      }).catch(() => caches.match("/fling-home/index.html").then((r) => r || caches.match("/fling-home/")))
    );
    return;
  }

  if (url.pathname.startsWith("/fling-home/")) {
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
  }
});

// ---- Web Push ----
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch (_e) { data = { title: "ประกาศใหม่", body: (event.data && event.data.text()) || "" }; }
  const title = data.title || "FLING77";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "",
    icon: data.icon || "/fling-home/icons/icon-192.png",
    badge: "/fling-home/icons/icon-192.png",
    data: { url: data.url || "/fling-home/" },
    vibrate: [120, 60, 120],
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/fling-home/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) { if (c.url.indexOf("/fling-home") >= 0 && "focus" in c) return c.focus(); }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
