(() => {
  "use strict";
  const SITE_CODE = "PG77";
  const TOKEN_KEY = "pg77_admin_token";
  const KEY = "home_config";
  const MAX_SLIDES = 4;
  const $ = (id) => document.getElementById(id);

  // In-memory working copy of the config value being edited.
  let state = {
    name: "",
    featuredProvider: "",
    slides: [],
    socialLinks: {},
    providerLogos: {},
    pillIcons: {},
    promoImages: {},
  };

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
  function escapeHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function asObject(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }

  // ---- auth ----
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
    loadConfig();
  }
  function logout() { sessionStorage.removeItem(TOKEN_KEY); location.reload(); }

  // ---- load / save ----
  async function loadConfig() {
    try {
      const res = await fetch(`/admin/activity-configs/${KEY}`, { headers: authHeaders() });
      if (res.status === 401) return logout();
      const p = await res.json().catch(() => ({}));
      if (!res.ok || !p.success) throw new Error(p.message || "โหลด config ไม่สำเร็จ");
      const d = p.data || {};
      const v = asObject(d.value);
      state = {
        name: String(v.name || ""),
        featuredProvider: String(v.featuredProvider || ""),
        slides: (Array.isArray(v.slides) ? v.slides : []).slice(0, MAX_SLIDES).map((s) => ({
          img: String(asObject(s).img || ""),
          tag1: String(asObject(s).tag1 || ""),
          tag2: String(asObject(s).tag2 || ""),
          title: String(asObject(s).title || ""),
          sub: String(asObject(s).sub || ""),
          btn: String(asObject(s).btn || ""),
          link: String(asObject(s).link || ""),
        })),
        socialLinks: asObject(v.socialLinks),
        providerLogos: asObject(v.providerLogos),
        pillIcons: asObject(v.pillIcons),
        promoImages: asObject(v.promoImages),
      };
      $("cfg-enabled").checked = d.configuredEnabled !== false && d.enabled !== false;
      $("cfg-name").value = state.name;
      $("cfg-featured").value = state.featuredProvider;
      $("cfg-updated").textContent = d.updatedAt ? "อัปเดตล่าสุด: " + new Date(d.updatedAt).toLocaleString("th-TH") : "";
      renderAll();
    } catch (err) { showToast(err.message || "โหลดไม่สำเร็จ", "err"); }
  }

  async function save() {
    // Pull scalar fields straight from inputs (renderers keep state in sync).
    state.name = $("cfg-name").value.trim();
    state.featuredProvider = $("cfg-featured").value.trim();
    const value = {
      name: state.name,
      featuredProvider: state.featuredProvider,
      slides: state.slides.slice(0, MAX_SLIDES),
      socialLinks: state.socialLinks,
      providerLogos: state.providerLogos,
      pillIcons: state.pillIcons,
      promoImages: state.promoImages,
    };
    try {
      const res = await fetch(`/admin/activity-configs/${KEY}`, {
        method: "PUT", headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ enabled: $("cfg-enabled").checked, value, reason: "edit via home-config UI" }),
      });
      if (res.status === 401) return logout();
      const p = await res.json().catch(() => ({}));
      if (!res.ok || !p.success) throw new Error(p.message || "บันทึกไม่สำเร็จ");
      showToast("บันทึกสำเร็จ", "ok");
      loadConfig();
    } catch (err) { showToast(err.message, "err"); }
  }

  // ---- image helper ----
  function readImageAsDataURL(file, cb) {
    if (!file) return;
    if (file.size > 400 * 1024) { showToast("ไฟล์ใหญ่เกิน 400KB — เลือกไฟล์เล็กลง", "err"); return; }
    const reader = new FileReader();
    reader.onload = () => cb(String(reader.result || ""));
    reader.onerror = () => showToast("อ่านไฟล์รูปไม่สำเร็จ", "err");
    reader.readAsDataURL(file);
  }

  // ---- renderers ----
  function renderAll() {
    renderSlides();
    renderSocials();
    renderImgMap("providerLogos");
    renderImgMap("pillIcons");
    renderImgMap("promoImages");
  }

  function renderSlides() {
    const wrap = $("slides");
    $("slides-empty").hidden = state.slides.length > 0;
    $("slide-add").disabled = state.slides.length >= MAX_SLIDES;
    wrap.innerHTML = state.slides.map((s, i) => `
      <div class="slide-card" data-idx="${i}">
        <div class="slide-head">
          <strong>สไลด์ ${i + 1}</strong>
          <button class="btn btn-danger row-del" data-slide-del="${i}">ลบ</button>
        </div>
        <div class="slide-grid">
          <label>Tag บน <input type="text" data-slide="tag1" value="${escapeHtml(s.tag1)}" /></label>
          <label>Tag ล่าง <input type="text" data-slide="tag2" value="${escapeHtml(s.tag2)}" /></label>
        </div>
        <label>หัวข้อ <input type="text" data-slide="title" value="${escapeHtml(s.title)}" /></label>
        <label>คำอธิบาย <input type="text" data-slide="sub" value="${escapeHtml(s.sub)}" /></label>
        <div class="slide-grid">
          <label>ข้อความปุ่ม <input type="text" data-slide="btn" value="${escapeHtml(s.btn)}" /></label>
          <label>ลิงก์ปุ่ม <input type="url" data-slide="link" value="${escapeHtml(s.link)}" placeholder="https://" /></label>
        </div>
        <label>รูปแบนเนอร์
          <input type="file" accept="image/*" data-slide-img="${i}" />
        </label>
        ${s.img ? `<img class="slide-thumb" src="${escapeHtml(s.img)}" alt="preview" />` : ""}
      </div>`).join("");

    wrap.querySelectorAll(".slide-card").forEach((card) => {
      const idx = Number(card.dataset.idx);
      card.querySelectorAll("[data-slide]").forEach((inp) => {
        inp.addEventListener("input", () => { state.slides[idx][inp.dataset.slide] = inp.value; });
      });
    });
    wrap.querySelectorAll("[data-slide-del]").forEach((b) =>
      b.addEventListener("click", () => { state.slides.splice(Number(b.dataset.slideDel), 1); renderSlides(); }));
    wrap.querySelectorAll("[data-slide-img]").forEach((inp) =>
      inp.addEventListener("change", () => {
        const idx = Number(inp.dataset.slideImg);
        readImageAsDataURL(inp.files && inp.files[0], (url) => { state.slides[idx].img = url; renderSlides(); });
      }));
  }

  function renderSocials() {
    const wrap = $("socials");
    const entries = Object.entries(state.socialLinks);
    $("socials-empty").hidden = entries.length > 0;
    wrap.innerHTML = entries.map(([k, v], i) => `
      <div class="kv-row" data-i="${i}">
        <label class="k">ชื่อ <input type="text" data-social-key value="${escapeHtml(k)}" placeholder="telegram" /></label>
        <label class="v">URL <input type="url" data-social-val value="${escapeHtml(v)}" placeholder="https://" /></label>
        <button class="btn btn-danger row-del" data-social-del="${escapeHtml(k)}">ลบ</button>
      </div>`).join("");
    // Rebuild the map from the DOM so key renames are captured.
    function sync() {
      const next = {};
      wrap.querySelectorAll(".kv-row").forEach((row) => {
        const k = row.querySelector("[data-social-key]").value.trim();
        const val = row.querySelector("[data-social-val]").value.trim();
        if (k) next[k] = val;
      });
      state.socialLinks = next;
    }
    wrap.querySelectorAll("[data-social-key],[data-social-val]").forEach((inp) =>
      inp.addEventListener("input", sync));
    wrap.querySelectorAll("[data-social-del]").forEach((b) =>
      b.addEventListener("click", () => { delete state.socialLinks[b.dataset.socialDel]; renderSocials(); }));
  }

  function renderImgMap(mapKey) {
    const wrap = $(mapKey);
    const map = state[mapKey];
    const entries = Object.entries(map);
    const emptyEl = document.querySelector(`[data-empty="${mapKey}"]`);
    if (emptyEl) emptyEl.hidden = entries.length > 0;
    wrap.innerHTML = entries.map(([k, v]) => `
      <div class="img-row" data-k="${escapeHtml(k)}">
        ${v ? `<img class="img-thumb" src="${escapeHtml(v)}" alt="thumb" />` : `<span class="img-thumb"></span>`}
        <label class="k">คีย์ <input type="text" data-img-key value="${escapeHtml(k)}" placeholder="รหัส/ชื่อ" /></label>
        <label class="grow">เปลี่ยนรูป <input type="file" accept="image/*" data-img-file /></label>
        <button class="btn btn-danger row-del" data-img-del="${escapeHtml(k)}">ลบ</button>
      </div>`).join("");

    wrap.querySelectorAll(".img-row").forEach((row) => {
      const origKey = row.dataset.k;
      const keyInp = row.querySelector("[data-img-key]");
      keyInp.addEventListener("change", () => {
        const newKey = keyInp.value.trim();
        if (!newKey || newKey === origKey) return;
        const val = map[origKey];
        delete map[origKey];
        map[newKey] = val;
        renderImgMap(mapKey);
      });
      row.querySelector("[data-img-file]").addEventListener("change", (e) => {
        readImageAsDataURL(e.target.files && e.target.files[0], (url) => {
          map[keyInp.value.trim() || origKey] = url; renderImgMap(mapKey);
        });
      });
      row.querySelector("[data-img-del]").addEventListener("click", (e) => {
        delete map[e.target.dataset.imgDel]; renderImgMap(mapKey);
      });
    });
  }

  function addImg(mapKey) {
    const map = state[mapKey];
    let n = 1;
    while (map[`item${n}`] !== undefined) n += 1;
    map[`item${n}`] = "";
    renderImgMap(mapKey);
  }

  // ---- wire up ----
  $("login-btn").addEventListener("click", login);
  $("login-password").addEventListener("keydown", (e) => { if (e.key === "Enter") login(); });
  $("reload-btn").addEventListener("click", loadConfig);
  $("save-btn").addEventListener("click", save);
  $("slide-add").addEventListener("click", () => {
    if (state.slides.length >= MAX_SLIDES) return;
    state.slides.push({ img: "", tag1: "", tag2: "", title: "", sub: "", btn: "", link: "" });
    renderSlides();
  });
  $("social-add").addEventListener("click", () => {
    let n = 1;
    while (state.socialLinks[`social${n}`] !== undefined) n += 1;
    state.socialLinks[`social${n}`] = "";
    renderSocials();
  });
  document.querySelectorAll("[data-add-img]").forEach((b) =>
    b.addEventListener("click", () => addImg(b.dataset.addImg)));

  if (token()) enterPanel();
})();
