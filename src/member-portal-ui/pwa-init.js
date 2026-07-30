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
    btn.type = "button";
    btn.innerHTML = "⬇️ ติดตั้งแอป PG77";
    btn.setAttribute("style", [
      "position:fixed", "left:50%", "transform:translateX(-50%)",
      "bottom:calc(84px + env(safe-area-inset-bottom,0))", "z-index:9999",
      "padding:11px 20px", "border:none", "border-radius:999px",
      "background:linear-gradient(135deg,#c6f24a,#8fd42f)", "color:#0a1420",
      "font-family:'Kanit',sans-serif", "font-weight:700", "font-size:14px",
      "box-shadow:0 8px 24px rgba(0,0,0,.45)", "cursor:pointer",
      "display:flex", "align-items:center", "gap:6px"
    ].join(";"));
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

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    window.__pg77DeferredInstall = e;
    // Only prompt on the standalone browser (not already installed).
    if (!window.matchMedia("(display-mode: standalone)").matches) pg77ShowInstallButton();
  });
  window.addEventListener("appinstalled", function () {
    window.__pg77DeferredInstall = null;
    var b = document.getElementById("pg77-install-fab"); if (b) b.remove();
  });
})();
