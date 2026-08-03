/* =========================================================
   FLING77 Home Lobby — freecredit.js  (เครดิตฟรีรายวัน) — built on core
   ---------------------------------------------------------
   GET  /member/free-credit/status -> { amount, claimedToday }
   POST /member/free-credit/claim  -> { claimed, amount, walletBalance }
   expose window.PG77_FREECREDIT.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_FREECREDIT] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null;

  var LABEL = 'color:#8b93a4;font-size:13px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }

  function render(d) {
    var g = ui.gold();
    var amount = num(d.amount);
    var claimed = !!d.claimedToday;
    var canClaim = amount > 0 && !claimed;

    var body = ui.head("เครดิตฟรี") +
      '<div style="text-align:center;margin:8px 0 18px">' +
        '<div style="font-size:40px">🎁</div>' +
        '<div style="' + LABEL + ';margin-top:6px">เครดิตฟรีรายวัน</div>' +
        '<div style="color:' + g + ';font-weight:800;font-size:38px;margin-top:2px">' + ui.baht(amount) + '</div>' +
      '</div>' +
      (amount <= 0
        ? '<div style="text-align:center;color:#8b93a4;padding:8px 0;font-size:14px">ยังไม่มีเครดิตฟรีให้รับตอนนี้</div>'
        : '<button data-fc-claim ' + (canClaim ? '' : 'disabled') + ' style="width:100%;border:0;border-radius:12px;padding:14px;' +
            'cursor:pointer;font-weight:700;font-size:15px;color:#1a1300;font-family:inherit;' +
            'opacity:' + (canClaim ? '1' : '0.5') + ';background:linear-gradient(180deg,' + g + ',' + g + 'cc)">' +
            (claimed ? 'วันนี้รับไปแล้ว' : 'รับเครดิตฟรี') + '</button>') +
      '<div data-fc-msg style="min-height:16px;font-size:13px;color:#ff8080;text-align:center;margin-top:8px"></div>' +
      (claimed
        ? '<div style="text-align:center;color:#2fb56b;font-size:14px;margin-top:4px">✓ รับเครดิตฟรีวันนี้แล้ว กลับมาใหม่พรุ่งนี้</div>'
        : '');

    m.setBody(body);
    var btn = m.panel.querySelector("[data-fc-claim]");
    var msg = m.panel.querySelector("[data-fc-msg]");
    if (btn && canClaim) {
      btn.addEventListener("click", function () {
        btn.disabled = true; btn.style.opacity = "0.6"; btn.textContent = "กำลังรับ…";
        if (msg) msg.textContent = "";
        api.post("/member/free-credit/claim", {}).then(function () {
          ui.toast("รับเครดิตฟรีแล้ว");
          if (api.refreshWallet) api.refreshWallet();
          return reload();
        }).catch(function (err) {
          btn.disabled = false; btn.style.opacity = "1"; btn.textContent = "รับเครดิตฟรี";
          if (msg) msg.textContent = (err && err.message) || "รับเครดิตฟรีไม่สำเร็จ";
        });
      });
    }
  }

  function reload() {
    return api.get("/member/free-credit/status").then(render).catch(function (err) {
      m.setBody(ui.head("เครดิตฟรี") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("เครดิตฟรี") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "เครดิตฟรี", icon: "🎁", group: "รายได้", order: 40 };
  window.PG77_FREECREDIT = feature;
  if (PG77.features) PG77.features.register("freecredit", feature);
})();
