/* =========================================================
   FLING77 Home Lobby — Stage 1: เรียกดูเกมได้จริง
   ---------------------------------------------------------
   ทำงานหลัง api-bind.js (ตัวสุดท้ายที่แตะ #gameGrid) และรับช่วง
   การเรนเดอร์กริดเกมทั้งหมด: แท็บกรองหมวดจริง + เมนูซ้าย + ค้นหาสด
   + ดูทั้งหมด/ย่อ + จำนวนเกม + สถานะว่าง. การ์ดยังมี
   data-vendor/data-game เดิม -> ระบบ launch (api-bind) ใช้ได้ต่อ.
   ถ้าไม่ได้ต่อ V1 (mock) -> ไม่ทำอะไร ปล่อยของเดิม.
   ========================================================= */
(function () {
  "use strict";

  if (!window.PG77_API) return;

  var LIMIT = 18; // จำนวนเริ่มต้นก่อนกด "ดูทั้งหมด"

  // ---- ตารางหมวด: key (จาก game.category ที่ lowercase) -> ป้าย + ไอคอน ----
  // จัดลำดับการแสดงผลตามนี้ (แสดงเฉพาะหมวดที่มีเกมจริง)
  var CATS = [
    { key: "all",     label: "ทั้งหมด",   icon: "🏠", group: "casino" },
    { key: "slot",    label: "สล็อต",     icon: "🎰", group: "casino" },
    { key: "live",    label: "คาสิโนสด",  icon: "🎲", group: "casino" },
    { key: "fishing", label: "ยิงปลา",    icon: "🎣", group: "casino" },
    { key: "card",    label: "ไพ่/โต๊ะ",  icon: "🃏", group: "other" },
    { key: "lotto",   label: "หวย",       icon: "🎟️", group: "other" },
    { key: "sport",   label: "กีฬา",      icon: "⚽", group: "other" }
  ];
  // คำพ้องหมวด -> key มาตรฐาน
  var ALIAS = {
    slots: "slot", slot: "slot", pg: "slot", pgsoft: "slot",
    casino: "live", livecasino: "live", live: "live",
    fish: "fishing", fishing: "fishing",
    card: "card", table: "card", board: "card", poker: "card",
    lotto: "lotto", lottery: "lotto", keno: "lotto",
    sport: "sport", sports: "sport", sportsbook: "sport"
  };

  function normCat(c) {
    var k = String(c || "").toLowerCase().trim();
    return ALIAS[k] || k || "other";
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var GRADS = [
    "#2f7bd6, #103a6b", "#c98a2e, #6e3a12", "#3fb56b, #176b3a",
    "#e05fb0, #7a1f6b", "#4aa0d6, #163a6b", "#2a2f3a, #101014"
  ];
  function grad(i) { return "linear-gradient(160deg, " + GRADS[i % GRADS.length] + ")"; }

  function cardHtml(g, i) {
    var bg = g.thumbnail
      ? "background-image:url('" + esc(g.thumbnail) + "');background-size:cover;background-position:center"
      : "background:" + grad(i);
    return (
      '<div class="game-card" style="' + bg + '" ' +
      'data-vendor="' + esc(g.vendorCode) + '" data-game="' + esc(g.gameCode) + '">' +
      esc(g.name) + "</div>"
    );
  }

  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstElementChild; }

  // ---- state ----
  var ALL = [];          // เกมทั้งหมด (normalize แล้ว) พร้อม field _cat
  var present = [];      // รายชื่อ CATS ที่มีเกมจริง
  var current = "all";   // หมวดที่เลือก
  var query = "";        // คำค้นหา
  var expanded = false;  // ดูทั้งหมดหรือไม่

  function matches(g) {
    if (current !== "all" && g._cat !== current) return false;
    if (query) {
      var q = query.toLowerCase();
      if (String(g.name).toLowerCase().indexOf(q) === -1 &&
          String(g.provider).toLowerCase().indexOf(q) === -1) return false;
    }
    return true;
  }

  function labelOf(key) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].key === key) return CATS[i].label;
    return key;
  }

  function render() {
    var grid = document.getElementById("gameGrid");
    if (!grid) return;

    var list = ALL.filter(matches);
    // เกมที่มีรูปก่อน (สวยกว่า) แล้วค่อยที่ไม่มีรูป
    list.sort(function (a, b) { return (b.thumbnail ? 1 : 0) - (a.thumbnail ? 1 : 0); });

    var total = list.length;
    var shown = expanded ? list : list.slice(0, LIMIT);

    grid.innerHTML = "";
    if (!shown.length) {
      grid.appendChild(el(
        '<div style="grid-column:1/-1;padding:38px 12px;text-align:center;color:var(--muted);' +
        'font-size:14px">ไม่พบเกมที่ค้นหา ลองเปลี่ยนคำค้นหรือหมวดหมู่</div>'
      ));
    } else {
      shown.forEach(function (g, i) { grid.appendChild(el(cardHtml(g, i))); });
    }

    // หัวข้อ + จำนวน
    var head = document.querySelector(".releases .section-head h2");
    if (head) head.textContent = (current === "all" ? "เกมทั้งหมด" : labelOf(current)) + " (" + total + ")";

    // ปุ่มดูทั้งหมด/ย่อ
    var va = document.querySelector(".releases .view-all");
    if (va) va.textContent = expanded ? "ย่อลง" : ("ดูทั้งหมด (" + total + ")");
    if (va) va.style.visibility = total > LIMIT ? "visible" : "hidden";
  }

  function syncActive() {
    // แท็บกรอง
    document.querySelectorAll("#filterTabs .ftab").forEach(function (t) {
      t.classList.toggle("active", t.getAttribute("data-cat") === current);
    });
    // เมนูซ้าย
    document.querySelectorAll(".menu a[data-cat]").forEach(function (a) {
      a.classList.toggle("active", a.getAttribute("data-cat") === current);
    });
  }

  function setCategory(key) {
    current = key;
    expanded = false;
    syncActive();
    render();
  }

  function buildTabs() {
    var wrap = document.getElementById("filterTabs");
    if (!wrap) return;
    wrap.innerHTML = present.map(function (c) {
      return '<button class="ftab' + (c.key === "all" ? " active" : "") +
        '" data-cat="' + c.key + '">' + esc(c.label) + "</button>";
    }).join("");
  }

  function buildMenu() {
    var casino = document.getElementById("menuCasino");
    var other = document.getElementById("menuOther");
    function itemsFor(group) {
      return present.filter(function (c) { return c.group === group; }).map(function (c) {
        return '<a href="#" data-cat="' + c.key + '" class="' + (c.key === "all" ? "active" : "") +
          '"><span class="mi">' + c.icon + "</span>" + esc(c.label) + "</a>";
      }).join("");
    }
    if (casino) casino.innerHTML = itemsFor("casino");
    if (other) {
      // หมวดเกมกลุ่ม other + ลิงก์โปรโมชั่นเดิม
      other.innerHTML = itemsFor("other") +
        '<a href="#" data-action="promo"><span class="mi">🎁</span>โปรโมชั่น</a>';
    }
  }

  function wireEvents() {
    // แท็บกรอง + เมนูซ้าย (หมวด)
    document.addEventListener("click", function (e) {
      var tab = e.target.closest("#filterTabs .ftab[data-cat]");
      if (tab) { setCategory(tab.getAttribute("data-cat")); return; }
      var link = e.target.closest(".menu a[data-cat]");
      if (link) { e.preventDefault(); setCategory(link.getAttribute("data-cat")); return; }
      var va = e.target.closest(".releases .view-all");
      if (va) { e.preventDefault(); expanded = !expanded; render(); return; }
    });

    // ค้นหาสด
    var search = document.querySelector(".search");
    if (search) {
      search.addEventListener("input", function () {
        query = this.value.trim();
        expanded = !!query; // พิมพ์ค้นหา -> โชว์ผลทั้งหมด
        render();
      });
    }
    // ปุ่มแว่นขยายบนแถบบน -> โฟกัสช่องค้นหา
    var sbtn = document.querySelector('.icon-btn[aria-label="search"]');
    if (sbtn && search) sbtn.addEventListener("click", function () { search.focus(); });
  }

  // รอ DOM พร้อม เพื่อบังคับลำดับ: app.js (mock, บน DOMContentLoaded) เรนเดอร์เสร็จก่อน
  // แล้ว lobby-filter ค่อยยึดกริด/แท็บ/เมนู (กัน race ตอนโหลดเย็นที่ catalog ถูกแคช)
  function domReady() {
    return new Promise(function (resolve) {
      if (document.readyState === "interactive" || document.readyState === "complete") return resolve();
      document.addEventListener("DOMContentLoaded", function () { resolve(); }, { once: true });
    });
  }

  Promise.all([window.PG77_API.ready, domReady()]).then(function (r) {
    var api = r[0];
    if (!api.isLive || !api.games || !api.games.length) return; // mock -> ปล่อยไว้

    ALL = api.games.map(function (g) {
      var o = Object.assign({}, g);
      o._cat = normCat(g.category);
      return o;
    });

    // หาว่ามีหมวดไหนบ้าง (นับจำนวน) แล้วเลือกเฉพาะที่มีเกม
    var counts = {};
    ALL.forEach(function (g) { counts[g._cat] = (counts[g._cat] || 0) + 1; });
    present = CATS.filter(function (c) { return c.key === "all" || counts[c.key] > 0; });

    buildTabs();
    buildMenu();
    wireEvents();
    setCategory("all");

    console.info("[PG77] lobby-filter พร้อม · หมวด " +
      present.filter(function (c) { return c.key !== "all"; }).map(function (c) {
        return c.label + ":" + (counts[c.key] || 0);
      }).join(" · "));
  });
})();
