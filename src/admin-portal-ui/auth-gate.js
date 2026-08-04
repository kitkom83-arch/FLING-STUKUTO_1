// Admin auth gate: no one sees the back office without a valid admin token.
// Missing/invalid token -> bounce to the /admin-login page (and come back).
// Moved out of index.html to satisfy a strict CSP (no inline scripts).
(function () {
  var KEY = "pg77_admin_token";
  var SITE = "PG77";
  var here = location.pathname + location.search + location.hash;
  function toLogin() {
    try { sessionStorage.removeItem(KEY); } catch (e) {}
    try { localStorage.removeItem(KEY); } catch (e) {}
    location.replace("/admin-login?next=" + encodeURIComponent(here || "/admin"));
  }
  var token = null;
  try { token = sessionStorage.getItem(KEY); } catch (e) {}
  // Survive refresh/tab-close: if the per-tab sessionStorage was wiped but a
  // durable token still lives in localStorage, restore it so every reader
  // (the whole admin app reads sessionStorage) works again without re-login.
  if (!token) {
    try {
      var durable = localStorage.getItem(KEY);
      if (durable) { sessionStorage.setItem(KEY, durable); token = durable; }
    } catch (e) {}
  }
  if (!token) { toLogin(); return; }
  // Hide the shell until the token is confirmed, so an invalid token never
  // flashes the back office before the redirect.
  var de = document.documentElement;
  de.style.visibility = "hidden";
  fetch("/admin/me", {
    headers: { Accept: "application/json", "X-Site-Code": SITE, Authorization: "Bearer " + token }
  }).then(function (res) {
    if (res.status === 401 || res.status === 403) { toLogin(); return; }
    de.style.visibility = "";
  }).catch(function () {
    // Network/backend error: don't lock the admin out over a blip — show the
    // panel and let the app's own API error handling take over.
    de.style.visibility = "";
  });
})();
