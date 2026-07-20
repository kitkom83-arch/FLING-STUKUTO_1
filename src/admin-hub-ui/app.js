(() => {
  "use strict";
  const SITE_CODE = "PG77";
  const TOKEN_KEY = "pg77_admin_token";
  const $ = (id) => document.getElementById(id);
  let promotions = [];

  function token() { return sessionStorage.getItem(TOKEN_KEY) || ""; }
  function authHeaders(extra) {
    const h = { Accept: "application/json", "X-Site-Code": SITE_CODE };
    const t = token();
    if (t) h.Authorization = "Bearer " + t;
    return Object.assign(h, extra || {});
  }
  function showToast(msg, type) {
    const el = $("toast"); el.textContent = msg; el.className = "toast " + (type || "");
    el.hidden = false; clearTimeout(showToast._t); showToast._t = setTimeout(() => { el.hidden = true; }, 2600);
  }
  function escapeHtml(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function money(v) { return Number(v || 0).toLocaleString("th-TH"); }

  async function login() {
    const username = $("login-username").value.trim();
    const password = $("login-password").value;
    const errorEl = $("login-error"); errorEl.hidden = true;
    if (!username || !password) { errorEl.textContent = "กรอกชื่อผู้ใช้และรหัสผ่าน"; errorEl.hidden = false; return; }
    try {
      const res = await fetch("/admin/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json", "X-Site-Code": SITE_CODE },
        body: JSON.stringify({ username, password }),
      });
      const p = await res.json().catch(() => ({}));
      const t = p && p.data && p.data.token;
      if (!res.ok || !p.success || !t) throw new Error(p.message || "เข้าสู่ระบบไม่สำเร็จ");
      sessionStorage.setItem(TOKEN_KEY, t);
      enterPanel();
    } catch (err) { errorEl.textContent = err.message; errorEl.hidden = false; }
  }

  function enterPanel() {
    $("login-card").hidden = true;
    $("panel").hidden = false;
    $("admin-status").textContent = "เข้าสู่ระบบแล้ว";
    $("admin-status").className = "pill pill-ok";
    loadPromotions();
  }
  function logout() { sessionStorage.removeItem(TOKEN_KEY); location.reload(); }

  async function loadPromotions() {
    try {
      const res = await fetch("/admin/promotions", { headers: authHeaders() });
      if (res.status === 401) return logout();
      const p = await res.json().catch(() => ({}));
      if (!res.ok || !p.success) throw new Error(p.message);
      promotions = p.data || [];
      renderPromotions();
    } catch (err) { showToast(err.message || "โหลดโปรไม่สำเร็จ", "err"); }
  }

  function renderPromotions() {
    $("promo-empty").hidden = promotions.length > 0;
    $("promo-body").innerHTML = promotions.map((p) => {
      const bonus = p.bonusType === "percent" ? `${money(p.bonusValue)}%` : `฿${money(p.bonusValue)}`;
      const active = p.status === "active";
      return `<tr>
        <td class="promo-title">${escapeHtml(p.title)}</td>
        <td>${escapeHtml(p.type)}</td>
        <td>${bonus}</td>
        <td>${money(p.turnoverMultiplier)}x</td>
        <td><span class="status status-${active ? "active" : "inactive"}">${active ? "เปิด" : "ปิด"}</span></td>
        <td class="right"><div class="row-actions">
          <button class="act ${active ? "off" : "on"}" data-toggle="${p.id}" data-next="${active ? "inactive" : "active"}">${active ? "ปิด" : "เปิด"}</button>
        </div></td>
      </tr>`;
    }).join("");
    document.querySelectorAll("[data-toggle]").forEach((b) =>
      b.addEventListener("click", () => togglePromo(b.dataset.toggle, b.dataset.next)));
  }

  async function togglePromo(id, next) {
    try {
      const res = await fetch(`/admin/promotions/${id}/status`, {
        method: "PUT", headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ status: next, reason: "toggle via hub" }),
      });
      const p = await res.json().catch(() => ({}));
      if (!res.ok || !p.success) throw new Error(p.message || "อัปเดตไม่สำเร็จ");
      showToast(`โปรโมชั่น: ${next === "active" ? "เปิดแล้ว" : "ปิดแล้ว"}`, "ok");
      loadPromotions();
    } catch (err) { showToast(err.message, "err"); }
  }

  function openModal() { $("promo-modal").hidden = false; }
  function closeModal() { $("promo-modal").hidden = true; $("pm-error").hidden = true; }

  async function savePromo() {
    const body = {
      title: $("pm-title").value.trim(),
      type: "deposit",
      bonusType: $("pm-bonusType").value,
      bonusValue: Number($("pm-bonusValue").value || 0),
      minDeposit: Number($("pm-minDeposit").value || 0),
      turnoverMultiplier: Number($("pm-turnover").value || 0),
      maxWithdraw: Number($("pm-maxWithdraw").value || 0),
      status: "active",
    };
    const errEl = $("pm-error"); errEl.hidden = true;
    if (!body.title) { errEl.textContent = "กรอกชื่อโปรโมชั่น"; errEl.hidden = false; return; }
    try {
      const res = await fetch("/admin/promotions", {
        method: "POST", headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(body),
      });
      const p = await res.json().catch(() => ({}));
      if (!res.ok || !p.success) throw new Error(p.message || "บันทึกไม่สำเร็จ");
      showToast("สร้างโปรโมชั่นสำเร็จ", "ok");
      closeModal();
      loadPromotions();
    } catch (err) { errEl.textContent = err.message; errEl.hidden = false; }
  }

  $("login-btn").addEventListener("click", login);
  $("login-password").addEventListener("keydown", (e) => { if (e.key === "Enter") login(); });
  $("promo-new-btn").addEventListener("click", openModal);
  $("pm-cancel").addEventListener("click", closeModal);
  $("pm-save").addEventListener("click", savePromo);

  if (token()) enterPanel();
})();
