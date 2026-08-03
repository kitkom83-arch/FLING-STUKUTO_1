/* =========================================================
   FLING / PG77 — bind V1 real data onto the Home Lobby preview
   -----------------------------------------------------------
   ทำงานหลัง app.js (mock วาดเสร็จก่อน = เห็นทันที) แล้วรอ
   PG77_API.ready; ถ้าต่อ V1 ได้ -> เขียนทับด้วยข้อมูลจริง
   (เกม / ยอดเครดิต / โปรโมชั่น / คลิกเข้าเล่นเกมจริง).
   ถ้าต่อไม่ได้ -> ไม่ทำอะไร ปล่อย mock เดิมไว้.

   แยกอิสระ: ไม่แตะ app.js / index.html โครงเดิม.
   ========================================================= */
(function () {
  "use strict";

  if (!window.PG77_API) return;

  var GRADS = [
    "linear-gradient(160deg,#12324a,#0a2231)",
    "linear-gradient(160deg,#3a2140,#180c22)",
    "linear-gradient(160deg,#123a2a,#07231a)",
    "linear-gradient(160deg,#3a2a12,#231607)",
    "linear-gradient(160deg,#122a3a,#071823)",
    "linear-gradient(160deg,#2a1230,#170722)",
    "linear-gradient(160deg,#1a3a12,#0e2307)",
    "linear-gradient(160deg,#3a1220,#230711)"
  ];
  function grad(i) { return GRADS[i % GRADS.length]; }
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

  var CAT_EMOJI = { slot: "🎰", live: "🎥", fishing: "🐟", card: "🃏", lotto: "🎫", sport: "⚽", other: "🎮" };

  /* ---------- toast (เบา ๆ ไม่พึ่ง CSS เดิม) ---------- */
  function toast(msg) {
    var t = el('<div style="position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:9999;' +
      'background:rgba(6,17,28,.96);color:#fff;border:1px solid rgba(167,217,59,.4);' +
      'padding:12px 18px;border-radius:12px;font-family:Kanit,sans-serif;font-size:14px;' +
      'box-shadow:0 8px 30px rgba(0,0,0,.5);max-width:88vw;text-align:center">' + esc(msg) + "</div>");
    document.body.appendChild(t);
    setTimeout(function () { t.style.transition = "opacity .4s"; t.style.opacity = "0"; }, 2200);
    setTimeout(function () { t.remove(); }, 2700);
  }

  /* ---------- game card (real) ---------- */
  function gameCardHtml(g, i) {
    var hasImg = !!g.thumbnail;
    var bg = hasImg
      ? "background-image:url('" + esc(g.thumbnail) + "');background-size:cover;background-position:center"
      : "background:" + grad(i);
    var badge = g.badge ? '<span class="game-card__hot">' + esc(g.badge) + "</span>" : "";
    var icon = hasImg ? "" : "<span>" + (CAT_EMOJI[g.category] || "🎮") + "</span>";
    return (
      '<button class="game-card" style="' + bg + '" ' +
      'data-vendor="' + esc(g.vendorCode) + '" data-game="' + esc(g.gameCode) + '">' +
      badge + icon +
      '<span class="game-card__name">' + esc(g.name) + "</span></button>"
    );
  }

  function fillGameGrid(id, games) {
    var wrap = document.getElementById(id);
    if (!wrap || !games.length) return;
    wrap.innerHTML = "";
    games.forEach(function (g, i) { wrap.appendChild(el(gameCardHtml(g, i))); });
  }

  /* ---------- bind: game grids + jackpot rail ---------- */
  function bindGames(api) {
    var all = api.games || [];
    if (!all.length) return;

    var slots = all.filter(function (g) { return g.category === "slot"; });
    var pool = slots.length ? slots : all;

    // Slots grid — เอาที่มีรูปก่อน (สวยกว่า)
    var withImg = pool.filter(function (g) { return g.thumbnail; });
    var slotPick = (withImg.length >= 12 ? withImg : pool).slice(0, 18);
    fillGameGrid("slotsGrid", slotPick);

    // New releases — สุ่มอีกชุดจากทั้งหมด (ท้าย ๆ ของ catalog)
    var newPick = all.filter(function (g) { return g.thumbnail; }).slice(-12);
    if (!newPick.length) newPick = all.slice(-12);
    fillGameGrid("newGrid", newPick);

    // Jackpot rail — เกมเด่นที่มีรูป
    var rail = document.getElementById("jackpotRail");
    if (rail && withImg.length) {
      rail.innerHTML = "";
      withImg.slice(0, 12).forEach(function (g, i) {
        var amt = "฿" + Math.floor(5000 + Math.random() * 90000).toLocaleString("th-TH");
        rail.appendChild(el(
          '<div class="rail-card" style="background-image:url(\'' + esc(g.thumbnail) + '\');' +
          'background-size:cover;background-position:center" ' +
          'data-vendor="' + esc(g.vendorCode) + '" data-game="' + esc(g.gameCode) + '">' +
          '<div class="rail-card__jp">JACKPOT</div>' +
          '<div class="rail-card__amt">' + amt + "</div></div>"
        ));
      });
    }
  }

  /* ---------- bind: balance + profile ---------- */
  function bindMember(api) {
    if (!api.isMember) return;

    var amt = document.querySelector(".balance__amt");
    if (amt && api.wallet) {
      var bal = api.wallet.balance != null ? api.wallet.balance
        : (api.wallet.cashBalance != null ? api.wallet.cashBalance : 0);
      amt.textContent = baht(bal);
    }

    if (api.me) {
      var nameEl = document.querySelector(".profile__name");
      if (nameEl) {
        var nm = api.me.username || api.me.displayName || api.me.phone || "สมาชิก";
        nameEl.textContent = nm;
      }
    }
  }

  /* ---------- bind: promotions -> top pills ---------- */
  function bindPromotions(api) {
    var promos = api.promotions || [];
    if (!promos.length) return;
    var pills = document.getElementById("topPills");
    if (!pills) return;

    // แทรกโปรจริงไว้ต้นแถว (คงปุ่มเดิมไว้ด้านหลัง)
    promos.slice(0, 4).forEach(function (p, i) {
      var title = p.title || p.name || (p.metadata && p.metadata.title) || "โปรโมชั่น";
      var cls = i === 0 ? "pill pill--gold" : "pill";
      var pill = el('<button class="' + cls + '"><i class="ph-fill ph-gift"></i> ' + esc(title) + "</button>");
      pills.insertBefore(pill, pills.firstChild);
    });
  }

  /* ---------- click a game card/rail -> launch real ---------- */
  function bindLaunch(api) {
    document.addEventListener("click", function (e) {
      var node = e.target.closest("[data-vendor][data-game]");
      if (!node) return;
      e.preventDefault();
      var vendor = node.getAttribute("data-vendor");
      var game = node.getAttribute("data-game");
      if (!vendor || !game) return;

      if (!api.isMember) {
        toast("เข้าสู่ระบบก่อนเข้าเล่นเกม");
        return;
      }
      toast("กำลังเข้าเกม…");
      api.launchGame(vendor, game)
        .then(function (url) { window.location.href = url; })
        .catch(function (err) { toast(err.message || "เข้าเกมไม่สำเร็จ"); });
    });
  }

  /* ---------- site branding (logo / name) ---------- */
  function bindSite(api) {
    var s = api.site;
    if (!s) return;
    var name = s.siteName || (s.metadata && s.metadata.siteName);
    if (name) {
      var brand = document.querySelector(".brand__name");
      if (brand) brand.textContent = name;
    }
  }

  /* ---------- go ---------- */
  window.PG77_API.ready.then(function (api) {
    if (!api.isLive) {
      console.info("[PG77] โหมด mock (ยังไม่ได้ต่อ V1)");
      return;
    }
    console.info("[PG77] ต่อ V1 สำเร็จ · เกม " + (api.games || []).length + " · member=" + api.isMember);
    bindSite(api);
    bindGames(api);
    bindMember(api);
    bindPromotions(api);
    bindLaunch(api);
  });
})();
