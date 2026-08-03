/* =========================================================
   FLING77 Home Lobby — status-card.js  (การ์ดสถานะลูกค้าปัจจุบัน)
   ---------------------------------------------------------
   วางใต้ปุ่ม Promo/VIP/กงล้อ (.promo-pills) แล้วดันเมนู CASINO ลง
   แสดง: เงินสด / แต้ม / เงินหลังหักโบนัส / โปรที่ใช้อยู่ / ยอดเทิร์นก่อนถอน
   ข้อมูลจริงเมื่อล็อกอิน (PG77_API.wallet + /wallet/turnover + /member/points);
   ยังไม่ล็อกอิน / ต่อ API ไม่ได้ -> โชว์ค่าตัวอย่าง (demo) ให้การ์ดดูครบ
   expose window.PG77_STATUS.refresh()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { return; }
  var ui = PG77.ui, api = PG77.api;

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }
  function baht(n) { return ui.baht(num(n)); }

  var DEMO = {
    cash: 1250.00,
    points: 320,
    afterBonus: 850.00,
    promo: "โบนัสต้อนรับ 100%",
    turnoverCurrent: 3600,
    turnoverTarget: 6000
  };

  function ensureMount() {
    var sidebar = document.querySelector(".sidebar");
    if (!sidebar) return null;
    var card = sidebar.querySelector("#statusCard");
    if (card) return card;
    card = ui.el('<div class="status-card" id="statusCard"></div>');
    var pills = sidebar.querySelector(".promo-pills");
    if (pills && pills.nextSibling) sidebar.insertBefore(card, pills.nextSibling);
    else if (pills) sidebar.insertBefore(card, pills.nextElementSibling);
    else sidebar.insertBefore(card, sidebar.firstChild);
    return card;
  }

  function bar(cur, target) {
    var pct = target > 0 ? Math.min(100, Math.round((cur / target) * 100)) : 100;
    return '<div class="sc-turn">' +
      '<div class="sc-turn-top">' +
        '<span>ยอดเทิร์นก่อนถอน</span>' +
        '<span class="sc-turn-pct">' + pct + '%</span>' +
      '</div>' +
      '<div class="sc-bar"><div class="sc-bar-fill" style="width:' + pct + '%"></div></div>' +
      '<div class="sc-turn-sub">ทำแล้ว ' + baht(cur) + ' / เป้า ' + baht(target) + '</div>' +
    '</div>';
  }

  function row(icon, label, value, cls) {
    return '<div class="sc-row">' +
      '<span class="sc-ic">' + icon + '</span>' +
      '<span class="sc-label">' + ui.esc(label) + '</span>' +
      '<span class="sc-val ' + (cls || "") + '">' + value + '</span>' +
    '</div>';
  }

  function render(d, isDemo) {
    var card = ensureMount();
    if (!card) return;
    var turnCur = num(d.turnoverCurrent), turnTgt = num(d.turnoverTarget);
    var hasTurn = turnTgt > 0;
    var html =
      '<div class="sc-head">' +
        '<span class="sc-title">สถานะบัญชี</span>' +
        (isDemo ? '<span class="sc-demo">ตัวอย่าง</span>' : '<span class="sc-live">●</span>') +
      '</div>' +
      row("💵", "เงินสด", baht(d.cash), "sc-cash") +
      row("⭐", "แต้มสะสม", num(d.points).toLocaleString("en-US"), "sc-points") +
      row("🎁", "เงินหลังหักโบนัส", baht(d.afterBonus)) +
      row("🏷️", "โปรที่ใช้อยู่", ui.esc(d.promo || "ไม่มี"), "sc-promo") +
      (hasTurn
        ? bar(turnCur, turnTgt)
        : '<div class="sc-turn sc-turn-none">✓ ไม่มีเงื่อนไขเทิร์น ถอนได้เลย</div>');
    card.innerHTML = html;
  }

  function pickWallet() {
    var w = (window.PG77_API && window.PG77_API.wallet) || {};
    var cash = w.cashBalance != null ? w.cashBalance : (w.balance != null ? w.balance : 0);
    var bonus = w.bonusBalance != null ? w.bonusBalance : (w.bonus != null ? w.bonus : 0);
    var afterBonus = w.withdrawableBalance != null ? w.withdrawableBalance
      : (w.withdrawable != null ? w.withdrawable : Math.max(0, num(cash) - num(bonus)));
    var points = w.points != null ? w.points : (w.point != null ? w.point : null);
    return { cash: cash, bonus: bonus, afterBonus: afterBonus, points: points };
  }

  function activePromoName() {
    var list = (window.PG77_API && window.PG77_API.promotions) || [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p && (p.active || p.claimed || p.isActive || p.status === "active")) {
        return p.title || p.name || null;
      }
    }
    return null;
  }

  function loadReal() {
    var w = pickWallet();
    var data = {
      cash: w.cash, points: w.points != null ? w.points : 0,
      afterBonus: w.afterBonus, promo: null,
      turnoverCurrent: 0, turnoverTarget: 0
    };
    // ดึงเทิร์น + โปรที่ใช้อยู่จากเงื่อนไขโบนัส
    return api.get("/wallet/turnover").then(function (t) {
      t = t || {};
      data.turnoverCurrent = num(t.currentTotal);
      data.turnoverTarget = num(t.requiredTotal);
      if (t.hasActive && t.requirements && t.requirements.length) {
        data.promo = t.requirements[0].label || null;
      }
      if (!data.promo) data.promo = activePromoName();
      // points สำรองจาก /member/points ถ้า wallet ไม่มี
      if (data.points == null || data.points === 0) {
        return api.get("/member/points").then(function (p) {
          p = p || {};
          data.points = num(p.balance != null ? p.balance : (p.points != null ? p.points : p.total));
          render(data, false);
        }).catch(function () { render(data, false); });
      }
      render(data, false);
    }).catch(function () {
      if (!data.promo) data.promo = activePromoName();
      render(data, false);
    });
  }

  function refresh() {
    if (api.isMember()) return loadReal();
    render(DEMO, true);
    return Promise.resolve();
  }

  function boot() {
    render(DEMO, true);                 // โชว์ทันที (กันหน้าโล่ง)
    if (window.PG77_API && window.PG77_API.ready) {
      window.PG77_API.ready.then(function () { refresh(); });
    } else {
      refresh();
    }
  }

  window.PG77_STATUS = { refresh: refresh, render: render };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
