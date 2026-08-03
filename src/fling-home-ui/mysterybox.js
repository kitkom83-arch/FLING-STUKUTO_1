/* =========================================================
   FLING77 Home Lobby — mysterybox.js  (กล่องสุ่ม) — built on core
   ---------------------------------------------------------
   GET  /member/mystery-box/list -> [ { id, name, pricePoints, prizes[], status } ]
   GET  /points                  -> { balance }
   POST /member/mystery-box/open { boxId }
        -> { opened, prize{label,rewardType,rewardValue}, pointsBalance, walletBalance }
   expose window.PG77_MYSTERYBOX.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_MYSTERYBOX] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null, myPoints = 0;

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:14px 16px;margin-bottom:10px';
  var LABEL = 'color:#8b93a4;font-size:13px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }
  function fmt(n) { return num(n).toLocaleString("en-US"); }
  function prizeText(t, v) {
    if (t === "credit") return "เครดิต " + ui.baht(v);
    if (t === "diamond") return "💎 เพชร " + fmt(v);
    if (t === "point") return "⭐ แต้ม " + fmt(v);
    return ui.esc(String(v || "รางวัล"));
  }

  function boxCard(b) {
    var g = ui.gold();
    var price = num(b.pricePoints);
    var afford = myPoints >= price;
    var prizes = (b.prizes || []).slice(0, 4).map(function (p) {
      return '<span style="display:inline-block;background:#0b0e15;border:1px solid #232a3a;border-radius:8px;' +
        'padding:3px 8px;margin:2px 4px 2px 0;font-size:12px;color:#c8d0dc">' + ui.esc(p.label || "รางวัล") + '</span>';
    }).join("");
    return '<div style="' + CARD + '">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
        '<span style="color:#e7edf6;font-weight:700;font-size:16px">📦 ' + ui.esc(b.name) + '</span>' +
        '<span style="color:' + g + ';font-weight:800;font-size:15px;white-space:nowrap">' + fmt(price) + ' แต้ม</span>' +
      '</div>' +
      (prizes ? '<div style="margin-bottom:8px">' + prizes + '</div>' : '') +
      '<button data-open="' + ui.esc(b.id) + '" ' + (afford ? '' : 'disabled') +
        ' style="width:100%;border:0;border-radius:10px;padding:12px;cursor:pointer;font-weight:700;font-size:14px;' +
        'color:#1a1300;font-family:inherit;opacity:' + (afford ? '1' : '0.5') + ';' +
        'background:linear-gradient(180deg,' + g + ',' + g + 'cc)">' +
        (afford ? 'เปิดกล่อง' : 'แต้มไม่พอ') + '</button>' +
      '</div>';
  }

  function render(boxes) {
    var g = ui.gold();
    var list = (boxes && boxes.length)
      ? boxes.map(boxCard).join("")
      : '<div style="text-align:center;color:#8b93a4;padding:18px 0;font-size:14px">ยังไม่มีกล่องสุ่มตอนนี้</div>';

    m.setBody(ui.head("กล่องสุ่ม") +
      '<div style="' + CARD + ';text-align:center">' +
        '<div style="' + LABEL + '">แต้มของคุณ</div>' +
        '<div style="color:' + g + ';font-weight:800;font-size:30px;margin-top:2px">' + fmt(myPoints) + ' แต้ม</div>' +
      '</div>' +
      '<div data-reveal style="min-height:0"></div>' +
      '<div data-msg style="min-height:16px;font-size:13px;color:#ff8080;text-align:center;margin-bottom:6px"></div>' +
      list);
    wire();
  }

  function wire() {
    var p = m.panel;
    var msg = p.querySelector("[data-msg]");
    var reveal = p.querySelector("[data-reveal]");
    p.querySelectorAll("[data-open]").forEach(function (btn) {
      if (btn.disabled) return;
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-open");
        btn.disabled = true; btn.style.opacity = "0.6"; btn.textContent = "กำลังเปิด…";
        if (msg) msg.textContent = "";
        api.post("/member/mystery-box/open", { boxId: id }).then(function (r) {
          var prize = r && r.prize;
          if (reveal && prize) {
            reveal.innerHTML = '<div style="text-align:center;background:' + ui.gold() + '22;border:1px solid ' + ui.gold() +
              ';border-radius:12px;padding:16px;margin-bottom:10px">' +
              '<div style="font-size:34px">🎉</div>' +
              '<div style="color:#e7edf6;font-weight:700;margin-top:4px">คุณได้รับ</div>' +
              '<div style="color:' + ui.gold() + ';font-weight:800;font-size:20px;margin-top:2px">' +
              ui.esc(prize.label || "รางวัล") + ' · ' + prizeText(prize.rewardType, prize.rewardValue) + '</div></div>';
          }
          ui.toast("เปิดกล่องสำเร็จ!");
          if (api.refreshWallet) api.refreshWallet();
          return reload(true);
        }).catch(function (err) {
          if (msg) msg.textContent = (err && err.message) || "เปิดกล่องไม่สำเร็จ";
          reload();
        });
      });
    });
  }

  function reload(keepReveal) {
    var prev = null;
    if (keepReveal && m && m.panel) {
      var r = m.panel.querySelector("[data-reveal]");
      if (r) prev = r.innerHTML;
    }
    return Promise.all([
      api.get("/points").catch(function () { return { balance: 0 }; }),
      api.get("/member/mystery-box/list")
    ]).then(function (res) {
      myPoints = num(res[0] && res[0].balance);
      render(res[1] || []);
      if (prev) { var r2 = m.panel.querySelector("[data-reveal]"); if (r2) r2.innerHTML = prev; }
    }).catch(function (err) {
      m.setBody(ui.head("กล่องสุ่ม") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("กล่องสุ่ม") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "กล่องสุ่ม", icon: "📦", group: "ความสนุก", order: 40 };
  window.PG77_MYSTERYBOX = feature;
  if (PG77.features) PG77.features.register("mysterybox", feature);
})();
