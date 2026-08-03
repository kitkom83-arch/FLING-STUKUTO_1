/* =========================================================
   FLING77 Home Lobby — hub.js  (เมนูรวมทุกฟีเจอร์ อัตโนมัติ)
   ---------------------------------------------------------
   อ่านจาก PG77.features.list() แล้วเรนเดอร์เป็น grid แยกกลุ่ม
   ฟีเจอร์ใหม่แค่ register(meta) ก็โผล่ที่นี่เอง ไม่ต้องแก้ไฟล์นี้
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) return;
  var PG77 = window.PG77;
  var ui = PG77.ui, api = PG77.api;

  // ลำดับ + ชื่อกลุ่ม (กลุ่มที่ไม่อยู่ในนี้จะไปกอง "อื่นๆ" ท้ายสุด)
  var GROUP_ORDER = { "รายได้": 1, "ความสนุก": 2, "บัญชี": 3, "อื่นๆ": 9 };

  function groupRank(name) {
    return GROUP_ORDER[name] != null ? GROUP_ORDER[name] : 8;
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    var items = (PG77.features.list ? PG77.features.list() : [])
      .filter(function (f) { return f.id !== "hub"; });

    // จัดกลุ่ม
    var groups = {};
    items.forEach(function (f) { (groups[f.group] = groups[f.group] || []).push(f); });
    var groupNames = Object.keys(groups).sort(function (a, b) {
      return groupRank(a) - groupRank(b) || a.localeCompare(b);
    });

    var g = ui.gold();
    var body = ui.head("เมนูทั้งหมด");
    if (!items.length) {
      body += '<div style="text-align:center;color:#8b93a4;padding:22px 0">ยังไม่มีเมนูเพิ่มเติม</div>';
    } else {
      groupNames.forEach(function (gn) {
        body += '<div style="color:#8b93a4;font-size:12px;font-weight:600;margin:12px 2px 8px">' + ui.esc(gn) + '</div>';
        body += '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px">';
        groups[gn].forEach(function (f) {
          body += '<button data-feat="' + ui.esc(f.id) + '" ' +
            'style="display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;' +
            'background:#151a24;border:1px solid #2a3240;border-radius:14px;padding:14px 6px;' +
            'color:#e7edf6;font-family:inherit;font-size:12.5px;line-height:1.25;text-align:center">' +
            '<span style="font-size:24px">' + ui.esc(f.icon) + '</span>' +
            '<span>' + ui.esc(f.title) + '</span>' +
            '</button>';
        });
        body += '</div>';
      });
    }

    var m = ui.modal(body);
    var btns = m.panel.querySelectorAll("[data-feat]");
    Array.prototype.forEach.call(btns, function (b) {
      b.addEventListener("mouseenter", function () { b.style.borderColor = g; });
      b.addEventListener("mouseleave", function () { b.style.borderColor = "#2a3240"; });
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-feat");
        m.close();
        if (PG77.features.open) PG77.features.open(id);
      });
    });
  }

  var feature = { open: open, title: "เมนูทั้งหมด", icon: "⋯", group: "อื่นๆ", order: 999 };
  window.PG77_HUB = feature;
  // ไม่ register ตัวเองเข้า list เพื่อไม่ให้ hub โชว์ตัวเองซ้ำ (open() กรอง id==="hub" อยู่แล้ว)
})();
