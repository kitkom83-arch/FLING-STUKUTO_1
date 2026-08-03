// PWA bootstrap (service worker + custom install button). Moved out of an
// inline <script> in index.html so the strict CSP (script-src 'self', no
// unsafe-inline) doesn't block it. Served at /member/pwa-init.js.
(function () {
  "use strict";

  // Register the service worker (installable app + offline shell). Register
  // right away — the browser queues it safely whether or not load has fired.
  if ("serviceWorker" in navigator) {
    var pg77RegSW = function () {
      navigator.serviceWorker.register("/member/sw.js", { scope: "/member/" }).catch(function () { /* ignore */ });
    };
    if (document.readyState === "complete") pg77RegSW();
    else window.addEventListener("load", pg77RegSW);
  }

  // Capture the install prompt so we can show a custom "ติดตั้งแอป" button.
  window.__pg77DeferredInstall = null;

  function pg77ShowInstallButton() {
    if (document.getElementById("pg77-install-fab")) return;
    var btn = document.createElement("button");
    btn.id = "pg77-install-fab";
    btn.className = "pg77-install-fab";
    btn.type = "button";
    btn.innerHTML = "⬇️ ติดตั้งแอป PG77";
    btn.onclick = async function () {
      var e = window.__pg77DeferredInstall;
      if (!e) { btn.remove(); return; }
      btn.disabled = true;
      e.prompt();
      try { await e.userChoice; } catch (_x) {}
      window.__pg77DeferredInstall = null;
      btn.remove();
    };
    document.body.appendChild(btn);
  }
  // Kept available on demand (not auto-shown).
  window.pg77ShowInstallButton = pg77ShowInstallButton;

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    // Keep the prompt available (drawer "ดาวน์โหลดแอป" / browser menu can install)
    // but do NOT show the floating green FAB — it overlapped the game cards.
    window.__pg77DeferredInstall = e;
  });
  window.addEventListener("appinstalled", function () {
    window.__pg77DeferredInstall = null;
    var b = document.getElementById("pg77-install-fab"); if (b) b.remove();
  });
})();
