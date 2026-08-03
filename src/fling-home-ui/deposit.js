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
  var QUICK = [100, 300, 500, 1000, 2000, 5000];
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

  /* ============ shared UI (tabs / frame / blocks) ============ */
  var cfg = null;
  var LB = "display:block;color:#c6cfdd;font-size:13px;margin-bottom:6px";
  var IN = "width:100%;box-sizing:border-box;margin-bottom:12px;padding:12px 14px;border-radius:11px;border:1px solid #2a3240;background:#0a0d13;color:#fff;font-size:15px;font-family:inherit";
  var AMTIN = "width:100%;box-sizing:border-box;margin-bottom:12px;padding:13px 14px;border-radius:11px;border:1px solid #2a3240;background:#0a0d13;color:#fff;font-size:18px;font-weight:700;font-family:inherit";

  function tabsBar(active) {
    function tab(id, label) {
      var on = active === id;
      return '<button data-tab="' + id + '" style="flex:1;padding:10px 0;border-radius:10px;cursor:pointer;font-family:inherit;font-size:14px;font-weight:700;border:1px solid ' +
        (on ? "transparent" : "#2a3240") + ';' +
        (on ? "color:#1a1204;background:linear-gradient(180deg,#ffd45e," + GOLD + ")" : "color:#c6cfdd;background:#0a0d13") + '">' + label + '</button>';
    }
    return '<div style="display:flex;gap:8px;margin-bottom:16px">' + tab("deposit", "ฝากเงิน") + tab("withdraw", "ถอนเงิน") + '</div>';
  }

  function frame(active, bodyHtml, opts) {
    opts = opts || {};
    var back = opts.back ? '<button data-back style="background:none;border:0;color:#8b93a4;font-size:22px;cursor:pointer;margin-right:6px;line-height:1">‹</button>' : "";
    var panel = shell(
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">' +
        '<div style="display:flex;align-items:center;font-weight:700;font-size:18px;color:#fff">' + back +
          esc(opts.title || "ฝาก – ถอน") + ' <span style="color:' + GOLD + ';margin-left:6px">FLING77</span></div>' +
        '<button data-x style="background:none;border:0;color:#8b93a4;font-size:22px;cursor:pointer;line-height:1">✕</button>' +
      '</div>' +
      tabsBar(active) +
      '<div data-body>' + bodyHtml + '</div>'
    );
    panel.querySelector("[data-x]").addEventListener("click", close);
    panel.querySelectorAll("[data-tab]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.getAttribute("data-tab") === "deposit") openDeposit(); else openWithdraw();
      });
    });
    var bk = panel.querySelector("[data-back]");
    if (bk) bk.addEventListener("click", opts.onBack || renderPicker);
    return panel;
  }

  function errBlock() { return '<div data-err style="min-height:18px;color:#ff6b6b;font-size:13px;margin:2px 0 10px"></div>'; }
  function primaryBtn(label) {
    return '<button data-submit style="width:100%;padding:14px;border:0;border-radius:12px;cursor:pointer;font-weight:700;font-size:15px;font-family:inherit;color:#1a1204;background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">' + esc(label) + '</button>';
  }
  function disabledNote(on) {
    if (on) return "";
    return '<div style="margin-bottom:14px;padding:10px 12px;border-radius:11px;background:rgba(245,179,1,.08);border:1px solid rgba(245,179,1,.25);color:#e7edf6;font-size:12px;line-height:1.5">👁️ พรีวิวฟอร์ม — ช่องทางนี้ยังไม่เปิดบนเว็บ (เปิดได้จากหลังบ้าน)</div>';
  }
  function promoBlock() {
    var promos = (window.PG77_API && window.PG77_API.promotions) || [];
    var opts = '<option value="">— ไม่รับโบนัส —</option>';
    promos.forEach(function (p) { if (p && p.id != null && (p.title || p.name)) opts += '<option value="' + esc(p.id) + '">' + esc(p.title || p.name) + '</option>'; });
    return '<label style="' + LB + '">โปรโมชั่น (ถ้ามี)</label><select data-promo style="' + IN + '">' + opts + '</select>';
  }
  function amountBlock() {
    var chips = QUICK.map(function (v) {
      return '<button data-chip="' + v + '" style="flex:1;min-width:58px;padding:10px 0;border-radius:10px;cursor:pointer;border:1px solid #2a3240;background:#0a0d13;color:#e7edf6;font-size:13px;font-family:inherit;font-weight:600">+' + v.toLocaleString() + '</button>';
    }).join("");
    return '<label style="' + LB + '">จำนวนเงิน (บาท)</label>' +
      '<input data-amt type="number" inputmode="decimal" min="1" step="1" placeholder="0.00" style="' + AMTIN + '" />' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">' + chips + '</div>';
  }
  function bindCommon(panel) {
    var amtEl = panel.querySelector("[data-amt]");
    if (amtEl) panel.querySelectorAll("[data-chip]").forEach(function (b) {
      b.addEventListener("click", function () { amtEl.value = String(Number(amtEl.value || 0) + Number(b.getAttribute("data-chip"))); amtEl.focus(); });
    });
  }

  /* ============ deposit tab: channel picker ============ */
  function loadConfig() { return apiGet("/site/deposit-config").then(function (d) { cfg = d || {}; return cfg; }).catch(function () { cfg = {}; return cfg; }); }

  function channels() {
    var c = cfg || {};
    var banks = (c.bankAccounts && c.bankAccounts.length) || 0;
    return [
      { id: "promptpay-qr", icon: "📱", title: "PromptPay QR", sub: "สแกนจ่าย รอยืนยันอัตโนมัติ", on: !!c.promptpayQr },
      { id: "omise", icon: "⚡", title: "พร้อมเพย์อัตโนมัติ (Omise)", sub: "สแกนจ่าย เข้าเครดิตทันที", on: !!c.omise },
      { id: "slip", icon: "🧾", title: "โอนเงิน + แจ้งสลิป", sub: "โอนเข้าบัญชี แล้วแนบสลิป", on: !!(c.slipAuto || banks) },
      { id: "truemoney", icon: "👛", title: "ทรูมันนี่ วอลเล็ท", sub: "โอนจากแอป TrueMoney", on: !!(c.truemoney || c.truemoneyWebhook) },
      { id: "truemoney-gift", icon: "🎁", title: "ซองของขวัญทรูมันนี่", sub: "วางลิงก์ซองของขวัญ", on: !!c.truemoneyWebhook }
    ];
  }
  function badge(on) {
    return on
      ? '<span style="font-size:11px;font-weight:700;color:#0c1c10;background:#37d67a;padding:3px 9px;border-radius:999px">เปิดใช้งาน</span>'
      : '<span style="font-size:11px;font-weight:600;color:#8b93a4;background:#1b2130;border:1px solid #2a3240;padding:3px 9px;border-radius:999px">ยังไม่เปิด</span>';
  }
  function channelOn(id) { var f = channels().filter(function (c) { return c.id === id; })[0]; return f ? f.on : false; }

  function renderPicker() {
    var rows = channels().map(function (ch) {
      return '<button data-ch="' + ch.id + '" style="display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:13px 14px;margin-bottom:10px;border-radius:13px;cursor:pointer;font-family:inherit;border:1px solid #2a3240;background:#0a0d13">' +
        '<span style="font-size:22px;width:28px;text-align:center">' + ch.icon + '</span>' +
        '<span style="flex:1;min-width:0"><span style="display:block;color:#fff;font-weight:700;font-size:15px">' + esc(ch.title) + '</span>' +
          '<span style="display:block;color:#8b93a4;font-size:12px;margin-top:2px">' + esc(ch.sub) + '</span></span>' +
        badge(ch.on) + '<span style="color:#5b6474;font-size:20px;margin-left:2px">›</span></button>';
    }).join("");
    var panel = frame("deposit", '<p style="margin:0 0 14px;color:#8b93a4;font-size:13px">เลือกช่องทางฝากที่ต้องการ</p>' + rows, { title: "ฝาก – ถอน" });
    panel.querySelectorAll("[data-ch]").forEach(function (b) { b.addEventListener("click", function () { openChannel(b.getAttribute("data-ch")); }); });
  }
  function openDeposit() {
    if (!isMember()) { if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open(); return; }
    frame("deposit", '<div style="text-align:center;color:#8b93a4;padding:24px 0">กำลังโหลด…</div>', { title: "ฝาก – ถอน" });
    loadConfig().then(renderPicker);
  }
  function openChannel(id) {
    if (id === "promptpay-qr") return formPromptpay();
    if (id === "omise") return formOmise();
    if (id === "slip") return formSlip();
    if (id === "truemoney") return formTruemoney();
    if (id === "truemoney-gift") return formGift();
  }

  /* ---- PromptPay QR (local) ---- */
  function formPromptpay() {
    var panel = frame("deposit", disabledNote(channelOn("promptpay-qr")) + amountBlock() + promoBlock() + errBlock() + primaryBtn("รับ QR พร้อมเพย์"),
      { title: "PromptPay QR", back: true });
    bindCommon(panel);
    var amtEl = panel.querySelector("[data-amt]"), errEl = panel.querySelector("[data-err]"), submitEl = panel.querySelector("[data-submit]");
    function submit() {
      var amt = Number(amtEl.value || 0);
      if (!(amt > 0)) { errEl.textContent = "กรุณากรอกจำนวนเงินให้ถูกต้อง"; return; }
      errEl.textContent = ""; submitEl.disabled = true; submitEl.textContent = "กำลังสร้าง QR…";
      apiPost("/deposits/promptpay-qr", { amount: amt })
        .then(function (d) { openQr(d); })
        .catch(function (e) { errEl.textContent = (e && e.message) || "ทำรายการไม่สำเร็จ"; submitEl.disabled = false; submitEl.textContent = "รับ QR พร้อมเพย์"; });
    }
    submitEl.addEventListener("click", submit);
    amtEl.addEventListener("keydown", function (e) { if (e.key === "Enter") submit(); });
    setTimeout(function () { amtEl.focus(); }, 30);
  }

  /* ---- Omise PromptPay ---- */
  function formOmise() {
    var panel = frame("deposit", disabledNote(channelOn("omise")) + amountBlock() + errBlock() + primaryBtn("สร้าง QR พร้อมเพย์"),
      { title: "พร้อมเพย์ (Omise)", back: true });
    bindCommon(panel);
    var amtEl = panel.querySelector("[data-amt]"), errEl = panel.querySelector("[data-err]"), submitEl = panel.querySelector("[data-submit]");
    function submit() {
      var amt = Number(amtEl.value || 0);
      if (!(amt > 0)) { errEl.textContent = "กรุณากรอกจำนวนเงินให้ถูกต้อง"; return; }
      errEl.textContent = ""; submitEl.disabled = true; submitEl.textContent = "กำลังสร้าง QR…";
      apiPost("/deposits/omise/promptpay", { amount: amt })
        .then(function (d) { openOmiseQr(d); })
        .catch(function (e) { errEl.textContent = (e && e.message) || "ทำรายการไม่สำเร็จ"; submitEl.disabled = false; submitEl.textContent = "สร้าง QR พร้อมเพย์"; });
    }
    submitEl.addEventListener("click", submit);
    setTimeout(function () { amtEl.focus(); }, 30);
  }
  function openOmiseQr(res) {
    res = res || {};
    var dep = res.deposit || {};
    var depId = dep.id || res.depositId || res.id;
    var amount = res.amount || dep.amount;
    var imgSrc = res.qrDataUrl || (res.qr && res.qr.qrDataUrl) || res.qrImage || res.image || "";
    var uri = res.authorizeUri || res.authorize_uri || (res.source && res.source.scannable_code && res.source.scannable_code.image && res.source.scannable_code.image.download_uri) || "";
    if (!imgSrc && uri) imgSrc = uri;
    var qrBox = imgSrc
      ? '<img src="' + esc(imgSrc) + '" alt="Omise QR" style="width:230px;height:230px;border-radius:12px;background:#fff;padding:8px" />'
      : '<div style="width:230px;padding:26px 16px;border-radius:12px;background:#0a0d13;border:1px solid #2a3240;color:#c6cfdd;font-size:13px;line-height:1.6">สร้างรายการแล้ว<br/>เปิดแอปธนาคารเพื่อสแกน/ชำระ<br/>แล้วรอระบบยืนยัน</div>';
    var panel = shell(
      headerHtml("สแกนเพื่อฝาก") +
      '<div style="text-align:center">' +
        '<div style="font-size:13px;color:#8b93a4;margin-bottom:4px">ยอดที่ต้องโอน</div>' +
        '<div style="font-size:28px;font-weight:800;color:' + GOLD + ';margin-bottom:14px">' + baht(amount) + '</div>' +
        '<div style="display:inline-block">' + qrBox + '</div>' +
        '<div style="margin-top:14px;padding:10px 12px;border-radius:11px;background:rgba(245,179,1,.08);border:1px solid rgba(245,179,1,.25);color:#e7edf6;font-size:13px" data-status>⏳ รอชำระเงิน…</div>' +
      '</div>' +
      '<div style="display:flex;gap:10px;margin-top:18px">' +
        '<button data-back2 style="flex:1;padding:12px;border-radius:11px;cursor:pointer;font-family:inherit;font-size:14px;border:1px solid #2a3240;background:#0a0d13;color:#c6cfdd">กลับ</button>' +
        '<button data-done style="flex:1;padding:12px;border-radius:11px;cursor:pointer;font-family:inherit;font-size:14px;font-weight:600;border:1px solid #2a3240;background:#0a0d13;color:#c6cfdd">โอนแล้ว รอตรวจสอบ</button>' +
      '</div>'
    );
    var statusEl = panel.querySelector("[data-status]");
    panel.querySelector("[data-x]").addEventListener("click", close);
    panel.querySelector("[data-done]").addEventListener("click", close);
    panel.querySelector("[data-back2]").addEventListener("click", function () { stopTimers(); renderPicker(); });
    if (depId) {
      pollTimer = setInterval(function () {
        apiPost("/deposits/omise/poll", { deposit_id: depId }).then(function (d) {
          var s = (d && d.deposit && d.deposit.status) || (d && d.status) || "";
          if (d && d.credited === true) { stopTimers(); onApproved(amount); }
          else if (s === "approved") { stopTimers(); onApproved(amount); }
          else if (s === "rejected" || s === "auto_rejected" || s === "cancelled" || s === "expired") { stopTimers(); statusEl.innerHTML = "⌛ รายการหมดอายุ/ถูกยกเลิก"; statusEl.style.background = "rgba(255,107,107,.08)"; }
        }).catch(function () {});
      }, POLL_MS);
    }
  }

  /* ---- Slip (โอน + แจ้งสลิป) ---- */
  function copyText(t) { try { navigator.clipboard.writeText(t); toast("คัดลอกแล้ว"); } catch (e) { toast(t); } }
  function bankCardHtml(a) {
    var name = a.bankName || a.accountName || "บัญชีธนาคาร";
    return '<div style="display:flex;align-items:center;gap:10px;padding:11px 12px;margin-bottom:8px;border-radius:12px;border:1px solid #2a3240;background:#0a0d13">' +
      '<span style="font-size:20px">🏦</span>' +
      '<span style="flex:1;min-width:0">' +
        '<span style="display:block;color:#fff;font-size:14px;font-weight:600">' + esc(name) + '</span>' +
        '<span style="display:block;color:#c6cfdd;font-size:13px">' + esc(a.accountNumber || "") + (a.accountName ? ' · ' + esc(a.accountName) : "") + '</span>' +
      '</span>' +
      '<button data-copy="' + esc(a.accountNumber || "") + '" style="padding:7px 12px;border-radius:9px;cursor:pointer;border:1px solid #2a3240;background:#161b25;color:' + GOLD + ';font-size:12px;font-weight:600;font-family:inherit">คัดลอก</button>' +
    '</div>';
  }
  function formSlip() {
    var banks = (cfg && cfg.bankAccounts) || [];
    var cards = banks.length ? banks.map(bankCardHtml).join("") : '<div style="padding:12px;border-radius:11px;background:#0a0d13;border:1px solid #2a3240;color:#8b93a4;font-size:13px;margin-bottom:8px">ยังไม่มีบัญชีรับเงินที่เปิดใช้งาน</div>';
    var destOpts = banks.map(function (a) { return '<option value="' + esc(a.id) + '">' + esc(a.bankName || a.accountName || "บัญชี") + ' • ' + esc(a.accountNumber || "") + '</option>'; }).join("");
    var destSel = banks.length ? '<label style="' + LB + '">บัญชีปลายทางที่โอนเข้า</label><select data-dest style="' + IN + '">' + destOpts + '</select>' : "";
    var panel = frame("deposit",
      disabledNote(channelOn("slip")) +
      '<div style="color:#c6cfdd;font-size:13px;font-weight:600;margin-bottom:8px">บัญชีสำหรับโอนเงินเข้า</div>' + cards +
      '<div style="height:6px"></div>' + destSel + amountBlock() +
      '<label style="' + LB + '">แนบสลิปการโอน</label>' +
      '<input data-file type="file" accept="image/*" style="' + IN + '" />' +
      '<div data-prev style="margin-bottom:10px"></div>' +
      errBlock() + primaryBtn("ยืนยันการฝาก (แจ้งสลิป)"),
      { title: "โอน + แจ้งสลิป", back: true });
    bindCommon(panel);
    var fileEl = panel.querySelector("[data-file]"), prevEl = panel.querySelector("[data-prev]");
    var errEl = panel.querySelector("[data-err]"), submitEl = panel.querySelector("[data-submit]"), amtEl = panel.querySelector("[data-amt]");
    var slipData = "";
    panel.querySelectorAll("[data-copy]").forEach(function (b) { b.addEventListener("click", function () { copyText(b.getAttribute("data-copy")); }); });
    fileEl.addEventListener("change", function () {
      var f = fileEl.files && fileEl.files[0]; if (!f) { slipData = ""; prevEl.innerHTML = ""; return; }
      var r = new FileReader();
      r.onload = function () { slipData = r.result; prevEl.innerHTML = '<img src="' + esc(slipData) + '" style="max-width:140px;border-radius:10px;border:1px solid #2a3240" />'; };
      r.readAsDataURL(f);
    });
    function submit() {
      var amt = Number(amtEl.value || 0);
      if (!(amt > 0)) { errEl.textContent = "กรุณากรอกจำนวนเงินตามสลิป"; return; }
      if (!slipData) { errEl.textContent = "กรุณาแนบรูปสลิป"; return; }
      var destEl = panel.querySelector("[data-dest]");
      errEl.textContent = ""; submitEl.disabled = true; submitEl.textContent = "กำลังส่ง…";
      apiPost("/deposits/slip", { amount: amt, bank_account_id: destEl ? destEl.value : undefined, slip: { image: slipData } })
        .then(function (d) { if (d && d.credited) onApproved(amt); else pendingScreen("ส่งสลิปแล้ว", "ระบบกำลังตรวจสอบสลิปของคุณ"); })
        .catch(function (e) { errEl.textContent = (e && e.message) || "ทำรายการไม่สำเร็จ"; submitEl.disabled = false; submitEl.textContent = "ยืนยันการฝาก (แจ้งสลิป)"; });
    }
    submitEl.addEventListener("click", submit);
  }

  /* ---- TrueMoney Wallet ---- */
  function formTruemoney() {
    var mobile = (cfg && cfg.truemoneyMobile) || "";
    var mobileCard = mobile
      ? '<div style="display:flex;align-items:center;gap:10px;padding:11px 12px;margin-bottom:12px;border-radius:12px;border:1px solid #2a3240;background:#0a0d13">' +
          '<span style="font-size:20px">👛</span><span style="flex:1"><span style="display:block;color:#8b93a4;font-size:12px">โอนเข้าเบอร์ทรูวอลเล็ท</span>' +
          '<span style="display:block;color:#fff;font-size:16px;font-weight:700">' + esc(mobile) + '</span></span>' +
          '<button data-copy="' + esc(mobile) + '" style="padding:7px 12px;border-radius:9px;cursor:pointer;border:1px solid #2a3240;background:#161b25;color:' + GOLD + ';font-size:12px;font-weight:600;font-family:inherit">คัดลอก</button></div>'
      : "";
    var panel = frame("deposit",
      disabledNote(channelOn("truemoney")) + mobileCard +
      '<p style="margin:0 0 12px;color:#8b93a4;font-size:12px;line-height:1.6">โอนเงินจากแอป TrueMoney เข้าเบอร์ด้านบน แล้วระบุยอดที่โอนเพื่อแจ้งระบบ</p>' +
      amountBlock() + errBlock() + primaryBtn("แจ้งโอนแล้ว"),
      { title: "ทรูมันนี่ วอลเล็ท", back: true });
    bindCommon(panel);
    panel.querySelectorAll("[data-copy]").forEach(function (b) { b.addEventListener("click", function () { copyText(b.getAttribute("data-copy")); }); });
    var amtEl = panel.querySelector("[data-amt]"), errEl = panel.querySelector("[data-err]"), submitEl = panel.querySelector("[data-submit]");
    function submit() {
      var amt = Number(amtEl.value || 0);
      if (!(amt > 0)) { errEl.textContent = "กรุณากรอกยอดที่โอน"; return; }
      errEl.textContent = ""; submitEl.disabled = true; submitEl.textContent = "กำลังตรวจสอบ…";
      apiPost("/deposits/truemoney", { amount: amt })
        .then(function (d) { if (d && d.credited) onApproved(amt); else pendingScreen("แจ้งโอนแล้ว", "ระบบกำลังตรวจสอบรายการทรูวอลเล็ท"); })
        .catch(function (e) { errEl.textContent = (e && e.message) || "ทำรายการไม่สำเร็จ"; submitEl.disabled = false; submitEl.textContent = "แจ้งโอนแล้ว"; });
    }
    submitEl.addEventListener("click", submit);
  }

  /* ---- TrueMoney Gift ---- */
  function formGift() {
    var panel = frame("deposit",
      disabledNote(channelOn("truemoney-gift")) +
      '<p style="margin:0 0 12px;color:#8b93a4;font-size:12px;line-height:1.6">วางลิงก์ซองของขวัญทรูมันนี่ (อั่งเปา) ระบบจะรับเงินเข้าเครดิตอัตโนมัติ</p>' +
      '<label style="' + LB + '">ลิงก์ซองของขวัญ</label>' +
      '<input data-voucher type="text" placeholder="https://gift.truemoney.com/campaign/?v=..." style="' + IN + '" />' +
      errBlock() + primaryBtn("รับเงินจากซอง"),
      { title: "ซองของขวัญทรูมันนี่", back: true });
    var vEl = panel.querySelector("[data-voucher]"), errEl = panel.querySelector("[data-err]"), submitEl = panel.querySelector("[data-submit]");
    function submit() {
      var v = (vEl.value || "").trim();
      if (!v) { errEl.textContent = "กรุณาวางลิงก์ซองของขวัญ"; return; }
      errEl.textContent = ""; submitEl.disabled = true; submitEl.textContent = "กำลังรับเงิน…";
      apiPost("/deposits/truemoney-gift", { voucher: v })
        .then(function (d) { onApproved((d && (d.amount || (d.deposit && d.deposit.amount))) || 0); })
        .catch(function (e) { errEl.textContent = (e && e.message) || "รับซองไม่สำเร็จ"; submitEl.disabled = false; submitEl.textContent = "รับเงินจากซอง"; });
    }
    submitEl.addEventListener("click", submit);
    setTimeout(function () { vEl.focus(); }, 30);
  }

  function pendingScreen(title, msg) {
    var panel = shell(
      '<div style="text-align:center;padding:8px 4px">' +
        '<div style="font-size:52px;line-height:1;margin-bottom:12px">⏳</div>' +
        '<div style="font-size:20px;font-weight:800;color:#fff;margin-bottom:6px">' + esc(title) + '</div>' +
        '<div style="color:#8b93a4;font-size:13px;margin-bottom:20px">' + esc(msg) + '</div>' +
        '<button data-ok style="width:100%;padding:13px;border:0;border-radius:12px;cursor:pointer;font-weight:700;font-size:15px;font-family:inherit;color:#1a1204;background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">รับทราบ</button>' +
      '</div>'
    );
    panel.querySelector("[data-ok]").addEventListener("click", close);
    refreshWallet();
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

  /* ============ withdraw tab ============ */
  var BANK_LABEL = {
    KBANK: "กสิกรไทย", SCB: "ไทยพาณิชย์", BBL: "กรุงเทพ", KTB: "กรุงไทย",
    BAY: "กรุงศรีอยุธยา", TTB: "ทหารไทยธนชาต", GSB: "ออมสิน", BAAC: "ธ.ก.ส.",
    KKP: "เกียรตินาคินภัทร", CIMB: "ซีไอเอ็มบี ไทย", TISCO: "ทิสโก้", UOB: "ยูโอบี",
    LHB: "แลนด์ แอนด์ เฮ้าส์", GHB: "อาคารสงเคราะห์", ISBT: "อิสลาม"
  };
  function acctLabel(a) {
    var name = a.bankName || BANK_LABEL[a.bankCode] || a.bankCode || "ธนาคาร";
    return name + " • " + (a.accountNumber || a.accountNo || "") + (a.accountName ? " (" + a.accountName + ")" : "");
  }
  function openWithdraw() {
    if (!isMember()) { if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open(); return; }
    frame("withdraw", '<div style="text-align:center;color:#8b93a4;padding:24px 0">กำลังโหลดข้อมูล…</div>', { title: "ฝาก – ถอน" });
    Promise.all([apiGet("/bank-accounts").catch(function () { return []; }), apiGet("/wallet").catch(function () { return null; })])
      .then(function (res) {
        var accts = Array.isArray(res[0]) ? res[0] : (res[0] && res[0].items) || [];
        var w = res[1] && (res[1].wallet || res[1]);
        var bal = w ? (w.balance != null ? w.balance : (w.cashBalance != null ? w.cashBalance : 0)) : 0;
        renderWithdraw(accts, Number(bal) || 0);
      });
  }
  function renderWithdraw(accts, balance) {
    var approved = accts.filter(function (a) { return a.status === "approved"; });
    if (!approved.length) {
      var hasPending = accts.some(function (a) { return a.status === "pending"; });
      var msg = hasPending ? "บัญชีของคุณกำลังรอแอดมินอนุมัติ กรุณารอก่อนถอนเงิน" : "ยังไม่มีบัญชีธนาคารสำหรับรับเงิน กรุณาเพิ่มบัญชีและรอการอนุมัติ";
      var panel0 = frame("withdraw",
        '<div style="padding:14px;border-radius:12px;background:rgba(245,179,1,.08);border:1px solid rgba(245,179,1,.25);color:#e7edf6;font-size:14px;line-height:1.6;text-align:center">' + esc(msg) + '</div>' +
        (hasPending ? "" : '<button data-bank style="width:100%;margin-top:16px;padding:13px;border:0;border-radius:12px;cursor:pointer;font-weight:700;font-size:15px;font-family:inherit;color:#1a1204;background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">➕ เพิ่ม/จัดการบัญชี</button>'),
        { title: "ฝาก – ถอน" });
      var bankBtn = panel0.querySelector("[data-bank]");
      if (bankBtn) bankBtn.addEventListener("click", function () { close(); if (window.PG77_BANK && window.PG77_BANK.open) window.PG77_BANK.open(); });
      return;
    }
    var opts = approved.map(function (a) { return '<option value="' + esc(a.id) + '">' + esc(acctLabel(a)) + '</option>'; }).join("");
    var panel = frame("withdraw",
      '<div style="text-align:center;margin-bottom:16px;padding:12px;border-radius:12px;background:#0a0d13;border:1px solid #2a3240">' +
        '<div style="color:#8b93a4;font-size:13px">ยอดที่ถอนได้</div>' +
        '<div style="color:' + GOLD + ';font-size:26px;font-weight:800">' + baht(balance) + '</div></div>' +
      '<label style="' + LB + '">บัญชีรับเงิน</label><select data-acct style="' + IN + '">' + opts + '</select>' +
      '<label style="' + LB + '">จำนวนที่ต้องการถอน (บาท)</label>' +
      '<div style="display:flex;gap:8px;align-items:stretch;margin-bottom:12px">' +
        '<input data-amt type="number" inputmode="decimal" min="1" step="1" placeholder="0.00" style="flex:1;box-sizing:border-box;padding:13px 14px;border-radius:11px;border:1px solid #2a3240;background:#0a0d13;color:#fff;font-size:18px;font-weight:700;font-family:inherit" />' +
        '<button data-all style="padding:0 14px;border-radius:11px;cursor:pointer;border:1px solid #2a3240;background:#161b25;color:' + GOLD + ';font-size:13px;font-weight:600;font-family:inherit;white-space:nowrap">ถอนทั้งหมด</button></div>' +
      '<label style="' + LB + '">หมายเหตุ (ไม่บังคับ)</label>' +
      '<input data-note type="text" placeholder="ระบุถ้าต้องการ" style="' + IN + '" />' +
      errBlock() + primaryBtn("ยื่นคำขอถอน"),
      { title: "ฝาก – ถอน" });
    var amtEl = panel.querySelector("[data-amt]"), errEl = panel.querySelector("[data-err]"), submitEl = panel.querySelector("[data-submit]");
    panel.querySelector("[data-all]").addEventListener("click", function () { amtEl.value = String(balance); amtEl.focus(); });
    function submit() {
      var amt = Number(amtEl.value || 0);
      if (!(amt > 0)) { errEl.textContent = "กรุณากรอกจำนวนเงินให้ถูกต้อง"; return; }
      if (amt > balance) { errEl.textContent = "จำนวนเกินยอดคงเหลือ"; return; }
      errEl.textContent = ""; submitEl.disabled = true; submitEl.textContent = "กำลังส่งคำขอ…";
      apiPost("/withdrawals", { user_bank_account_id: panel.querySelector("[data-acct]").value, amount: amt, note: (panel.querySelector("[data-note]").value || "").trim() || undefined })
        .then(function () { onWithdrawDone(amt); })
        .catch(function (e) { errEl.textContent = (e && e.message) || "ทำรายการไม่สำเร็จ"; submitEl.disabled = false; submitEl.textContent = "ยื่นคำขอถอน"; });
    }
    submitEl.addEventListener("click", submit);
    amtEl.addEventListener("keydown", function (e) { if (e.key === "Enter") submit(); });
  }
  function onWithdrawDone(amount) {
    refreshWallet();
    var panel = shell(
      '<div style="text-align:center;padding:8px 4px">' +
        '<div style="font-size:52px;line-height:1;margin-bottom:12px">🏦</div>' +
        '<div style="font-size:20px;font-weight:800;color:#fff;margin-bottom:6px">ยื่นคำขอถอนแล้ว</div>' +
        '<div style="color:' + GOLD + ';font-size:24px;font-weight:800;margin-bottom:6px">' + baht(amount) + '</div>' +
        '<div style="color:#8b93a4;font-size:13px;margin-bottom:20px">รอแอดมินอนุมัติและโอนเข้าบัญชีของคุณ</div>' +
        '<button data-ok style="width:100%;padding:13px;border:0;border-radius:12px;cursor:pointer;font-weight:700;font-size:15px;font-family:inherit;color:#1a1204;background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">เรียบร้อย</button></div>'
    );
    panel.querySelector("[data-ok]").addEventListener("click", close);
    toast("ยื่นคำขอถอน " + baht(amount) + " แล้ว");
  }

  /* ---------- entry ---------- */
  function wire() {
    document.querySelectorAll(".btn-deposit, .hero .btn-primary").forEach(function (b) {
      b.addEventListener("click", function (e) { if (isMember()) { e.preventDefault(); e.stopPropagation(); openDeposit(); } });
    });
    document.querySelectorAll(".btn-withdraw").forEach(function (b) {
      b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); openWithdraw(); });
    });
  }

  window.PG77_DEPOSIT = { open: openDeposit, openWithdraw: openWithdraw };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
