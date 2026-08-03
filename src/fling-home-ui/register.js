/* =========================================================
   FLING77 Home Lobby — Register (สมัครสมาชิก) — Stage 3
   ---------------------------------------------------------
   เปิดฟอร์มสมัคร: เบอร์โทร + รหัสผ่าน + บัญชีธนาคาร (ธนาคาร/เลขบัญชี/
   ชื่อบัญชี) + ช่องทางที่รู้จัก + โค้ดแนะนำ + ยอมรับเงื่อนไข
   -> POST /auth/register -> ได้ token -> เก็บ + reload (เข้าสู่ระบบเลย)

   รองรับ OTP อนาคต: ถ้า tenant ตั้ง signupOtpMode=REQUIRED ระบบจะตอบ
   error ว่าให้ยืนยัน OTP ก่อน -> ฟอร์มสลับไปขั้นยืนยัน OTP อัตโนมัติ
   (POST /auth/phone/register/start -> /verify) แล้วสมัครต่อ.

   ปลอดภัย: error ทั้งหมดจาก backend แสดงตรงๆ ไม่ทำหน้าพัง.
   expose window.PG77_REGISTER.open()
   ========================================================= */
(function () {
  "use strict";

  var TOKEN_KEY = "pg77_member_token";
  var SITE_CODE = window.PG77_SITE_CODE || "PG77";
  var GOLD = "#f5b301";

  // ธนาคารไทยหลัก (label ภาษาไทย + code ตัวใหญ่ตรงตาม backend regex)
  var BANKS = [
    ["KBANK", "กสิกรไทย (KBANK)"], ["SCB", "ไทยพาณิชย์ (SCB)"],
    ["BBL", "กรุงเทพ (BBL)"], ["KTB", "กรุงไทย (KTB)"],
    ["BAY", "กรุงศรีอยุธยา (BAY)"], ["TTB", "ทหารไทยธนชาต (TTB)"],
    ["GSB", "ออมสิน (GSB)"], ["BAAC", "ธ.ก.ส. (BAAC)"],
    ["KKP", "เกียรตินาคินภัทร (KKP)"], ["CIMB", "ซีไอเอ็มบี ไทย (CIMB)"],
    ["TISCO", "ทิสโก้ (TISCO)"], ["UOB", "ยูโอบี (UOB)"],
    ["LHB", "แลนด์ แอนด์ เฮ้าส์ (LHB)"], ["GHB", "อาคารสงเคราะห์ (GHB)"],
    ["ISBT", "อิสลามแห่งประเทศไทย (ISBT)"]
  ];

  function apiBase() {
    if (window.PG77_API && window.PG77_API.base) return window.PG77_API.base;
    if (window.PG77_API_BASE) return String(window.PG77_API_BASE).replace(/\/$/, "");
    return (window.location.origin || "") + "/api";
  }
  function setToken(t) { try { localStorage.setItem(TOKEN_KEY, t); } catch (e) {} }

  function headers() { return { "Content-Type": "application/json", Accept: "application/json", "X-Site-Code": SITE_CODE }; }
  function apiPost(path, body) {
    return fetch(apiBase() + path, { method: "POST", headers: headers(), credentials: "omit", body: JSON.stringify(body || {}) })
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

  var overlay = null;
  function close() {
    if (overlay) { overlay.remove(); overlay = null; }
    document.removeEventListener("keydown", onKey);
  }
  function onKey(e) { if (e.key === "Escape") close(); }

  var IN = "width:100%;box-sizing:border-box;margin-bottom:12px;padding:12px 14px;border-radius:11px;" +
    "border:1px solid #2a3240;background:#0a0d13;color:#fff;font-size:15px;font-family:inherit";
  var LB = "display:block;color:#c6cfdd;font-size:13px;margin-bottom:6px";

  function open() {
    if (overlay) return;

    var bankOpts = '<option value="">— เลือกธนาคาร —</option>' +
      BANKS.map(function (b) { return '<option value="' + b[0] + '">' + esc(b[1]) + '</option>'; }).join("");

    overlay = el(
      '<div style="position:fixed;inset:0;z-index:10001;background:rgba(5,7,12,.72);' +
      'display:flex;align-items:center;justify-content:center;padding:20px;' +
      'font-family:Kanit,sans-serif;backdrop-filter:blur(3px)">' +
        '<div role="dialog" aria-modal="true" data-panel style="width:min(430px,94vw);max-height:92vh;overflow:auto;' +
        'background:linear-gradient(180deg,#12161f,#0b0e15);border:1px solid rgba(245,179,1,.35);' +
        'border-radius:18px;padding:24px 22px;box-shadow:0 24px 70px rgba(0,0,0,.6)">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">' +
            '<div style="font-weight:700;font-size:20px;color:#fff">สมัครสมาชิก ' +
              '<span style="color:' + GOLD + '">FLING77</span></div>' +
            '<button data-x style="background:none;border:0;color:#8b93a4;font-size:22px;cursor:pointer;line-height:1">✕</button>' +
          '</div>' +
          '<p style="margin:0 0 16px;color:#8b93a4;font-size:13px">กรอกข้อมูลเพื่อเปิดบัญชีสมาชิก (บัญชีธนาคารใช้สำหรับฝาก-ถอน)</p>' +

          '<label style="' + LB + '">เบอร์โทรศัพท์</label>' +
          '<input data-phone type="tel" inputmode="numeric" placeholder="08xxxxxxxx" style="' + IN + '" />' +
          '<label style="' + LB + '">รหัสผ่าน (อย่างน้อย 6 ตัว)</label>' +
          '<input data-pass type="password" placeholder="••••••••" style="' + IN + '" />' +

          '<label style="' + LB + '">ธนาคาร</label>' +
          '<select data-bank style="' + IN + '">' + bankOpts + '</select>' +
          '<label style="' + LB + '">เลขที่บัญชี</label>' +
          '<input data-acctno type="tel" inputmode="numeric" placeholder="เลขบัญชี 10-15 หลัก" style="' + IN + '" />' +
          '<label style="' + LB + '">ชื่อ-นามสกุล (เจ้าของบัญชี)</label>' +
          '<input data-acctname type="text" placeholder="ชื่อ นามสกุล" style="' + IN + '" />' +

          '<label style="' + LB + '">รู้จักเราจาก (ไม่บังคับ)</label>' +
          '<input data-refsrc type="text" placeholder="เช่น Facebook, เพื่อนแนะนำ" style="' + IN + '" />' +
          '<label style="' + LB + '">โค้ดแนะนำเพื่อน (ถ้ามี)</label>' +
          '<input data-refcode type="text" placeholder="กรอกโค้ดถ้ามี" style="' + IN + '" />' +

          '<label style="display:flex;align-items:center;gap:9px;color:#c6cfdd;font-size:13px;margin:2px 0 10px;cursor:pointer">' +
            '<input data-bonus type="checkbox" checked style="width:16px;height:16px;accent-color:' + GOLD + '" /> รับโบนัสส่งเสริมการตลาด</label>' +
          '<label style="display:flex;align-items:center;gap:9px;color:#c6cfdd;font-size:13px;margin:2px 0 12px;cursor:pointer">' +
            '<input data-terms type="checkbox" style="width:16px;height:16px;accent-color:' + GOLD + '" /> ยอมรับ<span style="color:' + GOLD + '">เงื่อนไขการใช้งาน</span> (จำเป็น)</label>' +

          '<div data-otp style="display:none;margin:4px 0 12px;padding:12px;border-radius:11px;background:rgba(245,179,1,.06);border:1px solid rgba(245,179,1,.25)">' +
            '<div style="color:#e7edf6;font-size:13px;margin-bottom:8px">ระบบส่งรหัส OTP ไปที่เบอร์ของคุณ — กรอกเพื่อยืนยัน</div>' +
            '<input data-otpcode type="tel" inputmode="numeric" placeholder="รหัส OTP" style="' + IN + 'margin-bottom:0" /></div>' +

          '<div data-err style="min-height:18px;color:#ff6b6b;font-size:13px;margin:2px 0 10px"></div>' +
          '<button data-submit style="width:100%;padding:14px;border:0;border-radius:12px;cursor:pointer;' +
            'font-weight:700;font-size:15px;font-family:inherit;color:#1a1204;' +
            'background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">สมัครสมาชิก</button>' +
          '<div data-social></div>' +
          '<div style="text-align:center;margin-top:12px;color:#8b93a4;font-size:13px">มีบัญชีอยู่แล้ว? ' +
            '<a data-tologin href="#" style="color:' + GOLD + ';text-decoration:none">เข้าสู่ระบบ</a></div>' +
        '</div>' +
      '</div>'
    );

    var panel = overlay.querySelector("[data-panel]");
    var $ = function (s) { return panel.querySelector(s); };
    var errEl = $("[data-err]");
    var otpBox = $("[data-otp]");
    var submitEl = $("[data-submit]");
    var socialEl = $("[data-social]");
    if (socialEl && window.PG77_AUTH) { try { window.PG77_AUTH.mount(socialEl, { context: "register" }); } catch (e) {} }
    var otpNeeded = false;

    function fail(m) { errEl.textContent = m || "สมัครไม่สำเร็จ"; }

    function payload() {
      return {
        phone: ($("[data-phone]").value || "").trim(),
        password: $("[data-pass]").value || "",
        bank_code: $("[data-bank]").value || "",
        bank_account_number: ($("[data-acctno]").value || "").trim(),
        bank_account_name: ($("[data-acctname]").value || "").trim(),
        referral_source: ($("[data-refsrc]").value || "").trim() || null,
        referral_code: ($("[data-refcode]").value || "").trim() || null,
        accept_bonus: !!$("[data-bonus]").checked,
        accept_terms: !!$("[data-terms]").checked
      };
    }

    function validate(p) {
      if (!/^0[0-9]{9}$/.test(p.phone.replace(/[\s-]/g, ""))) return "เบอร์โทรต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0";
      if ((p.password || "").length < 6) return "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร";
      if (!p.bank_code) return "กรุณาเลือกธนาคาร";
      if (!/^[0-9]{10,15}$/.test(p.bank_account_number.replace(/[\s-]/g, ""))) return "เลขบัญชีต้องเป็นตัวเลข 10-15 หลัก";
      if (!p.bank_account_name) return "กรุณากรอกชื่อ-นามสกุลเจ้าของบัญชี";
      if (!/^[\u0E00-\u0E7Fa-zA-Z]+(?:\s[\u0E00-\u0E7Fa-zA-Z]+)+$/.test(p.bank_account_name) || /[0-9]/.test(p.bank_account_name))
        return "กรุณากรอกชื่อ-นามสกุลจริง (ตัวอักษรเท่านั้น เว้นวรรคระหว่างชื่อกับนามสกุล)";
      if (!p.accept_terms) return "กรุณายอมรับเงื่อนไขการใช้งานก่อนสมัคร";
      return null;
    }

    function doRegister() {
      var p = payload();
      var v = validate(p);
      if (v) { fail(v); return; }
      errEl.textContent = "";
      submitEl.disabled = true;
      submitEl.textContent = "กำลังสมัคร…";

      apiPost("/auth/register", p)
        .then(function (d) {
          var token = d && d.token;
          if (!token) throw new Error("สมัครสำเร็จ แต่ไม่ได้รับ token");
          setToken(token);
          submitEl.textContent = "สำเร็จ ✓ กำลังเข้าสู่ระบบ…";
          window.location.reload();
        })
        .catch(function (e) {
          // OTP required by tenant policy -> switch to OTP step
          if (!otpNeeded && e && /OTP/i.test(e.message || "")) {
            otpNeeded = true;
            startOtp(p.phone);
            return;
          }
          fail(e && e.message);
          submitEl.disabled = false;
          submitEl.textContent = "สมัครสมาชิก";
        });
    }

    function startOtp(phone) {
      otpBox.style.display = "block";
      submitEl.textContent = "ส่ง OTP…";
      apiPost("/auth/phone/register/start", { phone: phone })
        .then(function () {
          fail("");
          submitEl.disabled = false;
          submitEl.textContent = "ยืนยัน OTP แล้วสมัคร";
          setTimeout(function () { var c = $("[data-otpcode]"); if (c) c.focus(); }, 30);
        })
        .catch(function (e) {
          fail(e && e.message);
          submitEl.disabled = false;
          submitEl.textContent = "สมัครสมาชิก";
        });
    }

    function verifyOtpThenRegister() {
      var phone = ($("[data-phone]").value || "").trim();
      var code = ($("[data-otpcode]").value || "").trim();
      if (!code) { fail("กรุณากรอกรหัส OTP"); return; }
      errEl.textContent = "";
      submitEl.disabled = true;
      submitEl.textContent = "กำลังยืนยัน…";
      apiPost("/auth/phone/register/verify", { phone: phone, code: code })
        .then(function () { doRegister(); })
        .catch(function (e) {
          fail(e && e.message);
          submitEl.disabled = false;
          submitEl.textContent = "ยืนยัน OTP แล้วสมัคร";
        });
    }

    $("[data-x]").addEventListener("click", close);
    $("[data-tologin]").addEventListener("click", function (e) {
      e.preventDefault(); close();
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
    });
    submitEl.addEventListener("click", function () {
      if (otpNeeded && otpBox.style.display !== "none") verifyOtpThenRegister();
      else doRegister();
    });

    overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });
    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKey);
    setTimeout(function () { $("[data-phone]").focus(); }, 30);
  }

  window.PG77_REGISTER = { open: open };
})();
