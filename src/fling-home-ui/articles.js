/* =========================================================
   FLING77 Home Lobby — articles.js  (ศูนย์ข่าวสาร) — built on core
   ---------------------------------------------------------
   GET /site/articles       -> [ { id, title, slug, summary, content, category,
                                   coverImage, badge, ctaType, ctaLabel, ctaUrl,
                                   pinned, publishedAt, createdAt } ]
   GET /site/articles/:slug -> single article
   - เติมแผง "ข่าวสาร & ประกาศ" (#newsBody) ด้วยข่าวจริง เรียงเป็นแถว
   - คลิก 1 แถว -> เด้งป๊อบอัพรายละเอียดข่าวนั้น (ปก/หมวด/วันที่/เนื้อหา/ปุ่มโปร)
   - "ดูทั้งหมด" -> เปิดศูนย์ข่าวสาร (tab: ทั้งหมด/ยังไม่อ่าน/โปรโมชั่น/ข่าวสาร)
   - จำสถานะอ่านแล้วใน localStorage
   expose window.PG77_ARTICLES.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_ARTICLES] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null, list = [], curTab = "all";

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;overflow:hidden;margin-bottom:12px;cursor:pointer';
  var LABEL = 'color:#8b93a4;font-size:13px';

  var CAT = {
    promotion: { label: "โปรโมชั่น", cls: "gold" },
    news:      { label: "ข่าวสาร",   cls: "blue" },
    guide:     { label: "แนะนำ",     cls: "purple" },
    review:    { label: "รีวิว",     cls: "" }
  };
  function catMeta(c) { return CAT[c] || { label: c || "ข่าวสาร", cls: "" }; }

  var TABS = [
    { k: "all",       label: "ทั้งหมด" },
    { k: "unread",    label: "ยังไม่อ่าน" },
    { k: "promotion", label: "โปรโมชั่น" },
    { k: "news",      label: "ข่าวสาร" }
  ];

  // ---- read tracking (localStorage) ----
  var RKEY = "pg77_read_news";
  function readSet() { try { return JSON.parse(localStorage.getItem(RKEY) || "[]") || []; } catch (e) { return []; } }
  function isRead(slug) { return readSet().indexOf(slug) >= 0; }
  function markRead(slug) {
    var s = readSet();
    if (s.indexOf(slug) < 0) { s.push(slug); try { localStorage.setItem(RKEY, JSON.stringify(s)); } catch (e) {} }
  }

  // ข่าวจำลอง (แสดงเฉพาะตอนหลังบ้านยังไม่มีข่าวจริง — พอมีข่าวจริงจะหายเอง)
  var DEMO = [
    {
      slug: "demo-welcome", category: "news", pinned: true,
      title: "ยินดีต้อนรับสู่ FLING77", coverImage: "",
      summary: "สมาชิกใหม่รับโบนัสต้อนรับทันที ฝาก-ถอนไว ตลอด 24 ชม.",
      content: "<p>ขอบคุณที่เลือกเล่นกับ <b>FLING77</b> 🎉</p><p>เรามีเกมสล็อต คาสิโนสด และกีฬาครบทุกค่าย พร้อมโปรโมชั่นใหม่ทุกวัน ฝาก-ถอนอัตโนมัติรวดเร็วภายในไม่กี่วินาที</p><p>ทีมงานพร้อมดูแลคุณตลอด 24 ชั่วโมง</p>",
      publishedAt: new Date().toISOString(), _demo: true
    },
    {
      slug: "demo-promo", category: "promotion",
      title: "โบนัสฝากแรก 100% สูงสุด 5,000฿", coverImage: "",
      summary: "ฝากครั้งแรกวันนี้ รับโบนัสทันที ทำเทิร์นน้อย ถอนง่าย",
      content: "<p>รับโบนัส <b>100%</b> จากยอดฝากครั้งแรก สูงสุด <b>5,000 บาท</b></p><p>เงื่อนไข: ทำเทิร์นโอเวอร์เพียง 3 เท่า ถอนได้ไม่อั้น เริ่มฝากขั้นต่ำ 100 บาท</p><p>โปรโมชั่นนี้สำหรับสมาชิกใหม่เท่านั้น</p>",
      publishedAt: new Date(Date.now() - 86400000).toISOString(), _demo: true
    }
  ];

  function normList(rows) {
    var arr = Array.isArray(rows) ? rows : (rows && rows.articles) || [];
    return arr.length ? arr : DEMO;
  }

  function dt(s) {
    try { return new Date(s).toLocaleDateString("th-TH", { day: "2-digit", month: "short", year: "numeric" }); }
    catch (e) { return ""; }
  }
  function relTime(s) {
    try {
      var d = new Date(s), diff = (Date.now() - d.getTime()) / 1000;
      if (diff < 3600) return Math.max(1, Math.floor(diff / 60)) + " นาทีก่อน";
      if (diff < 86400) return Math.floor(diff / 3600) + " ชม.ก่อน";
      if (diff < 604800) return Math.floor(diff / 86400) + " วันก่อน";
      return d.toLocaleDateString("th-TH", { day: "2-digit", month: "short" });
    } catch (e) { return ""; }
  }
  function loading() { return '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลด…</div>'; }
  function errHtml(err) {
    return '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
      ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>';
  }

  function tabFilter(a) {
    if (curTab === "all") return true;
    if (curTab === "unread") return !isRead(a.slug);
    return a.category === curTab;
  }

  // ---- right panel row (compact) ----
  function panelRow(a) {
    var meta = catMeta(a.category);
    var unread = !isRead(a.slug);
    return '<a href="#" class="news-item" data-slug="' + ui.esc(a.slug) + '">' +
      '<span class="news-tag ' + meta.cls + '">' + ui.esc(meta.label) + '</span>' +
      (unread ? '<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#ff5470;margin-left:6px;vertical-align:middle"></span>' : '') +
      '<div class="news-title">' + (a.pinned ? '📌 ' : '') + ui.esc(a.title) + '</div>' +
      (a.summary ? '<div class="news-text">' + ui.esc(a.summary) + '</div>' : '') +
      '<div class="news-time">' + ui.esc(relTime(a.publishedAt || a.createdAt)) + '</div>' +
    '</a>';
  }

  function paintPanel() {
    var body = document.getElementById("newsBody");
    if (!body) return;
    if (!list.length) {
      body.innerHTML = '<div style="color:#5c6675;font-size:13px;text-align:center;padding:20px 0">ยังไม่มีข่าวสาร</div>';
      return;
    }
    body.innerHTML = list.map(panelRow).join("");
    body.querySelectorAll("[data-slug]").forEach(function (el) {
      el.addEventListener("click", function (e) { e.preventDefault(); openArticle(el.getAttribute("data-slug")); });
    });
  }

  // ---- center card (big) ----
  function card(a) {
    var meta = catMeta(a.category);
    var unread = !isRead(a.slug);
    var cover = a.coverImage
      ? '<div style="width:100%;aspect-ratio:16/7;background:#0b0e14 center/cover no-repeat url(\'' + ui.esc(a.coverImage) + '\')"></div>'
      : '';
    return '<div data-slug="' + ui.esc(a.slug) + '" style="' + CARD + '">' + cover +
      '<div style="padding:12px 14px">' +
        '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">' +
          '<span class="news-tag ' + meta.cls + '">' + ui.esc(meta.label) + '</span>' +
          (unread ? '<span style="font-size:11px;color:#ff5470;font-weight:600">● ใหม่</span>'
                  : '<span style="font-size:11px;color:#5c6675">อ่านแล้ว</span>') +
        '</div>' +
        '<div style="color:#e7edf6;font-weight:700;font-size:15px;margin-bottom:4px">' +
          (a.pinned ? '📌 ' : '') + ui.esc(a.title) + '</div>' +
        (a.summary ? '<div style="' + LABEL + ';margin-bottom:6px">' + ui.esc(a.summary) + '</div>' : '') +
        '<div style="' + LABEL + '">' + ui.esc(dt(a.publishedAt || a.createdAt)) + '</div>' +
      '</div></div>';
  }

  // ---- detail view ----
  function detail(a) {
    var meta = catMeta(a.category);
    var cover = a.coverImage
      ? '<img src="' + ui.esc(a.coverImage) + '" style="width:100%;border-radius:12px;margin-bottom:12px" />'
      : '';
    var body = String(a.content || a.summary || "");
    var cta = "";
    var url = a.ctaUrl || a.ctaTarget || "";
    if (a.ctaType && a.ctaType !== "none" && url) {
      cta = '<button data-cta style="margin-top:16px;width:100%;border:0;border-radius:12px;padding:13px;cursor:pointer;' +
        'font-weight:700;font-family:inherit;font-size:15px;background:linear-gradient(180deg,#2fb56b,#219a57);color:#fff">' +
        ui.esc(a.ctaLabel || "รับโปรโมชั่น") + '</button>';
    }
    return ui.head("รายละเอียดข่าวสาร") +
      '<button data-back style="background:none;border:0;color:' + ui.gold() + ';cursor:pointer;font-family:inherit;' +
        'font-size:13px;padding:0 0 10px">‹ กลับ</button>' +
      cover +
      '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">' +
        '<span class="news-tag ' + meta.cls + '">' + ui.esc(meta.label) + '</span>' +
        '<span style="' + LABEL + '">' + ui.esc(dt(a.publishedAt || a.createdAt)) + '</span>' +
      '</div>' +
      '<div style="color:#e7edf6;font-weight:700;font-size:17px;margin-bottom:10px">' + ui.esc(a.title) + '</div>' +
      '<div style="color:#d7deea;font-size:14px;line-height:1.7">' + body + '</div>' +
      cta;
  }

  function bindDetail(mo, a, onBack) {
    var back = mo.panel.querySelector("[data-back]");
    if (back) back.addEventListener("click", onBack);
    var cta = mo.panel.querySelector("[data-cta]");
    if (cta) cta.addEventListener("click", function () {
      var url = a.ctaUrl || a.ctaTarget || "";
      if (!url) return;
      if (/^https?:/i.test(url)) window.open(url, "_blank");
      else window.location.href = url;
    });
  }

  function showDetailWith(a) {
    a = a || {};
    m.setBody(detail(a));
    bindDetail(m, a, function () { render(); });
  }

  function showDetail(slug) {
    markRead(slug); paintPanel();
    var cached = null;
    for (var i = 0; i < list.length; i++) { if (list[i].slug === slug) { cached = list[i]; break; } }
    // list items already include full content; demo items never hit the API
    if (cached && (cached._demo || cached.content || cached.summary)) { showDetailWith(cached); return; }
    m.setBody(ui.head("รายละเอียดข่าวสาร") + loading());
    api.get("/site/articles/" + encodeURIComponent(slug)).then(showDetailWith).catch(function (err) {
      m.setBody(ui.head("รายละเอียดข่าวสาร") + errHtml(err));
    });
  }

  // ---- center render ----
  function render() {
    var g = ui.gold();
    var head = ui.head("ศูนย์ข่าวสาร");
    var noti = '<button data-noti style="width:100%;margin-bottom:12px;border:1px solid #232a3a;background:#0f131c;' +
      'color:#e7edf6;border-radius:10px;padding:11px;cursor:pointer;font-family:inherit;font-size:14px;font-weight:600">' +
      '🔔 เปิดแจ้งเตือนโปรโมชั่น</button>';
    var tabs = '<div style="display:flex;gap:8px;overflow-x:auto;margin-bottom:12px">' + TABS.map(function (t) {
      var on = t.k === curTab;
      return '<button data-tab="' + t.k + '" style="white-space:nowrap;border:1px solid ' + (on ? 'transparent' : '#232a3a') +
        ';background:' + (on ? 'rgba(245,179,1,.14)' : '#0f131c') + ';color:' + (on ? g : '#8b93a4') +
        ';border-radius:999px;padding:7px 14px;cursor:pointer;font-family:inherit;font-size:13px;font-weight:600">' +
        t.label + '</button>';
    }).join("") + '</div>';

    var items = list.filter(tabFilter);
    var body = head + noti + tabs + (items.length
      ? items.map(card).join("")
      : '<div style="text-align:center;color:#8b93a4;padding:20px 0;font-size:14px">ไม่มีรายการ</div>');
    m.setBody(body);

    m.panel.querySelectorAll("[data-tab]").forEach(function (el) {
      el.addEventListener("click", function () { curTab = el.getAttribute("data-tab"); render(); });
    });
    var noBtn = m.panel.querySelector("[data-noti]");
    if (noBtn) noBtn.addEventListener("click", function () {
      if (window.PG77_PUSH && window.PG77_PUSH.open) window.PG77_PUSH.open();
    });
    m.panel.querySelectorAll("[data-slug]").forEach(function (el) {
      el.addEventListener("click", function () { showDetail(el.getAttribute("data-slug")); });
    });
  }

  function reload() {
    return api.get("/site/articles").then(function (rows) {
      list = normList(rows); render(); paintPanel();
    }).catch(function (err) {
      m.setBody(ui.head("ศูนย์ข่าวสาร") + errHtml(err));
    });
  }

  function ensureList() {
    if (list.length) return Promise.resolve();
    return api.get("/site/articles").then(function (rows) { list = normList(rows); }).catch(function () {});
  }

  // open center modal (full news center)
  function open() {
    curTab = "all";
    m = ui.modal(ui.head("ศูนย์ข่าวสาร") + loading());
    reload();
  }

  // open a single article directly (from panel row) — back goes to center list
  function openArticle(slug) {
    m = ui.modal(ui.head("รายละเอียดข่าวสาร") + loading());
    ensureList().then(function () { showDetail(slug); });
  }

  function loadPanel() {
    return api.get("/site/articles").then(function (rows) {
      list = normList(rows); paintPanel();
    }).catch(function () { paintPanel(); });
  }

  function initPanel() {
    var all = document.querySelector(".news-all");
    if (all) all.addEventListener("click", function (e) { e.preventDefault(); open(); });
    loadPanel();
  }

  var feature = { open: open, reload: reload, openArticle: openArticle, title: "ข่าวสาร", icon: "📰", group: "อื่นๆ", order: 10 };
  window.PG77_ARTICLES = feature;
  if (PG77.features) PG77.features.register("articles", feature);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initPanel);
  else initPanel();
})();
