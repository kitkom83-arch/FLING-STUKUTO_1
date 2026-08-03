/* =========================================================
   FLING77 Home Lobby — Extras (Stage 5)
   ---------------------------------------------------------
   1) ข่าวจริงคอลัมน์ขวา (#newsBody) จาก GET /site/web-alerts
      (ถ้าว่าง/ล้มเหลว -> คงข่าว mock เดิมไว้)
   2) เช็คอินประจำวัน  -> GET /member/checkin/status, POST /member/checkin
   3) กงล้อนำโชค       -> GET /member/wheel/config, POST /member/wheel/spin
   expose: window.PG77_CHECKIN.open(), window.PG77_WHEEL.open()
   ========================================================= */
(function () {
  "use strict";

  var TOKEN_KEY = "pg77_member_token";
  var SITE_CODE = window.PG77_SITE_CODE || "PG77";
  var GOLD = "#f5b301";

  function apiBase() {
    if (window.PG77_API && window.PG77_API.base) return window.PG77_API.base;
    return (window.location.origin || "") + "/api";
  }
  function getToken() { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; } }
  function isMember() { return !!(getToken() && (!window.PG77_API || window.PG77_API.isMember !== false)); }
  function headers(json) {
    var h = { Accept: "application/json", "X-Site-Code": SITE_CODE };
    if (json) h["Content-Type"] = "application/json";
    var t = getToken(); if (t) h.Authorization = "Bearer " + t;
    return h;
  }
  function apiGet(path) {
    return fetch(apiBase() + path, { headers: headers(false), credentials: "omit" })
      .then(function (r) { return r.json().then(function (d) {
        if (!r.ok) { var e = new Error((d && (d.message || d.error)) || ("HTTP " + r.status)); e.status = r.status; throw e; }
        return d && (d.data !== undefined ? d.data : d);
      }); });
  }
  function apiPost(path, body) {
    return fetch(apiBase() + path, { method: "POST", headers: headers(true), credentials: "omit", body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (d) {
        if (!r.ok) { var e = new Error((d && (d.message || d.error)) || ("HTTP " + r.status)); e.status = r.status; throw e; }
        return d && (d.data !== undefined ? d.data : d);
      }); });
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstElementChild; }
  function baht(n) {
    return "฿" + (Number(n || 0)).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function toast(msg) {
    var t = el('<div style="position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:10002;' +
      'background:rgba(11,13,18,.96);color:#fff;border:1px solid rgba(245,179,1,.5);padding:12px 18px;border-radius:12px;' +
      'font-family:Kanit,sans-serif;font-size:14px;box-shadow:0 8px 30px rgba(0,0,0,.5);max-width:88vw;text-align:center">' + esc(msg) + "</div>");
    document.body.appendChild(t);
    setTimeout(function () { t.style.transition = "opacity .4s"; t.style.opacity = "0"; }, 2400);
    setTimeout(function () { t.remove(); }, 2900);
  }
  function refreshWallet() {
    return apiGet("/wallet").then(function (d) {
      var w = d && (d.wallet || d);
      var bal = w && (w.balance != null ? w.balance : (w.cashBalance != null ? w.cashBalance : null));
      if (window.PG77_API) window.PG77_API.wallet = w;
      var amt = document.getElementById("balance");
      if (amt && bal != null) amt.textContent = baht(bal);
    }).catch(function () {});
  }

  /* ---------- shared modal shell ---------- */
  var overlay = null;
  function close() { if (overlay) { overlay.remove(); overlay = null; } document.removeEventListener("keydown", onKey); }
  function onKey(e) { if (e.key === "Escape") close(); }
  function shell(inner, wide) {
    if (overlay) overlay.remove();
    overlay = el(
      '<div style="position:fixed;inset:0;z-index:10001;background:rgba(5,7,12,.72);display:flex;align-items:center;' +
      'justify-content:center;padding:20px;font-family:Kanit,sans-serif;backdrop-filter:blur(3px)">' +
        '<div role="dialog" aria-modal="true" data-panel style="width:min(' + (wide ? 460 : 420) + 'px,94vw);max-height:92vh;overflow:auto;' +
        'background:linear-gradient(180deg,#12161f,#0b0e15);border:1px solid rgba(245,179,1,.35);border-radius:18px;' +
        'padding:24px 22px;box-shadow:0 24px 70px rgba(0,0,0,.6)">' + inner + '</div></div>'
    );
    overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });
    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKey);
    return overlay.querySelector("[data-panel]");
  }
  function head(title) {
    return '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">' +
      '<div style="font-weight:700;font-size:19px;color:#fff">' + esc(title) + ' <span style="color:' + GOLD + '">FLING77</span></div>' +
      '<button data-x style="background:none;border:0;color:#8b93a4;font-size:22px;cursor:pointer;line-height:1">✕</button></div>';
  }
  var BTN = "width:100%;padding:13px;border:0;border-radius:12px;cursor:pointer;font-weight:700;font-size:15px;" +
    "font-family:inherit;color:#1a1204;background:linear-gradient(180deg,#ffd45e," + GOLD + ")";

  /* ========== 1) NEWS ========== */
  function initNews() {
    var box = document.getElementById("newsBody");
    if (!box) return;
    apiGet("/site/web-alerts").then(function (d) {
      var items = (d && Array.isArray(d.items)) ? d.items : [];
      if (!items.length) return;
      box.innerHTML = items.map(function (it) {
        var href = it.url ? esc(it.url) : "#";
        return '<a href="' + href + '"' + (it.url ? ' target="_blank" rel="noopener"' : '') + ' class="news-item">' +
          '<span class="news-tag hot">ประกาศ</span>' +
          '<div class="news-title">' + esc(it.title || "") + '</div>' +
          '<div class="news-text">' + esc(it.detail || "") + '</div>' +
          '<div class="news-time">FLING77</div></a>';
      }).join("");
    }).catch(function () {});
  }

  /* ========== 2) CHECK-IN ========== */
  function openCheckin() {
    if (!isMember()) { if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open(); return; }
    var panel = shell(head("เช็คอินประจำวัน") + '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลด…</div>');
    panel.querySelector("[data-x]").addEventListener("click", close);
    apiGet("/member/checkin/status").then(renderCheckin).catch(function (e) {
      var p = shell(head("เช็คอินประจำวัน") + '<div style="color:#ff8080;text-align:center;padding:18px 0">' + esc(e && e.message) + '</div>');
      p.querySelector("[data-x]").addEventListener("click", close);
    });
  }
  function renderCheckin(st) {
    var every = Number(st.everyDays) || 7;
    var cur = Number(st.currentDay) || 1;
    var dots = "";
    for (var i = 1; i <= every; i++) {
      var done = i < cur || (st.checkedInToday && i <= cur);
      var isNow = i === cur;
      dots += '<div style="flex:1;min-width:34px;text-align:center">' +
        '<div style="width:34px;height:34px;margin:0 auto;border-radius:50%;display:flex;align-items:center;justify-content:center;' +
        'font-weight:700;font-size:13px;border:2px solid ' + (done ? GOLD : (isNow ? "#ffd45e" : "#2a3240")) + ';' +
        'background:' + (done ? GOLD : "transparent") + ';color:' + (done ? "#1a1204" : "#c6cfdd") + '">' + (done ? "✓" : i) + '</div>' +
        '<div style="font-size:10px;color:#8b93a4;margin-top:4px">วัน ' + i + '</div></div>';
    }
    var canDo = !!st.canCheckInToday;
    var note = st.checkedInToday ? "วันนี้เช็คอินแล้ว ✓"
      : (!st.qualifiedToday ? ("ต้องฝากขั้นต่ำ " + (st.minDeposit || 0) + " บาทวันนี้ก่อนเช็คอิน")
      : (canDo ? "พร้อมเช็คอินวันนี้แล้ว!" : "เช็คอินยังไม่พร้อม"));

    var panel = shell(head("เช็คอินประจำวัน") +
      '<div style="color:#c6cfdd;font-size:13px;text-align:center;margin-bottom:14px">เช็คอินครบ ' + every + ' วันเพื่อรับรางวัล</div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-bottom:16px">' + dots + '</div>' +
      '<div data-msg style="text-align:center;font-size:14px;color:' + (canDo ? GOLD : "#c6cfdd") + ';margin-bottom:16px">' + esc(note) + '</div>' +
      '<button data-go style="' + BTN + (canDo ? '' : ';opacity:.5;cursor:not-allowed') + '">' + (st.checkedInToday ? "เช็คอินแล้ววันนี้" : "เช็คอินเลย") + '</button>');
    panel.querySelector("[data-x]").addEventListener("click", close);
    var go = panel.querySelector("[data-go]");
    if (!canDo) { go.disabled = true; return; }
    go.addEventListener("click", function () {
      go.disabled = true; go.textContent = "กำลังเช็คอิน…";
      apiPost("/member/checkin", {}).then(function () {
        refreshWallet();
        var p = shell(head("เช็คอินประจำวัน") +
          '<div style="text-align:center;padding:10px 4px"><div style="font-size:52px;margin-bottom:10px">🎉</div>' +
          '<div style="font-size:20px;font-weight:800;color:#fff;margin-bottom:6px">เช็คอินสำเร็จ</div>' +
          '<div style="color:#8b93a4;font-size:13px;margin-bottom:20px">รับสิทธิ์เรียบร้อยแล้ว</div>' +
          '<button data-ok style="' + BTN + '">เยี่ยม</button></div>');
        p.querySelector("[data-ok]").addEventListener("click", close);
        p.querySelector("[data-x]").addEventListener("click", close);
        toast("เช็คอินสำเร็จ 🎉");
      }).catch(function (e) {
        panel.querySelector("[data-msg]").textContent = (e && e.message) || "เช็คอินไม่สำเร็จ";
        panel.querySelector("[data-msg]").style.color = "#ff8080";
        go.disabled = false; go.textContent = "เช็คอินเลย";
      });
    });
  }

  /* ========== 3) LUCKY WHEEL ========== */
  function openWheel() {
    if (!isMember()) { if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open(); return; }
    var panel = shell(head("กงล้อนำโชค") + '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลด…</div>', true);
    panel.querySelector("[data-x]").addEventListener("click", close);
    apiGet("/member/wheel/config").then(renderWheel).catch(function () { renderWheel(DEMO_WHEEL); });
  }
  var DEMO_WHEEL = {
    __demo: true, remainingSpinsToday: 5, costType: "free",
    rewards: [
      { label: "ฟรีสปิน 10", displayValue: "x10", segmentColor: "#f5b301" },
      { label: "เครดิต 50", displayValue: "฿50", segmentColor: "#8a3bcf" },
      { label: "เพชร 5", displayValue: "💎5", segmentColor: "#2fb56b" },
      { label: "เครดิต 100", displayValue: "฿100", segmentColor: "#3b82f6" },
      { label: "ฟรีสปิน 20", displayValue: "x20", segmentColor: "#ef4444" },
      { label: "แจ็คพอต 888", displayValue: "฿888", segmentColor: "#f5b301" }
    ]
  };
  function renderWheel(cfg) {
    cfg = cfg || {};
    var rewards = Array.isArray(cfg.rewards) ? cfg.rewards : [];
    if (!rewards.length) { cfg = DEMO_WHEEL; rewards = cfg.rewards; }
    var remain = Number(cfg.remainingSpinsToday || 0);
    var costTxt = (cfg.costType === "credit" && Number(cfg.costAmount) > 0) ? ("ค่าหมุน " + baht(cfg.costAmount) + "/ครั้ง") : "หมุนฟรี";

    var grid = rewards.map(function (r, i) {
      var col = r.segmentColor || "#1b2130";
      return '<div data-seg="' + i + '" style="padding:12px 8px;border-radius:12px;text-align:center;border:2px solid #2a3240;' +
        'background:' + esc(col) + '22;transition:.15s">' +
        '<div style="font-size:13px;font-weight:700;color:#fff;line-height:1.2">' + esc(r.label || "-") + '</div>' +
        (r.displayValue ? '<div style="font-size:11px;color:' + GOLD + ';margin-top:2px">' + esc(r.displayValue) + '</div>' : '') +
        '</div>';
    }).join("");

    var panel = shell(head("กงล้อนำโชค") +
      '<div style="display:flex;justify-content:space-between;font-size:13px;color:#c6cfdd;margin-bottom:12px">' +
        '<span>' + esc(costTxt) + '</span><span>เหลือวันนี้: <b data-remain style="color:' + GOLD + '">' + remain + '</b> ครั้ง</span></div>' +
      '<div data-grid style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:16px">' + grid + '</div>' +
      '<div data-msg style="text-align:center;min-height:20px;font-size:14px;color:' + GOLD + ';margin-bottom:12px"></div>' +
      '<button data-spin style="' + BTN + (remain > 0 ? '' : ';opacity:.5;cursor:not-allowed') + '">' + (remain > 0 ? "หมุนเลย" : "ครบโควตาวันนี้แล้ว") + '</button>', true);
    panel.querySelector("[data-x]").addEventListener("click", close);

    var spinBtn = panel.querySelector("[data-spin]");
    var segs = panel.querySelectorAll("[data-seg]");
    var msg = panel.querySelector("[data-msg]");
    if (remain <= 0) { spinBtn.disabled = true; return; }

    function highlight(idx) {
      for (var i = 0; i < segs.length; i++) {
        var on = i === idx;
        segs[i].style.borderColor = on ? GOLD : "#2a3240";
        segs[i].style.transform = on ? "scale(1.06)" : "scale(1)";
        segs[i].style.boxShadow = on ? "0 0 16px rgba(245,179,1,.5)" : "none";
      }
    }
    var demoRemain = Number(cfg.remainingSpinsToday || 5);
    function demoSpin() {
      var idx = Math.floor(Math.random() * segs.length);
      var ticks = segs.length * 3 + idx, n = 0;
      var timer = setInterval(function () {
        highlight(n % segs.length); n++;
        if (n > ticks) {
          clearInterval(timer); highlight(idx);
          var rw = rewards[idx] || {};
          msg.textContent = "🎉 (ตัวอย่าง) คุณได้รับ: " + (rw.label || "-") + (rw.displayValue ? " (" + rw.displayValue + ")" : "");
          msg.style.color = GOLD;
          demoRemain = Math.max(0, demoRemain - 1);
          var rEl = panel.querySelector("[data-remain]");
          if (rEl) rEl.textContent = demoRemain;
          if (demoRemain > 0) { spinBtn.disabled = false; spinBtn.textContent = "หมุนอีกครั้ง"; }
          else { spinBtn.textContent = "ครบโควตาวันนี้แล้ว"; }
        }
      }, 80);
    }
    spinBtn.addEventListener("click", function () {
      spinBtn.disabled = true; spinBtn.textContent = "กำลังหมุน…"; msg.textContent = "";
      if (cfg.__demo) { demoSpin(); return; }
      apiPost("/member/wheel/spin", {}).then(function (res) {
        var idx = Math.max(0, Number(res.prizeIndex) || 0) % segs.length;
        // animate: cycle highlight then land on prizeIndex
        var ticks = segs.length * 3 + idx;
        var n = 0;
        var timer = setInterval(function () {
          highlight(n % segs.length);
          n++;
          if (n > ticks) {
            clearInterval(timer);
            highlight(idx);
            var rw = res.reward || {};
            var won = rw.type && rw.type !== "no_reward" && rw.label;
            msg.textContent = won ? ("🎉 คุณได้รับ: " + rw.label + (rw.displayValue ? " (" + rw.displayValue + ")" : "")) : "เสียใจด้วย ยังไม่ได้รางวัลรอบนี้";
            msg.style.color = won ? GOLD : "#c6cfdd";
            var rEl = panel.querySelector("[data-remain]");
            if (rEl && res.remainingSpinsToday != null) rEl.textContent = res.remainingSpinsToday;
            refreshWallet();
            if (won) toast("🎉 " + rw.label);
            if (Number(res.remainingSpinsToday) > 0) { spinBtn.disabled = false; spinBtn.textContent = "หมุนอีกครั้ง"; }
            else { spinBtn.textContent = "ครบโควตาวันนี้แล้ว"; }
          }
        }, 80);
      }).catch(function (e) {
        msg.textContent = (e && e.message) || "หมุนไม่สำเร็จ"; msg.style.color = "#ff8080";
        spinBtn.disabled = false; spinBtn.textContent = "หมุนเลย";
      });
    });
  }

  /* ---------- boot news ---------- */
  function boot() {
    if (window.PG77_API && window.PG77_API.ready && window.PG77_API.ready.then) {
      window.PG77_API.ready.then(initNews).catch(initNews);
    } else {
      initNews();
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.PG77_CHECKIN = { open: openCheckin };
  window.PG77_WHEEL = { open: openWheel };
})();
