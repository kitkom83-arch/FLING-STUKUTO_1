/* =========================================================
   FLING77 Home Lobby — push.js  (ติดตั้งแอป / แจ้งเตือน) — built on core
   ---------------------------------------------------------
   GET  /push/public-key     -> { publicKey }   (VAPID)
   POST /push/subscribe      { subscription }
   POST /push/unsubscribe    { endpoint }
   Registers /fling-home/sw.js and manages the Web Push subscription.
   expose window.PG77_PUSH.open()
   ========================================================= */
(function () {
  "use strict";
  if (!window.PG77 || !window.PG77.__core) { console.warn("[PG77_PUSH] core.js ยังไม่โหลด"); return; }
  var api = PG77.api, ui = PG77.ui;
  var m = null;

  var CARD = 'background:#0f131c;border:1px solid #232a3a;border-radius:12px;padding:16px;margin-bottom:12px';
  var LABEL = 'color:#8b93a4;font-size:13px';

  var supported = ("serviceWorker" in navigator) && ("PushManager" in window) && ("Notification" in window);

  function b64ToUint8(base64) {
    var padding = "=".repeat((4 - (base64.length % 4)) % 4);
    var b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
    var raw = atob(b64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function getReg() {
    return navigator.serviceWorker.getRegistration("/fling-home/").then(function (reg) {
      return reg || navigator.serviceWorker.register("/fling-home/sw.js", { scope: "/fling-home/" });
    });
  }

  function currentSub() {
    if (!supported) return Promise.resolve(null);
    return getReg().then(function (reg) { return reg.pushManager.getSubscription(); });
  }

  function subscribe() {
    return Notification.requestPermission().then(function (perm) {
      if (perm !== "granted") throw new Error("ไม่ได้อนุญาตการแจ้งเตือน");
      return api.get("/push/public-key");
    }).then(function (r) {
      var key = r && r.publicKey;
      if (!key) throw new Error("เซิร์ฟเวอร์ยังไม่ได้เปิดระบบแจ้งเตือน");
      return getReg().then(function (reg) {
        return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(key) });
      });
    }).then(function (sub) {
      return api.post("/push/subscribe", { subscription: sub.toJSON ? sub.toJSON() : sub });
    });
  }

  function unsubscribe() {
    return currentSub().then(function (sub) {
      if (!sub) return null;
      var endpoint = sub.endpoint;
      return sub.unsubscribe().then(function () {
        return api.post("/push/unsubscribe", { endpoint: endpoint });
      });
    });
  }

  function render(isOn) {
    var g = ui.gold();
    var body = ui.head("ติดตั้งแอป / แจ้งเตือน");

    if (!supported) {
      body += '<div style="' + CARD + '"><div style="' + LABEL + ';text-align:center;line-height:1.7">' +
        'อุปกรณ์/เบราว์เซอร์นี้ยังไม่รองรับการแจ้งเตือนแบบ Push<br>' +
        'ลองเปิดผ่าน Chrome หรือเพิ่มเว็บลงหน้าจอหลักก่อน</div></div>';
      m.setBody(body);
      return;
    }

    body += '<div style="' + CARD + '">' +
      '<div style="color:#e7edf6;font-weight:700;font-size:15px;margin-bottom:6px">🔔 แจ้งเตือนโปรโมชั่น</div>' +
      '<div style="' + LABEL + ';line-height:1.7;margin-bottom:12px">' +
        'เปิดรับการแจ้งเตือนโปรใหม่ / เครดิตฟรี ทะลุถึงมือถือ แม้ปิดหน้าเว็บ</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between">' +
        '<span style="color:' + (isOn ? '#2fb56b' : '#8b93a4') + ';font-size:14px;font-weight:600">' +
          (isOn ? '● เปิดใช้งานอยู่' : '○ ปิดอยู่') + '</span>' +
        '<button data-toggle style="border:0;border-radius:10px;padding:11px 22px;cursor:pointer;font-weight:700;' +
          'font-family:inherit;font-size:14px;' +
          (isOn ? 'background:#2a3240;color:#e7edf6' : 'background:linear-gradient(180deg,' + g + ',' + g + 'cc);color:#1a1300') + '">' +
          (isOn ? 'ปิดแจ้งเตือน' : 'เปิดแจ้งเตือน') + '</button>' +
      '</div>' +
      '<div data-msg style="min-height:16px;font-size:13px;text-align:center;margin-top:10px"></div>' +
      '</div>';

    m.setBody(body);
    var btn = m.panel.querySelector("[data-toggle]");
    var msg = m.panel.querySelector("[data-msg]");
    if (btn) btn.addEventListener("click", function () {
      btn.disabled = true; btn.style.opacity = "0.6"; btn.textContent = "กำลังทำงาน…";
      if (msg) { msg.style.color = "#8b93a4"; msg.textContent = ""; }
      var action = isOn ? unsubscribe() : subscribe();
      action.then(function () {
        ui.toast(isOn ? "ปิดแจ้งเตือนแล้ว" : "เปิดแจ้งเตือนแล้ว");
        return reload();
      }).catch(function (err) {
        btn.disabled = false; btn.style.opacity = "1"; btn.textContent = isOn ? "ปิดแจ้งเตือน" : "เปิดแจ้งเตือน";
        if (msg) { msg.style.color = "#ff8080"; msg.textContent = (err && err.message) || "ทำรายการไม่สำเร็จ"; }
      });
    });
  }

  function reload() {
    return currentSub().then(function (sub) { render(!!sub); });
  }

  function open() {
    if (!api.isMember()) {
      if (window.PG77_LOGIN && window.PG77_LOGIN.open) window.PG77_LOGIN.open();
      return;
    }
    m = ui.modal(ui.head("ติดตั้งแอป / แจ้งเตือน") +
      '<div style="text-align:center;color:#8b93a4;padding:22px 0">กำลังโหลด…</div>');
    reload().catch(function () { render(false); });
  }

  var feature = { open: open, reload: reload, title: "แจ้งเตือน / ติดตั้งแอป", icon: "🔔", group: "อื่นๆ", order: 30 };
  window.PG77_PUSH = feature;
  if (PG77.features) PG77.features.register("push", feature);
})();
