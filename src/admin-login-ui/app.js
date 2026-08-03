(() => {
  "use strict";
  const SITE_CODE = "PG77";
  const TOKEN_KEY = "pg77_admin_token";
  const $ = (id) => document.getElementById(id);

  // Where to go after a successful login. Accept a ?next= path (same-origin,
  // must start with "/") so other admin pages can bounce here and back.
  function redirectTarget() {
    const raw = new URLSearchParams(window.location.search).get("next");
    if (raw && /^\/(?!\/)/.test(raw)) return raw;
    return "/admin-hub";
  }

  // Durable across refresh/tab-close: keep the token in localStorage and mirror
  // it into sessionStorage so the rest of the admin (which reads sessionStorage)
  // keeps working without any change.
  function saveToken(t) {
    try { sessionStorage.setItem(TOKEN_KEY, t); } catch (e) {}
    try { localStorage.setItem(TOKEN_KEY, t); } catch (e) {}
  }
  function token() {
    var t = "";
    try { t = sessionStorage.getItem(TOKEN_KEY) || ""; } catch (e) {}
    if (!t) { try { t = localStorage.getItem(TOKEN_KEY) || ""; } catch (e) {} }
    return t;
  }

  // Already signed in this tab? Skip straight to the target.
  if (token()) { window.location.replace(redirectTarget()); return; }

  const form = $("login-form");
  const btn = $("login-btn");
  const btnLabel = btn.querySelector(".btn-label");
  const spinner = btn.querySelector(".spinner");
  const errorEl = $("login-error");

  function setLoading(on) {
    btn.disabled = on;
    spinner.hidden = !on;
    btnLabel.textContent = on ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ";
  }
  function showError(msg) { errorEl.textContent = msg; errorEl.hidden = false; }

  $("pw-toggle").addEventListener("click", () => {
    const input = $("login-password");
    input.type = input.type === "password" ? "text" : "password";
    input.focus();
  });

  async function login(event) {
    event.preventDefault();
    errorEl.hidden = true;
    const username = $("login-username").value.trim();
    const password = $("login-password").value;
    if (!username || !password) { showError("กรอกชื่อผู้ใช้และรหัสผ่าน"); return; }

    setLoading(true);
    try {
      const res = await fetch("/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Site-Code": SITE_CODE },
        body: JSON.stringify({ username, password }),
      });
      const payload = await res.json().catch(() => ({}));
      const t = payload && payload.data && payload.data.token;
      if (!res.ok || !payload.success || !t) {
        throw new Error(payload.message || "เข้าสู่ระบบไม่สำเร็จ");
      }
      saveToken(t);
      window.location.assign(redirectTarget());
    } catch (err) {
      showError(err.message || "เข้าสู่ระบบไม่สำเร็จ");
      setLoading(false);
    }
  }

  form.addEventListener("submit", login);
})();
