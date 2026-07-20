(() => {
  "use strict";

  const SITE_CODE = "PG77";
  const TOKEN_KEY = "pg77_admin_token";

  const $ = (id) => document.getElementById(id);
  const loginCard = $("login-card");
  const panel = $("panel");
  const adminStatus = $("admin-status");

  const CATEGORY_LABEL = {
    slot: "สล็อต",
    live: "คาสิโนสด",
    fishing: "ยิงปลา",
    card: "เกมไพ่",
    lotto: "หวย",
    other: "อื่นๆ",
  };

  let allGames = [];

  function token() {
    return sessionStorage.getItem(TOKEN_KEY) || "";
  }

  function authHeaders(extra) {
    const headers = { Accept: "application/json", "X-Site-Code": SITE_CODE };
    const t = token();
    if (t) headers.Authorization = "Bearer " + t;
    return Object.assign(headers, extra || {});
  }

  function showToast(message, type) {
    const el = $("toast");
    el.textContent = message;
    el.className = "toast " + (type || "");
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { el.hidden = true; }, 2600);
  }

  // ---- Login ----
  async function login() {
    const username = $("login-username").value.trim();
    const password = $("login-password").value;
    const errorEl = $("login-error");
    errorEl.hidden = true;

    if (!username || !password) {
      errorEl.textContent = "กรอกชื่อผู้ใช้และรหัสผ่าน";
      errorEl.hidden = false;
      return;
    }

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
      sessionStorage.setItem(TOKEN_KEY, t);
      enterPanel();
    } catch (err) {
      errorEl.textContent = err.message || "เข้าสู่ระบบไม่สำเร็จ";
      errorEl.hidden = false;
    }
  }

  function enterPanel() {
    loginCard.hidden = true;
    panel.hidden = false;
    adminStatus.textContent = "เข้าสู่ระบบแล้ว";
    adminStatus.className = "pill pill-ok";
    loadGames();
    loadSyncStatus();
  }

  async function loadSyncStatus() {
    try {
      const res = await fetch("/admin/games/sync/status", { headers: authHeaders() });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) return;
      const note = $("sync-note");
      const syncBtn = $("sync-btn");
      if (payload.data.enabled) {
        note.textContent = "OroPlay live sync พร้อมใช้งานบน runtime นี้";
        note.hidden = false;
        syncBtn.classList.add("btn-sync-ready");
      } else {
        note.textContent = "โหมด Local: ปุ่ม Sync จะทำงานเมื่อรันบน VPS (IP whitelist) พร้อม client secret";
        note.hidden = false;
      }
    } catch (_e) { /* ignore */ }
  }

  async function runSync() {
    const btn = $("sync-btn");
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = "กำลัง Sync...";
    try {
      const res = await fetch("/admin/games/sync", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
      });
      const payload = await res.json().catch(() => ({}));
      if (res.status === 409 && payload && payload.errors && payload.errors.enabled === false) {
        showToast("Sync ปิดอยู่ในโหมด Local — ใช้งานได้บน VPS เท่านั้น", "err");
        return;
      }
      if (!res.ok || !payload.success) throw new Error(payload.message || "Sync ไม่สำเร็จ");
      showToast(`Sync สำเร็จ: เพิ่ม ${payload.data.created} · อัปเดต ${payload.data.updated} เกม`, "ok");
      loadGames();
    } catch (err) {
      showToast(err.message || "Sync ไม่สำเร็จ", "err");
    } finally {
      btn.disabled = false;
      btn.textContent = original;
    }
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY);
    location.reload();
  }

  // ---- Load games ----
  async function loadGames() {
    try {
      const res = await fetch("/admin/games", { headers: authHeaders() });
      if (res.status === 401) return logout();
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) throw new Error(payload.message || "โหลดข้อมูลไม่สำเร็จ");

      allGames = payload.data.games || [];
      renderSummary(payload.data.summary || {});
      renderProviders(payload.data.providers || []);
      renderGames();
    } catch (err) {
      showToast(err.message || "โหลดข้อมูลไม่สำเร็จ", "err");
    }
  }

  function renderSummary(s) {
    $("summary").innerHTML = [
      ["ทั้งหมด", s.total || 0, ""],
      ["เปิดใช้งาน", s.active || 0, "status-active"],
      ["ปิดอยู่", s.disabled || 0, "status-disabled"],
      ["ปิดปรับปรุง", s.maintenance || 0, "status-maintenance"],
    ].map(([label, value, cls]) =>
      `<div class="stat"><b class="${cls}">${value}</b><span>${label}</span></div>`
    ).join("");
  }

  function renderProviders(providers) {
    const sel = $("filter-provider");
    const current = sel.value;
    sel.innerHTML = '<option value="">ทุกค่าย</option>' +
      providers.map((p) => `<option value="${p.code}">${escapeHtml(p.name)} (${p.code})</option>`).join("");
    sel.value = current;
  }

  function renderGames() {
    const provider = $("filter-provider").value;
    const category = $("filter-category").value;
    const search = $("filter-search").value.trim().toLowerCase();

    const rows = allGames.filter((g) => {
      if (provider && g.providerCode !== provider) return false;
      if (category && g.category !== category) return false;
      if (search && !g.name.toLowerCase().includes(search) && !g.code.toLowerCase().includes(search)) return false;
      return true;
    });

    const body = $("games-body");
    $("empty").hidden = rows.length > 0;
    body.innerHTML = rows.map((g) => {
      const cat = CATEGORY_LABEL[g.category] || g.category;
      const badgeClass = "badge-" + (CATEGORY_LABEL[g.category] ? g.category : "other");
      const isActive = g.status === "active";
      const statusText = g.status === "active" ? "เปิด" : g.status === "maintenance" ? "ปรับปรุง" : "ปิด";
      return `
        <tr>
          <td>
            <div class="game-name">${escapeHtml(g.name)}</div>
            <div class="game-code">${escapeHtml(g.code)}</div>
          </td>
          <td>${escapeHtml(g.providerName)}</td>
          <td><span class="badge ${badgeClass}">${escapeHtml(cat)}</span></td>
          <td><span class="status status-${g.status}">${statusText}</span></td>
          <td class="right">
            <label class="switch">
              <input type="checkbox" data-id="${g.id}" ${isActive ? "checked" : ""} />
              <span class="slider"></span>
            </label>
          </td>
        </tr>`;
    }).join("");

    body.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.addEventListener("change", onToggle);
    });
  }

  async function onToggle(e) {
    const cb = e.target;
    const id = cb.dataset.id;
    const nextStatus = cb.checked ? "active" : "disabled";
    cb.disabled = true;
    try {
      const res = await fetch(`/admin/games/${id}/status`, {
        method: "PUT",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ status: nextStatus, reason: "admin toggle from game catalog UI" }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) throw new Error(payload.message || "อัปเดตไม่สำเร็จ");

      const game = allGames.find((g) => g.id === id);
      if (game) game.status = payload.data.status;
      recomputeSummary();
      const g = payload.data;
      showToast(`${g.name}: ${nextStatus === "active" ? "เปิดแล้ว" : "ปิดแล้ว"}`, "ok");
      // update status label in row
      const row = cb.closest("tr");
      const label = row.querySelector(".status");
      label.className = "status status-" + payload.data.status;
      label.textContent = payload.data.status === "active" ? "เปิด" : "ปิด";
    } catch (err) {
      cb.checked = !cb.checked;
      showToast(err.message || "อัปเดตไม่สำเร็จ", "err");
    } finally {
      cb.disabled = false;
    }
  }

  function recomputeSummary() {
    renderSummary({
      total: allGames.length,
      active: allGames.filter((g) => g.status === "active").length,
      disabled: allGames.filter((g) => g.status === "disabled").length,
      maintenance: allGames.filter((g) => g.status === "maintenance").length,
    });
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // ---- wire up ----
  $("login-btn").addEventListener("click", login);
  $("login-password").addEventListener("keydown", (e) => { if (e.key === "Enter") login(); });
  $("reload-btn").addEventListener("click", loadGames);
  $("sync-btn").addEventListener("click", runSync);
  $("filter-provider").addEventListener("change", renderGames);
  $("filter-category").addEventListener("change", renderGames);
  $("filter-search").addEventListener("input", renderGames);

  if (token()) enterPanel();
})();
