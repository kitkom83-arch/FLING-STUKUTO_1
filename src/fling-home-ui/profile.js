/* =========================================================
   FLING77 Home Lobby — profile.js  (โปรไฟล์ / อวตาร) — built on core
   ---------------------------------------------------------
   GET  /me                     -> { user{id,phone,points,avatarUrl,needsProfile,rank}, wallet }
   GET  /site/avatars           -> { enabled, avatars[{id,url}] }
   POST /member/avatar          { url }
   POST /member/complete-profile{ phone, bank_code, bank_account_number, bank_account_name }
   expose window.PG77_PROFILE.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_PROFILE] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui, data = PG77.data;
  var m = null, state = null, picked = null;

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:14px 16px;margin-bottom:12px';
  var LABEL = 'color:#8b93a4;font-size:13px';
  var INPUT = 'width:100%;box-sizing:border-box;background:#0f131c;border:1px solid #2a3240;border-radius:10px;' +
    'padding:12px 14px;color:#e7edf6;font-size:15px;font-family:inherit;outline:none;margin-bottom:8px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }
  function fmt(n) { return num(n).toLocaleString("en-US"); }

  function avatarGrid(avatars, currentUrl) {
    if (!avatars || !avatars.length) return '<div style="' + LABEL + '">ยังไม่มีอวตารให้เลือก</div>';
    return '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px">' +
      avatars.map(function (a) {
        var sel = (picked || currentUrl) === a.url;
        return '<div data-av="' + ui.esc(a.url) + '" style="cursor:pointer;border-radius:50%;overflow:hidden;' +
          'aspect-ratio:1/1;border:2px solid ' + (sel ? ui.gold() : '#2a3240') + ';' +
          (sel ? 'box-shadow:0 0 0 2px ' + ui.gold() + '55' : '') + '">' +
          '<img src="' + ui.esc(a.url) + '" style="width:100%;height:100%;object-fit:cover" /></div>';
      }).join("") + '</div>';
  }

  function completeForm(user) {
    if (!user || !user.needsProfile) return "";
    var bankOptions = (data && data.BANKS ? data.BANKS : []).map(function (b) {
      return '<option value="' + ui.esc(b[0]) + '">' + ui.esc(b[1]) + '</option>';
    }).join("");
    return '<div style="' + CARD + '">' +
      '<div style="color:#e7edf6;font-weight:600;font-size:14px;margin-bottom:4px">ทำโปรไฟล์ให้สมบูรณ์</div>' +
      '<div style="' + LABEL + ';margin-bottom:10px">เพิ่มเบอร์ + บัญชีธนาคาร เพื่อฝาก/ถอนอัตโนมัติ</div>' +
      '<input data-cp-phone type="tel" inputmode="numeric" placeholder="เบอร์โทรศัพท์" style="' + INPUT + '" />' +
      '<select data-cp-bank style="' + INPUT + '">' + bankOptions + '</select>' +
      '<input data-cp-number type="text" inputmode="numeric" placeholder="เลขบัญชี" style="' + INPUT + '" />' +
      '<input data-cp-name type="text" placeholder="ชื่อ-นามสกุล (ตามบัญชี)" style="' + INPUT + '" />' +
      '<div data-cp-msg style="min-height:16px;font-size:13px;color:#ff8080;text-align:center;margin-bottom:6px"></div>' +
      '<button data-cp-save style="width:100%;border:0;border-radius:10px;padding:13px;cursor:pointer;font-weight:700;' +
        'color:#1a1300;font-family:inherit;font-size:14px;background:linear-gradient(180deg,' + ui.gold() + ',' + ui.gold() + 'cc)">บันทึกโปรไฟล์</button>' +
      '</div>';
  }

  function render() {
    var u = (state && state.me && state.me.user) || {};
    var avatars = (state && state.avatars) || [];
    var curUrl = picked || u.avatarUrl || "";

    var head = ui.head("โปรไฟล์");
    var info = '<div style="' + CARD + ';display:flex;align-items:center;gap:14px">' +
      '<div style="width:64px;height:64px;border-radius:50%;overflow:hidden;flex:0 0 auto;border:2px solid ' + ui.gold() + ';background:#0b0e14">' +
        (curUrl ? '<img src="' + ui.esc(curUrl) + '" style="width:100%;height:100%;object-fit:cover" />'
                : '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:26px">👤</div>') +
      '</div>' +
      '<div style="min-width:0">' +
        '<div style="color:#e7edf6;font-weight:700;font-size:16px">' + ui.esc(u.phone || "สมาชิก") + '</div>' +
        '<div style="' + LABEL + '">แต้ม ' + fmt(u.points) + (u.rank ? ' · แรงค์ ' + ui.esc(u.rank) : '') + '</div>' +
      '</div></div>';

    var gallery = '<div style="' + CARD + '">' +
      '<div style="color:#e7edf6;font-weight:600;font-size:14px;margin-bottom:10px">เลือกอวตาร</div>' +
      avatarGrid(avatars, u.avatarUrl) +
      '<div data-av-msg style="min-height:16px;font-size:13px;text-align:center;margin-top:10px"></div>' +
      '<button data-av-save style="width:100%;border:0;border-radius:10px;padding:12px;margin-top:6px;cursor:pointer;font-weight:700;' +
        'color:#1a1300;font-family:inherit;font-size:14px;background:linear-gradient(180deg,' + ui.gold() + ',' + ui.gold() + 'cc);' +
        (picked ? '' : 'opacity:0.5;pointer-events:none') + '" ' + (picked ? '' : 'disabled') + '>บันทึกอวตาร</button>' +
      '</div>';

    m.setBody(head + info + completeForm(u) + gallery);
    wire();
  }

  function wire() {
    var p = m.panel;
    p.querySelectorAll("[data-av]").forEach(function (el) {
      el.addEventListener("click", function () { picked = el.getAttribute("data-av"); render(); });
    });
    var avBtn = p.querySelector("[data-av-save]");
    var avMsg = p.querySelector("[data-av-msg]");
    if (avBtn) avBtn.addEventListener("click", function () {
      if (!picked) return;
      avBtn.disabled = true; avBtn.style.opacity = "0.6";
      if (avMsg) { avMsg.style.color = "#8b93a4"; avMsg.textContent = "กำลังบันทึก…"; }
      api.post("/member/avatar", { url: picked }).then(function () {
        ui.toast("อัปเดตอวตารแล้ว");
        picked = null;
        return reload();
      }).catch(function (err) {
        avBtn.disabled = false; avBtn.style.opacity = "1";
        if (avMsg) { avMsg.style.color = "#ff8080"; avMsg.textContent = (err && err.message) || "บันทึกไม่สำเร็จ"; }
      });
    });

    var cpBtn = p.querySelector("[data-cp-save]");
    if (cpBtn) cpBtn.addEventListener("click", function () {
      var phone = (p.querySelector("[data-cp-phone]").value || "").trim();
      var bank = (p.querySelector("[data-cp-bank]").value || "").trim();
      var number = (p.querySelector("[data-cp-number]").value || "").trim();
      var name = (p.querySelector("[data-cp-name]").value || "").trim();
      var msg = p.querySelector("[data-cp-msg]");
      if (!phone || !bank || !number || !name) { if (msg) msg.textContent = "กรอกข้อมูลให้ครบ"; return; }
      cpBtn.disabled = true; cpBtn.style.opacity = "0.6"; cpBtn.textContent = "กำลังบันทึก…";
      if (msg) msg.textContent = "";
      api.post("/member/complete-profile", {
        phone: phone, bank_code: bank, bank_account_number: number, bank_account_name: name
      }).then(function () {
        ui.toast("บันทึกโปรไฟล์แล้ว");
        return reload();
      }).catch(function (err) {
        cpBtn.disabled = false; cpBtn.style.opacity = "1"; cpBtn.textContent = "บันทึกโปรไฟล์";
        if (msg) msg.textContent = (err && err.message) || "บันทึกไม่สำเร็จ";
      });
    });
  }

  function reload() {
    return Promise.all([
      api.get("/me").catch(function () { return {}; }),
      api.get("/site/avatars").catch(function () { return { avatars: [] }; })
    ]).then(function (res) {
      state = { me: res[0] || {}, avatars: (res[1] && res[1].avatars) || [] };
      render();
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    picked = null;
    m = ui.modal(ui.head("โปรไฟล์") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "โปรไฟล์ / อวตาร", icon: "🖼️", group: "บัญชี", order: 5 };
  window.PG77_PROFILE = feature;
  if (PG77.features) PG77.features.register("profile", feature);
})();
