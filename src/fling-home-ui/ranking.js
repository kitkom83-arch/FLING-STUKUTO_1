/* =========================================================
   FLING77 Home Lobby — ranking.js  (แรงค์/VIP) — built on core
   ---------------------------------------------------------
   GET /member/ranking -> { mode, weights, tiers[{id,name,deposit,play,loss,power}],
                            totals{deposit,play,activity,loss},
                            power{current,target,percent},
                            currentTier{id,name}, nextTier{id,name,depositTarget,powerTarget},
                            progress{deposit{current,target,percent},play,activity} }
   expose window.PG77_RANKING.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_RANKING] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null;
  var lastData = null;      // เก็บข้อมูลล่าสุดไว้ re-render หลังแก้ไข
  var lastTiers = [];       // tiers ที่ merge override แล้ว (ใช้ตอนบันทึก)

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:14px 16px;margin-bottom:10px';
  var LABEL = 'color:#8b93a4;font-size:13px';

  function num(x) { var n = Number(x); return Number.isFinite(n) ? n : 0; }
  function fmt(n) { return num(n).toLocaleString("en-US"); }

  function homeCfg() { return window.PG77_HOME || null; }
  function isEditing() { var c = homeCfg(); return c ? c.isEditing() : false; }

  /* ข้อ 2: รวม override (ไอคอน/ชื่อ/power ที่แก้ไว้ใน localStorage) เข้ากับ tiers จาก API */
  function mergeTiers(apiTiers) {
    var cfg = homeCfg();
    var ov = cfg ? cfg.getRankingTiers() : null;
    var base = (apiTiers && apiTiers.length) ? apiTiers.slice() : (ov ? ov.slice() : []);
    if (ov && ov.length) {
      var byId = {}; ov.forEach(function (t) { byId[t.id] = t; });
      base = base.map(function (t) {
        var o = byId[t.id]; if (!o) return t;
        var mm = {}; for (var k in t) mm[k] = t[k];
        if (o.name != null) mm.name = o.name;
        if (o.power != null) mm.power = o.power;
        if (o.icon != null) mm.icon = o.icon;
        return mm;
      });
      ov.forEach(function (o) {
        if (!base.some(function (t) { return t.id === o.id; })) base.push(o);
      });
    }
    return base;
  }
  function tierIcon(t) { return (t && t.icon) || "🏅"; }

  function saveTierEdit(id, patch) {
    var next = lastTiers.map(function (t) {
      var mm = { id: t.id, name: t.name, power: num(t.power), icon: tierIcon(t) };
      if (t.id === id) { for (var k in patch) if (patch[k] != null) mm[k] = patch[k]; }
      return mm;
    });
    var cfg = homeCfg();
    if (cfg) cfg.setRankingTiers(next);
    if (lastData) render(lastData);
  }

  function bar(percent, g) {
    var p = Math.max(0, Math.min(100, num(percent)));
    return '<div style="height:10px;background:#0b0e15;border:1px solid #232a3a;border-radius:8px;overflow:hidden;margin:8px 0">' +
      '<div style="height:100%;width:' + p + '%;background:linear-gradient(90deg,' + g + ',' + g + 'aa)"></div></div>';
  }

  function row(label, value, color) {
    return '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0">' +
      '<span style="' + LABEL + '">' + ui.esc(label) + '</span>' +
      '<span style="color:' + (color || '#e7edf6') + ';font-weight:700;font-size:15px">' + ui.esc(value) + '</span></div>';
  }

  function render(d) {
    lastData = d;
    var g = ui.gold();
    var cur = d.currentTier || {};
    var next = d.nextTier || null;
    var pw = d.power || {};
    var totals = d.totals || {};
    var editing = isEditing();

    var tiers = mergeTiers(d.tiers).slice().sort(function (a, b) { return num(b.power) - num(a.power); });
    lastTiers = tiers;
    var curMerged = null;
    tiers.forEach(function (t) { if (cur && t.id === cur.id) curMerged = t; });
    var headIcon = tierIcon(curMerged || tiers[0] || {});

    var tierLadder = tiers
      .map(function (t) {
        var isCur = cur && t.id === cur.id;
        var editBtn = editing
          ? '<button type="button" data-tier-edit="' + ui.esc(t.id) + '" style="background:rgba(11,14,21,.9);' +
            'border:1px solid ' + g + '88;color:' + g + ';font-size:12px;padding:3px 9px;border-radius:999px;' +
            'cursor:pointer;font-family:inherit;margin-left:8px">✏️ แก้</button>'
          : "";
        return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;' +
          'padding:9px 12px;border-radius:10px;margin-bottom:6px;' +
          (isCur ? 'background:' + g + '22;border:1px solid ' + g : 'background:#0f131c;border:1px solid #232a3a') + '">' +
          '<span style="display:flex;align-items:center;gap:8px;color:' + (isCur ? g : '#e7edf6') + ';font-weight:700;font-size:14px">' +
            '<span style="font-size:18px">' + ui.esc(tierIcon(t)) + '</span>' +
            ui.esc(t.name) + (isCur ? ' • ปัจจุบัน' : '') + '</span>' +
          '<span style="display:flex;align-items:center;' + LABEL + '">Power ' + fmt(t.power) + editBtn + '</span></div>';
      }).join("");

    var body = ui.head("แรงค์ / VIP") +
      (editing ? '<div style="' + LABEL + ';text-align:center;margin-bottom:8px;color:' + g + '">โหมดแก้ไข: กด ✏️ เพื่อแก้ไอคอน/ชื่อ/ค่าพลัง</div>' : '') +
      '<div style="text-align:center;margin-bottom:14px">' +
        '<div style="font-size:40px">' + ui.esc(headIcon) + '</div>' +
        '<div style="' + LABEL + ';margin-top:4px">ระดับปัจจุบัน</div>' +
        '<div style="color:' + g + ';font-weight:800;font-size:30px;margin-top:2px">' + ui.esc(cur.name || "-") + '</div>' +
      '</div>' +
      '<div style="' + CARD + '">' +
        '<div style="display:flex;justify-content:space-between;align-items:center">' +
          '<span style="' + LABEL + '">พลัง (Power)</span>' +
          '<span style="color:' + g + ';font-weight:700">' + fmt(pw.current) +
          (next ? ' / ' + fmt(pw.target) : '') + '</span></div>' +
        bar(pw.percent, g) +
        (next
          ? '<div style="' + LABEL + ';text-align:center">อีก ' + fmt(num(pw.target) - num(pw.current)) +
            ' Power เลื่อนเป็น <b style="color:' + g + '">' + ui.esc(next.name) + '</b></div>'
          : '<div style="' + LABEL + ';text-align:center;color:#2fb56b">คุณอยู่ระดับสูงสุดแล้ว 🎉</div>') +
      '</div>' +
      '<div style="' + CARD + '">' +
        row("ยอดฝากสะสม", ui.baht(totals.deposit)) +
        row("ยอดเล่นสะสม", ui.baht(totals.play)) +
        row("แต้มกิจกรรม", fmt(totals.activity), g) +
      '</div>' +
      '<div style="color:#e7edf6;font-weight:600;font-size:14px;margin:14px 0 8px">ระดับทั้งหมด</div>' +
      tierLadder;

    m.setBody(body);
  }

  function reload() {
    return api.get("/member/ranking").then(render).catch(function (err) {
      m.setBody(ui.head("แรงค์ / VIP") +
        '<div style="text-align:center;color:#ff8080;padding:18px 0;font-size:14px">' +
        ui.esc((err && err.message) || "โหลดข้อมูลไม่สำเร็จ") + '</div>');
    });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("แรงค์ / VIP") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลดข้อมูล…</div>');
    // ข้อ 2: แก้ไอคอน/ชื่อ/ค่าพลัง ต่อ tier (โหมดแก้ไข ?edit=1)
    if (m.panel) {
      m.panel.addEventListener("click", function (e) {
        var b = e.target.closest("[data-tier-edit]");
        if (!b) return;
        e.preventDefault();
        var id = b.getAttribute("data-tier-edit");
        var t = null;
        lastTiers.forEach(function (x) { if (x.id === id) t = x; });
        if (!t) return;
        var name = window.prompt("ชื่อแรงค์:", t.name || "");
        if (name === null) return;
        var icon = window.prompt("ไอคอน (อีโมจิ/ตัวอักษร):", tierIcon(t));
        if (icon === null) return;
        var powerStr = window.prompt("ค่าพลัง (Power) ตัวเลข:", String(num(t.power)));
        if (powerStr === null) return;
        var power = Number(powerStr);
        saveTierEdit(id, {
          name: String(name).trim() || t.name,
          icon: String(icon).trim() || tierIcon(t),
          power: Number.isFinite(power) ? power : num(t.power)
        });
        ui.toast("บันทึกแรงค์แล้ว");
      });
    }
    reload();
  }

  var feature = { open: open, reload: reload, title: "แรงค์ / VIP", icon: "🏆", group: "ความสนุก", order: 10 };
  window.PG77_RANKING = feature;
  if (PG77.features) PG77.features.register("ranking", feature);
})();
