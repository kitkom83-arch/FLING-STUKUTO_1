/* =========================================================
   FLING77 Home Lobby — rewards.js  (คลังรางวัล/มาสคอต) — built on core
   ---------------------------------------------------------
   GET /member/rewards/summary -> { couponCount, boxCount, diamondBalance,
                                    pendingRewardCount, supportedTypes[] }
   GET /member/rewards         -> { rewards[{id,type,amount,label,status,createdAt}] }
   GET /member/rewards/history -> { history[...] }
   expose window.PG77_REWARDS.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_REWARDS] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null, tab = "current";

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:14px 16px;margin-bottom:10px';
  var LABEL = 'color:#8b93a4;font-size:13px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }
  function fmt(n) { return num(n).toLocaleString("en-US"); }
  function typeLabel(t) {
    return t === "coupon" ? "🎟️ คูปอง" : t === "box" ? "📦 กล่อง" : t === "diamond" ? "💎 เพชร" :
      t === "pending_reward" ? "⏳ รอดำเนินการ" : (t || "รางวัล");
  }
  function statusLabel(s) {
    return s === "available" ? "พร้อมใช้" : s === "pending" ? "รอดำเนินการ" : s === "used" ? "ใช้แล้ว" :
      s === "expired" ? "หมดอายุ" : (s || "");
  }
  function statusColor(s) {
    return s === "available" ? "#2fb56b" : s === "pending" ? "#f5b301" : "#8b93a4";
  }

  function statBox(label, value, color) {
    return '<div style="flex:1;min-width:0;text-align:center;background:#0f131c;border:1px solid #232a3a;' +
      'border-radius:12px;padding:12px 6px">' +
      '<div style="color:' + (color || '#e7edf6') + ';font-weight:800;font-size:20px">' + ui.esc(value) + '</div>' +
      '<div style="' + LABEL + ';margin-top:2px">' + ui.esc(label) + '</div></div>';
  }

  function rewardRow(r) {
    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;' + CARD + '">' +
      '<div style="min-width:0">' +
        '<div style="color:#e7edf6;font-size:14px;font-weight:600">' + ui.esc(typeLabel(r.type)) + '</div>' +
        '<div style="' + LABEL + '">' + ui.esc(r.label || "") + '</div>' +
      '</div>' +
      '<div style="text-align:right;white-space:nowrap">' +
        (num(r.amount) ? '<div style="color:' + ui.gold() + ';font-weight:700">' + fmt(r.amount) + '</div>' : '') +
        '<div style="font-size:12px;color:' + statusColor(r.status) + '">' + ui.esc(statusLabel(r.status)) + '</div>' +
      '</div></div>';
  }

  function tabBtn(id, text) {
    var on = tab === id;
    return '<button data-tab="' + id + '" style="flex:1;border:0;border-radius:10px;padding:9px;cursor:pointer;' +
      'font-weight:700;font-size:13px;font-family:inherit;' +
      (on ? 'background:' + ui.gold() + ';color:#1a1300' : 'background:#0f131c;color:#8b93a4;border:1px solid #232a3a') +
      '">' + text + '</button>';
  }

  function render(res) {
    var s = res.summary || {};
    var rows = tab === "current" ? (res.rewards || []) : (res.history || []);
    var g = ui.gold();

    var list = rows.length
      ? rows.map(rewardRow).join("")
      : '<div style="text-align:center;color:#8b93a4;padding:18px 0;font-size:14px">' +
        (tab === "current" ? "ยังไม่มีรางวัลในคลัง" : "ยังไม่มีประวัติรางวัล") + '</div>';

    m.setBody(ui.head("คลังรางวัล") +
      '<div style="display:flex;gap:8px;margin-bottom:10px">' +
        statBox("เพชร", fmt(s.diamondBalance), g) +
        statBox("คูปอง", fmt(s.couponCount)) +
        statBox("กล่อง", fmt(s.boxCount)) +
        statBox("รอรับ", fmt(s.pendingRewardCount), "#f5b301") +
      '</div>' +
      '<div style="display:flex;gap:8px;margin-bottom:10px">' +
        tabBtn("current", "รางวัลของฉัน") + tabBtn("history", "ประวัติ") +
      '</div>' +
      list);
    wire();
  }

  function wire() {
    m.panel.querySelectorAll("[data-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        tab = btn.getAttribute("data-tab");
        reload();
      });
    });
  }

  function reload() {
    return Promise.all([
      api.get("/member/rewards/summary").catch(function () { return {}; }),
      api.get("/member/rewards").catch(function () { return { rewards: [] }; }),
      api.get("/member/rewards/history").catch(function () { return { history: [] }; })
    ]).then(function (r) {
      render({ summary: r[0], rewards: (r[1] && r[1].rewards) || [], history: (r[2] && r[2].history) || [] });
    }).catch(function (err) {
      m.setBody(ui.head("คลังรางวัล") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    tab = "current";
    m = ui.modal(ui.head("คลังรางวัล") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "คลังรางวัล", icon: "🏅", group: "ความสนุก", order: 50 };
  window.PG77_REWARDS = feature;
  if (PG77.features) PG77.features.register("rewards", feature);
})();
