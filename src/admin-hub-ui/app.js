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

  const TYPE_LABELS = { deposit: "ฝากรับโบนัส", cashback: "คืนยอดเสีย", bonus: "โบนัสพิเศษ", freebie: "รับฟรี" };
  function fmtDate(v) {
    if (!v) return "";
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("th-TH", { day: "2-digit", month: "short", year: "2-digit" });
  }
  function periodText(p) {
    const s = fmtDate(p.startAt), e = fmtDate(p.endAt);
    if (!s && !e) return "ไม่จำกัด";
    return `${s || "—"} → ${e || "—"}`;
  }

  function renderPromotions() {
    $("promo-empty").hidden = promotions.length > 0;
    $("promo-body").innerHTML = promotions.map((p) => {
      const bonus = p.bonusType === "percent" ? `${money(p.bonusValue)}%` : `฿${money(p.bonusValue)}`;
      const active = p.status === "active";
      const minDep = Number(p.minDeposit || 0) > 0 ? `฿${money(p.minDeposit)}` : "—";
      return `<tr>
        <td class="promo-title">${escapeHtml(p.title)}</td>
        <td>${escapeHtml(TYPE_LABELS[p.type] || p.type)}</td>
        <td>${bonus}</td>
        <td>${money(p.turnoverMultiplier)}x</td>
        <td>${minDep}</td>
        <td class="cell-muted">${escapeHtml(periodText(p))}</td>
        <td><span class="status status-${active ? "active" : "inactive"}">${active ? "เปิด" : "ปิด"}</span></td>
        <td class="right"><div class="row-actions">
          <button class="act edit" data-edit="${p.id}">แก้ไข</button>
          <button class="act ${active ? "off" : "on"}" data-toggle="${p.id}" data-next="${active ? "inactive" : "active"}">${active ? "ปิด" : "เปิด"}</button>
          <button class="act del" data-del="${p.id}">ลบ</button>
        </div></td>
      </tr>`;
    }).join("");
    document.querySelectorAll("[data-toggle]").forEach((b) =>
      b.addEventListener("click", () => togglePromo(b.dataset.toggle, b.dataset.next)));
    document.querySelectorAll("[data-edit]").forEach((b) =>
      b.addEventListener("click", () => openModal(b.dataset.edit)));
    document.querySelectorAll("[data-del]").forEach((b) =>
      b.addEventListener("click", () => deletePromo(b.dataset.del)));
  }

  async function deletePromo(id) {
    const promo = promotions.find((p) => p.id === id);
    if (!confirm(`ยืนยันลบโปรโมชั่น "${promo ? promo.title : id}"?\n(ถ้ามีลูกค้ารับโปรแล้ว ระบบจะเก็บเป็นประวัติแทนการลบ)`)) return;
    try {
      const res = await fetch(`/admin/promotions/${id}`, { method: "DELETE", headers: authHeaders() });
      const p = await res.json().catch(() => ({}));
      if (!res.ok || !p.success) throw new Error(p.message || "ลบไม่สำเร็จ");
      const archived = p.data && p.data.archived;
      showToast(archived ? "เก็บเป็นประวัติแล้ว (มีผู้รับโปร)" : "ลบโปรโมชั่นแล้ว", "ok");
      loadPromotions();
    } catch (err) { showToast(err.message, "err"); }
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

  let editingId = null;

  // Convert an ISO/date value into a value the datetime-local input accepts.
  function toLocalInput(v) {
    if (!v) return "";
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function setVal(id, v) { $(id).value = v == null ? "" : v; }

  function openModal(id) {
    editingId = id || null;
    $("pm-error").hidden = true;
    const promo = editingId ? promotions.find((p) => p.id === editingId) : null;
    $("pm-heading").textContent = promo ? "แก้ไขโปรโมชั่น" : "สร้างโปรโมชั่นใหม่";
    const md = (promo && promo.metadata) || {};
    setVal("pm-title", promo ? promo.title : "");
    setVal("pm-type", promo ? promo.type : "deposit");
    setVal("pm-status", promo ? promo.status : "active");
    setVal("pm-bonusType", promo ? promo.bonusType : "percent");
    setVal("pm-bonusValue", promo ? Number(promo.bonusValue || 0) : 100);
    setVal("pm-minDeposit", promo ? Number(promo.minDeposit || 0) : 100);
    setVal("pm-maxDeposit", promo ? Number(promo.maxDeposit || 0) : 0);
    setVal("pm-turnover", promo ? Number(promo.turnoverMultiplier || 0) : 3);
    setVal("pm-turnoverMethod", promo ? (promo.turnoverMethod || "") : "");
    setVal("pm-maxWithdraw", promo ? Number(promo.maxWithdraw || 0) : 0);
    setVal("pm-maxWithdrawMultiplier", promo ? Number(promo.maxWithdrawMultiplier || 0) : 0);
    setVal("pm-startAt", toLocalInput(promo && promo.startAt));
    setVal("pm-endAt", toLocalInput(promo && promo.endAt));
    setVal("pm-description", md.description || "");
    setVal("pm-image", md.image || "");
    setVal("pm-maxBonus", Number(md.maxBonus || 0));
    $("promo-modal").hidden = false;
  }
  function closeModal() { $("promo-modal").hidden = true; $("pm-error").hidden = true; editingId = null; }

  function collectPromoBody() {
    const startAt = $("pm-startAt").value;
    const endAt = $("pm-endAt").value;
    // Preserve metadata fields this simple form doesn't edit (tags/games/brands/
    // conditions set elsewhere) by starting from the existing promo's metadata.
    const existing = editingId ? promotions.find((p) => p.id === editingId) : null;
    const baseMeta = (existing && existing.metadata && typeof existing.metadata === "object") ? existing.metadata : {};
    return {
      title: $("pm-title").value.trim(),
      type: $("pm-type").value || "deposit",
      status: $("pm-status").value,
      bonusType: $("pm-bonusType").value,
      bonusValue: Number($("pm-bonusValue").value || 0),
      minDeposit: Number($("pm-minDeposit").value || 0),
      maxDeposit: Number($("pm-maxDeposit").value || 0),
      turnoverMultiplier: Number($("pm-turnover").value || 0),
      turnoverMethod: $("pm-turnoverMethod").value || null,
      maxWithdraw: Number($("pm-maxWithdraw").value || 0),
      maxWithdrawMultiplier: Number($("pm-maxWithdrawMultiplier").value || 0),
      startAt: startAt ? new Date(startAt).toISOString() : null,
      endAt: endAt ? new Date(endAt).toISOString() : null,
      metadata: Object.assign({}, baseMeta, {
        description: $("pm-description").value.trim(),
        image: $("pm-image").value.trim(),
        maxBonus: Number($("pm-maxBonus").value || 0),
      }),
    };
  }

  async function savePromo() {
    const body = collectPromoBody();
    const errEl = $("pm-error"); errEl.hidden = true;
    if (!body.title) { errEl.textContent = "กรอกชื่อโปรโมชั่น"; errEl.hidden = false; return; }
    // Mirror the backend rule: turnover x must be > 1, or 0 (= no turnover).
    if (body.turnoverMultiplier > 0 && body.turnoverMultiplier <= 1) {
      errEl.textContent = "ตัวคูณเทิร์นต้องมากกว่า 1 เท่า (ใส่ 0 ถ้าไม่ต้องทำเทิร์น)";
      errEl.hidden = false; return;
    }
    const url = editingId ? `/admin/promotions/${editingId}` : "/admin/promotions";
    const method = editingId ? "PUT" : "POST";
    try {
      const res = await fetch(url, {
        method, headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(body),
      });
      const p = await res.json().catch(() => ({}));
      if (!res.ok || !p.success) throw new Error(p.message || "บันทึกไม่สำเร็จ");
      showToast(editingId ? "แก้ไขโปรโมชั่นสำเร็จ" : "สร้างโปรโมชั่นสำเร็จ", "ok");
      closeModal();
      loadPromotions();
    } catch (err) { errEl.textContent = err.message; errEl.hidden = false; }
  }

  $("login-btn").addEventListener("click", login);
  $("login-password").addEventListener("keydown", (e) => { if (e.key === "Enter") login(); });
  $("promo-new-btn").addEventListener("click", () => openModal());
  $("pm-cancel").addEventListener("click", closeModal);
  $("pm-save").addEventListener("click", savePromo);

  if (token()) enterPanel();
})();
