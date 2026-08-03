/* =========================================================
   FLING77 Home Lobby — Social / OTP auth (config-driven)
   ---------------------------------------------------------
   อ่าน GET /public/auth/config แล้วโชว์เฉพาะวิธีที่เปิดใช้จริง
   (เหมือนหน้า /member) — Google / LINE / Telegram / เบอร์+OTP
   ทุกวิธีเรียก endpoint เดิมของ backend:
     POST /auth/google {credential}
     POST /auth/line/start -> redirect authorizeUrl -> POST /auth/line/callback {code,state}
     POST /auth/telegram/otp/start {purpose} -> /verify {sessionId,code}
     POST /auth/phone/login/otp/start {phone} -> /verify {phone,code}
   สำเร็จ -> เก็บ token (pg77_member_token) -> reload
   ผูกปุ่มด้วย window.PG77_AUTH.mount(container,{context})
   ========================================================= */
(function () {
  "use strict";

  var TOKEN_KEY = "pg77_member_token";
  var SITE_CODE = window.PG77_SITE_CODE || "PG77";
  var GOLD = "#f5b301";
  var LINE_STATE_KEY = "pg77_fh_line_state";

  function apiBase() {
    if (window.PG77_API && window.PG77_API.base) return window.PG77_API.base;
    return (window.location.origin || "") + "/api";
  }
  function headers() {
    return { "Content-Type": "application/json", Accept: "application/json", "X-Site-Code": SITE_CODE };
  }
  function post(path, body) {
    return fetch(apiBase() + path, { method: "POST", headers: headers(), credentials: "omit", body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (d) {
        if (!r.ok) { var e = new Error((d && (d.message || d.error)) || ("HTTP " + r.status)); e.status = r.status; throw e; }
        return d && (d.data !== undefined ? d.data : d);
      }); });
  }
  function getJson(path) {
    return fetch(apiBase() + path, { headers: { Accept: "application/json", "X-Site-Code": SITE_CODE }, credentials: "omit" })
      .then(function (r) { return r.json().then(function (d) {
        if (!r.ok) { throw new Error((d && d.message) || ("HTTP " + r.status)); }
        return d && (d.data !== undefined ? d.data : d);
      }); });
  }
  function saveTokenReload(res) {
    var token = res && (res.token || (res.data && res.data.token));
    if (!token) throw new Error("ไม่ได้รับ token จากเซิร์ฟเวอร์");
    try { localStorage.setItem(TOKEN_KEY, token); } catch (e) {}
    window.location.reload();
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstElementChild; }

  /* ---------- config (cached) ---------- */
  var _cfg = null, _cfgP = null;
  function config() {
    if (_cfgP) return _cfgP;
    _cfgP = getJson("/public/auth/config").then(function (c) { _cfg = c || {}; return _cfg; })
      .catch(function () { _cfg = {}; return _cfg; });
    return _cfgP;
  }

  /* ---------- styles ---------- */
  var SOCIAL_BTN = "width:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:8px;" +
    "padding:11px;margin-bottom:8px;border-radius:11px;cursor:pointer;font-weight:600;font-size:14px;font-family:inherit;" +
    "border:1px solid #2a3240;background:#161b25;color:#e7edf6";
  function divider(text) {
    return '<div style="display:flex;align-items:center;gap:10px;margin:16px 0 12px;color:#6b7280;font-size:12px">' +
      '<div style="flex:1;height:1px;background:#2a3240"></div>' + esc(text) +
      '<div style="flex:1;height:1px;background:#2a3240"></div></div>';
  }

  /* ---------- Google (GSI) ---------- */
  function loadGsi() {
    return new Promise(function (resolve, reject) {
      if (window.google && window.google.accounts && window.google.accounts.id) return resolve();
      var s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true; s.defer = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error("โหลด Google ไม่สำเร็จ")); };
      document.head.appendChild(s);
    });
  }
  function mountGoogle(container, clientId) {
    var holder = el('<div style="margin-bottom:8px;display:flex;justify-content:center"></div>');
    container.appendChild(holder);
    loadGsi().then(function () {
      try {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: function (resp) {
            if (!resp || !resp.credential) return;
            post("/auth/google", { credential: resp.credential }).then(saveTokenReload).catch(function (e) { alertErr(container, e); });
          }
        });
        window.google.accounts.id.renderButton(holder, { theme: "filled_black", size: "large", shape: "pill", text: "continue_with", width: 300 });
      } catch (e) {
        holder.remove();
      }
    }).catch(function () { holder.remove(); });
  }

  /* ---------- LINE ---------- */
  function mountLine(container) {
    var btn = el('<button type="button" style="' + SOCIAL_BTN + '">' +
      '<span style="width:18px;height:18px;border-radius:4px;background:#06c755;color:#fff;font-size:12px;font-weight:800;' +
      'display:inline-flex;align-items:center;justify-content:center">L</span> เข้าสู่ระบบด้วย LINE</button>');
    btn.addEventListener("click", function () {
      btn.disabled = true;
      post("/auth/line/start", {}).then(function (d) {
        if (d && d.state) { try { localStorage.setItem(LINE_STATE_KEY, d.state); } catch (e) {} }
        if (d && d.authorizeUrl) window.location.href = d.authorizeUrl;
        else throw new Error("LINE ยังไม่พร้อมใช้งาน");
      }).catch(function (e) { btn.disabled = false; alertErr(container, e); });
    });
    container.appendChild(btn);
  }
  function handleLineReturn() {
    try {
      var params = new URLSearchParams(window.location.search);
      var code = params.get("code"), state = params.get("state");
      var pending = localStorage.getItem(LINE_STATE_KEY);
      if (!code || !state || !pending) return;
      localStorage.removeItem(LINE_STATE_KEY);
      post("/auth/line/callback", { code: code, state: state }).then(function (res) {
        // clean the query string before reload
        try { window.history.replaceState({}, "", window.location.pathname + "#/"); } catch (e) {}
        saveTokenReload(res);
      }).catch(function () {});
    } catch (e) {}
  }

  /* ---------- Telegram (deep-link OTP) ---------- */
  function mountTelegram(container, context) {
    var btn = el('<button type="button" style="' + SOCIAL_BTN + '">' +
      '<span style="width:18px;height:18px;border-radius:50%;background:#229ED9;color:#fff;font-size:11px;font-weight:800;' +
      'display:inline-flex;align-items:center;justify-content:center">T</span> ' +
      (context === "register" ? "สมัครด้วย Telegram" : "เข้าสู่ระบบด้วย Telegram") + '</button>');
    btn.addEventListener("click", function () {
      btn.disabled = true; btn.textContent = "กำลังเปิด Telegram…";
      post("/auth/telegram/otp/start", { purpose: context === "register" ? "signup" : "login" }).then(function (d) {
        if (d && d.botUrl) window.open(d.botUrl, "_blank", "noopener");
        showTelegramCode(container, d && d.sessionId);
      }).catch(function (e) { btn.disabled = false; btn.textContent = "เข้าสู่ระบบด้วย Telegram"; alertErr(container, e); });
    });
    container.appendChild(btn);
  }
  function showTelegramCode(container, sessionId) {
    var box = el('<div style="margin:8px 0;padding:12px;border-radius:11px;border:1px solid #2a3240;background:#0a0d13">' +
      '<div style="color:#c6cfdd;font-size:13px;margin-bottom:8px">กดรับรหัสในบอท Telegram แล้วกรอกรหัสที่นี่</div>' +
      '<input data-tgcode inputmode="numeric" placeholder="รหัสจากบอท" style="width:100%;box-sizing:border-box;padding:11px 12px;' +
      'border-radius:10px;border:1px solid #2a3240;background:#12161f;color:#fff;font-size:15px;font-family:inherit;margin-bottom:8px" />' +
      '<button data-tgok style="width:100%;padding:11px;border:0;border-radius:10px;cursor:pointer;font-weight:700;' +
      'font-family:inherit;color:#1a1204;background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">ยืนยันรหัส</button>' +
      '<div data-tgerr style="min-height:16px;color:#ff6b6b;font-size:12px;margin-top:6px"></div></div>');
    container.appendChild(box);
    var inp = box.querySelector("[data-tgcode]"), ok = box.querySelector("[data-tgok]"), err = box.querySelector("[data-tgerr]");
    function go() {
      var code = (inp.value || "").trim();
      if (!code) { err.textContent = "กรุณากรอกรหัส"; return; }
      ok.disabled = true; ok.textContent = "กำลังยืนยัน…"; err.textContent = "";
      post("/auth/telegram/otp/verify", { sessionId: sessionId, code: code }).then(saveTokenReload)
        .catch(function (e) { err.textContent = (e && e.message) || "รหัสไม่ถูกต้อง"; ok.disabled = false; ok.textContent = "ยืนยันรหัส"; });
    }
    ok.addEventListener("click", go);
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    setTimeout(function () { inp.focus(); }, 30);
  }

  /* ---------- Phone login OTP ---------- */
  function mountPhoneOtp(container) {
    var btn = el('<button type="button" style="' + SOCIAL_BTN + '">📱 เข้าสู่ระบบด้วย OTP (เบอร์โทร)</button>');
    btn.addEventListener("click", function () { btn.remove(); showPhoneOtp(container); });
    container.appendChild(btn);
  }
  function showPhoneOtp(container) {
    var box = el('<div style="margin:8px 0;padding:12px;border-radius:11px;border:1px solid #2a3240;background:#0a0d13">' +
      '<input data-otphone type="tel" inputmode="numeric" placeholder="เบอร์โทร 08xxxxxxxx" style="width:100%;box-sizing:border-box;' +
      'padding:11px 12px;border-radius:10px;border:1px solid #2a3240;background:#12161f;color:#fff;font-size:15px;font-family:inherit;margin-bottom:8px" />' +
      '<button data-otstart style="width:100%;padding:11px;border:0;border-radius:10px;cursor:pointer;font-weight:700;' +
      'font-family:inherit;color:#1a1204;background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">ขอรหัส OTP</button>' +
      '<div data-otstep style="display:none;margin-top:8px">' +
      '<input data-otcode inputmode="numeric" placeholder="กรอกรหัส OTP" style="width:100%;box-sizing:border-box;padding:11px 12px;' +
      'border-radius:10px;border:1px solid #2a3240;background:#12161f;color:#fff;font-size:15px;font-family:inherit;margin-bottom:8px" />' +
      '<button data-otverify style="width:100%;padding:11px;border:0;border-radius:10px;cursor:pointer;font-weight:700;' +
      'font-family:inherit;color:#1a1204;background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">ยืนยัน OTP</button></div>' +
      '<div data-oterr style="min-height:16px;color:#ff6b6b;font-size:12px;margin-top:6px"></div></div>');
    container.appendChild(box);
    var phone = box.querySelector("[data-otphone]"), startBtn = box.querySelector("[data-otstart]");
    var step = box.querySelector("[data-otstep]"), codeEl = box.querySelector("[data-otcode]");
    var verifyBtn = box.querySelector("[data-otverify]"), err = box.querySelector("[data-oterr]");
    startBtn.addEventListener("click", function () {
      var p = (phone.value || "").trim();
      if (!/^0[0-9]{9}$/.test(p)) { err.textContent = "เบอร์โทรไม่ถูกต้อง"; return; }
      startBtn.disabled = true; startBtn.textContent = "กำลังส่ง…"; err.textContent = "";
      post("/auth/phone/login/otp/start", { phone: p }).then(function () {
        step.style.display = "block"; startBtn.textContent = "ส่งรหัสอีกครั้ง"; startBtn.disabled = false;
        setTimeout(function () { codeEl.focus(); }, 30);
      }).catch(function (e) { err.textContent = (e && e.message) || "ส่ง OTP ไม่สำเร็จ"; startBtn.disabled = false; startBtn.textContent = "ขอรหัส OTP"; });
    });
    verifyBtn.addEventListener("click", function () {
      var p = (phone.value || "").trim(), c = (codeEl.value || "").trim();
      if (!c) { err.textContent = "กรุณากรอกรหัส"; return; }
      verifyBtn.disabled = true; verifyBtn.textContent = "กำลังยืนยัน…"; err.textContent = "";
      post("/auth/phone/login/otp/verify", { phone: p, code: c }).then(saveTokenReload)
        .catch(function (e) { err.textContent = (e && e.message) || "OTP ไม่ถูกต้อง"; verifyBtn.disabled = false; verifyBtn.textContent = "ยืนยัน OTP"; });
    });
  }

  function alertErr(container, e) {
    var msg = (e && e.message) || "ทำรายการไม่สำเร็จ";
    var line = container.querySelector("[data-social-err]");
    if (!line) { line = el('<div data-social-err style="color:#ff6b6b;font-size:12px;margin-top:4px;text-align:center"></div>'); container.appendChild(line); }
    line.textContent = msg;
  }

  /* ---------- public: mount into a container ---------- */
  function mount(container, opts) {
    if (!container) return;
    opts = opts || {};
    var context = opts.context === "register" ? "register" : "login";
    config().then(function (cfg) {
      var prov = (cfg && cfg.providers) || {};
      var otpLogin = context === "login" && cfg && cfg.phoneLogin && cfg.phoneLogin.mode && cfg.phoneLogin.mode !== "PASSWORD";
      var anySocial = prov.google || prov.line || prov.telegram || otpLogin;
      if (!anySocial) return; // PG77 ปัจจุบัน: มีแค่เบอร์+รหัสผ่าน -> ไม่โชว์อะไรเพิ่ม
      var wrap = el('<div></div>');
      wrap.innerHTML = divider(context === "register" ? "หรือสมัครด้วย" : "หรือเข้าสู่ระบบด้วย");
      container.appendChild(wrap);
      if (prov.google && cfg.googleConfig && cfg.googleConfig.clientId) mountGoogle(container, cfg.googleConfig.clientId);
      if (prov.line) mountLine(container);
      if (prov.telegram) mountTelegram(container, context);
      if (otpLogin) mountPhoneOtp(container);
    });
  }

  /* ---------- boot: process LINE return once ---------- */
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", handleLineReturn);
  else handleLineReturn();

  window.PG77_AUTH = { config: config, mount: mount, handleLineReturn: handleLineReturn };
})();
