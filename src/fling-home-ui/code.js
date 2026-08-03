/* =========================================================
   FLING77 Home Lobby — code.js  (แลกโค้ด/คูปอง) — built on core
   ---------------------------------------------------------
   POST /code-center/redeem       { code }
        -> { redeem{rewardType,amount,label,status,code}, reward, cashWalletMutation }
   GET  /code-center/redeem-logs  -> { redeemLogs[{ id, type, amount, label, status, createdAt }] }
   expose window.PG77_CODE.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_CODE] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null;

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:12px 14px;margin-bottom:8px';
  var LABEL = 'color:#8b93a4;font-size:13px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }
  function fmt(n) { return num(n).toLocaleString("en-US"); }
  function typeLabel(t) {
    return t === "credit" ? "เครดิต" : t === "coupon" ? "🎟️ คูปอง" : t === "box" ? "📦 กล่อง" :
      t === "diamond" ? "💎 เพชร" : t === "pending_reward" ? "⏳ รอดำเนินการ" : (t || "รางวัล");
  }
  function dt(s) {
    try { return new Date(s).toLocaleString("th-TH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }); }
    catch (e) { return ""; }
  }

  function logRow(r) {
    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;' + CARD + '">' +
      '<div style="min-width:0">' +
        '<div style="color:#e7edf6;font-size:14px;font-weight:600">' + ui.esc(typeLabel(r.type)) +
          (r.label ? ' · ' + ui.esc(r.label) : '') + '</div>' +
        '<div style="' + LABEL + '">' + ui.esc(dt(r.createdAt)) + '</div>' +
      '</div>' +
      (num(r.amount) ? '<div style="color:' + ui.gold() + ';font-weight:700;white-space:nowrap">+' + fmt(r.amount) + '</div>' : '') +
      '</div>';
  }

  function render(logs) {
    var g = ui.gold();
    var inputCss = 'flex:1;min-width:0;background:#0f131c;border:1px solid #2a3240;border-radius:10px;' +
      'padding:12px 14px;color:#e7edf6;font-size:15px;font-family:inherit;outline:none;letter-spacing:1px;text-transform:uppercase';

    var list = (logs && logs.length)
      ? logs.map(logRow).join("")
      : '<div style="text-align:center;color:#8b93a4;padding:14px 0;font-size:13px">ยังไม่มีประวัติแลกโค้ด</div>';

    m.setBody(ui.head("แลกโค้ด / คูปอง") +
      '<div style="' + CARD + '">' +
        '<div style="' + LABEL + ';margin-bottom:8px">กรอกโค้ดที่ได้รับเพื่อรับรางวัล</div>' +
        '<div style="display:flex;gap:8px">' +
          '<input data-code placeholder="เช่น FLING100" style="' + inputCss + '" />' +
          '<button data-redeem style="border:0;border-radius:10px;padding:0 18px;cursor:pointer;font-weight:700;' +
            'color:#1a1300;font-family:inherit;font-size:14px;background:linear-gradient(180deg,' + g + ',' + g + 'cc)">แลก</button>' +
        '</div>' +
        '<div data-msg style="min-height:16px;font-size:13px;margin-top:8px;text-align:center"></div>' +
      '</div>' +
      '<div style="color:#e7edf6;font-weight:600;font-size:14px;margin:14px 0 8px">ประวัติการแลก</div>' +
      list);
    wire();
  }

  function wire() {
    var p = m.panel;
    var input = p.querySelector("[data-code]");
    var btn = p.querySelector("[data-redeem]");
    var msg = p.querySelector("[data-msg]");

    function submit() {
      var code = (input && input.value || "").trim();
      if (!code) { if (msg) { msg.style.color = "#ff8080"; msg.textContent = "กรุณากรอกโค้ด"; } return; }
      btn.disabled = true; btn.style.opacity = "0.6"; btn.textContent = "…";
      if (msg) { msg.style.color = "#8b93a4"; msg.textContent = "กำลังตรวจสอบ…"; }
      api.post("/code-center/redeem", { code: code }).then(function (r) {
        var rd = (r && r.redeem) || {};
        var amt = num(rd.amount || rd.rewardAmount);
        if (msg) {
          msg.style.color = "#2fb56b";
          msg.textContent = "✓ แลกสำเร็จ! ได้รับ " + typeLabel(rd.rewardType || rd.type) + (amt ? " " + fmt(amt) : "");
        }
        ui.toast("แลกโค้ดสำเร็จ");
        if (input) input.value = "";
        if (api.refreshWallet) api.refreshWallet();
        return reloadLogs();
      }).catch(function (err) {
        if (msg) { msg.style.color = "#ff8080"; msg.textContent = (err && err.message) || "แลกโค้ดไม่สำเร็จ"; }
      }).then(function () {
        btn.disabled = false; btn.style.opacity = "1"; btn.textContent = "แลก";
      });
    }

    if (btn) btn.addEventListener("click", submit);
    if (input) input.addEventListener("keydown", function (e) { if (e.key === "Enter") submit(); });
  }

  function reloadLogs() {
    return api.get("/code-center/redeem-logs").then(function (r) {
      var p = m.panel;
      var input = p.querySelector("[data-code]");
      var keep = input ? input.value : "";
      render((r && r.redeemLogs) || []);
      var input2 = m.panel.querySelector("[data-code]");
      if (input2 && keep) input2.value = keep;
    }).catch(function () {});
  }

  function reload() {
    return api.get("/code-center/redeem-logs").then(function (r) {
      render((r && r.redeemLogs) || []);
    }).catch(function (err) {
      render([]);
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("แลกโค้ด / คูปอง") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "แลกโค้ด / คูปอง", icon: "🎟️", group: "ความสนุก", order: 70 };
  window.PG77_CODE = feature;
  if (PG77.features) PG77.features.register("code", feature);
})();
