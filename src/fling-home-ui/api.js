/* =========================================================
   FLING77 Home Lobby — V1 API connector
   ---------------------------------------------------------
   ต่อ backend V1 (PG77 real-core) เข้ากับหน้า /fling-home
   - เสิร์ฟจาก origin เดียวกับ backend -> API base = <origin>/api
   - ปลอดภัย: ถ้า API ล่ม/ยังไม่รัน -> app.js ใช้ mock ต่อได้เอง
   - Guest ก็ใช้ได้ (catalog/promotions public); ถ้ามี token
     (pg77_member_token) จะโหลด wallet/โปรไฟล์ + เข้าเล่นเกมจริง

   expose window.PG77_API:
     .ready   Promise resolve เมื่อพยายามต่อ API เสร็จ
     .isLive  bool: /health ตอบ 200 ไหม
     .isMember bool: มี token + /me ผ่านไหม
     .games   array เกมจริง (normalize แล้ว)
     .promotions array
     .me      object โปรไฟล์ หรือ null
     .wallet  object กระเป๋าเงิน หรือ null
     .site    object /site/config หรือ null
     .launchGame(vendorCode, gameCode) -> Promise<launchUrl>
   ========================================================= */
(function () {
  "use strict";

  function resolveApiBase() {
    if (window.PG77_API_BASE) return String(window.PG77_API_BASE).replace(/\/$/, "");
    var origin = window.location.origin || "";
    var isLocalPreview =
      origin === "" ||
      origin.indexOf("file://") === 0 ||
      /localhost:(5599|5500|3000|8080)$/.test(origin) ||
      /127\.0\.0\.1:(5599|5500|3000|8080)$/.test(origin);
    if (isLocalPreview) return "http://localhost:4000/api";
    return origin + "/api";
  }

  var API_BASE = resolveApiBase();
  var SITE_CODE = window.PG77_SITE_CODE || "PG77";
  var TOKEN_KEY = "pg77_member_token";

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; }
  }

  function authHeaders() {
    var h = { Accept: "application/json", "X-Site-Code": SITE_CODE };
    var t = getToken();
    if (t) h.Authorization = "Bearer " + t;
    return h;
  }

  function apiGet(path) {
    return fetch(API_BASE + path, { headers: authHeaders(), credentials: "omit" })
      .then(function (r) {
        if (!r.ok) throw new Error(path + " -> HTTP " + r.status);
        return r.json();
      });
  }

  function apiPost(path, body) {
    return fetch(API_BASE + path, {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, authHeaders()),
      credentials: "omit",
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().then(function (data) {
        if (!r.ok) {
          var msg = (data && (data.message || data.error)) || ("HTTP " + r.status);
          var err = new Error(msg);
          err.status = r.status;
          err.data = data;
          throw err;
        }
        return data;
      });
    });
  }

  function cleanThumb(url) {
    if (!url) return "";
    if (/game-art\.svg$/i.test(url)) return "";
    return url;
  }

  function normGame(g) {
    if (!g) return null;
    return {
      vendorCode: g.vendorCode || g.providerCode || "",
      gameCode: g.gameCode || g.code || "",
      name: g.name || g.gameName || g.title || "เกม",
      category: (g.category || g.rawCategory || "slot").toLowerCase(),
      thumbnail: cleanThumb(g.thumbnail || g.image || g.img || g.vendorCover || ""),
      badge: g.badge || g.adminBadge || "",
      provider: g.provider || g.vendorName || g.vendorCode || ""
    };
  }

  function unwrap(data, keys) {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    for (var i = 0; i < keys.length; i++) {
      if (Array.isArray(data[keys[i]])) return data[keys[i]];
    }
    return [];
  }

  function launchGame(vendorCode, gameCode) {
    if (!getToken()) {
      return Promise.reject(new Error("ต้องเข้าสู่ระบบก่อนเข้าเล่นเกม"));
    }
    return apiPost("/games/launch", {
      vendorCode: vendorCode,
      gameCode: gameCode,
      language: "th"
    }).then(function (res) {
      var url = res && (res.launchUrl || res.url || (res.data && res.data.launchUrl));
      if (!url) throw new Error("ไม่ได้รับลิงก์เข้าเกม");
      return url;
    });
  }

  var PG77 = {
    base: API_BASE,
    isLive: false,
    isMember: false,
    games: [],
    promotions: [],
    me: null,
    wallet: null,
    site: null,
    launchGame: launchGame
  };

  function boot() {
    return apiGet("/health")
      .then(function () {
        PG77.isLive = true;
        var jobs = [];

        jobs.push(
          apiGet("/games/catalog")
            .then(function (d) {
              var rows = unwrap(d, ["games", "items", "data", "catalog"]);
              PG77.games = rows.map(normGame).filter(function (g) { return g && g.gameCode; });
            })
            .catch(function () { PG77.games = []; })
        );

        jobs.push(
          apiGet("/promotions")
            .then(function (d) { PG77.promotions = unwrap(d, ["promotions", "items", "data"]); })
            .catch(function () { PG77.promotions = []; })
        );

        jobs.push(
          apiGet("/site/config")
            .then(function (d) { PG77.site = d && (d.data || d); })
            .catch(function () { PG77.site = null; })
        );

        if (getToken()) {
          jobs.push(
            apiGet("/me")
              .then(function (d) { PG77.me = d && (d.user || d.data || d); PG77.isMember = true; })
              .catch(function () { PG77.me = null; PG77.isMember = false; })
          );
          jobs.push(
            apiGet("/wallet")
              .then(function (d) { PG77.wallet = d && (d.wallet || d.data || d); })
              .catch(function () { PG77.wallet = null; })
          );
        }

        return Promise.all(jobs);
      })
      .catch(function (err) {
        PG77.isLive = false;
        if (window.console) console.info("[PG77_API] ต่อ V1 ไม่ได้ ใช้ mock แทน:", err.message);
      });
  }

  PG77.ready = boot().then(function () { return PG77; });
  window.PG77_API = PG77;
})();
