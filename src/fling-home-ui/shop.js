/* =========================================================
   FLING77 Home Lobby — shop.js  (ร้านค้าแลกพอยต์) — built on core
   ---------------------------------------------------------
   GET  /member/shop/items -> [ { id, name, description, pricePoints,
                                  rewardType, rewardValue, stock, status } ]
   GET  /points            -> { balance }
   POST /member/shop/redeem { itemId }
   expose window.PG77_SHOP.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_SHOP] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null, myPoints = 0;

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:14px 16px;margin-bottom:10px';
  var LABEL = 'color:#8b93a4;font-size:13px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }
  function fmt(n) { return num(n).toLocaleString("en-US"); }
  function rewardText(t, v) {
    if (t === "credit") return "เครดิต " + ui.baht(v);
    if (t === "diamond") return "💎 เพชร " + fmt(v);
    return ui.esc(String(v || "ของรางวัล"));
  }

  function itemCard(it) {
    var g = ui.gold();
    var price = num(it.pricePoints);
    var out = num(it.stock) === 0;
    var afford = myPoints >= price && !out;
    return '<div style="' + CARD + '">' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:4px">' +
        '<span style="color:#e7edf6;font-weight:700;font-size:15px">' + ui.esc(it.name) + '</span>' +
        '<span style="color:' + g + ';font-weight:800;font-size:15px;white-space:nowrap">' + fmt(price) + ' แต้ม</span>' +
      '</div>' +
      (it.description ? '<div style="' + LABEL + ';margin-bottom:6px">' + ui.esc(it.description) + '</div>' : '') +
      '<div style="' + LABEL + ';margin-bottom:8px">ได้รับ: <b style="color:#e7edf6">' + rewardText(it.rewardType, it.rewardValue) + '</b>' +
        (num(it.stock) > 0 ? ' · เหลือ ' + fmt(it.stock) : '') + '</div>' +
      '<button data-redeem="' + ui.esc(it.id) + '" ' + (afford ? '' : 'disabled') +
        ' style="width:100%;border:0;border-radius:10px;padding:11px;cursor:pointer;font-weight:700;font-size:14px;' +
        'color:#1a1300;font-family:inherit;opacity:' + (afford ? '1' : '0.5') + ';' +
        'background:linear-gradient(180deg,' + g + ',' + g + 'cc)">' +
        (out ? 'ของหมด' : afford ? 'แลกเลย' : 'แต้มไม่พอ') + '</button>' +
      '</div>';
  }

  function render(items) {
    var g = ui.gold();
    var list = (items && items.length)
      ? items.map(itemCard).join("")
      : '<div style="text-align:center;color:#8b93a4;padding:18px 0;font-size:14px">ยังไม่มีสินค้าในร้านค้าตอนนี้</div>';

    m.setBody(ui.head("ร้านค้าแลกพอยต์") +
      '<div style="' + CARD + ';text-align:center">' +
        '<div style="' + LABEL + '">แต้มของคุณ</div>' +
        '<div style="color:' + g + ';font-weight:800;font-size:30px;margin-top:2px">' + fmt(myPoints) + ' แต้ม</div>' +
      '</div>' +
      '<div data-msg style="min-height:16px;font-size:13px;color:#ff8080;text-align:center;margin-bottom:6px"></div>' +
      list);
    wire();
  }

  function wire() {
    var p = m.panel;
    var msg = p.querySelector("[data-msg]");
    p.querySelectorAll("[data-redeem]").forEach(function (btn) {
      if (btn.disabled) return;
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-redeem");
        btn.disabled = true; btn.style.opacity = "0.6"; btn.textContent = "กำลังแลก…";
        if (msg) { msg.style.color = "#ff8080"; msg.textContent = ""; }
        api.post("/member/shop/redeem", { itemId: id }).then(function () {
          ui.toast("แลกสำเร็จ");
          if (api.refreshWallet) api.refreshWallet();
          return reload();
        }).catch(function (err) {
          if (msg) msg.textContent = (err && err.message) || "แลกไม่สำเร็จ";
          reload();
        });
      });
    });
  }

  function reload() {
    return Promise.all([
      api.get("/points").catch(function () { return { balance: 0 }; }),
      api.get("/member/shop/items")
    ]).then(function (res) {
      myPoints = num(res[0] && res[0].balance);
      render(res[1] || []);
    }).catch(function (err) {
      m.setBody(ui.head("ร้านค้าแลกพอยต์") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("ร้านค้าแลกพอยต์") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "ร้านค้าแลกพอยต์", icon: "🛒", group: "ความสนุก", order: 30 };
  window.PG77_SHOP = feature;
  if (PG77.features) PG77.features.register("shop", feature);
})();
