/* =========================================================
   FLING77 Home Lobby — Deposit (PromptPay QR) — Stage 2
   ---------------------------------------------------------
   คลิกปุ่ม DEPOSIT (.btn-deposit):
     - ยังไม่ล็อกอิน -> เปิด modal เข้าสู่ระบบ (login.js)
     - ล็อกอินแล้ว    -> เปิดแผงฝากเงิน (จำนวน + ปุ่มลัด + โปร)
   กดรับ QR -> POST /deposits/promptpay-qr -> โชว์ QR พร้อมเพย์
   + นับถอยหลังหมดเวลา + poll สถานะ (GET .../status) จนกว่า
   แอดมินอนุมัติ (approved) -> เติมยอดเข้ากระเป๋า -> รีเฟรช #balance.

   ปลอดภัย: ถ้า backend ตอบ error (ยังไม่เปิด QR / บัญชียังไม่อนุมัติ /
   สร้าง QR ถี่เกิน) -> แสดงข้อความจาก backend ตรงๆ ไม่ทำอะไรพัง.
   expose window.PG77_DEPOSIT.open()
   ========================================================= */
(function () {
  "use strict";

  var TOKEN_KEY = "pg77_member_token";
  var SITE_CODE = window.PG77_SITE_CODE || "PG77";
  var GOLD = "#f5b301";
  var QUICK = [100, 300, 500, 1000];
  var POLL_MS = 4000;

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
    var t = getToken();
    if (t) h.Authorization = "Bearer " + t;
    return h;
  }
  function apiGet(path) {
    return fetch(apiBase() + path, { headers: headers(false), credentials: "omit" })
      .then(function (r) { return r.json().then(function (d) {
        if (!r.ok) { var e = new Error((d && (d.message || d.error)) || ("HTTP " + r.status)); e.status = r.status; e.data = d; throw e; }
        return d && (d.data !== undefined ? d.data : d);
      }); });
  }
  function apiPost(path, body) {
    return fetch(apiBase() + path, { method: "POST", headers: headers(true), credentials: "omit", body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (d) {
        if (!r.ok) { var e = new Error((d && (d.message || d.error)) || ("HTTP " + r.status)); e.status = r.status; e.data = d; throw e; }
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

  /* ---------- refresh wallet balance on the page ---------- */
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

  /* ---------- modal shell ---------- */
  var overlay = null;
  var pollTimer = null;
  var countdownTimer = null;

  function stopTimers() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
  }
  function close() {
    stopTimers();
    if (overlay) { overlay.remove(); overlay = null; }
    document.removeEventListener("keydown", onKey);
  }
  function onKey(e) { if (e.key === "Escape") close(); }

  function shell(innerHtml) {
    if (overlay) { overlay.remove(); }
    overlay = el(
      '<div style="position:fixed;inset:0;z-index:10001;background:rgba(5,7,12,.72);' +
      'display:flex;align-items:center;justify-content:center;padding:20px;' +
      'font-family:Kanit,sans-serif;backdrop-filter:blur(3px)">' +
        '<div role="dialog" aria-modal="true" data-panel style="width:min(420px,94vw);max-height:92vh;overflow:auto;' +
        'background:linear-gradient(180deg,#12161f,#0b0e15);border:1px solid rgba(245,179,1,.35);' +
        'border-radius:18px;padding:24px 22px;box-shadow:0 24px 70px rgba(0,0,0,.6)">' + innerHtml + '</div>' +
      '</div>'
    );
    overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });
    if (!document.body.contains(overlay)) document.body.appendChild(overlay);
    document.addEventListener("keydown", onKey);
    return overlay.querySelector("[data-panel]");
  }

  function headerHtml(title) {
    return '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">' +
      '<div style="font-weight:700;font-size:19px;color:#fff">' + esc(title) +
        ' <span style="color:' + GOLD + '">FLING77</span></div>' +
      '<button data-x style="background:none;border:0;color:#8b93a4;font-size:22px;cursor:pointer;line-height:1">✕</button>' +
    '</div>';
  }

  /* ---------- step 1: amount ---------- */
  function openAmount() {
    var promos = (window.PG77_API && window.PG77_API.promotions) || [];
    var promoOpts = '<option value="">— ไม่รับโบนัส —</option>';
    promos.forEach(function (p) {
      if (p && (p.id != null) && (p.title || p.name)) {
        promoOpts += '<option value="' + esc(p.id) + '">' + esc(p.title || p.name) + '</option>';
      }
    });

    var chips = QUICK.map(function (v) {
      return '<button data-chip="' + v + '" style="flex:1;min-width:64px;padding:11px 0;border-radius:11px;cursor:pointer;' +
        'border:1px solid #2a3240;background:#0a0d13;color:#e7edf6;font-size:14px;font-family:inherit;font-weight:600">+' +
        v.toLocaleString() + '</button>';
    }).join("");

    var panel = shell(
      headerHtml("ฝากเงิน") +
      '<p style="margin:0 0 16px;color:#8b93a4;font-size:13px">ฝากผ่าน PromptPay QR — สแกนจ่ายแล้วรอระบบยืนยันอัตโนมัติ</p>' +
      '<label style="display:block;color:#c6cfdd;font-size:13px;margin-bottom:6px">จำนวนเงิน (บาท)</label>' +
      '<input data-amt type="number" inputmode="decimal" min="1" step="1" placeholder="0.00" ' +
        'style="width:100%;box-sizing:border-box;margin-bottom:12px;padding:13px 14px;border-radius:11px;' +
        'border:1px solid #2a3240;background:#0a0d13;color:#fff;font-size:18px;font-weight:700;font-family:inherit" />' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">' + chips + '</div>' +
      '<label style="display:block;color:#c6cfdd;font-size:13px;margin-bottom:6px">โปรโมชั่น (ถ้ามี)</label>' +
      '<select data-promo style="width:100%;box-sizing:border-box;margin-bottom:8px;padding:12px 14px;border-radius:11px;' +
        'border:1px solid #2a3240;background:#0a0d13;color:#fff;font-size:14px;font-family:inherit">' + promoOpts + '</select>' +
      '<div data-err style="min-height:18px;color:#ff6b6b;font-size:13px;margin:6px 0 10px"></div>' +
      '<button data-submit style="width:100%;padding:14px;border:0;border-radius:12px;cursor:pointer;' +
        'font-weight:700;font-size:15px;font-family:inherit;color:#1a1204;' +
        'background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">รับ QR พร้อมเพย์</button>'
    );

    var amtEl = panel.querySelector("[data-amt]");
    var errEl = panel.querySelector("[data-err]");
    var submitEl = panel.querySelector("[data-submit]");
    panel.querySelector("[data-x]").addEventListener("click", close);

    panel.querySelectorAll("[data-chip]").forEach(function (b) {
      b.addEventListener("click", function () {
        var cur = Number(amtEl.value || 0);
        amtEl.value = String(cur + Number(b.getAttribute("data-chip")));
        amtEl.focus();
      });
    });

    function fail(m) { errEl.textContent = m || "ทำรายการไม่สำเร็จ"; }
    function submit() {
      var amt = Number(amtEl.value || 0);
      if (!(amt > 0)) { fail("กรุณากรอกจำนวนเงินให้ถูกต้อง"); return; }
      errEl.textContent = "";
      submitEl.disabled = true;
      submitEl.textContent = "กำลังสร้าง QR…";
      apiPost("/deposits/promptpay-qr", { amount: amt })
        .then(function (d) { openQr(d); })
        .catch(function (e) {
          fail(e && e.message);
          submitEl.disabled = false;
          submitEl.textContent = "รับ QR พร้อมเพย์";
        });
    }
    submitEl.addEventListener("click", submit);
    amtEl.addEventListener("keydown", function (e) { if (e.key === "Enter") submit(); });
    setTimeout(function () { amtEl.focus(); }, 30);
  }

  /* ---------- step 2: QR + poll ---------- */
  function openQr(data) {
    var qr = (data && data.qr) || {};
    var dep = (data && data.deposit) || {};
    var expiresAt = qr.expiresAt ? new Date(qr.expiresAt).getTime() : 0;

    var qrImg = qr.qrDataUrl
      ? '<img src="' + esc(qr.qrDataUrl) + '" alt="PromptPay QR" style="width:230px;height:230px;border-radius:12px;background:#fff;padding:8px" />'
      : '<div style="width:230px;padding:16px;border-radius:12px;background:#0a0d13;border:1px solid #2a3240;' +
        'color:#c6cfdd;font-size:11px;word-break:break-all;line-height:1.5">' + esc(qr.payload || "") + '</div>';

    var panel = shell(
      headerHtml("สแกนเพื่อฝาก") +
      '<div style="text-align:center">' +
        '<div style="font-size:13px;color:#8b93a4;margin-bottom:4px">ยอดที่ต้องโอน</div>' +
        '<div style="font-size:28px;font-weight:800;color:' + GOLD + ';margin-bottom:14px">' + baht(qr.amount || dep.amount) + '</div>' +
        '<div style="display:inline-block">' + qrImg + '</div>' +
        (qr.merchantName ? '<div style="margin-top:10px;color:#e7edf6;font-size:14px;font-weight:600">' + esc(qr.merchantName) + '</div>' : '') +
        (qr.promptPayId ? '<div style="color:#8b93a4;font-size:12px;margin-top:2px">พร้อมเพย์: ' + esc(qr.promptPayId) + '</div>' : '') +
        '<div style="margin-top:14px;padding:10px 12px;border-radius:11px;background:rgba(245,179,1,.08);' +
          'border:1px solid rgba(245,179,1,.25);color:#e7edf6;font-size:13px" data-status>' +
          '⏳ รอสแกนและโอน — เหลือเวลา <b data-clock>--:--</b></div>' +
        '<div style="color:#8b93a4;font-size:12px;margin-top:10px;line-height:1.5">' + esc(qr.note || "สแกน QR ด้วยแอปธนาคาร โอนตามยอด แล้วรอระบบยืนยันอัตโนมัติ") + '</div>' +
      '</div>' +
      '<div style="display:flex;gap:10px;margin-top:18px">' +
        '<button data-cancel style="flex:1;padding:12px;border-radius:11px;cursor:pointer;font-family:inherit;font-size:14px;' +
          'border:1px solid #3a2530;background:#160f13;color:#ff8080">ยกเลิก</button>' +
        '<button data-done style="flex:1;padding:12px;border-radius:11px;cursor:pointer;font-family:inherit;font-size:14px;font-weight:600;' +
          'border:1px solid #2a3240;background:#0a0d13;color:#c6cfdd">โอนแล้ว รอตรวจสอบ</button>' +
      '</div>'
    );

    var statusEl = panel.querySelector("[data-status]");
    var clockEl = panel.querySelector("[data-clock]");
    panel.querySelector("[data-x]").addEventListener("click", close);
    panel.querySelector("[data-done]").addEventListener("click", close);
    panel.querySelector("[data-cancel]").addEventListener("click", function () {
      stopTimers();
      apiPost("/deposits/promptpay-qr/cancel", {}).catch(function () {});
      toast("ยกเลิกรายการฝากแล้ว");
      close();
    });

    /* countdown */
    function tick() {
      if (!expiresAt) { clockEl.textContent = "--:--"; return; }
      var left = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
      var mm = String(Math.floor(left / 60)).padStart(2, "0");
      var ss = String(left % 60).padStart(2, "0");
      clockEl.textContent = mm + ":" + ss;
      if (left <= 0) {
        stopTimers();
        statusEl.innerHTML = "⌛ QR หมดเวลาแล้ว กรุณาสร้างรายการใหม่";
        statusEl.style.borderColor = "#3a2530";
        statusEl.style.background = "rgba(255,107,107,.08)";
      }
    }
    tick();
    countdownTimer = setInterval(tick, 1000);

    /* poll status */
    function poll() {
      apiGet("/deposits/promptpay-qr/status").then(function (d) {
        var s = (d && d.deposit && d.deposit.status) || "";
        if (s === "approved") {
          stopTimers();
          onApproved(qr.amount || dep.amount);
        } else if (s === "auto_rejected" || s === "rejected" || s === "cancelled") {
          stopTimers();
          statusEl.innerHTML = "⌛ รายการหมดอายุหรือถูกยกเลิก กรุณาสร้างใหม่";
          statusEl.style.background = "rgba(255,107,107,.08)";
        }
      }).catch(function () {});
    }
    pollTimer = setInterval(poll, POLL_MS);
  }

  /* ---------- step 3: success ---------- */
  function onApproved(amount) {
    refreshWallet();
    var panel = shell(
      '<div style="text-align:center;padding:8px 4px">' +
        '<div style="font-size:52px;line-height:1;margin-bottom:12px">✅</div>' +
        '<div style="font-size:20px;font-weight:800;color:#fff;margin-bottom:6px">ฝากเงินสำเร็จ</div>' +
        '<div style="color:' + GOLD + ';font-size:24px;font-weight:800;margin-bottom:6px">' + baht(amount) + '</div>' +
        '<div style="color:#8b93a4;font-size:13px;margin-bottom:20px">เครดิตเข้ากระเป๋าของคุณเรียบร้อยแล้ว</div>' +
        '<button data-ok style="width:100%;padding:13px;border:0;border-radius:12px;cursor:pointer;' +
          'font-weight:700;font-size:15px;font-family:inherit;color:#1a1204;' +
          'background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">เริ่มเล่นเลย</button>' +
      '</div>'
    );
    panel.querySelector("[data-ok]").addEventListener("click", close);
    toast("ฝากเงินสำเร็จ " + baht(amount));
    setTimeout(function () { if (overlay) close(); }, 6000);
  }

  /* ---------- entry ---------- */
  function open() {
    if (!isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    // ต้องต่อ backend ได้ก่อน (มีบัญชี wallet จริง)
    openAmount();
  }

  function wire() {
    var btns = document.querySelectorAll(".btn-deposit, .hero .btn-primary");
    btns.forEach(function (b) {
      b.addEventListener("click", function (e) {
        if (isMember()) { e.preventDefault(); e.stopPropagation(); open(); }
        // ยังไม่ล็อกอิน: ปล่อยให้ login.js เปิด modal เข้าสู่ระบบเอง
      });
    });
  }

  window.PG77_DEPOSIT = { open: open };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
