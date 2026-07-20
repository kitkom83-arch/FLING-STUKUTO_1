(() => {
  "use strict";

  const SITE_CODE = "PG77";
  const TOKEN_KEY = "pg77_admin_token";
  const $ = (id) => document.getElementById(id);

  let deposits = [];
  let withdrawals = [];
  let activeTab = "deposit";

  function token() { return sessionStorage.getItem(TOKEN_KEY) || ""; }
  function authHeaders(extra) {
    const h = { Accept: "application/json", "X-Site-Code": SITE_CODE };
    const t = token();
    if (t) h.Authorization = "Bearer " + t;
    return Object.assign(h, extra || {});
  }

  function showToast(message, type) {
    const el = $("toast");
    el.textContent = message;
    el.className = "toast " + (type || "");
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { el.hidden = true; }, 2600);
  }

  function money(value) {
    const n = Number(value || 0);
    return n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function timeText(value) {
    if (!value) return "-";
    const d = new Date(value);
    const p = (x) => String(x).padStart(2, "0");
    return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function escapeHtml(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // ---- Login ----
  async function login() {
    const username = $("login-username").value.trim();
    const password = $("login-password").value;
    const errorEl = $("login-error");
    errorEl.hidden = true;
    if (!username || !password) { errorEl.textContent = "กรอกชื่อผู้ใช้และรหัสผ่าน"; errorEl.hidden = false; return; }
    try {
      const res = await fetch("/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Site-Code": SITE_CODE },
        body: JSON.stringify({ username, password }),
      });
      const payload = await res.json().catch(() => ({}));
      const t = payload && payload.data && payload.data.token;
      if (!res.ok || !payload.success || !t) throw new Error(payload.message || "เข้าสู่ระบบไม่สำเร็จ");
      sessionStorage.setItem(TOKEN_KEY, t);
      enterPanel();
    } catch (err) {
      errorEl.textContent = err.message || "เข้าสู่ระบบไม่สำเร็จ";
      errorEl.hidden = false;
    }
  }

  function enterPanel() {
    $("login-card").hidden = true;
    $("panel").hidden = false;
    $("admin-status").textContent = "เข้าสู่ระบบแล้ว";
    $("admin-status").className = "pill pill-ok";
    loadAll();
  }

  function logout() { sessionStorage.removeItem(TOKEN_KEY); location.reload(); }

  // ---- Load ----
  async function loadAll() {
    await Promise.all([loadDeposits(), loadWithdrawals()]);
    renderSummary();
  }

  async function loadDeposits() {
    try {
      const res = await fetch("/admin/deposits", { headers: authHeaders() });
      if (res.status === 401) return logout();
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) throw new Error(payload.message);
      deposits = payload.data || [];
      renderDeposits();
    } catch (err) { showToast(err.message || "โหลดรายการฝากไม่สำเร็จ", "err"); }
  }

  async function loadWithdrawals() {
    try {
      const res = await fetch("/admin/withdrawals", { headers: authHeaders() });
      if (res.status === 401) return logout();
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) throw new Error(payload.message);
      withdrawals = payload.data || [];
      renderWithdrawals();
    } catch (err) { showToast(err.message || "โหลดรายการถอนไม่สำเร็จ", "err"); }
  }

  function renderSummary() {
    const pendDep = deposits.filter((d) => d.status === "pending").length;
    const pendWd = withdrawals.filter((w) => w.status === "pending").length;
    const approvedWd = withdrawals.filter((w) => w.status === "approved").length;
    const depTotal = deposits.filter((d) => d.status === "approved").reduce((s, d) => s + Number(d.amount || 0), 0);
    $("summary").innerHTML = [
      ["ฝากรออนุมัติ", pendDep, "status-pending"],
      ["ถอนรออนุมัติ", pendWd, "status-pending"],
      ["ถอนรอจ่าย", approvedWd, "status-approved"],
      ["ยอดฝากอนุมัติ ฿" + money(depTotal), "", ""],
    ].map(([label, value, cls]) =>
      `<div class="stat"><b class="${cls}">${value !== "" ? value : ""}</b><span>${label}</span></div>`
    ).join("");
    $("dep-count").textContent = pendDep;
    $("wd-count").textContent = pendWd;
  }

  function memberCell(user) {
    const name = (user && (user.username || user.phone)) || "-";
    const phone = (user && user.phone) || "";
    return `<div class="member-name">${escapeHtml(name)}</div><div class="member-phone">${escapeHtml(phone)}</div>`;
  }

  function statusBadge(status) {
    const label = { pending: "รออนุมัติ", approved: "อนุมัติ", rejected: "ปฏิเสธ", paid: "จ่ายแล้ว" }[status] || status;
    return `<span class="status status-${status}">${label}</span>`;
  }

  function renderDeposits() {
    const rows = deposits;
    $("deposit-empty").hidden = rows.length > 0;
    $("deposit-body").innerHTML = rows.map((d) => {
      const actions = d.status === "pending"
        ? `<div class="row-actions">
             <button class="act act-approve" data-approve-dep="${d.id}">อนุมัติ</button>
             <button class="act act-reject" data-reject-dep="${d.id}">ปฏิเสธ</button>
           </div>`
        : `<span class="done-label">—</span>`;
      return `<tr>
        <td>${memberCell(d.user)}</td>
        <td><span class="amount">฿${money(d.amount)}</span></td>
        <td>${escapeHtml(d.channel || "-")}</td>
        <td>${statusBadge(d.status)}</td>
        <td class="member-phone">${timeText(d.createdAt)}</td>
        <td class="right">${actions}</td>
      </tr>`;
    }).join("");
    wireDepositActions();
  }

  function renderWithdrawals() {
    const rows = withdrawals;
    $("withdraw-empty").hidden = rows.length > 0;
    $("withdraw-body").innerHTML = rows.map((w) => {
      let actions = `<span class="done-label">—</span>`;
      if (w.status === "pending") {
        actions = `<div class="row-actions">
             <button class="act act-approve" data-approve-wd="${w.id}">อนุมัติ</button>
             <button class="act act-reject" data-reject-wd="${w.id}">ปฏิเสธ</button>
           </div>`;
      } else if (w.status === "approved") {
        actions = `<div class="row-actions"><button class="act act-paid" data-paid-wd="${w.id}">ทำเครื่องหมายจ่ายแล้ว</button></div>`;
      }
      const bank = w.bankAccount ? `${w.bankAccount.bankName || ""} ${w.bankAccount.accountNumber || ""}` : "-";
      return `<tr>
        <td>${memberCell(w.user)}</td>
        <td><span class="amount wd">฿${money(w.amount)}</span></td>
        <td class="member-phone">${escapeHtml(bank)}</td>
        <td>${statusBadge(w.status)}</td>
        <td class="member-phone">${timeText(w.createdAt)}</td>
        <td class="right">${actions}</td>
      </tr>`;
    }).join("");
    wireWithdrawActions();
  }

  async function action(url, body, okMsg) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(body || {}),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) throw new Error(payload.message || "ทำรายการไม่สำเร็จ");
      showToast(okMsg, "ok");
      await loadAll();
    } catch (err) {
      showToast(err.message || "ทำรายการไม่สำเร็จ", "err");
    }
  }

  function wireDepositActions() {
    document.querySelectorAll("[data-approve-dep]").forEach((b) =>
      b.addEventListener("click", () => action(`/admin/deposits/${b.dataset.approveDep}/approve`, { note: "approved via money admin" }, "อนุมัติฝากสำเร็จ")));
    document.querySelectorAll("[data-reject-dep]").forEach((b) =>
      b.addEventListener("click", () => {
        const reason = prompt("เหตุผลการปฏิเสธ:", "ข้อมูลไม่ถูกต้อง");
        if (reason) action(`/admin/deposits/${b.dataset.rejectDep}/reject`, { reject_reason: reason }, "ปฏิเสธฝากแล้ว");
      }));
  }

  function wireWithdrawActions() {
    document.querySelectorAll("[data-approve-wd]").forEach((b) =>
      b.addEventListener("click", () => action(`/admin/withdrawals/${b.dataset.approveWd}/approve`, { note: "approved via money admin" }, "อนุมัติถอนสำเร็จ")));
    document.querySelectorAll("[data-reject-wd]").forEach((b) =>
      b.addEventListener("click", () => {
        const reason = prompt("เหตุผลการปฏิเสธ:", "ข้อมูลไม่ถูกต้อง");
        if (reason) action(`/admin/withdrawals/${b.dataset.rejectWd}/reject`, { reject_reason: reason }, "ปฏิเสธถอนแล้ว");
      }));
    document.querySelectorAll("[data-paid-wd]").forEach((b) =>
      b.addEventListener("click", () => action(`/admin/withdrawals/${b.dataset.paidWd}/mark-paid`, { note: "paid via money admin" }, "ทำเครื่องหมายจ่ายแล้ว")));
  }

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tab));
    $("tab-deposit").hidden = tab !== "deposit";
    $("tab-withdraw").hidden = tab !== "withdraw";
  }

  // ---- wire ----
  $("login-btn").addEventListener("click", login);
  $("login-password").addEventListener("keydown", (e) => { if (e.key === "Enter") login(); });
  $("reload-btn").addEventListener("click", loadAll);
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => switchTab(t.dataset.tab)));

  if (token()) enterPanel();
})();
