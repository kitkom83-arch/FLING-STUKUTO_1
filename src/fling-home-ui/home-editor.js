/* =========================================================
   FLING77 Home Lobby — home-editor.js
   ---------------------------------------------------------
   ทำ 3 ส่วน (แก้ไข/อัพโหลดได้ · เก็บใน localStorage ต่อเบราว์เซอร์):
     1) ส่วนหัว (hero) = สไลด์แบนเนอร์ 1–4 สไลด์
        - อัพโหลดรูปพื้นหลังต่อสไลด์
        - ข้อความ (tags/หัวข้อ/คำอธิบาย/ปุ่ม) ลอยบนรูป แก้ inline
        - ปุ่มฝังลิงก์ได้
     2) เกมแนะนำ (#quickRail) = คัดเกม (เริ่มด้วยค่าย Popiplay)
        การ์ดใหญ่กว่า quick-item เดิม เล็กกว่าการ์ดเกมด้านล่าง
     3) แถวโลโก้ค่ายเกม (#providerRail) = อัพโหลดรูปต่อค่ายได้
   โหมดแก้ไข: ปุ่มลอย 🎨 มุมขวาล่าง (เห็นเฉพาะเจ้าของที่กดเปิด)
   ========================================================= */
(function () {
  "use strict";

  var STORE_KEY = "fling77_home_v1";
  var MAX_SLIDES = 4;
  var FEATURED_PROVIDER_DEFAULT = "Popiplay";

  /* ---------- utils ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function el(html) { var d = document.createElement("div"); d.innerHTML = String(html).trim(); return d.firstElementChild; }

  function toast(msg) {
    var t = el('<div class="fh-toast">' + esc(msg) + "</div>");
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add("show"); }, 10);
    setTimeout(function () { t.classList.remove("show"); }, 2400);
    setTimeout(function () { t.remove(); }, 2800);
  }

  /* ---------- storage ---------- */
  function defaultState() {
    return {
      slides: [{
        img: "",
        tag1: "PRIZES",
        tag2: "FLING77",
        title: "GIVES 1000FS + $50,000",
        sub: "โบนัสต้อนรับสำหรับการฝากครั้งแรก",
        btn: "Pay & play",
        link: ""
      }],
      providerLogos: {},                 // vendorCode -> dataURL
      featuredProvider: FEATURED_PROVIDER_DEFAULT,
      pillIcons: {},                     // promo|vip|wheel -> dataURL
      socialLinks: {},                   // telegram|x|tiktok|... -> url
      promoImages: {},                   // promoId -> dataURL
      rankingTiers: null                 // [{id,name,power,icon}] override (null = ใช้ของ API)
    };
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return defaultState();
      var s = JSON.parse(raw);
      if (!s || !Array.isArray(s.slides) || !s.slides.length) return defaultState();
      if (!s.providerLogos || typeof s.providerLogos !== "object") s.providerLogos = {};
      if (!s.pillIcons || typeof s.pillIcons !== "object") s.pillIcons = {};
      if (!s.socialLinks || typeof s.socialLinks !== "object") s.socialLinks = {};
      if (!s.promoImages || typeof s.promoImages !== "object") s.promoImages = {};
      if (s.rankingTiers != null && !Array.isArray(s.rankingTiers)) s.rankingTiers = null;
      if (!s.featuredProvider) s.featuredProvider = FEATURED_PROVIDER_DEFAULT;
      s.slides = s.slides.slice(0, MAX_SLIDES);
      return s;
    } catch (e) { return defaultState(); }
  }
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(STATE));
    } catch (e) {
      toast("บันทึกไม่สำเร็จ (พื้นที่เต็ม?) ลองใช้รูปเล็กลง");
    }
  }

  /* ---------- backend sync (สเต็ป 2: ยกconfig ขึ้น backend) ----------
     source of truth = /site/home-config (แก้จาก admin dashboard). localStorage
     กลายเป็นแค่ cache/preview ในเครื่อง. ถ้า API ล่ม -> ใช้ cache/default ต่อได้ */
  function apiBase() {
    if (window.PG77_API && window.PG77_API.base) return String(window.PG77_API.base).replace(/\/$/, "");
    if (window.PG77_API_BASE) return String(window.PG77_API_BASE).replace(/\/$/, "");
    var origin = window.location.origin || "";
    var isLocalPreview =
      origin === "" ||
      /localhost:(5599|5500|3000|8080)$/.test(origin) ||
      /127\.0\.0\.1:(5599|5500|3000|8080)$/.test(origin);
    return isLocalPreview ? "http://localhost:4000/api" : origin + "/api";
  }

  function normalizeConfig(v) {
    var d = defaultState();
    if (!v || typeof v !== "object") return d;
    return {
      slides: (Array.isArray(v.slides) && v.slides.length) ? v.slides.slice(0, MAX_SLIDES) : d.slides,
      providerLogos: (v.providerLogos && typeof v.providerLogos === "object") ? v.providerLogos : {},
      featuredProvider: v.featuredProvider || FEATURED_PROVIDER_DEFAULT,
      pillIcons: (v.pillIcons && typeof v.pillIcons === "object") ? v.pillIcons : {},
      socialLinks: (v.socialLinks && typeof v.socialLinks === "object") ? v.socialLinks : {},
      promoImages: (v.promoImages && typeof v.promoImages === "object") ? v.promoImages : {},
      rankingTiers: Array.isArray(v.rankingTiers) ? v.rankingTiers : null
    };
  }

  function syncFromServer(done) {
    var url;
    try { url = apiBase() + "/site/home-config"; } catch (e) { if (done) done(false); return; }
    if (typeof fetch !== "function") { if (done) done(false); return; }
    var headers = { Accept: "application/json", "X-Site-Code": (window.PG77_SITE_CODE || "PG77") };
    fetch(url, { headers: headers, credentials: "omit" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var v = j && (j.data || j);
        if (!v || !Array.isArray(v.slides) || !v.slides.length) { if (done) done(false); return; }
        STATE = normalizeConfig(v);
        try { localStorage.setItem(STORE_KEY, JSON.stringify(STATE)); } catch (e) {}
        if (done) done(true);
      })
      .catch(function () { if (done) done(false); });
  }

  var STATE = load();
  var editing = false;
  var heroIdx = 0;
  var heroTimer = null;

  /* ---------- edit access gate (ซ่อนจากลูกค้า) ----------
     ปุ่มแก้ไข 🎨 จะโผล่เฉพาะเมื่อเปิดผ่าน URL ลับ เช่น  ...?edit=1
     เปิดครั้งเดียวแล้วจำไว้ใน sessionStorage (กันหลุดตอน SPA navigate/รีเฟรช
     ภายในแท็บเดิม) — ปิดแท็บแล้วหายเอง ลูกค้าทั่วไปจะไม่มีทางเห็นปุ่มเลย */
  var EDIT_FLAG_KEY = "fling77_edit_access";
  function editAccessAllowed() {
    try {
      var qs = String(window.location.search || "");
      var hash = String(window.location.hash || "");
      var on = /[?&]edit=1\b/.test(qs) || /[?&]edit=1\b/.test(hash);
      var off = /[?&]edit=0\b/.test(qs) || /[?&]edit=0\b/.test(hash);
      if (off) { try { sessionStorage.removeItem(EDIT_FLAG_KEY); } catch (e) {} return false; }
      if (on) { try { sessionStorage.setItem(EDIT_FLAG_KEY, "1"); } catch (e) {} return true; }
      try { return sessionStorage.getItem(EDIT_FLAG_KEY) === "1"; } catch (e) { return false; }
    } catch (e) { return false; }
  }

  /* ---------- image upload -> resized dataURL (กัน quota เต็ม) ---------- */
  function pickResizedImage(maxW, maxH, quality, cb) {
    var input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif";
    input.onchange = function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var w = img.width, h = img.height;
        var scale = Math.min(1, maxW / w, maxH / h);
        var cw = Math.max(1, Math.round(w * scale));
        var ch = Math.max(1, Math.round(h * scale));
        var c = document.createElement("canvas");
        c.width = cw; c.height = ch;
        c.getContext("2d").drawImage(img, 0, 0, cw, ch);
        URL.revokeObjectURL(url);
        var out;
        try { out = c.toDataURL("image/webp", quality); }
        catch (e) { out = c.toDataURL("image/jpeg", quality); }
        if (!/^data:image\/(webp|jpeg)/.test(out)) out = c.toDataURL("image/jpeg", quality);
        cb(out);
      };
      img.onerror = function () { URL.revokeObjectURL(url); toast("โหลดรูปไม่สำเร็จ"); };
      img.src = url;
    };
    input.click();
  }

  /* =======================================================
     1) HERO SLIDER
     ======================================================= */
  function slideHtml(s, idx) {
    var bg = s.img
      ? "background-image:url('" + esc(s.img) + "')"
      : "";
    var href = s.link ? ' href="' + esc(s.link) + '"' : ' href="#"';
    return '' +
      '<article class="hero-slide" data-idx="' + idx + '" style="' + bg + '">' +
        '<div class="hero-overlay">' +
          '<div class="hero-badges">' +
            '<span class="tag tag--gold" data-field="tag1">' + esc(s.tag1) + '</span>' +
            '<span class="tag" data-field="tag2">' + esc(s.tag2) + '</span>' +
          '</div>' +
          '<h1 data-field="title">' + esc(s.title) + '</h1>' +
          '<p data-field="sub">' + esc(s.sub) + '</p>' +
          '<a class="btn-primary hero-btn"' + href + ' data-field="btn"' +
            (s.link ? '' : '') + '>' + esc(s.btn) + '</a>' +
        '</div>' +
        '<div class="hero-slide-tools">' +
          '<button type="button" class="hero-tool" data-tool="img">📷 อัพโหลดรูป</button>' +
          '<button type="button" class="hero-tool" data-tool="link">🔗 ลิงก์ปุ่ม</button>' +
        '</div>' +
      '</article>';
  }

  function renderHero() {
    var track = $("heroTrack");
    if (!track) return;
    track.innerHTML = STATE.slides.map(slideHtml).join("");

    // dots
    var dots = $("heroDots");
    if (dots) {
      dots.innerHTML = STATE.slides.map(function (_s, i) {
        return '<button type="button" class="hero-dot' + (i === heroIdx ? " active" : "") +
          '" data-go="' + i + '" aria-label="สไลด์ ' + (i + 1) + '"></button>';
      }).join("");
    }
    // make editable fields contenteditable in edit mode
    track.querySelectorAll("[data-field]").forEach(function (n) {
      n.setAttribute("contenteditable", editing ? "true" : "false");
    });
    // count
    var cnt = $("heroSlideCount");
    if (cnt) cnt.textContent = STATE.slides.length + "/" + MAX_SLIDES + " สไลด์";
    var showNav = STATE.slides.length > 1;
    var prev = $("heroPrev"), next = $("heroNext");
    if (prev) prev.style.display = showNav ? "" : "none";
    if (next) next.style.display = showNav ? "" : "none";
    goHero(Math.min(heroIdx, STATE.slides.length - 1), true);
  }

  function goHero(i, silent) {
    if (!STATE.slides.length) return;
    heroIdx = (i + STATE.slides.length) % STATE.slides.length;
    var track = $("heroTrack");
    if (track) track.style.transform = "translateX(" + (-heroIdx * 100) + "%)";
    var dots = $("heroDots");
    if (dots) dots.querySelectorAll(".hero-dot").forEach(function (d, k) {
      d.classList.toggle("active", k === heroIdx);
    });
    if (!silent) restartHeroTimer();
  }

  function restartHeroTimer() {
    if (heroTimer) clearInterval(heroTimer);
    if (editing || STATE.slides.length < 2) return;
    heroTimer = setInterval(function () { goHero(heroIdx + 1, true); }, 6000);
  }

  function currentSlide() { return STATE.slides[heroIdx]; }

  function wireHero() {
    var slider = $("heroSlider");
    if (!slider) return;

    // nav
    var prev = $("heroPrev"), next = $("heroNext");
    if (prev) prev.addEventListener("click", function () { goHero(heroIdx - 1); });
    if (next) next.addEventListener("click", function () { goHero(heroIdx + 1); });

    // dots
    var dots = $("heroDots");
    if (dots) dots.addEventListener("click", function (e) {
      var b = e.target.closest(".hero-dot");
      if (b) goHero(parseInt(b.getAttribute("data-go"), 10) || 0);
    });

    // editbar: add / del slide
    var bar = $("heroEditbar");
    if (bar) bar.addEventListener("click", function (e) {
      var b = e.target.closest("[data-hero-act]");
      if (!b) return;
      var act = b.getAttribute("data-hero-act");
      if (act === "add") {
        if (STATE.slides.length >= MAX_SLIDES) { toast("สูงสุด " + MAX_SLIDES + " สไลด์"); return; }
        STATE.slides.push({ img: "", tag1: "NEW", tag2: "FLING77", title: "หัวข้อสไลด์ใหม่", sub: "คำอธิบาย", btn: "เล่นเลย", link: "" });
        heroIdx = STATE.slides.length - 1;
        save(); renderHero();
      } else if (act === "del") {
        if (STATE.slides.length <= 1) { toast("ต้องมีอย่างน้อย 1 สไลด์"); return; }
        STATE.slides.splice(heroIdx, 1);
        if (heroIdx >= STATE.slides.length) heroIdx = STATE.slides.length - 1;
        save(); renderHero();
      }
    });

    // per-slide tools + editing text
    var track = $("heroTrack");
    if (!track) return;

    track.addEventListener("click", function (e) {
      // in view mode, let the button navigate via its href (link embed)
      var tool = e.target.closest(".hero-tool");
      if (tool) {
        e.preventDefault();
        var idx = parseInt(tool.closest(".hero-slide").getAttribute("data-idx"), 10) || 0;
        var s = STATE.slides[idx];
        if (tool.getAttribute("data-tool") === "img") {
          pickResizedImage(1280, 720, 0.82, function (dataUrl) {
            s.img = dataUrl; save(); renderHero();
            toast("อัพโหลดรูปสไลด์แล้ว");
          });
        } else if (tool.getAttribute("data-tool") === "link") {
          var url = window.prompt("ใส่ลิงก์ปลายทางของปุ่ม (เว้นว่าง = ไม่มีลิงก์):", s.link || "");
          if (url === null) return;
          s.link = url.trim();
          save(); renderHero();
          toast(s.link ? "ตั้งลิงก์ปุ่มแล้ว" : "ลบลิงก์ปุ่มแล้ว");
        }
        return;
      }
      // ปุ่ม hero: โหมดแก้ไข = แค่แก้ข้อความ (อย่าเด้งไปลิงก์)
      //           โหมดปกติ = ตามลิงก์ที่ฝังไว้ (ถ้าไม่มีลิงก์ = ไม่ทำอะไร)
      var btn = e.target.closest(".hero-btn");
      if (btn) {
        var slideEl = btn.closest(".hero-slide");
        var s2 = STATE.slides[parseInt(slideEl.getAttribute("data-idx"), 10) || 0];
        if (editing || !s2 || !s2.link) e.preventDefault();
      }
    });

    // save contenteditable text on blur
    track.addEventListener("blur", function (e) {
      var f = e.target.closest("[data-field]");
      if (!f || !editing) return;
      var slideEl = f.closest(".hero-slide");
      var idx = parseInt(slideEl.getAttribute("data-idx"), 10) || 0;
      var field = f.getAttribute("data-field");
      var val = f.textContent.replace(/\s+/g, " ").trim();
      if (STATE.slides[idx]) { STATE.slides[idx][field] = val; save(); }
    }, true);

    // pause auto-rotate on hover
    slider.addEventListener("mouseenter", function () { if (heroTimer) clearInterval(heroTimer); });
    slider.addEventListener("mouseleave", restartHeroTimer);
  }

  /* =======================================================
     2) FEATURED RAIL (เกมแนะนำ — ค่าย Popiplay)
     ======================================================= */
  var GRADS = [
    "#2f7bd6,#103a6b", "#c98a2e,#6e3a12", "#3fb56b,#176b3a",
    "#e05fb0,#7a1f6b", "#4aa0d6,#163a6b", "#7a3ecf,#2a1550"
  ];
  function grad(i) { return "linear-gradient(160deg," + GRADS[i % GRADS.length] + ")"; }

  function featuredCard(g, i) {
    var bg = g.thumbnail
      ? "background-image:url('" + esc(g.thumbnail) + "');background-size:cover;background-position:center"
      : "background:" + grad(i);
    return '<div class="featured-card" style="' + bg + '" ' +
      'data-vendor="' + esc(g.vendorCode) + '" data-game="' + esc(g.gameCode) + '">' +
      '<span class="featured-name">' + esc(g.name) + '</span></div>';
  }

  function providerMatch(g, name) {
    var n = String(name || "").toLowerCase().replace(/\s+/g, "");
    var p = String(g.provider || "").toLowerCase().replace(/\s+/g, "");
    var v = String(g.vendorCode || "").toLowerCase().replace(/\s+/g, "");
    return (p && p.indexOf(n) !== -1) || (v && v.indexOf(n) !== -1);
  }

  function renderFeatured(api) {
    var rail = $("quickRail");
    if (!rail) return;
    var sub = $("featuredSub");
    var games = (api && api.games) || [];
    var want = STATE.featuredProvider || FEATURED_PROVIDER_DEFAULT;
    var picked = games.filter(function (g) { return providerMatch(g, want); });

    if (picked.length) {
      rail.innerHTML = picked.map(featuredCard).join("");
      if (sub) sub.textContent = "ค่าย " + want + " · " + picked.length + " เกม";
    } else if (games.length) {
      // ยังไม่มีเกมค่ายนี้ในระบบ -> ข้อความบอกสถานะ
      rail.innerHTML = '<div class="featured-empty">ยังไม่มีเกมค่าย ' + esc(want) +
        ' ในแคตตาล็อก · เพิ่มค่าย/เกมในหลังบ้านแล้วจะขึ้นเอง</div>';
      if (sub) sub.textContent = "";
    } else {
      // โหมด mock/ออฟไลน์ -> ตัวอย่างการ์ดให้เห็นเลย์เอาต์
      var demo = ["Popi Fortune", "Popi Gold", "Popi Dragon", "Popi Lucky 7", "Popi Panda", "Popi Zeus"];
      rail.innerHTML = demo.map(function (nm, i) {
        return featuredCard({ name: nm, vendorCode: "", gameCode: "" }, i);
      }).join("");
      if (sub) sub.textContent = "ตัวอย่าง (ยังไม่ได้ต่อข้อมูลจริง)";
    }
    setTimeout(updateAllArrows, 0);
  }

  /* =======================================================
     3) PROVIDER RAIL (โลโก้ค่ายเกม — อัพโหลดรูปได้)
     ======================================================= */
  function providerLogoHtml(p, i) {
    var stored = STATE.providerLogos[p.key];
    var inner = stored
      ? '<img src="' + esc(stored) + '" alt="' + esc(p.name) + '">'
      : (p.thumb ? '<img src="' + esc(p.thumb) + '" alt="' + esc(p.name) + '">'
        : '<span class="prov-initial" style="background:' + grad(i) + '">' + esc((p.name || "?").charAt(0).toUpperCase()) + '</span>');
    return '<div class="prov-item" data-prov="' + esc(p.key) + '" data-name="' + esc(p.name) + '" title="' + esc(p.name) + '">' +
      '<div class="prov-badge">' + inner + '</div>' +
      '<div class="prov-name">' + esc(p.name) + '</div>' +
      '<button type="button" class="prov-upload" data-prov-up="' + esc(p.key) + '">📷</button>' +
      '</div>';
  }

  function collectProviders(api) {
    var games = (api && api.games) || [];
    var map = {};
    games.forEach(function (g) {
      var key = (g.vendorCode || g.provider || "").toLowerCase().replace(/\s+/g, "");
      if (!key) return;
      if (!map[key]) map[key] = { key: key, name: g.provider || g.vendorCode || key, thumb: "", count: 0 };
      map[key].count++;
      if (!map[key].thumb && g.thumbnail) map[key].thumb = g.thumbnail;
    });
    var list = Object.keys(map).map(function (k) { return map[k]; });
    list.sort(function (a, b) { return b.count - a.count; });
    return list;
  }

  function renderProviders(api) {
    var rail = $("providerRail");
    if (!rail) return;
    var list = collectProviders(api);
    if (!list.length) {
      // demo providers ให้เห็นเลย์เอาต์เมื่อยังไม่ต่อข้อมูลจริง
      list = ["Popiplay", "PG Soft", "Pragmatic", "JILI", "Joker", "Habanero", "Spadegaming", "CQ9"]
        .map(function (nm) { return { key: nm.toLowerCase().replace(/\s+/g, ""), name: nm, thumb: "", count: 0 }; });
    }
    rail.innerHTML = list.map(providerLogoHtml).join("");
    tagProviderOrder();
    setTimeout(updateAllArrows, 0);
  }

  function wireProviders() {
    var rail = $("providerRail");
    if (!rail) return;
    rail.addEventListener("click", function (e) {
      var up = e.target.closest(".prov-upload");
      if (up) {
        e.preventDefault(); e.stopPropagation();
        var key = up.getAttribute("data-prov-up");
        pickResizedImage(240, 240, 0.85, function (dataUrl) {
          STATE.providerLogos[key] = dataUrl;
          save();
          if (window.PG77_API) window.PG77_API.ready.then(renderProviders);
          else renderProviders(null);
          toast("อัพโหลดโลโก้ค่ายแล้ว");
        });
        return;
      }
      var item = e.target.closest(".prov-item");
      if (item && !editing) {
        var name = item.getAttribute("data-name") || "";
        var search = document.querySelector(".search");
        if (search) {
          search.value = name;
          search.dispatchEvent(new Event("input", { bubbles: true }));
          rail.querySelectorAll(".prov-item").forEach(function (n) { n.classList.remove("active"); });
          item.classList.add("active");
          var rel = document.querySelector(".releases");
          if (rel) rel.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    });
  }

  /* =======================================================
     RAIL ARROWS (ปุ่มลูกศรเรืองแสง แทน scrollbar)
     ======================================================= */
  function eachRail(fn) {
    var wraps = document.querySelectorAll(".rail-wrap");
    for (var i = 0; i < wraps.length; i++) {
      var w = wraps[i];
      var scroller = w.querySelector(".featured-rail, .provider-rail");
      if (scroller) fn(scroller, w.querySelector(".rail-prev"), w.querySelector(".rail-next"));
    }
  }
  function updateArrow(scroller, prev, next) {
    var max = scroller.scrollWidth - scroller.clientWidth;
    var noScroll = max <= 2;
    if (prev) prev.classList.toggle("hide", noScroll || scroller.scrollLeft <= 2);
    if (next) next.classList.toggle("hide", noScroll || scroller.scrollLeft >= max - 2);
  }
  function updateAllArrows() { eachRail(updateArrow); }
  function wireRailArrows() {
    eachRail(function (scroller, prev, next) {
      function step() { return Math.max(160, Math.round(scroller.clientWidth * 0.7)); }
      if (prev) prev.addEventListener("click", function () { scroller.scrollBy({ left: -step(), behavior: "smooth" }); });
      if (next) next.addEventListener("click", function () { scroller.scrollBy({ left: step(), behavior: "smooth" }); });
      scroller.addEventListener("scroll", function () { updateArrow(scroller, prev, next); });
      updateArrow(scroller, prev, next);
    });
    window.addEventListener("resize", updateAllArrows);
  }

  /* =======================================================
     EDIT MODE TOGGLE
     ======================================================= */
  function buildEditToggle() {
    if (!editAccessAllowed()) return;   // ลูกค้าทั่วไปไม่เห็นปุ่มนี้เลย
    var btn = el('<button type="button" id="fhEditToggle" class="fh-edit-toggle" title="แก้ไขหน้า">🎨</button>');
    document.body.appendChild(btn);
    btn.addEventListener("click", function () {
      editing = !editing;
      document.body.classList.toggle("fh-editing", editing);
      btn.classList.toggle("on", editing);
      btn.textContent = editing ? "✅" : "🎨";
      renderHero();
      restartHeroTimer();
      fireEditHooks();
      toast(editing ? "โหมดแก้ไข: เปิด (อัพโหลด/พิมพ์แก้ได้)" : "โหมดแก้ไข: ปิด (บันทึกแล้ว)");
    });
  }

  /* =======================================================
     PROMO PILLS (รวมกับเมนู + อัพโหลดไอคอนได้)
     ======================================================= */
  function openFeature(id) {
    if (window.PG77 && PG77.features && PG77.features.open) { PG77.features.open(id); return; }
    var map = { promo: "PG77_PROMOS", vip: "PG77_RANKING", wheel: "PG77_WHEEL" };
    var mod = window[map[id]];
    if (mod && mod.open) mod.open();
  }
  var PILL_FEATURE = { promo: "promo", vip: "ranking", wheel: "wheel" };
  function renderPillIcons() {
    var pills = document.querySelectorAll(".promo-pills .ppill[data-pill]");
    for (var i = 0; i < pills.length; i++) {
      var key = pills[i].getAttribute("data-pill");
      var ic = pills[i].querySelector(".pill-ic");
      var url = STATE.pillIcons[key];
      if (!ic) continue;
      if (url) ic.innerHTML = '<img src="' + esc(url) + '" alt="">';
      else if (ic.querySelector("img")) ic.textContent = "";
    }
  }
  function wirePills() {
    var pills = document.querySelectorAll(".promo-pills .ppill[data-pill]");
    for (var i = 0; i < pills.length; i++) {
      (function (pill) {
        var key = pill.getAttribute("data-pill");
        pill.addEventListener("click", function (e) {
          if (editing) {
            e.preventDefault(); e.stopPropagation();
            pickResizedImage(160, 160, 0.85, function (dataUrl) {
              STATE.pillIcons[key] = dataUrl; save(); renderPillIcons();
              toast("อัพโหลดไอคอนแล้ว");
            });
            return;
          }
          // blue(promo) มี handler จาก promotions.js อยู่แล้ว
          if (key === "promo") return;
          e.preventDefault();
          openFeature(PILL_FEATURE[key]);
        });
      })(pills[i]);
    }
    renderPillIcons();
  }

  /* =======================================================
     SOCIALS (ข้อ 4) — ฝังลิงก์ 8 โซเชียล (แก้ได้ในโหมด ?edit=1)
     ======================================================= */
  var SOCIAL_LABEL = {
    telegram: "Telegram", x: "X (Twitter)", tiktok: "TikTok", facebook: "Facebook",
    line: "LINE", discord: "Discord", instagram: "Instagram", whatsapp: "WhatsApp"
  };
  function renderSocials() {
    var links = document.querySelectorAll(".socials a[data-social]");
    for (var i = 0; i < links.length; i++) {
      var key = links[i].getAttribute("data-social");
      var url = STATE.socialLinks[key];
      if (url) {
        links[i].setAttribute("href", url);
        links[i].setAttribute("target", "_blank");
        links[i].setAttribute("rel", "noopener noreferrer");
        links[i].classList.remove("sc-empty");
      } else {
        links[i].setAttribute("href", "#");
        links[i].removeAttribute("target");
        links[i].classList.add("sc-empty");
      }
    }
  }
  function wireSocials() {
    var box = document.querySelector(".socials");
    if (!box) return;
    box.addEventListener("click", function (e) {
      var a = e.target.closest("a[data-social]");
      if (!a) return;
      var key = a.getAttribute("data-social");
      if (editing) {
        e.preventDefault();
        var cur = STATE.socialLinks[key] || "";
        var url = window.prompt("ใส่ลิงก์ " + (SOCIAL_LABEL[key] || key) + " (เว้นว่าง = ลบ):", cur);
        if (url === null) return;
        url = String(url).trim();
        if (url) STATE.socialLinks[key] = url; else delete STATE.socialLinks[key];
        save(); renderSocials();
        toast(url ? "บันทึกลิงก์แล้ว" : "ลบลิงก์แล้ว");
        return;
      }
      if (!STATE.socialLinks[key]) { e.preventDefault(); }  // ยังไม่ตั้งลิงก์ = ไม่พาไปไหน
    });
    renderSocials();
  }

  /* =======================================================
     SHARED CONFIG API — ให้ promotions.js / ranking.js ใช้ร่วม
     (single source ใน localStorage · สเต็ป 2 ค่อยสลับเป็น backend)
     ======================================================= */
  var EDIT_HOOKS = [];
  function fireEditHooks() {
    for (var i = 0; i < EDIT_HOOKS.length; i++) {
      try { EDIT_HOOKS[i](editing); } catch (e) {}
    }
  }
  window.PG77_HOME = {
    isEditing: function () { return editing; },
    pickImage: function (maxW, maxH, q, cb) { pickResizedImage(maxW, maxH, q, cb); },
    getPromoImage: function (id) { return STATE.promoImages[id] || ""; },
    setPromoImage: function (id, url) {
      if (url) STATE.promoImages[id] = url; else delete STATE.promoImages[id];
      save();
    },
    getRankingTiers: function () { return STATE.rankingTiers; },
    setRankingTiers: function (arr) { STATE.rankingTiers = (Array.isArray(arr) && arr.length) ? arr : null; save(); },
    onEditChange: function (cb) { if (typeof cb === "function") EDIT_HOOKS.push(cb); }
  };

  /* =======================================================
     PROVIDER RAIL — ขยับตามหมวดที่เลือก
     ======================================================= */
  var CAT_PREFIX = { slot: "slot-", live: "casino-", fishing: "fishing-", card: "card-", lotto: "lotto-", sport: "sport-" };
  function reorderProvidersByCat(cat) {
    var rail = $("providerRail");
    if (!rail) return;
    var items = Array.prototype.slice.call(rail.querySelectorAll(".prov-item"));
    if (!items.length) return;
    if (!cat || cat === "all") {
      // เรียงกลับตามลำดับเดิม (data-order)
      items.sort(function (a, b) { return (+a.getAttribute("data-order") || 0) - (+b.getAttribute("data-order") || 0); });
      items.forEach(function (n) { rail.appendChild(n); });
      updateAllArrows(); return;
    }
    var pre = CAT_PREFIX[cat] || (cat + "-");
    var matched = [], rest = [];
    items.forEach(function (n) {
      var p = (n.getAttribute("data-prov") || "").toLowerCase();
      (p.indexOf(pre) === 0 ? matched : rest).push(n);
    });
    matched.concat(rest).forEach(function (n) { rail.appendChild(n); });
    rail.scrollLeft = 0;
    updateAllArrows();
  }
  function tagProviderOrder() {
    var rail = $("providerRail");
    if (!rail) return;
    var items = rail.querySelectorAll(".prov-item");
    for (var i = 0; i < items.length; i++) {
      if (!items[i].hasAttribute("data-order")) items[i].setAttribute("data-order", i);
    }
  }
  function wireProviderReorder() {
    document.addEventListener("click", function (e) {
      var tab = e.target.closest("#filterTabs .ftab[data-cat]");
      var link = tab ? null : e.target.closest(".menu a[data-cat]");
      var cat = tab ? tab.getAttribute("data-cat") : (link ? link.getAttribute("data-cat") : null);
      if (cat) setTimeout(function () { tagProviderOrder(); reorderProvidersByCat(cat); }, 0);
    });
  }

  /* =======================================================
     FLOATING CHAT (ปุ่มลอยมุมขวาล่าง แบบ aftership)
     ======================================================= */
  function buildChat() {
    if ($("fhChat")) return;
    var btn = el('<button type="button" id="fhChatBtn" class="fh-chat-btn" aria-label="แชท" title="ติดต่อเรา">💬</button>');
    var panel = el(
      '<div id="fhChat" class="fh-chat-panel" hidden>' +
        '<div class="fh-chat-head"><span>💬 ติดต่อเรา</span>' +
          '<button type="button" class="fh-chat-x" aria-label="ปิด">✕</button></div>' +
        '<div class="fh-chat-body">' +
          '<div class="fh-chat-msg bot">สวัสดีค่ะ ยินดีต้อนรับสู่ FLING77 มีอะไรให้ช่วยไหมคะ?</div>' +
        '</div>' +
        '<div class="fh-chat-quick">' +
          '<button type="button">ฝาก-ถอน</button>' +
          '<button type="button">โปรโมชั่น</button>' +
          '<button type="button">ติดต่อแอดมิน</button>' +
        '</div>' +
        '<form class="fh-chat-input"><input type="text" placeholder="พิมพ์ข้อความ..." />' +
          '<button type="submit">ส่ง</button></form>' +
      '</div>'
    );
    document.body.appendChild(panel);
    document.body.appendChild(btn);

    function toggle(open) {
      var show = open == null ? panel.hasAttribute("hidden") : open;
      if (show) { panel.removeAttribute("hidden"); btn.classList.add("open"); }
      else { panel.setAttribute("hidden", ""); btn.classList.remove("open"); }
    }
    btn.addEventListener("click", function () { toggle(); });
    panel.querySelector(".fh-chat-x").addEventListener("click", function () { toggle(false); });

    var body = panel.querySelector(".fh-chat-body");
    function push(text, who) {
      var m = el('<div class="fh-chat-msg ' + (who || "me") + '">' + esc(text) + '</div>');
      body.appendChild(m); body.scrollTop = body.scrollHeight;
    }
    function reply() {
      setTimeout(function () { push("ขอบคุณค่ะ ทีมงานจะติดต่อกลับโดยเร็วที่สุด 🙏", "bot"); }, 500);
    }
    panel.querySelector(".fh-chat-input").addEventListener("submit", function (e) {
      e.preventDefault();
      var inp = this.querySelector("input");
      var v = (inp.value || "").trim();
      if (!v) return;
      push(v, "me"); inp.value = ""; reply();
    });
    var quicks = panel.querySelectorAll(".fh-chat-quick button");
    for (var i = 0; i < quicks.length; i++) {
      quicks[i].addEventListener("click", function () { push(this.textContent, "me"); reply(); });
    }
  }

  /* =======================================================
     BOOT
     ======================================================= */
  function boot() {
    renderHero();
    wireHero();
    wireProviders();
    wireRailArrows();
    wirePills();
    wireSocials();
    wireProviderReorder();
    buildChat();
    buildEditToggle();

    // ข้อมูลจริง (เกมแนะนำ + โลโก้ค่าย) เมื่อ API พร้อม; ถ้าไม่มี -> demo
    if (window.PG77_API && window.PG77_API.ready) {
      window.PG77_API.ready.then(function (api) {
        renderFeatured(api);
        renderProviders(api);
      });
    } else {
      renderFeatured(null);
      renderProviders(null);
    }

    // สเต็ป 2: source of truth = backend. วาดจาก cache/local ไปก่อน (เร็ว) แล้ว
    // ดึง /site/home-config เบื้องหลัง; ถ้าได้ layout ใหม่ -> วาดส่วนที่ผูกกับ
    // STATE ใหม่ (ยกเว้นตอนกำลังแก้ไข จะไม่ทับของที่ผู้ใช้กำลังจัด)
    syncFromServer(function (ok) {
      if (!ok || editing) return;
      renderHero();
      wireProviders();
      wirePills();
      wireSocials();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
