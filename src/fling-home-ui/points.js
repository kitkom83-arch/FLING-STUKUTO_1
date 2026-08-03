/* =========================================================
   FLING77 Home Lobby — points.js  (พอยต์รีวอร์ด/รับแต้ม) — built on core
   ---------------------------------------------------------
   GET  /member/point-rewards/status -> { enabled, rows[{ id, name, rewardType,
                                          amount, intervalMinutes, canClaim,
                                          nextClaimInSeconds }] }
   POST /member/point-rewards/claim  { rowId }
   expose window.PG77_POINTS.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_POINTS] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null;

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:14px 16px;margin-bottom:10px';
  var LABEL = 'color:#8b93a4;font-size:13px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }
  function rewardLabel(t) {
    return t === "diamond" ? "💎 เพชร" : t === "point" ? "⭐ แต้ม" : t === "credit" ? "เครดิต" : (t || "");
  }
  function countdown(sec) {
    var s = Math.max(0, num(sec));
    var h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60);
    if (h > 0) return h + " ชม. " + mi + " น.";
    if (mi > 0) return mi + " นาที";
    return s + " วิ";
  }

  function card(r) {
    var g = ui.gold();
    var can = !!r.canClaim;
    return '<div style="' + CARD + '">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
        '<span style="color:#e7edf6;font-weight:700;font-size:15px">' + ui.esc(r.name || "รับแต้ม") + '</span>' +
        '<span style="color:' + g + ';font-weight:800;font-size:16px">+' + num(r.amount) + ' ' + ui.esc(rewardLabel(r.rewardType)) + '</span>' +
      '</div>' +
      '<button data-claim="' + ui.esc(r.id) + '" ' + (can ? '' : 'disabled') +
        ' style="width:100%;border:0;border-radius:10px;padding:12px;cursor:pointer;font-weight:700;font-size:14px;' +
        'color:#1a1300;font-family:inherit;opacity:' + (can ? '1' : '0.5') + ';' +
        'background:linear-gradient(180deg,' + g + ',' + g + 'cc)">' +
        (can ? 'รับเลย' : 'รับได้อีกใน ' + countdown(r.nextClaimInSeconds)) + '</button>' +
      '</div>';
  }

  function render(d) {
    if (d.enabled === false) {
      m.setBody(ui.head("รับแต้ม / เพชร") +
        '<div style="text-align:center;color:#8b93a4;padding:20px 0;font-size:14px">ระบบรับแต้มปิดใช้งานอยู่</div>');
      return;
    }
    var rows = d.rows || [];
    var list = rows.length
      ? rows.map(card).join("")
      : '<div style="text-align:center;color:#8b93a4;padding:18px 0;font-size:14px">ยังไม่มีรายการรับแต้มตอนนี้</div>';

    m.setBody(ui.head("รับแต้ม / เพชร") +
      '<div style="' + LABEL + ';text-align:center;margin-bottom:12px">รับแต้ม/เพชรฟรีตามรอบเวลา แล้วนำไปแลกของในร้านค้า</div>' +
      list +
      '<div data-msg style="min-height:16px;font-size:13px;color:#ff8080;text-align:center;margin-top:6px"></div>');
    wire();
  }

  function wire() {
    var p = m.panel;
    var msg = p.querySelector("[data-msg]");
    p.querySelectorAll("[data-claim]").forEach(function (btn) {
      if (btn.disabled) return;
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-claim");
        btn.disabled = true; btn.style.opacity = "0.6"; btn.textContent = "กำลังรับ…";
        if (msg) msg.textContent = "";
        api.post("/member/point-rewards/claim", { rowId: id }).then(function () {
          ui.toast("รับแต้มแล้ว");
          if (api.refreshWallet) api.refreshWallet();
          return reload();
        }).catch(function (err) {
          if (msg) msg.textContent = (err && err.message) || "รับแต้มไม่สำเร็จ";
          reload();
        });
      });
    });
  }

  function reload() {
    return api.get("/member/point-rewards/status").then(render).catch(function (err) {
      m.setBody(ui.head("รับแต้ม / เพชร") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("รับแต้ม / เพชร") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "รับแต้ม / เพชร", icon: "💎", group: "ความสนุก", order: 20 };
  window.PG77_POINTS = feature;
  if (PG77.features) PG77.features.register("points", feature);
})();
