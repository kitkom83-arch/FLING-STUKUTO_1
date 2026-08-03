/* =========================================================
   FLING77 Home Lobby — recovery.js  (ลืมรหัสผ่าน / กู้ผ่าน Telegram) — on core
   ---------------------------------------------------------
   POST /auth/recovery/telegram/start   { identifier }        -> { sessionId, botUrl }
   GET  /auth/recovery/telegram/status?sessionId=...          -> { status, ... }
   POST /auth/recovery/telegram/verify  { sessionId, code, newPassword } -> { reset }
   expose window.PG77_RECOVERY.open()   (works logged-out)
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_RECOVERY] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null, sessionId = null, botUrl = null, poll = null;

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:16px;margin-bottom:12px';
  var LABEL = 'color:#8b93a4;font-size:13px';
  var INPUT = 'width:100%;box-sizing:border-box;background:#0f131c;border:1px solid #2a3240;border-radius:10px;' +
    'padding:12px 14px;color:#e7edf6;font-size:15px;font-family:inherit;outline:none;margin-bottom:8px';

  function goldBtn(attr, text) {
    return '<button ' + attr + ' style="width:100%;border:0;border-radius:10px;padding:13px;cursor:pointer;font-weight:700;' +
      'color:#1a1300;font-family:inherit;font-size:14px;background:linear-gradient(180deg,' + ui.gold() + ',' + ui.gold() + 'cc)">' + text + '</button>';
  }

  function stopPoll() { if (poll) { clearInterval(poll); poll = null; } }

  function stepStart() {
    stopPoll();
    m.setBody(ui.head("ลืมรหัสผ่าน") +
      '<div style="' + CARD + '">' +
        '<div style="' + LABEL + ';line-height:1.7;margin-bottom:12px">' +
          'กรอกเบอร์โทร/ยูสเซอร์เนมของบัญชี ระบบจะส่งรหัสยืนยันไปที่ Telegram ที่ผูกไว้</div>' +
        '<input data-id placeholder="เบอร์โทร หรือ ยูสเซอร์เนม" style="' + INPUT + '" />' +
        '<div data-msg style="min-height:16px;font-size:13px;color:#ff8080;text-align:center;margin-bottom:6px"></div>' +
        goldBtn('data-start', 'ขอรหัสยืนยัน') +
      '</div>');
    var btn = m.panel.querySelector("[data-start]");
    var input = m.panel.querySelector("[data-id]");
    var msg = m.panel.querySelector("[data-msg]");
    function go() {
      var identifier = (input && input.value || "").trim();
      if (!identifier) { if (msg) msg.textContent = "กรุณากรอกเบอร์/ยูสเซอร์"; return; }
      btn.disabled = true; btn.style.opacity = "0.6"; btn.textContent = "กำลังส่ง…";
      if (msg) msg.textContent = "";
      api.post("/auth/recovery/telegram/start", { identifier: identifier }).then(function (r) {
        sessionId = r && r.sessionId; botUrl = r && r.botUrl;
        stepVerify();
      }).catch(function (err) {
        btn.disabled = false; btn.style.opacity = "1"; btn.textContent = "ขอรหัสยืนยัน";
        if (msg) msg.textContent = (err && err.message) || "ขอรหัสไม่สำเร็จ";
      });
    }
    if (btn) btn.addEventListener("click", go);
    if (input) input.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
  }

  function stepVerify() {
    m.setBody(ui.head("ตั้งรหัสผ่านใหม่") +
      '<div style="' + CARD + '">' +
        '<div style="' + LABEL + ';line-height:1.7;margin-bottom:12px">' +
          '1) เปิด Telegram รับรหัสยืนยัน<br>2) กรอกรหัส + ตั้งรหัสผ่านใหม่</div>' +
        (botUrl ? '<a href="' + ui.esc(botUrl) + '" target="_blank" rel="noopener" ' +
          'style="display:block;text-align:center;text-decoration:none;border-radius:10px;padding:12px;margin-bottom:12px;' +
          'background:#229ED9;color:#fff;font-weight:700;font-size:14px">เปิด Telegram รับรหัส</a>' : '') +
        '<input data-code inputmode="numeric" placeholder="รหัสยืนยัน (OTP)" style="' + INPUT + '" />' +
        '<input data-pass type="password" placeholder="รหัสผ่านใหม่ (อย่างน้อย 6 ตัว)" style="' + INPUT + '" />' +
        '<div data-msg style="min-height:16px;font-size:13px;color:#ff8080;text-align:center;margin-bottom:6px"></div>' +
        goldBtn('data-verify', 'ตั้งรหัสผ่านใหม่') +
        '<button data-back style="width:100%;background:none;border:0;color:#8b93a4;cursor:pointer;font-family:inherit;' +
          'font-size:13px;padding:10px 0 0">‹ เริ่มใหม่</button>' +
      '</div>');
    var btn = m.panel.querySelector("[data-verify]");
    var codeEl = m.panel.querySelector("[data-code]");
    var passEl = m.panel.querySelector("[data-pass]");
    var msg = m.panel.querySelector("[data-msg]");
    var back = m.panel.querySelector("[data-back]");

    if (back) back.addEventListener("click", function () { sessionId = null; botUrl = null; stepStart(); });

    if (btn) btn.addEventListener("click", function () {
      var code = (codeEl && codeEl.value || "").trim();
      var pass = (passEl && passEl.value || "").trim();
      if (!code) { if (msg) msg.textContent = "กรอกรหัสยืนยัน"; return; }
      if (pass.length < 6) { if (msg) msg.textContent = "รหัสผ่านอย่างน้อย 6 ตัว"; return; }
      btn.disabled = true; btn.style.opacity = "0.6"; btn.textContent = "กำลังตั้งรหัส…";
      if (msg) msg.textContent = "";
      api.post("/auth/recovery/telegram/verify", { sessionId: sessionId, code: code, newPassword: pass }).then(function () {
        stopPoll();
        ui.toast("ตั้งรหัสผ่านใหม่แล้ว");
        m.setBody(ui.head("สำเร็จ") +
          '<div style="' + CARD + ';text-align:center">' +
            '<div style="font-size:38px;margin-bottom:8px">✅</div>' +
            '<div style="color:#e7edf6;font-weight:600;font-size:15px;margin-bottom:4px">ตั้งรหัสผ่านใหม่เรียบร้อย</div>' +
            '<div style="' + LABEL + '">เข้าสู่ระบบด้วยรหัสผ่านใหม่ได้เลย</div>' +
          '</div>' +
          goldBtn('data-tologin', 'ไปหน้าเข้าสู่ระบบ'));
        var lb = m.panel.querySelector("[data-tologin]");
        if (lb) lb.addEventListener("click", function () {
          m.close();
          if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
        });
      }).catch(function (err) {
        btn.disabled = false; btn.style.opacity = "1"; btn.textContent = "ตั้งรหัสผ่านใหม่";
        if (msg) msg.textContent = (err && err.message) || "รหัสไม่ถูกต้องหรือหมดอายุ";
      });
    });
  }

  function open() {
    sessionId = null; botUrl = null;
    m = ui.modal(ui.head("ลืมรหัสผ่าน") + '<div style="padding:8px 0"></div>');
    var origClose = m.close;
    m.close = function () { stopPoll(); origClose(); };
    stepStart();
  }

  var feature = { open: open, title: "ลืมรหัสผ่าน", icon: "🔑", group: "อื่นๆ", order: 40 };
  window.PG77_RECOVERY = feature;
  if (PG77.features) PG77.features.register("recovery", feature);
})();
