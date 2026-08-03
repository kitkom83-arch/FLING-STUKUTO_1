/* =========================================================
   FLING77 Home Lobby — help.js  (ติดต่อ / ช่วยเหลือ) — built on core
   ---------------------------------------------------------
   GET /site/help-links -> { enabled, name,
        items[{ id, label, type(link|embed|image|text|modal), url, text, html }] }
   expose window.PG77_HELP.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_HELP] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null;

  var LABEL = 'color:#8b93a4;font-size:13px';

  function itemRow(it) {
    var g = ui.gold();
    if (it.type === "link") {
      return '<a href="' + ui.esc(it.url) + '" target="_blank" rel="noopener" ' +
        'style="display:flex;align-items:center;justify-content:space-between;gap:10px;text-decoration:none;' +
        'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:14px 16px;margin-bottom:8px">' +
        '<span style="color:#e7edf6;font-weight:600;font-size:14px">' + ui.esc(it.label) + '</span>' +
        '<span style="color:' + g + ';font-size:18px">›</span></a>';
    }
    if (it.type === "image") {
      return '<div style="margin-bottom:8px">' +
        (it.label ? '<div style="color:#e7edf6;font-weight:600;font-size:14px;margin-bottom:6px">' + ui.esc(it.label) + '</div>' : '') +
        '<img src="' + ui.esc(it.url) + '" style="width:100%;border-radius:12px" /></div>';
    }
    if (it.type === "embed") {
      return '<div style="margin-bottom:8px">' +
        (it.label ? '<div style="color:#e7edf6;font-weight:600;font-size:14px;margin-bottom:6px">' + ui.esc(it.label) + '</div>' : '') +
        '<div style="border-radius:12px;overflow:hidden">' + String(it.html || "") + '</div></div>';
    }
    // text / modal / fallback
    return '<div style="background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:14px 16px;margin-bottom:8px">' +
      '<div style="color:#e7edf6;font-weight:600;font-size:14px' + (it.text ? ';margin-bottom:6px' : '') + '">' + ui.esc(it.label) + '</div>' +
      (it.text ? '<div style="' + LABEL + ';line-height:1.6">' + ui.esc(it.text) + '</div>' : '') + '</div>';
  }

  function render(cfg) {
    var name = (cfg && cfg.name) || "ติดต่อ / ช่วยเหลือ";
    var items = (cfg && cfg.items) || [];
    var body = ui.head(name);
    body += (items.length)
      ? items.map(itemRow).join("")
      : '<div style="text-align:center;color:#8b93a4;padding:20px 0;font-size:14px">ยังไม่มีช่องทางช่วยเหลือ</div>';
    m.setBody(body);
  }

  function reload() {
    return api.get("/site/help-links").then(render).catch(function (err) {
      m.setBody(ui.head("ติดต่อ / ช่วยเหลือ") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    m = ui.modal(ui.head("ติดต่อ / ช่วยเหลือ") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "ติดต่อ / ช่วยเหลือ", icon: "💬", group: "อื่นๆ", order: 20 };
  window.PG77_HELP = feature;
  if (PG77.features) PG77.features.register("help", feature);
})();
