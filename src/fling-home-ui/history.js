/* =========================================================
   FLING77 Home Lobby — history.js  (ประวัติถอนเงิน) — built on core
   ---------------------------------------------------------
   เปิดแผงประวัติการถอน:
     GET /withdrawals  -> รายการถอนของฉัน (ล่าสุดก่อน)
     แสดง: จำนวนเงิน / สถานะ / วันเวลา / บัญชีปลายทาง / รหัสรายการ

   ใช้ shared runtime ทั้งหมดจาก window.PG77 (core.js)
   expose window.PG77_HISTORY.openWithdrawals()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_HISTORY] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui, data = PG77.data;

  var m = null;

  function fmtDate(v) {
    if (!v) return "";
    try {
      var d = new Date(v);
      if (isNaN(d.getTime())) return String(v);
      return d.toLocaleString("th-TH", {
        day: "2-digit", month: "2-digit", year: "2-digit",
        hour: "2-digit", minute: "2-digit"
      });
    } catch (e) { return String(v); }
  }

  function maskNo(no) {
    var s = String(no || "");
    if (s.length <= 4) return s;
    return s.slice(0, 3).replace(/./g, "•") + s.slice(-4);
  }

  function rowHtml(w) {
    var acct = w.userBankAccount || {};
    var acctText = acct.bankCode
      ? data.bankLabel(acct.bankCode) + " · " + maskNo(acct.accountNumberMasked || acct.accountNumber)
      : "-";
    var txid = w.transactionId || w.id || "";
    return '<div style="background:#0f131c;border:1px solid #232a3a;border-radius:12px;' +
      'padding:12px 14px;margin-bottom:8px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px">' +
          '<div style="color:#fff;font-weight:700;font-size:16px">' + ui.baht(w.amount) + '</div>' +
          data.statusBadge(w.status) +
        '</div>' +
        '<div style="color:#8b93a4;font-size:13px;margin-top:6px">' + ui.esc(acctText) + '</div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;' +
          'color:#5f6a7d;font-size:12px;margin-top:4px">' +
          '<span>' + ui.esc(fmtDate(w.createdAt)) + '</span>' +
          (txid ? '<span>#' + ui.esc(String(txid)) + '</span>' : '') +
        '</div>' +
      '</div>';
  }

  function render(rows) {
    var body = ui.head("ประวัติถอนเงิน");
    if (!rows || !rows.length) {
      body += '<div style="text-align:center;color:#8b93a4;padding:22px 0;font-size:14px">ยังไม่มีรายการถอน</div>';
    } else {
      body += rows.map(rowHtml).join("");
    }
    m.setBody(body);
  }

  function reload() {
    return api.get("/withdrawals").then(function (rows) {
      var list = Array.isArray(rows) ? rows : (rows && rows.items) || [];
      render(list);
    }).catch(function (err) {
      m.setBody(ui.head("ประวัติถอนเงิน") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function openWithdrawals() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("ประวัติถอนเงิน") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: openWithdrawals, openWithdrawals: openWithdrawals, reload: reload, title: "ประวัติถอน", icon: "📜", group: "บัญชี", order: 20 };
  window.PG77_HISTORY = feature;
  if (PG77.features) PG77.features.register("history", feature);
})();
