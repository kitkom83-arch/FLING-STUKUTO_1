/* =========================================================
   FLING77 Home Lobby — turnover.js  (เงื่อนไขโบนัส / turnover) — built on core
   ---------------------------------------------------------
   GET /wallet/turnover -> { hasActive, requiredTotal, currentTotal, remaining,
                             requirements[{ id, label, required, current, remaining,
                                            status, promotionId }] }
   expose window.PG77_TURNOVER.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_TURNOVER] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null;

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:14px 16px;margin-bottom:12px';
  var LABEL = 'color:#8b93a4;font-size:13px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }

  function bar(current, required) {
    var pct = required > 0 ? Math.min(100, Math.round((current / required) * 100)) : 100;
    return '<div style="height:10px;background:#0b0e14;border-radius:6px;overflow:hidden;margin:8px 0 4px">' +
      '<div style="height:100%;width:' + pct + '%;background:linear-gradient(90deg,' + ui.gold() + ',' + ui.gold() + 'aa)"></div>' +
      '</div><div style="' + LABEL + ';text-align:right">' + pct + '%</div>';
  }

  function reqRow(r) {
    var required = num(r.required != null ? r.required : r.requiredTotal);
    var current = num(r.current != null ? r.current : r.currentTotal);
    var remaining = num(r.remaining != null ? r.remaining : Math.max(0, required - current));
    var done = r.status === "completed" || remaining <= 0;
    return '<div style="' + CARD + '">' +
      '<div style="display:flex;justify-content:space-between;align-items:center">' +
        '<span style="color:#e7edf6;font-weight:600;font-size:14px">' + ui.esc(r.label || "เงื่อนไขโบนัส") + '</span>' +
        '<span style="color:' + (done ? '#2fb56b' : ui.gold()) + ';font-size:12px;font-weight:700">' +
          (done ? '✓ ครบแล้ว' : 'กำลังทำ') + '</span>' +
      '</div>' +
      bar(current, required) +
      '<div style="display:flex;justify-content:space-between;' + LABEL + ';margin-top:4px">' +
        '<span>ทำแล้ว ' + ui.baht(current) + '</span>' +
        '<span>เป้า ' + ui.baht(required) + '</span></div>' +
      (done ? '' : '<div style="' + LABEL + ';margin-top:2px">เหลืออีก <b style="color:' + ui.gold() + '">' + ui.baht(remaining) + '</b></div>') +
      '</div>';
  }

  function render(d) {
    d = d || {};
    var body = ui.head("เงื่อนไขโบนัส (Turnover)");
    if (!d.hasActive) {
      body += '<div style="text-align:center;color:#8b93a4;padding:20px 0;font-size:14px">' +
        '🎉 ไม่มีเงื่อนไขโบนัสค้างอยู่<br>ถอนเงินได้ตามปกติ</div>';
      m.setBody(body);
      return;
    }
    var reqs = (d.requirements && d.requirements.length) ? d.requirements : [{
      label: "ยอดเทิร์นโอเวอร์รวม", required: d.requiredTotal, current: d.currentTotal, remaining: d.remaining, status: null
    }];
    body += '<div style="' + LABEL + ';margin-bottom:10px">ต้องทำยอดเล่นให้ครบก่อนจึงถอนได้</div>';
    body += reqs.map(reqRow).join("");
    m.setBody(body);
  }

  function reload() {
    return api.get("/wallet/turnover").then(render).catch(function (err) {
      m.setBody(ui.head("เงื่อนไขโบนัส (Turnover)") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("เงื่อนไขโบนัส (Turnover)") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "เงื่อนไขโบนัส", icon: "📊", group: "บัญชี", order: 60 };
  window.PG77_TURNOVER = feature;
  if (PG77.features) PG77.features.register("turnover", feature);
})();
