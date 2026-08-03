/* =========================================================
   FLING77 Home Lobby — tournament.js  (ทัวร์นาเมนต์) — built on core
   ---------------------------------------------------------
   GET  /member/tournaments -> [ { id, name, description, metricLabel, minAmount,
                                   startAt, endAt, status, ended,
                                   rewards[{startRank,endRank,rewardType,amount}],
                                   leaderboard[{rank,name,score,isMe}],
                                   myRank, myScore, myReward{rewardType,amount},
                                   claimable, claimed, claimedAmount } ]
   POST /member/tournaments/:id/claim
   expose window.PG77_TOURNAMENT.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_TOURNAMENT] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null;

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:14px 16px;margin-bottom:12px';
  var LABEL = 'color:#8b93a4;font-size:13px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }
  function fmt(n) { return num(n).toLocaleString("en-US"); }
  function rewardText(t, v) {
    if (t === "credit") return "เครดิต " + ui.baht(v);
    if (t === "diamond") return "💎 " + fmt(v);
    if (t === "point") return "⭐ " + fmt(v);
    return fmt(v);
  }
  function dt(s) {
    try { var d = new Date(s); return d.toLocaleDateString("th-TH", { day: "2-digit", month: "short" }); }
    catch (e) { return ""; }
  }

  function lbRows(list) {
    if (!list || !list.length) return '<div style="' + LABEL + ';text-align:center;padding:6px 0">ยังไม่มีผู้เล่นในกระดาน</div>';
    return list.slice(0, 10).map(function (r) {
      var me = r.isMe;
      return '<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 8px;border-radius:8px;' +
        (me ? 'background:' + ui.gold() + '22;border:1px solid ' + ui.gold() : '') + '">' +
        '<span style="color:' + (me ? ui.gold() : '#e7edf6') + ';font-size:13px;font-weight:' + (me ? '700' : '500') + '">' +
        '#' + num(r.rank) + '  ' + ui.esc(r.name || "-") + (me ? ' (คุณ)' : '') + '</span>' +
        '<span style="' + LABEL + '">' + fmt(r.score) + '</span></div>';
    }).join("");
  }

  function tCard(t) {
    var g = ui.gold();
    var statusText = t.ended ? "จบแล้ว" : t.status === "active" ? "กำลังแข่ง" : ui.esc(t.status || "");
    var statusColor = t.ended ? "#8b93a4" : "#2fb56b";

    var myReward = t.myReward
      ? '<div style="' + LABEL + ';margin-top:6px">รางวัลของคุณ: <b style="color:' + g + '">' +
        rewardText(t.myReward.rewardType, t.myReward.amount) + '</b></div>'
      : '';

    var claimBtn = "";
    if (t.claimed) {
      claimBtn = '<div style="text-align:center;color:#2fb56b;font-size:14px;margin-top:8px">✓ รับรางวัลแล้ว ' +
        (t.claimedAmount ? '(' + fmt(t.claimedAmount) + ')' : '') + '</div>';
    } else if (t.claimable) {
      claimBtn = '<button data-claim="' + ui.esc(t.id) + '" style="width:100%;border:0;border-radius:10px;padding:12px;' +
        'cursor:pointer;font-weight:700;font-size:14px;color:#1a1300;font-family:inherit;margin-top:8px;' +
        'background:linear-gradient(180deg,' + g + ',' + g + 'cc)">รับรางวัล</button>';
    }

    return '<div style="' + CARD + '">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">' +
        '<span style="color:#e7edf6;font-weight:700;font-size:16px">🥇 ' + ui.esc(t.name) + '</span>' +
        '<span style="color:' + statusColor + ';font-size:12px;font-weight:700">' + statusText + '</span>' +
      '</div>' +
      (t.description ? '<div style="' + LABEL + ';margin-bottom:6px">' + ui.esc(t.description) + '</div>' : '') +
      '<div style="' + LABEL + ';margin-bottom:8px">วัดจาก ' + ui.esc(t.metricLabel || "") + ' · ' +
        dt(t.startAt) + ' - ' + dt(t.endAt) + '</div>' +
      '<div style="display:flex;justify-content:space-between;padding:6px 0;border-top:1px solid #232a3a;border-bottom:1px solid #232a3a;margin-bottom:8px">' +
        '<span style="' + LABEL + '">อันดับของคุณ</span>' +
        '<span style="color:' + g + ';font-weight:700">' + (t.myRank ? '#' + num(t.myRank) : 'ยังไม่ติดอันดับ') +
        ' · ' + fmt(t.myScore) + '</span></div>' +
      myReward +
      '<div style="color:#e7edf6;font-weight:600;font-size:13px;margin:8px 0 4px">กระดานผู้นำ</div>' +
      lbRows(t.leaderboard) +
      claimBtn +
      '<div data-msg="' + ui.esc(t.id) + '" style="min-height:14px;font-size:13px;color:#ff8080;text-align:center;margin-top:6px"></div>' +
      '</div>';
  }

  var DEMO_TOURNAMENTS = [
    { id: "demo-slot", name: "แข่งสล็อตประจำสัปดาห์", description: "ทำยอดเทิร์นสล็อตสูงสุดรับรางวัลใหญ่",
      metricLabel: "ยอดเทิร์นสล็อต", status: "active", ended: false,
      startAt: new Date().toISOString(), endAt: new Date(Date.now() + 6 * 864e5).toISOString(),
      myRank: 12, myScore: 45200,
      leaderboard: [
        { rank: 1, name: "Nattapong", score: 1250000 }, { rank: 2, name: "Somchai", score: 980000 },
        { rank: 3, name: "Ploy", score: 875000 }, { rank: 4, name: "Aof", score: 640000 },
        { rank: 5, name: "คุณ", score: 45200, isMe: true }
      ], claimable: false, claimed: false },
    { id: "demo-fish", name: "ยิงปลาเก็บแต้ม", description: "สะสมแต้มจากเกมยิงปลาแลกรางวัล",
      metricLabel: "แต้มยิงปลา", status: "active", ended: false,
      startAt: new Date().toISOString(), endAt: new Date(Date.now() + 3 * 864e5).toISOString(),
      myRank: 0, myScore: 0,
      leaderboard: [
        { rank: 1, name: "Bank", score: 52000 }, { rank: 2, name: "Mint", score: 41000 },
        { rank: 3, name: "Golf", score: 38500 }
      ], claimable: false, claimed: false }
  ];
  function render(list) {
    if (!list || !list.length) list = DEMO_TOURNAMENTS;
    var body = ui.head("ทัวร์นาเมนต์");
    body += list.map(tCard).join("");
    m.setBody(body);
    wire();
  }

  function wire() {
    m.panel.querySelectorAll("[data-claim]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-claim");
        var msg = m.panel.querySelector('[data-msg="' + id + '"]');
        btn.disabled = true; btn.style.opacity = "0.6"; btn.textContent = "กำลังรับ…";
        if (msg) msg.textContent = "";
        api.post("/member/tournaments/" + encodeURIComponent(id) + "/claim", {}).then(function () {
          ui.toast("รับรางวัลทัวร์นาเมนต์แล้ว");
          if (api.refreshWallet) api.refreshWallet();
          return reload();
        }).catch(function (err) {
          btn.disabled = false; btn.style.opacity = "1"; btn.textContent = "รับรางวัล";
          if (msg) msg.textContent = (err && err.message) || "รับรางวัลไม่สำเร็จ";
        });
      });
    });
  }

  function reload() {
    return api.get("/member/tournaments").then(render).catch(function (err) {
      m.setBody(ui.head("ทัวร์นาเมนต์") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("ทัวร์นาเมนต์") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    reload();
  }

  var feature = { open: open, reload: reload, title: "ทัวร์นาเมนต์", icon: "🥇", group: "ความสนุก", order: 60 };
  window.PG77_TOURNAMENT = feature;
  if (PG77.features) PG77.features.register("tournament", feature);
})();
