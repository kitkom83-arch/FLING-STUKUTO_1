/* =========================================================
   FLING77 Home Lobby — bind V1 real data onto THIS page
   ---------------------------------------------------------
   ทำงานหลัง app.js (mock ขึ้นก่อน = เห็นทันที) แล้วรอ
   PG77_API.ready; ถ้าต่อ V1 ได้ -> เขียนทับด้วยข้อมูลจริง
   (เกม / ยอดเครดิต / ชื่อสมาชิก / คลิกเข้าเล่นเกมจริง).
   ถ้าต่อไม่ได้ -> ไม่ทำอะไร ปล่อย mock เดิม.

   ผูกกับ id/class ของหน้า /fling-home:
     #balance (.wallet-amount), .user-pill span, #gameGrid, .brand-name
   ========================================================= */
(function () {
  "use strict";

  if (!window.PG77_API) return;

  var GRADS = [
    "#2f7bd6, #103a6b", "#c98a2e, #6e3a12", "#3fb56b, #176b3a",
    "#e05fb0, #7a1f6b", "#4aa0d6, #163a6b", "#2a2f3a, #101014"
  ];
  function grad(i) { return "linear-gradient(160deg, " + GRADS[i % GRADS.length] + ")"; }

  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstElementChild; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function baht(n) {
    var v = Number(n || 0);
    return "฿" + v.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function toast(msg) {
    var t = el('<div style="position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:9999;' +
      'background:rgba(11,13,18,.96);color:#fff;border:1px solid rgba(245,179,1,.5);' +
      'padding:12px 18px;border-radius:12px;font-family:Kanit,sans-serif;font-size:14px;' +
      'box-shadow:0 8px 30px rgba(0,0,0,.5);max-width:88vw;text-align:center">' + esc(msg) + "</div>");
    document.body.appendChild(t);
    setTimeout(function () { t.style.transition = "opacity .4s"; t.style.opacity = "0"; }, 2200);
    setTimeout(function () { t.remove(); }, 2700);
  }

  /* ---------- game cards (real) ---------- */
  function gameCardHtml(g, i) {
    var bg = g.thumbnail
      ? "background-image:url('" + esc(g.thumbnail) + "');background-size:cover;background-position:center"
      : "background:" + grad(i);
    return (
      '<div class="game-card" style="' + bg + '" ' +
      'data-vendor="' + esc(g.vendorCode) + '" data-game="' + esc(g.gameCode) + '">' +
      esc(g.name) + "</div>"
    );
  }

  function bindGames(api) {
    var grid = document.getElementById("gameGrid");
    if (!grid || !api.games.length) return;
    var withImg = api.games.filter(function (g) { return g.thumbnail; });
    var pick = (withImg.length >= 6 ? withImg : api.games).slice(0, 18);
    grid.innerHTML = "";
    pick.forEach(function (g, i) { grid.appendChild(el(gameCardHtml(g, i))); });
  }

  /* ---------- balance + member name ---------- */
  function bindMember(api) {
    if (!api.isMember) return;

    var amt = document.getElementById("balance");
    if (amt && api.wallet) {
      var bal = api.wallet.balance != null ? api.wallet.balance
        : (api.wallet.cashBalance != null ? api.wallet.cashBalance : 0);
      amt.textContent = baht(bal);
    }

    if (api.me) {
      var pill = document.querySelector(".user-pill");
      if (pill) {
        var spans = pill.querySelectorAll("span");
        // โครง: [avatar, ชื่อ, caret] -> ตัวกลางคือชื่อ
        var nameEl = spans.length >= 2 ? spans[1] : null;
        if (nameEl) {
          nameEl.textContent = api.me.username || api.me.displayName || api.me.phone || "สมาชิก";
        }
      }
    }
  }

  /* ---------- brand / site name ---------- */
  function bindSite(api) {
    if (!api.site) return;
    var name = api.site.siteName || (api.site.metadata && api.site.metadata.siteName) || api.site.name;
    if (!name) return;
    var brand = document.querySelector(".brand-name");
    if (brand) brand.textContent = name;
  }

  /* ---------- click game -> launch real ---------- */
  function bindLaunch(api) {
    document.addEventListener("click", function (e) {
      var node = e.target.closest("[data-vendor][data-game]");
      if (!node) return;
      e.preventDefault();
      var vendor = node.getAttribute("data-vendor");
      var game = node.getAttribute("data-game");
      if (!vendor || !game) return;

      if (!api.isMember) { toast("เข้าสู่ระบบก่อนเข้าเล่นเกม"); return; }
      toast("กำลังเข้าเกม…");
      api.launchGame(vendor, game)
        .then(function (url) { window.location.href = url; })
        .catch(function (err) { toast(err.message || "เข้าเกมไม่สำเร็จ"); });
    });
  }

  window.PG77_API.ready.then(function (api) {
    if (!api.isLive) {
      console.info("[PG77] โหมด mock (ยังไม่ได้ต่อ V1)");
      return;
    }
    console.info("[PG77] ต่อ V1 สำเร็จ · เกม " + (api.games || []).length + " · member=" + api.isMember);
    bindSite(api);
    bindGames(api);
    bindMember(api);
    bindLaunch(api);
  });
})();
