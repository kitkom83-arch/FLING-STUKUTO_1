/* =========================================================
   FLING77 Home Lobby — sidebar-menu.js
   ---------------------------------------------------------
   โชว์ฟีเจอร์สมาชิกทั้งหมด (จาก PG77.features.list()) บน sidebar ซ้าย
   แยกกลุ่มเหมือน CASINO/OTHER (รายได้ / ความสนุก / บัญชี / อื่นๆ)
   - แสดงเฉพาะเมื่อล็อกอินแล้ว (guest ไม่เห็น)
   - กดแล้วเปิด modal ฟีเจอร์นั้น
   - ฟีเจอร์ใหม่ที่ register เข้ามาโผล่ที่นี่เองอัตโนมัติ ไม่ต้องแก้ไฟล์นี้
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) return;
  var PG77 = window.PG77, ui = PG77.ui, api = PG77.api;

  var GROUP_ORDER = { "ทำรายการ": 0, "รายได้": 1, "ความสนุก": 2, "บัญชี": 3, "อื่นๆ": 9 };
  function groupRank(name) { return GROUP_ORDER[name] != null ? GROUP_ORDER[name] : 8; }

  // register ปุ่มทำรายการหลัก (ฝาก/ถอน/เช็คอิน/กงล้อ) ให้โผล่บน sidebar + hub ด้วย
  // ตัวจริงอยู่ใน deposit.js/withdraw.js/extras.js แค่ผูก meta + เรียก global เดิม
  function reg(id, title, icon, order, globalKey) {
    if (PG77.features.get && PG77.features.get(id)) return; // register แล้ว ข้าม
    var g = window[globalKey];
    if (!g || typeof g.open !== "function") return;
    PG77.features.register(id, {
      title: title, icon: icon, group: "ทำรายการ", order: order,
      open: function () { return g.open(); }
    });
  }
  reg("deposit",  "ฝากเงิน",     "💰", 1, "PG77_DEPOSIT");
  reg("withdraw", "ถอนเงิน",     "🏦", 2, "PG77_WITHDRAW");
  reg("checkin",  "เช็คอิน",     "📅", 3, "PG77_CHECKIN");
  reg("wheel",    "กงล้อนำโชค",  "🎡", 4, "PG77_WHEEL");

  function build() {
    if (!api.isMember()) return;
    var sidebar = document.querySelector(".sidebar");
    if (!sidebar) return;
    if (sidebar.querySelector(".member-menu-group")) return; // กันสร้างซ้ำ

    var items = (PG77.features.list ? PG77.features.list() : [])
      .filter(function (f) { return f.id !== "hub"; });
    if (!items.length) return;

    // จัดกลุ่มตาม group แล้วเรียงลำดับกลุ่ม
    var groups = {};
    items.forEach(function (f) { (groups[f.group] = groups[f.group] || []).push(f); });
    var groupNames = Object.keys(groups).sort(function (a, b) {
      return groupRank(a) - groupRank(b) || a.localeCompare(b);
    });

    var socials = sidebar.querySelector(".socials");
    groupNames.forEach(function (gn) {
      var linksHtml = groups[gn].map(function (f) {
        return '<a href="#" data-feat="' + ui.esc(f.id) + '">' +
          '<span class="mi">' + ui.esc(f.icon) + '</span>' + ui.esc(f.title) + '</a>';
      }).join("");
      var grp = ui.el(
        '<div class="menu-group member-menu-group">' +
          '<div class="menu-title">' + ui.esc(gn) + '</div>' +
          '<nav class="menu">' + linksHtml + '</nav>' +
        '</div>'
      );
      if (socials) sidebar.insertBefore(grp, socials);
      else sidebar.appendChild(grp);
    });

    // กดเมนู -> เปิดฟีเจอร์ (data-feat ไม่ชนกับ data-cat ของ lobby-filter)
    sidebar.addEventListener("click", function (e) {
      var a = e.target.closest(".member-menu-group a[data-feat]");
      if (!a) return;
      e.preventDefault();
      var id = a.getAttribute("data-feat");
      if (PG77.features.open) PG77.features.open(id);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
