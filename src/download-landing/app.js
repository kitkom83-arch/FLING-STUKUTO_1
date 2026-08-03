// หน้าแลนดิ้งดาวน์โหลดแอป PG77 — โค้ดแยกไฟล์ (CSP ไม่อนุญาต inline script)
(function () {
  "use strict";

  // ลิงก์หน้านี้ (สำหรับส่งให้เพื่อน) = URL ปัจจุบัน
  var shareUrl = location.origin + location.pathname;
  var linkInput = document.getElementById("shareLink");
  if (linkInput) linkInput.value = shareUrl;

  // ดึงข้อมูลไฟล์ APK จริง (ขนาด/วันที่)
  fetch("/downloads/pg77-app/info")
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (j && j.success && j.data && j.data.available) {
        var d = j.data;
        if (d.sizeMB) {
          var dlSize = document.getElementById("dlSize");
          var sizeTxt = document.getElementById("sizeTxt");
          if (dlSize) dlSize.textContent = "(" + d.sizeMB + " MB)";
          if (sizeTxt) sizeTxt.textContent = "~" + d.sizeMB + " MB";
        }
        if (d.updatedAt) {
          try {
            var dt = new Date(d.updatedAt);
            var dateTxt = document.getElementById("dateTxt");
            if (dateTxt) {
              dateTxt.textContent = dt.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
            }
          } catch (e) { /* ignore */ }
        }
      }
    })
    .catch(function () { /* ignore */ });

  // คัดลอกลิงก์ (มี fallback สำหรับเบราว์เซอร์เก่า / ไม่ secure)
  function fallbackCopy(t) {
    try {
      var ta = document.createElement("textarea");
      ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.focus(); ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function copyToClipboard(t) {
    return new Promise(function (resolve) {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(t).then(function () { resolve(true); }).catch(function () { resolve(fallbackCopy(t)); });
      } else { resolve(fallbackCopy(t)); }
    });
  }

  var toast = document.getElementById("toast");
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(function () { toast.classList.remove("show"); }, 1800);
  }
  function doCopy() {
    copyToClipboard(shareUrl).then(function (ok) {
      showToast(ok ? "✅ คัดลอกลิงก์แล้ว ส่งให้เพื่อนได้เลย" : "❌ คัดลอกไม่สำเร็จ");
    });
  }

  var copyBtn = document.getElementById("copyBtn");
  var copyLink2 = document.getElementById("copyLink2");
  if (copyBtn) copyBtn.addEventListener("click", doCopy);
  if (copyLink2) copyLink2.addEventListener("click", doCopy);
})();
