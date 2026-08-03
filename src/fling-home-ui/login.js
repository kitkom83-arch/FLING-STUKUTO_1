/* =========================================================
   FLING77 Home Lobby — Login modal (set member token)
   ---------------------------------------------------------
   เปิดหน้าต่างเข้าสู่ระบบ (เบอร์โทร + รหัสผ่าน) → POST /auth/login
   สำเร็จ: เก็บ token ที่ key `pg77_member_token` แล้ว reload
   เพื่อให้ api.js boot ใหม่พร้อม token (โหลด wallet/โปรไฟล์/เกมจริง)

   ผูกกับหน้า /fling-home:
     - คลิก .user-pill: ยังไม่ล็อกอิน -> เปิด modal / ล็อกอินแล้ว -> เมนู (ออกจากระบบ)
     - เปิดจากที่อื่นได้ด้วย window.PG77_LOGIN.open()
   ปลอดภัย: ถ้า backend ล่ม/ตอบ error -> แสดงข้อความ ไม่ทำอะไรพัง
   ========================================================= */
(function () {
  "use strict";

  var TOKEN_KEY = "pg77_member_token";
  var SITE_CODE = window.PG77_SITE_CODE || "PG77";
  var GOLD = "#f5b301";

  function apiBase() {
    if (window.PG77_API && window.PG77_API.base) return window.PG77_API.base;
    if (window.PG77_API_BASE) return String(window.PG77_API_BASE).replace(/\/$/, "");
    return (window.location.origin || "") + "/api";
  }
  function getToken() { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; } }
  function setToken(t) { try { localStorage.setItem(TOKEN_KEY, t); } catch (e) {} }
  function clearToken() { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} }
  function isMember() { return !!(getToken() && (!window.PG77_API || window.PG77_API.isMember !== false)); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstElementChild; }

  /* ---------- login request ---------- */
  function doLogin(phone, password) {
    return fetch(apiBase() + "/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-Site-Code": SITE_CODE },
      credentials: "omit",
      body: JSON.stringify({ phone: phone, password: password })
    }).then(function (r) {
      return r.json().then(function (data) {
        if (!r.ok) {
          var msg = (data && (data.message || data.error)) || ("เข้าสู่ระบบไม่สำเร็จ (HTTP " + r.status + ")");
          throw new Error(msg);
        }
        var token = data && (data.token || (data.data && data.data.token));
        if (!token) throw new Error("ไม่ได้รับ token จากเซิร์ฟเวอร์");
        return token;
      });
    });
  }

  /* ---------- modal UI ---------- */
  var overlay = null;

  function closeModal() {
    if (overlay) { overlay.remove(); overlay = null; }
    document.removeEventListener("keydown", onKey);
  }
  function onKey(e) { if (e.key === "Escape") closeModal(); }

  function openModal() {
    if (overlay) return;
    overlay = el(
      '<div style="position:fixed;inset:0;z-index:10000;background:rgba(5,7,12,.72);' +
      'display:flex;align-items:center;justify-content:center;padding:20px;' +
      'font-family:Kanit,sans-serif;backdrop-filter:blur(3px)">' +
        '<div role="dialog" aria-modal="true" style="width:min(400px,94vw);' +
        'background:linear-gradient(180deg,#12161f,#0b0e15);border:1px solid rgba(245,179,1,.35);' +
        'border-radius:18px;padding:26px 24px;box-shadow:0 24px 70px rgba(0,0,0,.6)">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">' +
            '<div style="font-weight:700;font-size:20px;color:#fff">เข้าสู่ระบบ ' +
              '<span style="color:' + GOLD + '">FLING77</span></div>' +
            '<button data-x style="background:none;border:0;color:#8b93a4;font-size:22px;cursor:pointer;line-height:1">✕</button>' +
          '</div>' +
          '<p style="margin:0 0 18px;color:#8b93a4;font-size:13px">กรอกเบอร์โทรและรหัสผ่านของคุณ</p>' +
          '<label style="display:block;color:#c6cfdd;font-size:13px;margin-bottom:6px">เบอร์โทรศัพท์</label>' +
          '<input data-phone type="tel" inputmode="numeric" autocomplete="username" placeholder="08xxxxxxxx" ' +
            'style="width:100%;box-sizing:border-box;margin-bottom:14px;padding:12px 14px;border-radius:11px;' +
            'border:1px solid #2a3240;background:#0a0d13;color:#fff;font-size:15px;font-family:inherit" />' +
          '<label style="display:block;color:#c6cfdd;font-size:13px;margin-bottom:6px">รหัสผ่าน</label>' +
          '<input data-pass type="password" autocomplete="current-password" placeholder="••••••••" ' +
            'style="width:100%;box-sizing:border-box;margin-bottom:8px;padding:12px 14px;border-radius:11px;' +
            'border:1px solid #2a3240;background:#0a0d13;color:#fff;font-size:15px;font-family:inherit" />' +
          '<div data-err style="min-height:18px;color:#ff6b6b;font-size:13px;margin-bottom:10px"></div>' +
          '<button data-submit style="width:100%;padding:13px;border:0;border-radius:12px;cursor:pointer;' +
            'font-weight:700;font-size:15px;font-family:inherit;color:#1a1204;' +
            'background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">เข้าสู่ระบบ</button>' +
          '<div style="text-align:center;margin-top:10px">' +
            '<a data-recover href="#" style="color:#8b93a4;text-decoration:none;font-size:13px">ลืมรหัสผ่าน?</a></div>' +
          '<div data-social></div>' +
          '<div style="text-align:center;margin-top:12px;color:#8b93a4;font-size:13px">ยังไม่มีบัญชี? ' +
            '<a data-toregister href="#" style="color:' + GOLD + ';text-decoration:none">สมัครสมาชิก</a></div>' +
        '</div>' +
      '</div>'
    );

    var panel = overlay.firstElementChild;
    var phoneEl = panel.querySelector("[data-phone]");
    var passEl = panel.querySelector("[data-pass]");
    var errEl = panel.querySelector("[data-err]");
    var submitEl = panel.querySelector("[data-submit]");
    var socialEl = panel.querySelector("[data-social]");
    if (socialEl && window.PG77_AUTH) { try { window.PG77_AUTH.mount(socialEl, { context: "login" }); } catch (e) {} }

    function fail(msg) { errEl.textContent = msg || "เข้าสู่ระบบไม่สำเร็จ"; }
    function submit() {
      var phone = (phoneEl.value || "").trim();
      var pass = passEl.value || "";
      if (!phone || !pass) { fail("กรุณากรอกเบอร์โทรและรหัสผ่าน"); return; }
      errEl.textContent = "";
      submitEl.disabled = true;
      submitEl.textContent = "กำลังเข้าสู่ระบบ…";
      doLogin(phone, pass)
        .then(function (token) {
          setToken(token);
          submitEl.textContent = "สำเร็จ ✓ กำลังโหลด…";
          window.location.reload();
        })
        .catch(function (e) {
          fail(e && e.message);
          submitEl.disabled = false;
          submitEl.textContent = "เข้าสู่ระบบ";
        });
    }

    overlay.addEventListener("click", function (e) { if (e.target === overlay) closeModal(); });
    panel.querySelector("[data-x]").addEventListener("click", closeModal);
    var toReg = panel.querySelector("[data-toregister]");
    if (toReg) toReg.addEventListener("click", function (e) {
      e.preventDefault(); closeModal();
      if (window.PG77_REGISTER && window.PG77_REGISTER.open) window.PG77_REGISTER.open();
    });
    var toRecover = panel.querySelector("[data-recover]");
    if (toRecover) toRecover.addEventListener("click", function (e) {
      e.preventDefault(); closeModal();
      if (window.PG77_RECOVERY && window.PG77_RECOVERY.open) window.PG77_RECOVERY.open();
    });
    submitEl.addEventListener("click", submit);
    passEl.addEventListener("keydown", function (e) { if (e.key === "Enter") submit(); });
    phoneEl.addEventListener("keydown", function (e) { if (e.key === "Enter") passEl.focus(); });

    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKey);
    setTimeout(function () { phoneEl.focus(); }, 30);
  }

  /* ---------- logged-in menu (logout) ---------- */
  function openMemberMenu(anchor) {
    var existing = document.querySelector("[data-pg77-menu]");
    if (existing) { existing.remove(); return; }
    var rect = anchor.getBoundingClientRect();
    var menu = el(
      '<div data-pg77-menu style="position:fixed;z-index:10000;min-width:170px;' +
      'top:' + (rect.bottom + 8) + 'px;right:' + Math.max(12, window.innerWidth - rect.right) + 'px;' +
      'background:#12161f;border:1px solid #2a3240;border-radius:12px;padding:6px;' +
      'box-shadow:0 16px 44px rgba(0,0,0,.55);font-family:Kanit,sans-serif">' +
        '<button data-deposit style="width:100%;text-align:left;background:none;border:0;cursor:pointer;' +
        'padding:11px 14px;border-radius:8px;color:#e7edf6;font-size:14px;font-family:inherit">💰 ฝากเงิน</button>' +
        '<button data-withdraw style="width:100%;text-align:left;background:none;border:0;cursor:pointer;' +
        'padding:11px 14px;border-radius:8px;color:#e7edf6;font-size:14px;font-family:inherit">🏦 ถอนเงิน</button>' +
        '<button data-bank style="width:100%;text-align:left;background:none;border:0;cursor:pointer;' +
        'padding:11px 14px;border-radius:8px;color:#e7edf6;font-size:14px;font-family:inherit">💳 จัดการบัญชี</button>' +
        '<button data-history style="width:100%;text-align:left;background:none;border:0;cursor:pointer;' +
        'padding:11px 14px;border-radius:8px;color:#e7edf6;font-size:14px;font-family:inherit">📜 ประวัติถอน</button>' +
        '<button data-checkin style="width:100%;text-align:left;background:none;border:0;cursor:pointer;' +
        'padding:11px 14px;border-radius:8px;color:#e7edf6;font-size:14px;font-family:inherit">📅 เช็คอิน</button>' +
        '<button data-wheel style="width:100%;text-align:left;background:none;border:0;cursor:pointer;' +
        'padding:11px 14px;border-radius:8px;color:#e7edf6;font-size:14px;font-family:inherit">🎡 กงล้อนำโชค</button>' +
        '<button data-hub style="width:100%;text-align:left;background:none;border:0;cursor:pointer;' +
        'padding:11px 14px;border-radius:8px;color:#e7edf6;font-size:14px;font-family:inherit">⋯ เมนูทั้งหมด</button>' +
        '<div style="height:1px;background:#2a3240;margin:4px 6px"></div>' +
        '<button data-logout style="width:100%;text-align:left;background:none;border:0;cursor:pointer;' +
        'padding:11px 14px;border-radius:8px;color:#ff8080;font-size:14px;font-family:inherit">ออกจากระบบ</button>' +
      '</div>'
    );
    menu.querySelector("[data-deposit]").addEventListener("click", function () {
      menu.remove();
      if (window.PG77_DEPOSIT && window.PG77_DEPOSIT.open) window.PG77_DEPOSIT.open();
    });
    menu.querySelector("[data-withdraw]").addEventListener("click", function () {
      menu.remove();
      if (window.PG77_WITHDRAW && window.PG77_WITHDRAW.open) window.PG77_WITHDRAW.open();
    });
    menu.querySelector("[data-bank]").addEventListener("click", function () {
      menu.remove();
      if (window.PG77_BANK && window.PG77_BANK.open) window.PG77_BANK.open();
    });
    menu.querySelector("[data-history]").addEventListener("click", function () {
      menu.remove();
      if (window.PG77_HISTORY && window.PG77_HISTORY.openWithdrawals) window.PG77_HISTORY.openWithdrawals();
    });
    menu.querySelector("[data-checkin]").addEventListener("click", function () {
      menu.remove();
      if (window.PG77_CHECKIN && window.PG77_CHECKIN.open) window.PG77_CHECKIN.open();
    });
    menu.querySelector("[data-wheel]").addEventListener("click", function () {
      menu.remove();
      if (window.PG77_WHEEL && window.PG77_WHEEL.open) window.PG77_WHEEL.open();
    });
    menu.querySelector("[data-hub]").addEventListener("click", function () {
      menu.remove();
      if (window.PG77_HUB && window.PG77_HUB.open) window.PG77_HUB.open();
    });
    menu.querySelector("[data-logout]").addEventListener("click", function () {
      clearToken();
      window.location.reload();
    });
    function off(e) {
      if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener("click", off, true); }
    }
    document.body.appendChild(menu);
    setTimeout(function () { document.addEventListener("click", off, true); }, 0);
  }

  /* ---------- wire the page ---------- */
  function wire() {
    var pill = document.querySelector(".user-pill");
    if (pill) {
      pill.addEventListener("click", function (e) {
        e.preventDefault();
        if (isMember()) openMemberMenu(pill);
        else openModal();
      });
    }
    // ปุ่มอื่นที่ต้องล็อกอินก่อน (ฝาก/จ่ายเล่น) -> ถ้ายังไม่ล็อกอินให้เปิด modal
    var needAuth = document.querySelectorAll(".btn-deposit, .hero .btn-primary");
    needAuth.forEach(function (b) {
      b.addEventListener("click", function () {
        if (!isMember()) openModal();
      });
    });
  }

  window.PG77_LOGIN = { open: openModal, logout: function () { clearToken(); window.location.reload(); } };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
