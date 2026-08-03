/* =========================================================
   FLING77 Home Lobby — articles.js  (ข่าว / บทความ) — built on core
   ---------------------------------------------------------
   GET /site/articles       -> [ { id, title, slug, summary, content, category,
                                   coverImage, tags[], pinned, publishedAt, createdAt } ]
   GET /site/articles/:slug -> single article
   expose window.PG77_ARTICLES.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_ARTICLES] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null, list = [];

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;overflow:hidden;margin-bottom:12px;cursor:pointer';
  var LABEL = 'color:#8b93a4;font-size:13px';

  function dt(s) {
    try { return new Date(s).toLocaleDateString("th-TH", { day: "2-digit", month: "short", year: "numeric" }); }
    catch (e) { return ""; }
  }

  function card(a) {
    var cover = a.coverImage
      ? '<div style="width:100%;aspect-ratio:16/7;background:#0b0e14 center/cover no-repeat url(\'' + ui.esc(a.coverImage) + '\')"></div>'
      : '';
    return '<div data-slug="' + ui.esc(a.slug) + '" style="' + CARD + '">' + cover +
      '<div style="padding:12px 14px">' +
        '<div style="color:#e7edf6;font-weight:700;font-size:15px;margin-bottom:4px">' +
          (a.pinned ? '📌 ' : '') + ui.esc(a.title) + '</div>' +
        (a.summary ? '<div style="' + LABEL + ';margin-bottom:6px">' + ui.esc(a.summary) + '</div>' : '') +
        '<div style="' + LABEL + '">' + ui.esc(dt(a.publishedAt || a.createdAt)) +
          (a.category ? ' · ' + ui.esc(a.category) : '') + '</div>' +
      '</div></div>';
  }

  function detail(a) {
    var cover = a.coverImage
      ? '<img src="' + ui.esc(a.coverImage) + '" style="width:100%;border-radius:12px;margin-bottom:12px" />'
      : '';
    var body = String(a.content || a.summary || "");
    // content may be HTML from the CMS; render as-is inside a scoped container
    return ui.head(a.title) +
      '<button data-back style="background:none;border:0;color:' + ui.gold() + ';cursor:pointer;font-family:inherit;' +
        'font-size:13px;padding:0 0 10px">‹ กลับไปรายการ</button>' +
      cover +
      '<div style="' + LABEL + ';margin-bottom:10px">' + ui.esc(dt(a.publishedAt || a.createdAt)) + '</div>' +
      '<div style="color:#d7deea;font-size:14px;line-height:1.7">' + body + '</div>';
  }

  function openDetail(slug) {
    m.setBody(ui.head("ข่าว / บทความ") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลด…</div>');
    api.get("/site/articles/" + encodeURIComponent(slug)).then(function (a) {
      m.setBody(detail(a || {}));
      var back = m.panel.querySelector("[data-back]");
      if (back) back.addEventListener("click", function () { render(); });
    }).catch(function (err) {
      m.setBody(ui.head("ข่าว / บทความ") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดบทความไม่สำเร็จ") + '</div>');
    });
  }

  function render() {
    var body = ui.head("ข่าว / บทความ");
    body += (list && list.length)
      ? list.map(card).join("")
      : '<div style="text-align:center;color:#8b93a4;padding:20px 0;font-size:14px">ยังไม่มีข่าวสารตอนนี้</div>';
    m.setBody(body);
    m.panel.querySelectorAll("[data-slug]").forEach(function (el) {
      el.addEventListener("click", function () { openDetail(el.getAttribute("data-slug")); });
    });
  }

  function reload() {
    return api.get("/site/articles").then(function (rows) {
      list = Array.isArray(rows) ? rows : (rows && rows.articles) || [];
      render();
    }).catch(function (err) {
      m.setBody(ui.head("ข่าว / บทความ") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    m = ui.modal(ui.head("ข่าว / บทความ") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "ข่าว / บทความ", icon: "📰", group: "อื่นๆ", order: 10 };
  window.PG77_ARTICLES = feature;
  if (PG77.features) PG77.features.register("articles", feature);
})();
