/* =========================================================
   FLING77 Home Lobby — commission.js  (คอมมิชชั่น) — built on core
   ---------------------------------------------------------
   GET  /member/commission/status -> { enabled, name, basis, periodType,
                                       commissionPercent, tierRank, minPayout,
                                       downlineCount, base, commission, eligible,
                                       claimed, claimedAmount, rules }
   POST /member/commission/claim
   expose window.PG77_COMMISSION.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_COMMISSION] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null;

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:14px 16px;margin-bottom:10px';
  var LABEL = 'color:#8b93a4;font-size:13px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }
  function periodText(t) {
    return t === "daily" ? "รายวัน" : t === "weekly" ? "รายสัปดาห์" : t === "monthly" ? "รายเดือน" : (t || "");
  }
  function basisText(b) {
    return b === "loss" ? "ยอดเสียของทีม" : b === "deposit" ? "ยอดฝากของทีม" : b === "play" ? "ยอดเล่นของทีม" : (b || "");
  }

  function row(label, value, color) {
    return '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0">' +
      '<span style="' + LABEL + '">' + ui.esc(label) + '</span>' +
      '<span style="color:' + (color || '#e7edf6') + ';font-weight:700;font-size:15px">' + ui.esc(value) + '</span></div>';
  }

  function render(d) {
    var g = ui.gold();
    if (d.enabled === false) {
      m.setBody(ui.head("คอมมิชชั่น") +
        '<div style="text-align:center;color:#8b93a4;padding:20px 0;font-size:14px">ระบบคอมมิชชั่นปิดใช้งานอยู่</div>');
      return;
    }
    var commission = num(d.commission);
    var canClaim = d.eligible && !d.claimed && commission > 0;

    var statusLine = d.claimed
      ? '<div style="text-align:center;color:#2fb56b;font-size:14px;margin-top:4px">✓ รับคอมมิชชั่นรอบนี้แล้ว ' +
        (d.claimedAmount ? '(' + ui.baht(d.claimedAmount) + ')' : '') + '</div>'
      : (!d.eligible
          ? '<div style="text-align:center;color:#8b93a4;font-size:13px;margin-top:4px">ยังไม่ถึงเงื่อนไขรับคอมมิชชั่น' +
            (num(d.minPayout) ? ' (ขั้นต่ำ ' + ui.baht(d.minPayout) + ')' : '') + '</div>'
          : '');

    var body = ui.head("คอมมิชชั่น") +
      '<div style="text-align:center;margin-bottom:14px">' +
        '<div style="' + LABEL + '">คอมมิชชั่นรอบนี้ (' + ui.esc(periodText(d.periodType)) + ')</div>' +
        '<div style="color:' + g + ';font-weight:800;font-size:34px;margin-top:4px">' + ui.baht(commission) + '</div>' +
      '</div>' +
      '<div style="' + CARD + '">' +
        row("สมาชิกในทีม", num(d.downlineCount) + " คน") +
        row("ฐานคำนวณ (" + basisText(d.basis) + ")", ui.baht(d.base)) +
        row("อัตราคอมมิชชั่น", num(d.commissionPercent) + "%", g) +
        (d.tierRank ? row("ระดับขั้น", "Tier " + num(d.tierRank)) : "") +
      '</div>' +
      '<button data-cm-claim ' + (canClaim ? '' : 'disabled') + ' style="width:100%;border:0;border-radius:12px;padding:14px;' +
        'cursor:pointer;font-weight:700;font-size:15px;color:#1a1300;font-family:inherit;margin-top:4px;' +
        'opacity:' + (canClaim ? '1' : '0.5') + ';background:linear-gradient(180deg,' + g + ',' + g + 'cc)">' +
        (d.claimed ? 'รับแล้ว' : 'รับคอมมิชชั่น') + '</button>' +
      '<div data-cm-msg style="min-height:16px;font-size:13px;color:#ff8080;text-align:center;margin-top:6px"></div>' +
      statusLine +
      (d.rules ? '<div style="' + LABEL + ';margin-top:12px;line-height:1.6;white-space:pre-wrap">' + ui.esc(d.rules) + '</div>' : '');

    m.setBody(body);
    var btn = m.panel.querySelector("[data-cm-claim]");
    var msg = m.panel.querySelector("[data-cm-msg]");
    if (btn && canClaim) {
      btn.addEventListener("click", function () {
        btn.disabled = true; btn.style.opacity = "0.6"; btn.textContent = "กำลังรับ…";
        if (msg) msg.textContent = "";
        api.post("/member/commission/claim", {}).then(function () {
          ui.toast("รับคอมมิชชั่นแล้ว");
          if (api.refreshWallet) api.refreshWallet();
          return reload();
        }).catch(function (err) {
          btn.disabled = false; btn.style.opacity = "1"; btn.textContent = "รับคอมมิชชั่น";
          if (msg) msg.textContent = (err && err.message) || "รับคอมมิชชั่นไม่สำเร็จ";
        });
      });
    }
  }

  function reload() {
    return api.get("/member/commission/status").then(render).catch(function (err) {
      m.setBody(ui.head("คอมมิชชั่น") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("คอมมิชชั่น") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "คอมมิชชั่น", icon: "💵", group: "รายได้", order: 30 };
  window.PG77_COMMISSION = feature;
  if (PG77.features) PG77.features.register("commission", feature);
})();
