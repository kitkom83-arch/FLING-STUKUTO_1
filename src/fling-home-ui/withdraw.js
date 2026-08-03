/* =========================================================
   FLING77 Home Lobby — Withdraw (ถอนเงิน) — Stage 4
   ---------------------------------------------------------
   เปิดแผงถอนเงิน: โชว์ยอดคงเหลือ + เลือกบัญชีรับเงิน (เฉพาะบัญชีที่
   แอดมินอนุมัติแล้ว) + จำนวน (มีปุ่ม "ถอนทั้งหมด") + หมายเหตุ
   -> POST /withdrawals {user_bank_account_id, amount, note?}
   -> ยื่นคำขอสำเร็จ (รอแอดมินอนุมัติ) -> refresh ยอด #balance

   ปลอดภัย: ถ้ายังไม่มีบัญชี approved -> แจ้งให้รออนุมัติ; error จาก
   backend แสดงตรงๆ ไม่ทำหน้าพัง.
   expose window.PG77_WITHDRAW.open()
   ========================================================= */
(function () {
  "use strict";

  var TOKEN_KEY = "pg77_member_token";
  var SITE_CODE = window.PG77_SITE_CODE || "PG77";
  var GOLD = "#f5b301";

  var BANK_LABEL = {
    KBANK: "กสิกรไทย", SCB: "ไทยพาณิชย์", BBL: "กรุงเทพ", KTB: "กรุงไทย",
    BAY: "กรุงศรีอยุธยา", TTB: "ทหารไทยธนชาต", GSB: "ออมสิน", BAAC: "ธ.ก.ส.",
    KKP: "เกียรตินาคินภัทร", CIMB: "ซีไอเอ็มบี ไทย", TISCO: "ทิสโก้", UOB: "ยูโอบี",
    LHB: "แลนด์ แอนด์ เฮ้าส์", GHB: "อาคารสงเคราะห์", ISBT: "อิสลาม"
  };

  function apiBase() {
    if (window.PG77_API && window.PG77_API.base) return window.PG77_API.base;
    if (window.PG77_API_BASE) return String(window.PG77_API_BASE).replace(/\/$/, "");
    return (window.location.origin || "") + "/api";
  }
  function getToken() { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; } }
  function isMember() { return !!(getToken() && (!window.PG77_API || window.PG77_API.isMember !== false)); }

  function headers(json) {
    var h = { Accept: "application/json", "X-Site-Code": SITE_CODE };
    if (json) h["Content-Type"] = "application/json";
    var t = getToken(); if (t) h.Authorization = "Bearer " + t;
    return h;
  }
  function apiGet(path) {
    return fetch(apiBase() + path, { headers: headers(false), credentials: "omit" })
      .then(function (r) { return r.json().then(function (d) {
        if (!r.ok) { var e = new Error((d && (d.message || d.error)) || ("HTTP " + r.status)); e.status = r.status; throw e; }
        return d && (d.data !== undefined ? d.data : d);
      }); });
  }
  function apiPost(path, body) {
    return fetch(apiBase() + path, { method: "POST", headers: headers(true), credentials: "omit", body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (d) {
        if (!r.ok) { var e = new Error((d && (d.message || d.error)) || ("HTTP " + r.status)); e.status = r.status; throw e; }
        return d && (d.data !== undefined ? d.data : d);
      }); });
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstElementChild; }
  function baht(n) {
    var v = Number(n || 0);
    return "฿" + v.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function toast(msg) {
    var t = el('<div style="position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:10002;' +
      'background:rgba(11,13,18,.96);color:#fff;border:1px solid rgba(245,179,1,.5);' +
      'padding:12px 18px;border-radius:12px;font-family:Kanit,sans-serif;font-size:14px;' +
      'box-shadow:0 8px 30px rgba(0,0,0,.5);max-width:88vw;text-align:center">' + esc(msg) + "</div>");
    document.body.appendChild(t);
    setTimeout(function () { t.style.transition = "opacity .4s"; t.style.opacity = "0"; }, 2200);
    setTimeout(function () { t.remove(); }, 2700);
  }
  function acctLabel(a) {
    var b = BANK_LABEL[a.bankCode] || a.bankCode || "ธนาคาร";
    var no = a.accountNumberMasked || a.accountNumber || "";
    return b + " • " + no + (a.accountName ? " (" + a.accountName + ")" : "");
  }

  function refreshWallet() {
    return apiGet("/wallet").then(function (d) {
      var w = d && (d.wallet || d);
      var bal = w && (w.balance != null ? w.balance : (w.cashBalance != null ? w.cashBalance : null));
      if (window.PG77_API) window.PG77_API.wallet = w;
      var amt = document.getElementById("balance");
      if (amt && bal != null) amt.textContent = baht(bal);
      return bal;
    }).catch(function () {});
  }

  var overlay = null;
  function close() {
    if (overlay) { overlay.remove(); overlay = null; }
    document.removeEventListener("keydown", onKey);
  }
  function onKey(e) { if (e.key === "Escape") close(); }

  function shell(inner) {
    if (overlay) overlay.remove();
    overlay = el(
      '<div style="position:fixed;inset:0;z-index:10001;background:rgba(5,7,12,.72);' +
      'display:flex;align-items:center;justify-content:center;padding:20px;' +
      'font-family:Kanit,sans-serif;backdrop-filter:blur(3px)">' +
        '<div role="dialog" aria-modal="true" data-panel style="width:min(420px,94vw);max-height:92vh;overflow:auto;' +
        'background:linear-gradient(180deg,#12161f,#0b0e15);border:1px solid rgba(245,179,1,.35);' +
        'border-radius:18px;padding:24px 22px;box-shadow:0 24px 70px rgba(0,0,0,.6)">' + inner + '</div>' +
      '</div>'
    );
    overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });
    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKey);
    return overlay.querySelector("[data-panel]");
  }
  function head(title) {
    return '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">' +
      '<div style="font-weight:700;font-size:19px;color:#fff">' + esc(title) +
        ' <span style="color:' + GOLD + '">FLING77</span></div>' +
      '<button data-x style="background:none;border:0;color:#8b93a4;font-size:22px;cursor:pointer;line-height:1">✕</button>' +
    '</div>';
  }

  function open() {
    if (!isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    var panel = shell(head("ถอนเงิน") + '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    panel.querySelector("[data-x]").addEventListener("click", close);

    Promise.all([apiGet("/bank-accounts").catch(function () { return []; }), apiGet("/wallet").catch(function () { return null; })])
      .then(function (res) {
        var accts = Array.isArray(res[0]) ? res[0] : (res[0] && res[0].items) || [];
        var w = res[1] && (res[1].wallet || res[1]);
        var bal = w ? (w.balance != null ? w.balance : (w.cashBalance != null ? w.cashBalance : 0)) : 0;
        renderForm(accts, Number(bal) || 0);
      });
  }

  function renderForm(accts, balance) {
    var approved = accts.filter(function (a) { return a.status === "approved"; });
    var IN = "width:100%;box-sizing:border-box;margin-bottom:12px;padding:12px 14px;border-radius:11px;" +
      "border:1px solid #2a3240;background:#0a0d13;color:#fff;font-size:15px;font-family:inherit";
    var LB = "display:block;color:#c6cfdd;font-size:13px;margin-bottom:6px";

    if (!approved.length) {
      var hasPending = accts.some(function (a) { return a.status === "pending"; });
      var msg = hasPending
        ? "บัญชีของคุณกำลังรอแอดมินอนุมัติ กรุณารอการอนุมัติก่อนถอนเงิน"
        : "ยังไม่มีบัญชีธนาคารสำหรับรับเงิน กรุณาเพิ่มบัญชีและรอการอนุมัติ";
      var panel = shell(head("ถอนเงิน") +
        '<div style="padding:14px;border-radius:12px;background:rgba(245,179,1,.08);border:1px solid rgba(245,179,1,.25);' +
        'color:#e7edf6;font-size:14px;line-height:1.6;text-align:center">' + esc(msg) + '</div>' +
        (hasPending ? '' :
          '<button data-bank style="width:100%;margin-top:16px;padding:13px;border:0;border-radius:12px;cursor:pointer;' +
          'font-weight:700;font-size:15px;font-family:inherit;color:#1a1204;background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">➕ เพิ่ม/จัดการบัญชี</button>') +
        '<button data-ok style="width:100%;margin-top:' + (hasPending ? '16' : '10') + 'px;padding:13px;border:1px solid #2a3240;border-radius:12px;cursor:pointer;' +
        'font-weight:700;font-size:15px;font-family:inherit;color:#e7edf6;background:none">รับทราบ</button>');
      panel.querySelector("[data-x]").addEventListener("click", close);
      panel.querySelector("[data-ok]").addEventListener("click", close);
      var bankBtn = panel.querySelector("[data-bank]");
      if (bankBtn) bankBtn.addEventListener("click", function () {
        close();
        if (window.PG77_BANK && window.PG77_BANK.open) window.PG77_BANK.open();
      });
      return;
    }

    var opts = approved.map(function (a) { return '<option value="' + esc(a.id) + '">' + esc(acctLabel(a)) + '</option>'; }).join("");

    var panel = shell(head("ถอนเงิน") +
      '<div style="text-align:center;margin-bottom:16px;padding:12px;border-radius:12px;background:#0a0d13;border:1px solid #2a3240">' +
        '<div style="color:#8b93a4;font-size:13px">ยอดที่ถอนได้</div>' +
        '<div style="color:' + GOLD + ';font-size:26px;font-weight:800">' + baht(balance) + '</div>' +
      '</div>' +
      '<label style="' + LB + '">บัญชีรับเงิน</label>' +
      '<select data-acct style="' + IN + '">' + opts + '</select>' +
      '<label style="' + LB + '">จำนวนที่ต้องการถอน (บาท)</label>' +
      '<div style="display:flex;gap:8px;align-items:stretch;margin-bottom:12px">' +
        '<input data-amt type="number" inputmode="decimal" min="1" step="1" placeholder="0.00" ' +
          'style="flex:1;box-sizing:border-box;padding:13px 14px;border-radius:11px;border:1px solid #2a3240;' +
          'background:#0a0d13;color:#fff;font-size:18px;font-weight:700;font-family:inherit" />' +
        '<button data-all style="padding:0 14px;border-radius:11px;cursor:pointer;border:1px solid #2a3240;' +
          'background:#161b25;color:' + GOLD + ';font-size:13px;font-weight:600;font-family:inherit;white-space:nowrap">ถอนทั้งหมด</button>' +
      '</div>' +
      '<label style="' + LB + '">หมายเหตุ (ไม่บังคับ)</label>' +
      '<input data-note type="text" placeholder="ระบุถ้าต้องการ" style="' + IN + '" />' +
      '<div data-err style="min-height:18px;color:#ff6b6b;font-size:13px;margin:2px 0 10px"></div>' +
      '<button data-submit style="width:100%;padding:14px;border:0;border-radius:12px;cursor:pointer;' +
        'font-weight:700;font-size:15px;font-family:inherit;color:#1a1204;' +
        'background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">ยื่นคำขอถอน</button>'
    );

    var $ = function (s) { return panel.querySelector(s); };
    var amtEl = $("[data-amt]");
    var errEl = $("[data-err]");
    var submitEl = $("[data-submit]");
    $("[data-x]").addEventListener("click", close);
    $("[data-all]").addEventListener("click", function () { amtEl.value = String(balance); amtEl.focus(); });

    function fail(m) { errEl.textContent = m || "ทำรายการไม่สำเร็จ"; }
    function submit() {
      var amt = Number(amtEl.value || 0);
      if (!(amt > 0)) { fail("กรุณากรอกจำนวนเงินให้ถูกต้อง"); return; }
      if (amt > balance) { fail("จำนวนเกินยอดคงเหลือ"); return; }
      errEl.textContent = "";
      submitEl.disabled = true;
      submitEl.textContent = "กำลังส่งคำขอ…";
      apiPost("/withdrawals", {
        user_bank_account_id: $("[data-acct]").value,
        amount: amt,
        note: ($("[data-note]").value || "").trim() || undefined
      })
        .then(function () { onDone(amt); })
        .catch(function (e) {
          fail(e && e.message);
          submitEl.disabled = false;
          submitEl.textContent = "ยื่นคำขอถอน";
        });
    }
    submitEl.addEventListener("click", submit);
    amtEl.addEventListener("keydown", function (e) { if (e.key === "Enter") submit(); });
    setTimeout(function () { amtEl.focus(); }, 30);
  }

  function onDone(amount) {
    refreshWallet();
    var panel = shell(
      '<div style="text-align:center;padding:8px 4px">' +
        '<div style="font-size:52px;line-height:1;margin-bottom:12px">🏦</div>' +
        '<div style="font-size:20px;font-weight:800;color:#fff;margin-bottom:6px">ยื่นคำขอถอนแล้ว</div>' +
        '<div style="color:' + GOLD + ';font-size:24px;font-weight:800;margin-bottom:6px">' + baht(amount) + '</div>' +
        '<div style="color:#8b93a4;font-size:13px;margin-bottom:20px">รอแอดมินอนุมัติและโอนเข้าบัญชีของคุณ</div>' +
        '<button data-ok style="width:100%;padding:13px;border:0;border-radius:12px;cursor:pointer;' +
          'font-weight:700;font-size:15px;font-family:inherit;color:#1a1204;' +
          'background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">เรียบร้อย</button>' +
      '</div>'
    );
    panel.querySelector("[data-ok]").addEventListener("click", close);
    toast("ยื่นคำขอถอน " + baht(amount) + " แล้ว");
  }

  window.PG77_WITHDRAW = {
    open: function () {
      // ใช้โมดัลรวม "ฝาก – ถอน" (แท็บถอน) ถ้ามี — ให้ UX เหมือนต้นแบบ
      if (window.PG77_DEPOSIT && window.PG77_DEPOSIT.openWithdraw) return window.PG77_DEPOSIT.openWithdraw();
      return open();
    }
  };
})();
