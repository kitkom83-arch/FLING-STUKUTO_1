/* =========================================================
   FLING77 Home Lobby — profile.js  (ข้อมูลโปรไฟล์) — built on core
   ---------------------------------------------------------
   หน้าโปรไฟล์แบบเต็ม (เทียบต้นฉบับ /member):
     - ข้อมูลผู้ใช้ + เปลี่ยนรูปโปรไฟล์
     - รีเฟรชโปรไฟล์/บัญชี
     - การ์ดสถิติ: แต้ม / ยอดเงินคงเหลือ / Ranking
     - รายการบัญชีธนาคาร (X/3) + สถานะ + เพิ่มบัญชี
     - ถ้ายังไม่ครบโปรไฟล์ -> ฟอร์มทำโปรไฟล์ให้สมบูรณ์
   endpoint ที่ใช้ (มีอยู่แล้ว ไม่แตะหลังบ้าน):
     GET  /me            -> { user{phone,points,avatarUrl,needsProfile,rank}, wallet }
     GET  /bank-accounts -> [ { bankCode, accountNumberMasked, accountName, status } ]
     GET  /site/avatars  -> { avatars:[{id,url}] }
     POST /member/avatar { url }
     POST /bank-accounts { bank_code, bank_account_number, bank_account_name }
     POST /member/complete-profile { phone, bank_code, bank_account_number, bank_account_name }
   expose window.PG77_PROFILE.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_PROFILE] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui, data = PG77.data;
  var m = null, state = null, picked = null;

  var MAX_BANKS = 3;
  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:14px 16px;margin-bottom:12px';
  var LABEL = 'color:#8b93a4;font-size:13px';
  var INPUT = 'width:100%;box-sizing:border-box;background:#0f131c;border:1px solid #2a3240;border-radius:10px;' +
    'padding:12px 14px;color:#e7edf6;font-size:15px;font-family:inherit;outline:none;margin-bottom:8px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }
  function fmt(n) { return num(n).toLocaleString("en-US"); }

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

  function goldBtn(attr, text, extra) {
    return '<button ' + attr + ' style="width:100%;border:0;border-radius:10px;padding:13px;cursor:pointer;font-weight:700;' +
      'color:#1a1300;font-family:inherit;font-size:14px;background:linear-gradient(180deg,' + ui.gold() + ',' + ui.gold() + 'cc);' +
      (extra || '') + '">' + text + '</button>';
  }
  function ghostBtn(attr, text) {
    return '<button ' + attr + ' style="width:100%;border:1px solid #2a3240;border-radius:10px;padding:11px;cursor:pointer;' +
      'font-weight:600;color:#e7edf6;font-family:inherit;font-size:14px;background:#0f131c">' + text + '</button>';
  }

  /* ---------- wallet balance helper ---------- */
  function balanceOf(me) {
    var w = me && me.wallet;
    if (!w) return null;
    if (w.balance != null) return w.balance;
    if (w.cashBalance != null) return w.cashBalance;
    return null;
  }

  /* ---------- main view ---------- */
  function statCard(label, value) {
    return '<div style="flex:1;min-width:0;background:#0f131c;border:1px solid #232a3a;border-radius:12px;' +
      'padding:12px 10px;text-align:center">' +
      '<div style="' + LABEL + '">' + ui.esc(label) + '</div>' +
      '<div style="color:#e7edf6;font-weight:700;font-size:16px;margin-top:4px">' + value + '</div></div>';
  }

  function bankRow(a) {
    return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;' +
      'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:12px 14px;margin-bottom:8px">' +
        '<div style="min-width:0">' +
          '<div style="color:#e7edf6;font-weight:600;font-size:14px">' + ui.esc(data.bankLabel(a.bankCode)) + '</div>' +
          '<div style="' + LABEL + ';margin-top:2px">' +
            ui.esc(a.accountNumberMasked || a.accountNumber || "") +
            (a.accountName ? ' · ' + ui.esc(a.accountName) : '') + '</div>' +
        '</div>' +
        data.statusBadge(a.status) +
      '</div>';
  }

  function completeForm(user) {
    if (!user || !user.needsProfile) return "";
    var bankOptions = (data && data.BANKS ? data.BANKS : []).map(function (b) {
      return '<option value="' + ui.esc(b[0]) + '">' + ui.esc(b[1]) + '</option>';
    }).join("");
    return '<div style="' + CARD + ';border-color:' + ui.gold() + '55">' +
      '<div style="color:#e7edf6;font-weight:600;font-size:14px;margin-bottom:4px">ทำโปรไฟล์ให้สมบูรณ์</div>' +
      '<div style="' + LABEL + ';margin-bottom:10px">เพิ่มเบอร์ + บัญชีธนาคาร เพื่อฝาก/ถอนอัตโนมัติ</div>' +
      '<input data-cp-phone type="tel" inputmode="numeric" placeholder="เบอร์โทรศัพท์" style="' + INPUT + '" />' +
      '<select data-cp-bank style="' + INPUT + '">' + bankOptions + '</select>' +
      '<input data-cp-number type="text" inputmode="numeric" placeholder="เลขบัญชี" style="' + INPUT + '" />' +
      '<input data-cp-name type="text" placeholder="ชื่อ-นามสกุล (ตามบัญชี)" style="' + INPUT + '" />' +
      '<div data-cp-msg style="min-height:16px;font-size:13px;color:#ff8080;text-align:center;margin-bottom:6px"></div>' +
      goldBtn('data-cp-save', 'บันทึกโปรไฟล์') +
      '</div>';
  }

  function renderMain() {
    var me = (state && state.me) || {};
    var u = me.user || {};
    var accounts = (state && state.accounts) || [];
    var curUrl = u.avatarUrl || "";
    var bal = balanceOf(me);

    var head = ui.head("ข้อมูลโปรไฟล์");

    var info = '<div style="' + CARD + ';display:flex;align-items:center;gap:14px">' +
      '<div style="width:60px;height:60px;border-radius:50%;overflow:hidden;flex:0 0 auto;border:2px solid ' + ui.gold() + ';background:#0b0e14">' +
        (curUrl ? '<img src="' + ui.esc(curUrl) + '" style="width:100%;height:100%;object-fit:cover" />'
                : '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:26px">👤</div>') +
      '</div>' +
      '<div style="min-width:0;flex:1">' +
        '<div style="color:#e7edf6;font-weight:700;font-size:16px">' + ui.esc(u.phone || "สมาชิก") + '</div>' +
        '<div style="' + LABEL + '">โทรศัพท์: ' + ui.esc(u.phone || "-") + '</div>' +
        '<button data-avatar style="margin-top:4px;background:none;border:0;cursor:pointer;padding:0;' +
          'color:' + ui.gold() + ';font-size:13px;font-family:inherit">🖼️ เปลี่ยนรูปโปรไฟล์</button>' +
      '</div></div>';

    var refresh = '<div style="margin-bottom:12px">' +
      ghostBtn('data-refresh', '🔄 รีเฟรชโปรไฟล์/บัญชี') + '</div>';

    var stats = '<div style="display:flex;gap:10px;margin-bottom:14px">' +
      statCard('แต้มของคุณ', fmt(u.points)) +
      statCard('ยอดเงินคงเหลือ', bal != null ? ui.baht(bal) : '-') +
      statCard('Ranking', u.rank ? ui.esc(u.rank) : '-') +
    '</div>';

    var bankHead = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">' +
      '<div style="color:#e7edf6;font-weight:600;font-size:15px">รายการบัญชีธนาคาร</div>' +
      '<span style="background:#0f131c;border:1px solid #2a3240;border-radius:999px;padding:2px 10px;' +
        'font-size:12px;color:#8b93a4">' + accounts.length + '/' + MAX_BANKS + '</span></div>' +
      '<div style="' + LABEL + ';margin-bottom:10px">บัญชีที่เพิ่มใหม่ต้องรอแอดมินอนุมัติก่อนจึงจะใช้ถอนได้</div>';

    var bankList = accounts.length
      ? accounts.map(bankRow).join("")
      : '<div style="text-align:center;color:#8b93a4;padding:12px 0;font-size:14px">ยังไม่มีบัญชีธนาคาร</div>';

    var addBtn = accounts.length >= MAX_BANKS
      ? '<div style="' + LABEL + ';text-align:center;padding:6px 0">เพิ่มบัญชีครบ ' + MAX_BANKS + ' บัญชีแล้ว</div>'
      : '<div style="margin-top:6px">' + ghostBtn('data-add-bank', '➕ เพิ่มบัญชี') + '</div>';

    var histBtns = '<div style="display:flex;gap:10px;margin-top:14px">' +
      '<div style="flex:1">' + ghostBtn('data-hist-deposit', '📥 ประวัติฝาก') + '</div>' +
      '<div style="flex:1">' + ghostBtn('data-hist-withdraw', '📤 ประวัติถอน') + '</div>' +
    '</div>';

    var logout = '<div style="margin-top:14px;border-top:1px solid #232a3a;padding-top:12px">' +
      '<button data-logout style="width:100%;border:1px solid #3a2630;border-radius:10px;padding:11px;cursor:pointer;' +
      'font-weight:600;color:#ff8080;font-family:inherit;font-size:14px;background:#0f131c">ออกจากระบบ</button></div>';

    m.setBody(head + info + refresh + stats + completeForm(u) + bankHead + bankList + addBtn + histBtns + logout);
    wireMain();
  }

  function wireMain() {
    var p = m.panel;
    var av = p.querySelector("[data-avatar]");
    if (av) av.addEventListener("click", openAvatarPicker);
    var rf = p.querySelector("[data-refresh]");
    if (rf) rf.addEventListener("click", function () {
      rf.disabled = true; rf.textContent = "กำลังรีเฟรช…";
      reload();
    });
    var ab = p.querySelector("[data-add-bank]");
    if (ab) ab.addEventListener("click", openAddBank);

    var hd = p.querySelector("[data-hist-deposit]");
    if (hd) hd.addEventListener("click", function () { openHistory("deposit"); });
    var hw = p.querySelector("[data-hist-withdraw]");
    if (hw) hw.addEventListener("click", function () { openHistory("withdraw"); });
    var lo = p.querySelector("[data-logout]");
    if (lo) lo.addEventListener("click", function () {
      if (window.PG77_LOGIN && window.PG77_LOGIN.logout) window.PG77_LOGIN.logout();
      else { try { localStorage.removeItem("pg77_token"); } catch (e) {} window.location.reload(); }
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

  /* ---------- add-bank sub-view ---------- */
  function openAddBank() {
    var bankOptions = (data && data.BANKS ? data.BANKS : []).map(function (b) {
      return '<option value="' + ui.esc(b[0]) + '">' + ui.esc(b[1]) + '</option>';
    }).join("");
    m.setBody(ui.head("เพิ่มบัญชีธนาคาร") +
      '<div style="display:flex;flex-direction:column;gap:10px">' +
        '<select data-bank-code style="' + INPUT + ';margin-bottom:0">' + bankOptions + '</select>' +
        '<input data-bank-number type="text" inputmode="numeric" autocomplete="off" ' +
          'placeholder="เลขที่บัญชี (ตัวเลขเท่านั้น)" style="' + INPUT + ';margin-bottom:0" />' +
        '<input data-bank-name type="text" autocomplete="off" ' +
          'placeholder="ชื่อบัญชี (ตรงตามสมุด/แอปธนาคาร)" style="' + INPUT + ';margin-bottom:0" />' +
        '<div data-bank-msg style="min-height:18px;font-size:13px;color:#ff8080"></div>' +
        goldBtn('data-bank-add', 'บันทึกบัญชี') +
        ghostBtn('data-bank-back', '← กลับ') +
      '</div>');
    var p = m.panel;
    var codeEl = p.querySelector("[data-bank-code]");
    var numEl = p.querySelector("[data-bank-number]");
    var nameEl = p.querySelector("[data-bank-name]");
    var msgEl = p.querySelector("[data-bank-msg]");
    var btn = p.querySelector("[data-bank-add]");
    var back = p.querySelector("[data-bank-back]");

    numEl.addEventListener("input", function () {
      numEl.value = numEl.value.replace(/[^0-9]/g, "").slice(0, 20);
    });
    function submit() {
      var code = (codeEl.value || "").trim().toUpperCase();
      var number = (numEl.value || "").trim();
      var name = (nameEl.value || "").trim();
      msgEl.style.color = "#ff8080"; msgEl.textContent = "";
      if (!code) { msgEl.textContent = "เลือกธนาคารก่อน"; return; }
      if (number.length < 6) { msgEl.textContent = "กรอกเลขบัญชีให้ถูกต้อง"; return; }
      if (!name) { msgEl.textContent = "กรอกชื่อบัญชี"; return; }
      btn.disabled = true; btn.style.opacity = "0.6"; btn.textContent = "กำลังบันทึก…";
      api.post("/bank-accounts", {
        bank_code: code, bank_account_number: number, bank_account_name: name
      }).then(function () {
        ui.toast("เพิ่มบัญชีแล้ว รอแอดมินอนุมัติ");
        return reload();
      }).catch(function (err) {
        btn.disabled = false; btn.style.opacity = "1"; btn.textContent = "บันทึกบัญชี";
        msgEl.textContent = (err && err.message) || "เพิ่มบัญชีไม่สำเร็จ";
      });
    }
    btn.addEventListener("click", submit);
    nameEl.addEventListener("keydown", function (e) { if (e.key === "Enter") submit(); });
    if (back) back.addEventListener("click", renderMain);
  }

  /* ---------- deposit/withdraw history sub-view ---------- */
  function histRow(tx) {
    var txid = tx.transactionId || tx.id || "";
    var bank = tx.bankAccount || tx.userBankAccount || {};
    var sub = bank.bankCode
      ? data.bankLabel(bank.bankCode) + (bank.accountNumberMasked || bank.accountNumber ? ' · ' + ui.esc(bank.accountNumberMasked || bank.accountNumber) : '')
      : (tx.channel ? ui.esc(String(tx.channel)) : "");
    return '<div style="background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:12px 14px;margin-bottom:8px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px">' +
          '<div style="color:#fff;font-weight:700;font-size:16px">' + ui.baht(tx.amount) + '</div>' +
          data.statusBadge(tx.status) +
        '</div>' +
        (sub ? '<div style="' + LABEL + ';margin-top:6px">' + sub + '</div>' : '') +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;color:#5f6a7d;font-size:12px;margin-top:4px">' +
          '<span>' + ui.esc(fmtDate(tx.createdAt)) + '</span>' +
          (txid ? '<span>#' + ui.esc(String(txid)) + '</span>' : '') +
        '</div>' +
      '</div>';
  }

  function renderHistory(title, rows) {
    var body = ui.head(title);
    if (!rows || !rows.length) {
      body += '<div style="text-align:center;color:#8b93a4;padding:22px 0;font-size:14px">ยังไม่มีรายการ</div>';
    } else {
      body += rows.map(histRow).join("");
    }
    body += '<div style="margin-top:8px">' + ghostBtn('data-hist-back', '← กลับ') + '</div>';
    m.setBody(body);
    var back = m.panel.querySelector("[data-hist-back]");
    if (back) back.addEventListener("click", renderMain);
  }

  function openHistory(kind) {
    var title = kind === "deposit" ? "ประวัติการฝาก" : "ประวัติการถอน";
    var url = kind === "deposit" ? "/deposits" : "/withdrawals";
    m.setBody(ui.head(title) + '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    api.get(url).then(function (rows) {
      var list = Array.isArray(rows) ? rows : (rows && rows.items) || [];
      renderHistory(title, list);
    }).catch(function (err) {
      m.setBody(ui.head(title) +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>' +
        '<div style="margin-top:8px">' + ghostBtn('data-hist-back', '← กลับ') + '</div>');
      var back = m.panel.querySelector("[data-hist-back]");
      if (back) back.addEventListener("click", renderMain);
    });
  }

  /* ---------- avatar picker sub-view ---------- */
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

  function renderAvatarPicker() {
    var u = (state && state.me && state.me.user) || {};
    var avatars = (state && state.avatars) || [];
    m.setBody(ui.head("เปลี่ยนรูปโปรไฟล์") +
      '<div style="' + CARD + '">' + avatarGrid(avatars, u.avatarUrl) +
        '<div data-av-msg style="min-height:16px;font-size:13px;text-align:center;margin-top:10px"></div>' +
      '</div>' +
      goldBtn('data-av-save', 'บันทึกอวตาร', picked ? '' : 'opacity:0.5;pointer-events:none') +
      '<div style="margin-top:8px">' + ghostBtn('data-av-back', '← กลับ') + '</div>');
    var p = m.panel;
    p.querySelectorAll("[data-av]").forEach(function (el) {
      el.addEventListener("click", function () { picked = el.getAttribute("data-av"); renderAvatarPicker(); });
    });
    var back = p.querySelector("[data-av-back]");
    if (back) back.addEventListener("click", function () { picked = null; renderMain(); });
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
  }

  function openAvatarPicker() {
    // โหลด avatars แบบ lazy ครั้งแรก
    if (state && state.avatars) { renderAvatarPicker(); return; }
    m.setBody(ui.head("เปลี่ยนรูปโปรไฟล์") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลด…</div>');
    api.get("/site/avatars").then(function (r) {
      state.avatars = (r && r.avatars) || [];
      renderAvatarPicker();
    }).catch(function () {
      state.avatars = [];
      renderAvatarPicker();
    });
  }

  /* ---------- data ---------- */
  function reload() {
    return Promise.all([
      api.get("/me").catch(function () { return {}; }),
      api.get("/bank-accounts").catch(function () { return []; })
    ]).then(function (res) {
      var accounts = res[1];
      accounts = Array.isArray(accounts) ? accounts : (accounts && accounts.items) || [];
      var avatars = state && state.avatars; // เก็บ avatars ที่โหลดไว้แล้ว
      state = { me: res[0] || {}, accounts: accounts };
      if (avatars) state.avatars = avatars;
      renderMain();
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    picked = null; state = null;
    m = ui.modal(ui.head("ข้อมูลโปรไฟล์") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "โปรไฟล์", icon: "🖼️", group: "บัญชี", order: 5 };
  window.PG77_PROFILE = feature;
  if (PG77.features) PG77.features.register("profile", feature);
})();
