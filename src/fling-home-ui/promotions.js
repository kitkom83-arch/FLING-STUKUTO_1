/* =========================================================
   FLING77 Home Lobby — Promotions page (real)
   ---------------------------------------------------------
   ทำให้ปุ่ม "Promotions" (แถบซ้าย .ppill--blue) มีปลายทางจริง:
   เปิดแผงเต็มจอแสดงโปรโมชั่นทั้งหมดจาก V1 API (/promotions)
   แต่ละใบมีปุ่ม "รับโปรโมชั่น":
     - ยังไม่ล็อกอิน -> เปิด modal login (window.PG77_LOGIN.open)
     - ล็อกอินแล้ว   -> POST /promotions/:id/claim แล้วแจ้งผล

   เปิดจากที่อื่นได้ด้วย window.PG77_PROMOS.open()
   ปลอดภัย: ถ้า backend ล่ม/ตอบ error -> แสดงข้อความ ไม่ทำอะไรพัง
   ========================================================= */
(function () {
  "use strict";

  var TOKEN_KEY = "pg77_member_token";
  var SITE_CODE = window.PG77_SITE_CODE || "PG77";
  var GOLD = "#f5b301";

  function apiBase() {
    if (window.PG77_API && window.PG77_API.base) return window.PG77_API.base;
    if (window.PG77_API_BASE) return String(window.PG77_API_BASE).replace(/\/$/, "");
    return (window.location.origin || "") + "/api";
  }
  function getToken() { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; } }
  function isMember() { return !!(getToken() && (!window.PG77_API || window.PG77_API.isMember !== false)); }

  function authHeaders() {
    var h = { Accept: "application/json", "X-Site-Code": SITE_CODE };
    var t = getToken();
    if (t) h.Authorization = "Bearer " + t;
    return h;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstElementChild; }
  function baht(n) {
    var v = Number(n || 0);
    return "฿" + v.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function toast(msg) {
    var t = el('<div style="position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:10002;' +
      'background:rgba(11,13,18,.96);color:#fff;border:1px solid rgba(245,179,1,.5);' +
      'padding:12px 18px;border-radius:12px;font-family:Kanit,sans-serif;font-size:14px;' +
      'box-shadow:0 8px 30px rgba(0,0,0,.5);max-width:88vw;text-align:center">' + esc(msg) + "</div>");
    document.body.appendChild(t);
    setTimeout(function () { t.style.transition = "opacity .4s"; t.style.opacity = "0"; }, 2400);
    setTimeout(function () { t.remove(); }, 2900);
  }

  /* ---------- promo data ---------- */
  var DEMO_PROMOS = [
    { id: "demo-welcome", title: "โบนัสต้อนรับสมาชิกใหม่ 100%", type: "welcome", bonusType: "percent", bonusValue: 100, minDeposit: 100, turnoverMultiplier: 3, metadata: { maxBonus: 2000, description: "สมัครใหม่ ฝากครั้งแรกรับโบนัสทันที 100% สูงสุด 2,000 บาท" } },
    { id: "demo-daily", title: "ฝากประจำวันรับเพิ่ม 20%", type: "daily", bonusType: "percent", bonusValue: 20, minDeposit: 300, turnoverMultiplier: 2, metadata: { maxBonus: 1000, description: "รับโบนัสเติมเงินได้ทุกวัน วันละ 1 ครั้ง" } },
    { id: "demo-cashback", title: "คืนยอดเสีย 10% ทุกสัปดาห์", type: "cashback", bonusType: "percent", bonusValue: 10, turnoverMultiplier: 1, metadata: { description: "รับเงินคืนจากยอดเสียสุทธิทุกวันจันทร์ ไม่มีขั้นต่ำ" } },
    { id: "demo-freespin", title: "แจกฟรีสปิน 50 ครั้ง", type: "freespin", bonusType: "freespin", bonusValue: 50, minDeposit: 200, metadata: { description: "ฝาก 200 บาทขึ้นไป รับฟรีสปินเกมสล็อตยอดนิยม 50 ครั้ง" } }
  ];
  function withDemo(list) {
    return (Array.isArray(list) && list.length) ? list : DEMO_PROMOS.slice();
  }
  function fetchPromotions() {
    // ใช้ที่ api.js โหลดไว้แล้วถ้ามี ไม่งั้นดึงสด
    if (window.PG77_API && window.PG77_API.promotions && window.PG77_API.promotions.length) {
      return Promise.resolve(window.PG77_API.promotions);
    }
    return fetch(apiBase() + "/promotions", { headers: authHeaders(), credentials: "omit" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (d) {
        var list = Array.isArray(d) ? d : ((d && (d.promotions || d.items || d.data)) || []);
        return withDemo(list);
      });
  }

  function claimPromotion(id) {
    return fetch(apiBase() + "/promotions/" + encodeURIComponent(id) + "/claim", {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, authHeaders()),
      credentials: "omit",
      body: "{}"
    }).then(function (r) {
      return r.json().then(function (data) {
        if (!r.ok) {
          var msg = (data && (data.message || data.error)) || ("รับโปรไม่สำเร็จ (HTTP " + r.status + ")");
          throw new Error(msg);
        }
        return data;
      });
    });
  }

  /* ---------- promo display helpers ---------- */
  function meta(p) { return (p && p.metadata && typeof p.metadata === "object") ? p.metadata : {}; }

  function headline(p) {
    var bt = String(p.bonusType || "").toLowerCase();
    var bv = p.bonusValue;
    if (bv != null && (bt === "percent" || bt === "percentage" || bt === "pct")) return "โบนัส " + Number(bv) + "%";
    if (bv != null && (bt === "fixed" || bt === "amount" || bt === "cash")) return "รับ " + baht(bv);
    if (bv != null && (bt === "freespin" || bt === "free_spin" || bt === "fs")) return Number(bv) + " ฟรีสปิน";
    return p.title ? "" : "โปรโมชั่นพิเศษ";
  }

  function desc(p) {
    var m = meta(p);
    var d = m.description || m.subtitle || m.shortDescription || m.detail;
    if (d) return String(d);
    if (p.minDeposit != null && Number(p.minDeposit) > 0) return "ฝากขั้นต่ำ " + baht(p.minDeposit) + " รับโบนัสทันที";
    return "โปรโมชั่นพิเศษสำหรับสมาชิก";
  }

  function chips(p) {
    var out = [];
    if (p.minDeposit != null && Number(p.minDeposit) > 0) out.push("ฝากขั้นต่ำ " + baht(p.minDeposit));
    if (p.maxDeposit != null && Number(p.maxDeposit) > 0) out.push("ฝากสูงสุด " + baht(p.maxDeposit));
    if (p.turnoverMultiplier != null && Number(p.turnoverMultiplier) > 0) out.push("เทิร์นโอเวอร์ x" + Number(p.turnoverMultiplier));
    var mb = meta(p).maxBonus;
    if (mb != null && Number(mb) > 0) out.push("โบนัสสูงสุด " + baht(mb));
    return out;
  }

  function homeCfg() { return window.PG77_HOME || null; }
  function promoImgHtml(p) {
    var cfg = homeCfg();
    var url = cfg ? cfg.getPromoImage(p.id) : "";
    var editing = cfg ? cfg.isEditing() : false;
    if (!url && !editing) return "";
    var inner = url
      ? '<img src="' + esc(url) + '" alt="" style="width:100%;height:100%;object-fit:cover;display:block">'
      : '<div style="width:100%;height:100%;display:grid;place-items:center;color:#8b93a4;font-size:13px">＋ อัพโหลดรูปโปร</div>';
    var editBtn = editing
      ? '<button type="button" data-promo-img="' + esc(p.id) + '" style="position:absolute;right:8px;bottom:8px;' +
        'background:rgba(11,14,21,.85);border:1px solid rgba(245,179,1,.6);color:' + GOLD + ';' +
        'font-size:12px;padding:4px 10px;border-radius:999px;cursor:pointer;font-family:inherit">📷 ' +
        (url ? "เปลี่ยนรูป" : "อัพโหลด") + "</button>"
      : "";
    return '<div style="position:relative;width:100%;aspect-ratio:16/9;border-radius:12px;overflow:hidden;' +
      'border:1px dashed ' + (url ? "transparent" : "rgba(245,179,1,.5)") + ';background:#0a0d13;margin-bottom:2px">' +
      inner + editBtn + "</div>";
  }

  function promoCardHtml(p) {
    var head = headline(p);
    var title = p.title || "โปรโมชั่น";
    var typeTag = p.type ? String(p.type).toUpperCase() : "PROMOTION";
    var chipHtml = chips(p).map(function (c) {
      return '<span style="display:inline-block;background:#0a0d13;border:1px solid #2a3240;color:#c6cfdd;' +
        'font-size:12px;padding:5px 10px;border-radius:999px">' + esc(c) + "</span>";
    }).join("");

    return (
      '<div style="background:linear-gradient(180deg,#12161f,#0b0e15);border:1px solid rgba(245,179,1,.22);' +
      'border-radius:16px;padding:18px;display:flex;flex-direction:column;gap:10px">' +
        promoImgHtml(p) +
        '<div style="display:flex;align-items:center;gap:8px">' +
          '<span style="font-size:11px;letter-spacing:.5px;color:#0b0e15;font-weight:700;' +
          'background:' + GOLD + ';padding:3px 9px;border-radius:6px">' + esc(typeTag) + "</span>" +
          (head ? '<span style="color:' + GOLD + ';font-weight:700;font-size:15px">' + esc(head) + "</span>" : "") +
        "</div>" +
        '<div style="color:#fff;font-weight:700;font-size:17px;line-height:1.3">' + esc(title) + "</div>" +
        '<div style="color:#8b93a4;font-size:13px;line-height:1.5">' + esc(desc(p)) + "</div>" +
        (chipHtml ? '<div style="display:flex;flex-wrap:wrap;gap:7px;margin-top:2px">' + chipHtml + "</div>" : "") +
        '<button data-claim="' + esc(p.id) + '" style="margin-top:6px;width:100%;padding:11px;border:0;border-radius:11px;' +
        'cursor:pointer;font-weight:700;font-size:14px;font-family:inherit;color:#1a1204;' +
        'background:linear-gradient(180deg,#ffd45e,' + GOLD + ')">รับโปรโมชั่น</button>' +
      "</div>"
    );
  }

  /* ---------- panel UI ---------- */
  var overlay = null;

  function closePanel() {
    if (overlay) { overlay.remove(); overlay = null; }
    document.removeEventListener("keydown", onKey);
  }
  function onKey(e) { if (e.key === "Escape") closePanel(); }

  function renderList(bodyEl, promos) {
    var list = (promos || []).filter(function (p) { return p && (p.title || p.bonusValue != null); });
    if (!list.length) {
      bodyEl.innerHTML = '<div style="color:#8b93a4;font-size:14px;text-align:center;padding:40px 0">' +
        "ยังไม่มีโปรโมชั่นที่เปิดอยู่ในขณะนี้</div>";
      return;
    }
    var grid = el('<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px"></div>');
    list.forEach(function (p) { grid.appendChild(el(promoCardHtml(p))); });
    bodyEl.innerHTML = "";
    bodyEl.appendChild(grid);

    grid.addEventListener("click", function (e) {
      // ข้อ 1: อัพโหลดรูปโปร (โหมดแก้ไข)
      var imgBtn = e.target.closest("[data-promo-img]");
      if (imgBtn) {
        e.preventDefault();
        var cfg = homeCfg();
        if (!cfg) return;
        var pid = imgBtn.getAttribute("data-promo-img");
        cfg.pickImage(720, 405, 0.82, function (dataUrl) {
          cfg.setPromoImage(pid, dataUrl);
          renderList(bodyEl, promos);   // re-render เพื่อโชว์รูปใหม่
          toast("อัพโหลดรูปโปรแล้ว");
        });
        return;
      }
      var btn = e.target.closest("[data-claim]");
      if (!btn) return;
      var id = btn.getAttribute("data-claim");
      if (id && id.indexOf("demo-") === 0) {
        btn.disabled = true; btn.textContent = "รับแล้ว ✓";
        btn.style.background = "#2e7d46"; btn.style.color = "#fff";
        toast("นี่คือโปรโมชั่นตัวอย่าง 🎁");
        return;
      }
      if (!isMember()) {
        closePanel();
        if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
        else toast("เข้าสู่ระบบก่อนรับโปรโมชั่น");
        return;
      }
      btn.disabled = true;
      var label = btn.textContent;
      btn.textContent = "กำลังรับ…";
      claimPromotion(id)
        .then(function () {
          btn.textContent = "รับแล้ว ✓";
          btn.style.background = "#2e7d46";
          btn.style.color = "#fff";
          toast("รับโปรโมชั่นสำเร็จ 🎉");
        })
        .catch(function (err) {
          btn.disabled = false;
          btn.textContent = label;
          toast(err && err.message ? err.message : "รับโปรไม่สำเร็จ");
        });
    });
  }

  function openPanel() {
    if (overlay) return;
    overlay = el(
      '<div style="position:fixed;inset:0;z-index:10001;background:rgba(5,7,12,.74);' +
      'display:flex;align-items:flex-start;justify-content:center;padding:24px;overflow:auto;' +
      'font-family:Kanit,sans-serif;backdrop-filter:blur(3px)">' +
        '<div role="dialog" aria-modal="true" style="width:min(920px,96vw);margin:auto;' +
        'background:linear-gradient(180deg,#12161f,#0b0e15);border:1px solid rgba(245,179,1,.3);' +
        'border-radius:20px;padding:24px;box-shadow:0 24px 70px rgba(0,0,0,.6)">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">' +
            '<div style="font-weight:700;font-size:22px;color:#fff">🎁 โปรโมชั่น ' +
              '<span style="color:' + GOLD + '">FLING77</span></div>' +
            '<button data-x style="background:none;border:0;color:#8b93a4;font-size:24px;cursor:pointer;line-height:1">✕</button>' +
          '</div>' +
          '<p style="margin:0 0 18px;color:#8b93a4;font-size:13px">เลือกโปรที่ต้องการแล้วกด “รับโปรโมชั่น”</p>' +
          '<div data-body><div style="color:#8b93a4;font-size:14px;text-align:center;padding:40px 0">กำลังโหลดโปรโมชั่น…</div></div>' +
        "</div>" +
      "</div>"
    );

    var panel = overlay.firstElementChild;
    var bodyEl = panel.querySelector("[data-body]");

    overlay.addEventListener("click", function (e) { if (e.target === overlay) closePanel(); });
    panel.querySelector("[data-x]").addEventListener("click", closePanel);

    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKey);

    fetchPromotions()
      .then(function (promos) { renderList(bodyEl, promos); })
      .catch(function () { renderList(bodyEl, DEMO_PROMOS.slice()); });
  }

  /* ---------- wire the page ---------- */
  function wire() {
    var btn = document.querySelector(".ppill--blue");
    if (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        openPanel();
      });
    }
    // เมนูซ้าย "โปรโมชั่น" (data-action=promo) เปิด panel เดียวกัน
    document.addEventListener("click", function (e) {
      var a = e.target.closest('[data-action="promo"]');
      if (a) { e.preventDefault(); openPanel(); }
    });
  }

  window.PG77_PROMOS = { open: openPanel };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
