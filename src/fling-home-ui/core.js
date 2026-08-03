/* =========================================================
   FLING77 Home Lobby — core.js  (shared runtime / SDK + UI kit)
   ---------------------------------------------------------
   เป้าหมาย: ให้ "เทมเพลตหน้าใหม่" ขึ้นเร็ว-ง่าย โดยรวมโค้ดซ้ำ
   (apiBase/token/headers/get/post + esc/el/toast/baht/modal +
    BANK_LABEL/STATUS) ไว้ที่เดียว = window.PG77

     PG77.api   -> base(), token(), setToken(), clearToken(), isMember(),
                   headers(json), get(path), post/put/del(path, body)
     PG77.ui    -> esc(s), el(html), baht(n), gold(),
                   toast(msg), modal(inner,{title}), head(title)
     PG77.data  -> BANK_LABEL, BANKS, STATUS_LABEL, statusBadge(status)
     PG77.features -> register(name, obj), open(name), get(name)

   ปลอดภัย + additive: ไม่ทับ window.PG77_API เดิม ฟีเจอร์เก่ายังทำงานได้
   ========================================================= */
(function () {
  "use strict";
  if (window.PG77 && window.PG77.__core) return; // กันโหลดซ้ำ

  var TOKEN_KEY = "pg77_member_token";
  var SITE_CODE = window.PG77_SITE_CODE || "PG77";
  var GOLD_FALLBACK = "#f5b301";

  /* ---------------- data ---------------- */
  var BANK_LABEL = {
    KBANK: "กสิกรไทย", SCB: "ไทยพาณิชย์", BBL: "กรุงเทพ", KTB: "กรุงไทย",
    BAY: "กรุงศรีอยุธยา", TTB: "ทหารไทยธนชาต", GSB: "ออมสิน", BAAC: "ธ.ก.ส.",
    KKP: "เกียรตินาคินภัทร", CIMB: "ซีไอเอ็มบี ไทย", TISCO: "ทิสโก้", UOB: "ยูโอบี",
    LHB: "แลนด์ แอนด์ เฮ้าส์", GHB: "อาคารสงเคราะห์", ISBT: "อิสลาม"
  };
  // [code, label] เรียงตามความนิยม — ใช้เติม dropdown ฟอร์มเพิ่มบัญชี
  var BANKS = [
    ["KBANK", "กสิกรไทย (KBANK)"], ["SCB", "ไทยพาณิชย์ (SCB)"],
    ["BBL", "กรุงเทพ (BBL)"], ["KTB", "กรุงไทย (KTB)"],
    ["BAY", "กรุงศรีอยุธยา (BAY)"], ["TTB", "ทหารไทยธนชาต (TTB)"],
    ["GSB", "ออมสิน (GSB)"], ["BAAC", "ธ.ก.ส. (BAAC)"],
    ["KKP", "เกียรตินาคินภัทร (KKP)"], ["CIMB", "ซีไอเอ็มบี ไทย (CIMB)"],
    ["TISCO", "ทิสโก้ (TISCO)"], ["UOB", "ยูโอบี (UOB)"],
    ["LHB", "แลนด์ แอนด์ เฮ้าส์ (LHB)"], ["GHB", "อาคารสงเคราะห์ (GHB)"],
    ["ISBT", "อิสลามแห่งประเทศไทย (ISBT)"]
  ];
  // สถานะทั่วไป (บัญชี + ถอน + ฝาก) -> label ไทย + สีป้าย
  var STATUS_LABEL = {
    pending:  { text: "รออนุมัติ",  color: "#f5b301" },
    approved: { text: "อนุมัติแล้ว", color: "#2fb56b" },
    rejected: { text: "ไม่อนุมัติ",  color: "#ff8080" },
    success:  { text: "สำเร็จ",     color: "#2fb56b" },
    completed:{ text: "สำเร็จ",     color: "#2fb56b" },
    failed:   { text: "ล้มเหลว",    color: "#ff8080" },
    canceled: { text: "ยกเลิก",     color: "#8b93a4" },
    cancelled:{ text: "ยกเลิก",     color: "#8b93a4" },
    processing:{ text: "กำลังดำเนินการ", color: "#2f6bff" }
  };

  /* ---------------- api ---------------- */
  function base() {
    if (window.PG77_API && window.PG77_API.base) return window.PG77_API.base;
    if (window.PG77_API_BASE) return String(window.PG77_API_BASE).replace(/\/$/, "");
    return (window.location.origin || "") + "/api";
  }
  function token() { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; } }
  function setToken(t) { try { localStorage.setItem(TOKEN_KEY, t); } catch (e) {} }
  function clearToken() { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} }
  function isMember() { return !!(token() && (!window.PG77_API || window.PG77_API.isMember !== false)); }

  function headers(json) {
    var h = { Accept: "application/json", "X-Site-Code": SITE_CODE };
    if (json) h["Content-Type"] = "application/json";
    var t = token(); if (t) h.Authorization = "Bearer " + t;
    return h;
  }
  function unwrap(r) {
    return r.json().then(function (d) {
      if (!r.ok) {
        var e = new Error((d && (d.message || d.error)) || ("HTTP " + r.status));
        e.status = r.status; e.data = d; throw e;
      }
      return d && (d.data !== undefined ? d.data : d);
    });
  }
  function apiGet(path) {
    return fetch(base() + path, { headers: headers(false), credentials: "omit" }).then(unwrap);
  }
  function apiSend(method, path, body) {
    return fetch(base() + path, {
      method: method, headers: headers(true), credentials: "omit",
      body: body === undefined ? undefined : JSON.stringify(body || {})
    }).then(unwrap);
  }

  /* ---------------- ui kit ---------------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function el(html) { var d = document.createElement("div"); d.innerHTML = String(html).trim(); return d.firstElementChild; }
  function baht(n) {
    var v = Number(n || 0);
    return "฿" + v.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  // อ่านสีทองจาก CSS variable --brand-gold (ถ้าไม่มี fallback #f5b301)
  function gold() {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue("--brand-gold");
      if (v && v.trim()) return v.trim();
    } catch (e) {}
    return GOLD_FALLBACK;
  }
  function brandName() { return window.PG77_BRAND || "FLING77"; }

  function toast(msg) {
    var g = gold();
    var t = el('<div style="position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:10002;' +
      'background:rgba(11,13,18,.96);color:#fff;border:1px solid ' + g + '80;' +
      'padding:12px 18px;border-radius:12px;font-family:Kanit,sans-serif;font-size:14px;' +
      'box-shadow:0 8px 30px rgba(0,0,0,.5);max-width:88vw;text-align:center">' + esc(msg) + "</div>");
    document.body.appendChild(t);
    setTimeout(function () { t.style.transition = "opacity .4s"; t.style.opacity = "0"; }, 2200);
    setTimeout(function () { t.remove(); }, 2700);
  }

  function head(title) {
    return '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">' +
      '<div style="font-weight:700;font-size:19px;color:#fff">' + esc(title) +
        ' <span style="color:' + gold() + '">' + esc(brandName()) + '</span></div>' +
      '<button data-x style="background:none;border:0;color:#8b93a4;font-size:22px;cursor:pointer;line-height:1">✕</button>' +
    '</div>';
  }

  // เปิด modal กลางจอ -> คืน { overlay, panel, close, setBody }
  //   inner = HTML ข้างในกล่อง (มักขึ้นต้นด้วย PG77.ui.head(...))
  //   ปุ่ม/พื้นที่ที่มี [data-x] หรือคลิกฉากหลัง หรือกด ESC = ปิด
  function modal(inner, opts) {
    opts = opts || {};
    var g = gold();
    var overlay = el(
      '<div style="position:fixed;inset:0;z-index:10001;background:rgba(5,7,12,.72);' +
      'display:flex;align-items:center;justify-content:center;padding:20px;' +
      'font-family:Kanit,sans-serif;backdrop-filter:blur(3px)">' +
        '<div role="dialog" aria-modal="true" data-panel style="width:min(' + (opts.width || 420) + 'px,94vw);' +
        'max-height:92vh;overflow:auto;background:linear-gradient(180deg,#12161f,#0b0e15);' +
        'border:1px solid ' + g + '59;border-radius:18px;padding:24px 22px;' +
        'box-shadow:0 24px 70px rgba(0,0,0,.6)">' + (inner || "") + '</div>' +
      '</div>'
    );
    var panel = overlay.querySelector("[data-panel]");
    function close() {
      if (!overlay) return;
      overlay.remove(); overlay = null;
      document.removeEventListener("keydown", onKey);
      if (typeof opts.onClose === "function") opts.onClose();
    }
    function onKey(e) { if (e.key === "Escape") close(); }
    overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });
    overlay.addEventListener("click", function (e) { if (e.target.closest("[data-x]")) close(); });
    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKey);
    var api = {
      overlay: overlay, panel: panel, close: close,
      // แทนที่เนื้อในกล่อง (คงกล่องเดิมไว้ ไม่กระพริบ)
      setBody: function (html) { panel.innerHTML = html; return panel; }
    };
    return api;
  }

  /* ---------------- data helpers ---------------- */
  function bankLabel(code) { return BANK_LABEL[code] || code || "ธนาคาร"; }
  function acctLabel(a) {
    if (!a) return "";
    var no = a.accountNumberMasked || a.accountNumber || "";
    return bankLabel(a.bankCode) + " • " + no + (a.accountName ? " (" + a.accountName + ")" : "");
  }
  function statusBadge(status) {
    var s = STATUS_LABEL[String(status || "").toLowerCase()] || { text: status || "-", color: "#8b93a4" };
    return '<span style="display:inline-block;padding:2px 10px;border-radius:999px;font-size:12px;' +
      'color:' + s.color + ';border:1px solid ' + s.color + '59;background:' + s.color + '1a">' +
      esc(s.text) + '</span>';
  }

  /* ---------------- features registry ---------------- */
  var _reg = {};
  var features = {
    // obj อาจแนบ meta: { title, icon, group, order, open } เพื่อให้ hub โชว์อัตโนมัติ
    register: function (name, obj) { if (name) _reg[name] = obj; return obj; },
    get: function (name) { return _reg[name]; },
    // คืน array ของฟีเจอร์ที่เปิดได้ เรียงตาม order แล้ว title (ใช้โดย hub.js)
    list: function () {
      return Object.keys(_reg).map(function (k) {
        var f = _reg[k] || {};
        return {
          id: k,
          title: f.title || k,
          icon: f.icon || "•",
          group: f.group || "อื่นๆ",
          order: (f.order != null ? f.order : 100),
          open: f.open
        };
      }).filter(function (x) { return typeof x.open === "function"; })
        .sort(function (a, b) { return (a.order - b.order) || String(a.title).localeCompare(String(b.title)); });
    },
    open: function (name) {
      var f = _reg[name];
      if (f && typeof f.open === "function") return f.open();
      if (window["PG77_" + String(name).toUpperCase()] &&
          typeof window["PG77_" + String(name).toUpperCase()].open === "function") {
        return window["PG77_" + String(name).toUpperCase()].open();
      }
      return undefined;
    }
  };

  /* ---------------- refresh wallet (ใช้ร่วมหลังฝาก/ถอน) ---------------- */
  function refreshWallet() {
    return apiGet("/wallet").then(function (d) {
      var w = d && (d.wallet || d);
      var bal = w && (w.balance != null ? w.balance : (w.cashBalance != null ? w.cashBalance : null));
      if (window.PG77_API) window.PG77_API.wallet = w;
      var amt = document.getElementById("balance");
      if (amt && bal != null) amt.textContent = baht(bal);
      return bal;
    }).catch(function () {});
  }

  /* ---------------- expose ---------------- */
  window.PG77 = {
    __core: true,
    api: {
      base: base, token: token, setToken: setToken, clearToken: clearToken,
      isMember: isMember, headers: headers,
      get: apiGet,
      post: function (p, b) { return apiSend("POST", p, b); },
      put: function (p, b) { return apiSend("PUT", p, b); },
      del: function (p, b) { return apiSend("DELETE", p, b); },
      refreshWallet: refreshWallet
    },
    ui: {
      esc: esc, el: el, baht: baht, gold: gold, brandName: brandName,
      toast: toast, head: head, modal: modal
    },
    data: {
      BANK_LABEL: BANK_LABEL, BANKS: BANKS, STATUS_LABEL: STATUS_LABEL,
      bankLabel: bankLabel, acctLabel: acctLabel, statusBadge: statusBadge
    },
    features: features
  };
})();
