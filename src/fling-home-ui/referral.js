/* =========================================================
   FLING77 Home Lobby — referral.js  (แนะนำเพื่อน) — built on core
   ---------------------------------------------------------
   GET  /member/referral          -> { code, link, summary{invited,rewarded,
                                        pending,totalEarned}, referralBalance,
                                        walletRule{enabled,minWithdraw,...},
                                        invited[], tierLadder, freeCredit, rules }
   POST /member/referral/redeem   { amount }  -> ย้ายยอดกระเป๋าแนะนำเพื่อน
                                                 เข้ากระเป๋าเงินสด (ถอนได้)
   ใช้ shared runtime จาก window.PG77 (core.js) ทั้งหมด
   expose window.PG77_REFERRAL.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_REFERRAL] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null, data = null;

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:12px 14px;margin-bottom:8px';
  var LABEL = 'color:#8b93a4;font-size:13px';
  var VALUE = 'color:#e7edf6;font-weight:700;font-size:15px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }

  function statBox(label, value, color) {
    return '<div style="flex:1;min-width:0;text-align:center;background:#0f131c;border:1px solid #232a3a;' +
      'border-radius:12px;padding:12px 8px">' +
      '<div style="' + VALUE + ';color:' + (color || '#e7edf6') + '">' + ui.esc(value) + '</div>' +
      '<div style="' + LABEL + ';margin-top:3px">' + ui.esc(label) + '</div></div>';
  }

  function render(d) {
    data = d;
    var g = ui.gold();
    var s = d.summary || {};
    var refBal = num(d.referralBalance);
    var rule = d.walletRule || {};

    var invitedList = (d.invited && d.invited.length)
      ? d.invited.map(function (r) {
          var st = r.status === "rewarded"
            ? '<span style="color:#2fb56b">ได้โบนัสแล้ว +' + ui.esc(r.bonusAmount) + '</span>'
            : '<span style="color:#f5b301">รอเงื่อนไข</span>';
          return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;' + CARD + '">' +
            '<div style="color:#e7edf6;font-size:14px">' + ui.esc(r.name || "เพื่อน") + '</div>' +
            '<div style="font-size:13px">' + st + '</div></div>';
        }).join("")
      : '<div style="text-align:center;color:#8b93a4;padding:12px 0;font-size:13px">ยังไม่มีเพื่อนที่เชิญ — แชร์ลิงก์ด้านบนได้เลย</div>';

    var inputCss = 'flex:1;min-width:0;background:#0f131c;border:1px solid #2a3240;border-radius:10px;' +
      'padding:11px 13px;color:#e7edf6;font-size:13px;font-family:inherit;outline:none';

    var redeemBlock = rule.enabled
      ? '<div style="' + CARD + '">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
            '<span style="' + LABEL + '">ยอดในกระเป๋าแนะนำเพื่อน</span>' +
            '<span style="' + VALUE + ';color:' + g + '">' + ui.baht(refBal) + '</span></div>' +
          (num(rule.minWithdraw) ? '<div style="' + LABEL + ';margin-bottom:8px">ถอนขั้นต่ำ ' + ui.baht(rule.minWithdraw) + '</div>' : '') +
          '<button data-ref-redeem ' + (refBal > 0 ? '' : 'disabled') + ' style="width:100%;border:0;border-radius:12px;padding:12px;' +
            'cursor:pointer;font-weight:700;font-size:14px;color:#1a1300;font-family:inherit;' +
            'opacity:' + (refBal > 0 ? '1' : '0.5') + ';background:linear-gradient(180deg,' + g + ',' + g + 'cc)">' +
            'ย้ายเข้ากระเป๋าเงินสด</button>' +
          '<div data-ref-msg style="min-height:16px;font-size:13px;color:#ff8080;margin-top:6px"></div>' +
        '</div>'
      : '';

    var body = ui.head("แนะนำเพื่อน") +
      '<div style="display:flex;gap:8px;margin-bottom:12px">' +
        statBox("เชิญแล้ว", num(s.invited) + " คน") +
        statBox("ได้โบนัส", num(s.rewarded) + " คน", "#2fb56b") +
        statBox("รายได้รวม", ui.baht(s.totalEarned), g) +
      '</div>' +
      '<div style="' + CARD + '">' +
        '<div style="' + LABEL + ';margin-bottom:6px">โค้ดแนะนำของคุณ</div>' +
        '<div style="' + VALUE + ';color:' + g + ';font-size:20px;letter-spacing:2px;margin-bottom:10px">' + ui.esc(d.code || "-") + '</div>' +
        '<div style="display:flex;gap:8px">' +
          '<input data-ref-link readonly value="' + ui.esc(d.link || "") + '" style="' + inputCss + '" />' +
          '<button data-ref-copy style="border:1px solid ' + g + ';background:transparent;color:' + g + ';' +
            'border-radius:10px;padding:0 14px;cursor:pointer;font-weight:700;font-family:inherit;font-size:13px">คัดลอก</button>' +
        '</div>' +
      '</div>' +
      redeemBlock +
      '<div style="color:#e7edf6;font-weight:600;font-size:14px;margin:14px 0 8px">เพื่อนที่เชิญ</div>' +
      invitedList +
      (d.rules ? '<div style="' + LABEL + ';margin-top:12px;line-height:1.6;white-space:pre-wrap">' + ui.esc(d.rules) + '</div>' : '');

    m.setBody(body);
    wire();
  }

  function wire() {
    var p = m.panel;
    var linkEl = p.querySelector("[data-ref-link]");
    var copyBtn = p.querySelector("[data-ref-copy]");
    var redeemBtn = p.querySelector("[data-ref-redeem]");
    var msgEl = p.querySelector("[data-ref-msg]");

    if (copyBtn && linkEl) {
      copyBtn.addEventListener("click", function () {
        linkEl.select && linkEl.select();
        var done = function () { copyBtn.textContent = "คัดลอกแล้ว"; setTimeout(function () { copyBtn.textContent = "คัดลอก"; }, 1500); };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(linkEl.value).then(done, function () { document.execCommand("copy"); done(); });
          } else { document.execCommand("copy"); done(); }
        } catch (e) { document.execCommand("copy"); done(); }
      });
    }

    if (redeemBtn) {
      redeemBtn.addEventListener("click", function () {
        var bal = num(data && data.referralBalance);
        if (bal <= 0) return;
        redeemBtn.disabled = true; redeemBtn.style.opacity = "0.6"; redeemBtn.textContent = "กำลังย้าย…";
        if (msgEl) { msgEl.style.color = "#ff8080"; msgEl.textContent = ""; }
        api.post("/member/referral/redeem", { amount: bal }).then(function () {
          ui.toast("ย้ายเข้ากระเป๋าเงินสดแล้ว");
          if (api.refreshWallet) api.refreshWallet();
          return reload();
        }).catch(function (err) {
          redeemBtn.disabled = false; redeemBtn.style.opacity = "1"; redeemBtn.textContent = "ย้ายเข้ากระเป๋าเงินสด";
          if (msgEl) msgEl.textContent = (err && err.message) || "ย้ายยอดไม่สำเร็จ";
        });
      });
    }
  }

  function reload() {
    return api.get("/member/referral").then(render).catch(function (err) {
      m.setBody(ui.head("แนะนำเพื่อน") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("แนะนำเพื่อน") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "แนะนำเพื่อน", icon: "👥", group: "รายได้", order: 10 };
  window.PG77_REFERRAL = feature;
  if (PG77.features) PG77.features.register("referral", feature);
})();
