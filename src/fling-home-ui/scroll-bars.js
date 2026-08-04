/* แถบบน-ล่าง: จางพื้นตอนเลื่อน พอหยุดเข้มคืน (เฉพาะพื้นแถบ)
   Moved out of index.html to satisfy a strict CSP (no inline scripts). */
(function () {
  var bars = [document.querySelector(".app-header"), document.querySelector(".app-footer")].filter(Boolean);
  if (!bars.length) return;
  var t = null;
  window.addEventListener("scroll", function () {
    bars.forEach(function (b) { b.classList.add("is-scrolling"); });
    if (t) clearTimeout(t);
    t = setTimeout(function () {
      bars.forEach(function (b) { b.classList.remove("is-scrolling"); });
    }, 220);
  }, { passive: true });
})();
