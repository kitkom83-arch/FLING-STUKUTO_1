/* =========================================================
   FLING77 Home Lobby — bank.js  (จัดการบัญชีธนาคาร) — built on core
   ---------------------------------------------------------
   เปิดแผงจัดการบัญชี:
     - ดึงรายการบัญชีของฉัน  GET /bank-accounts  (พร้อมสถานะ)
     - ฟอร์มเพิ่มบัญชีใหม่    POST /bank-accounts
         body { bank_code, bank_account_number, bank_account_name }
     - บัญชีที่เพิ่มจะเป็นสถานะ "รออนุมัติ" จนแอดมินอนุมัติ จึงถอนได้

   ใช้ shared runtime ทั้งหมดจาก window.PG77 (core.js)
   expose window.PG77_BANK.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_BANK] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui, data = PG77.data;

  var m = null; // modal instance

  function render(accounts) {
    var g = ui.gold();
    var list = (accounts && accounts.length)
      ? accounts.map(function (a) {
          return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;' +
            'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:12px 14px;margin-bottom:8px">' +
              '<div style="min-width:0">' +
                '<div style="color:#e7edf6;font-weight:600;font-size:14px">' + ui.esc(data.bankLabel(a.bankCode)) + '</div>' +
                '<div style="color:#8b93a4;font-size:13px;margin-top:2px">' +
                  ui.esc(a.accountNumberMasked || a.accountNumber || "") +
                  (a.accountName ? ' · ' + ui.esc(a.accountName) : '') + '</div>' +
              '</div>' +
              data.statusBadge(a.status) +
            '</div>';
        }).join("")
      : '<div style="text-align:center;color:#8b93a4;padding:14px 0;font-size:14px">ยังไม่มีบัญชีธนาคาร เพิ่มบัญชีแรกด้านล่างได้เลย</div>';

    var bankOptions = data.BANKS.map(function (b) {
      return '<option value="' + b[0] + '">' + ui.esc(b[1]) + '</option>';
    }).join("");

    var inputCss = 'width:100%;background:#0f131c;border:1px solid #2a3240;border-radius:10px;' +
      'padding:11px 13px;color:#e7edf6;font-size:14px;font-family:inherit;outline:none';

    var body = ui.head("จัดการบัญชี") +
      '<div style="margin-bottom:16px">' + list + '</div>' +
      '<div style="height:1px;background:#232a3a;margin:6px 0 16px"></div>' +
      '<div style="color:#e7edf6;font-weight:600;font-size:15px;margin-bottom:10px">➕ เพิ่มบัญชีใหม่</div>' +
      '<div style="display:flex;flex-direction:column;gap:10px">' +
        '<select data-bank-code style="' + inputCss + '">' + bankOptions + '</select>' +
        '<input data-bank-number type="text" inputmode="numeric" autocomplete="off" ' +
          'placeholder="เลขที่บัญชี (ตัวเลขเท่านั้น)" style="' + inputCss + '" />' +
        '<input data-bank-name type="text" autocomplete="off" ' +
          'placeholder="ชื่อบัญชี (ตรงตามสมุด/แอปธนาคาร)" style="' + inputCss + '" />' +
        '<div data-bank-msg style="min-height:18px;font-size:13px;color:#ff8080"></div>' +
        '<button data-bank-add style="width:100%;border:0;border-radius:12px;padding:13px;cursor:pointer;' +
          'font-weight:700;font-size:15px;color:#1a1300;font-family:inherit;' +
          'background:linear-gradient(180deg,' + g + ',' + g + 'cc)">บันทึกบัญชี</button>' +
      '</div>';

    m.setBody(body);
    wireForm();
  }

  function wireForm() {
    var p = m.panel;
    var codeEl = p.querySelector("[data-bank-code]");
    var numEl = p.querySelector("[data-bank-number]");
    var nameEl = p.querySelector("[data-bank-name]");
    var msgEl = p.querySelector("[data-bank-msg]");
    var btn = p.querySelector("[data-bank-add]");
    if (!btn) return;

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
  }

  function reload() {
    return api.get("/bank-accounts").then(function (accounts) {
      render(Array.isArray(accounts) ? accounts : (accounts && accounts.items) || []);
    }).catch(function (err) {
      m.setBody(ui.head("จัดการบัญชี") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("จัดการบัญชี") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "จัดการบัญชี", icon: "💳", group: "บัญชี", order: 10 };
  window.PG77_BANK = feature;
  if (PG77.features) PG77.features.register("bank", feature);
})();
