"use strict";

const prisma = require("../config/prisma");

// Central activity configuration store. Admin writes config; member reads it.
// Each activity has a key and a JSON value. Defaults mirror the blueprint
// backoffice fields so behaviour is consistent before an admin edits anything.

const DEFAULTS = {
  // Per-site FEATURE FLAGS. Turn whole features on/off for THIS site without a
  // code change (multi-tenant: sell a base package + upsell features per site).
  // Default ON for every flag = existing sites behave exactly as before.
  feature_flags: {
    enabled: true,
    name: "เปิด/ปิดฟีเจอร์ของเว็บนี้",
    flags: {
      affiliate: true,     // ระบบแนะนำเพื่อน / พันธมิตร
      commission: true,    // คอมมิชชั่น (ดาวน์ไลน์)
      cashback: true,      // คืนยอดเสีย
      wheel: true,         // กงล้อเสี่ยงโชค
      checkin: true,       // เช็คอินประจำวัน
      shop: true,          // ร้านค้า / แลกของ
      mysteryBox: true,    // กล่องสุ่ม
      freeCredit: true,    // เครดิตฟรี
      coupon: true,        // คูปอง / Code Center
      ranking: true,       // แรงกิ้ง / VIP
      tournament: true,    // ทัวร์นาเมนต์
      promotion: true,     // โปรโมชั่น
    },
  },
  // Progressive-profiling gates. When a gate is true, the member must complete
  // their profile (phone + bank) before using that feature. Set false to allow
  // the feature without a profile. Admin-editable from the backoffice.
  profile_gates: {
    enabled: true,
    name: "จุดที่ต้องกรอกข้อมูลบัญชี (ก่อนใช้บริการ)",
    gates: {
      freeCredit: true,   // เครดิตฟรี
      wheel: true,        // กงล้อเสี่ยงโชค
      launchGame: true,   // เข้าเกมจริง
      shop: true,         // ร้านค้า / แลกของ
      box: true,          // กล่องสุ่ม / Mystery Box
      deposit: true,      // ฝากเงิน
      withdraw: true,     // ถอนเงิน
      checkin: true,      // เช็คอิน / กิจกรรมแจกแต้ม
      coupon: true,       // คูปอง / Code Center
    },
  },
  // Deposit-gated streak check-in: deposit >= minDeposit each day, complete
  // everyDays consecutive days, then receive `credit` THB (with turnover/hold).
  // Mirrors the blueprint backoffice "เช็คอิน" settings exactly.
  checkin: {
    enabled: true,
    name: "เช็คอินประจำวัน",
    credit: 60, // THB reward when the streak completes
    hold: 600, // max withdraw hold (อั้นถอน)
    turn: 1, // turnover multiplier
    turnMethod: "เทิร์นโอเวอร์",
    depositType: "ไม่รับโบนัส",
    calcFrom: "ยอดฝาก",
    minDeposit: 100, // minimum deposit per qualifying day
    receiveMode: "รับภายในวันนี้",
    monthlyLimit: 10, // max completions per month
    everyDays: 4, // consecutive qualifying days to complete
    creditReceiveEnabled: true,
    cashReceiveEnabled: false,
    games: ["SLOT", "FISHING"],
    provider: "155.io",
    rules:
      "📘 ระบบเช็คอิน รับเครดิตฟรีทุกวัน\nเข้าเล่นต่อเนื่องฝากขั้นต่ำ 100 บาท\nฝากแบบไม่รับโปร ครบ 4 วัน รับโบนัสฟรี 60 บาททันที",
  },
  free_credit: {
    enabled: true,
    name: "เครดิตฟรีรายวัน",
    amount: 5, // THB per day
    dailyLimit: 1,
  },
  // One-time welcome bonus for signing in with LINE for the first time
  // ("แคมเปญ login ผ่าน LINE +เครดิต"). Granted once per member (idempotent via
  // the wallet ledger, referenceType "line_login_bonus") into the bonus pocket
  // (turnover-locked). Admin-editable amount + on/off.
  line_login_bonus: {
    enabled: true,
    name: "โบนัสล็อกอินผ่าน LINE (ครั้งแรก)",
    amount: 10, // THB credited to the bonus wallet on first LINE login
  },
  // Commission (คอมมิชชั่น). A referrer earns commissionPercent of their
  // downline's turnover (ยอดเล่น) or loss (ยอดเสีย) over a period. minPayout =
  // minimum commission to be claimable. One claim per referrer per period.
  // Admin-editable from the "ตั้งค่าคอมมิชชั่น" page. Builds on the referral net.
  commission: {
    enabled: true,
    name: "คอมมิชชั่นสายแนะนำ",
    basis: "turnover", // turnover | loss
    periodType: "daily", // daily | weekly | monthly
    commissionPercent: 1, // % of downline base
    minPayout: 10, // minimum commission (THB) to claim
    maxPayout: 0, // 0 = no cap
    bonusType: "credit", // credit | point
    rules:
      "🤝 รับค่าคอมมิชชั่นจากเพื่อนที่คุณแนะนำ!\nรับ 1% จากยอดเล่นของเพื่อนในสายทุกวัน\nขั้นต่ำ 10 บาท กดรับเข้าเครดิตได้ทันที",
  },
  // Loss rebate (คืนยอดเสีย). Members claim back rebatePercent of their NET LOSS
  // over a period (daily/weekly/monthly). minLoss = minimum net loss to qualify;
  // maxRebate = cap per claim (0 = uncapped). One claim per member per period.
  // Admin-editable from the "ตั้งค่ายอดเสีย" page.
  loss_rebate: {
    enabled: true,
    name: "คืนยอดเสีย",
    periodType: "daily", // daily | weekly | monthly
    rebatePercent: 5, // % of net loss returned
    minLoss: 100, // minimum net loss (THB) to be eligible
    maxRebate: 0, // 0 = no cap
    bonusType: "credit", // credit | point
    rules:
      "💸 คืนยอดเสียอัตโนมัติ!\nยอดเสียสุทธิในแต่ละวันขั้นต่ำ 100 บาท รับคืน 5%\nกดรับได้วันละ 1 ครั้ง เข้าเครดิตทันที",
  },
  // Affiliate / referral. When a referred member makes a qualifying deposit
  // (>= minDeposit), the referrer receives `bonusAmount` as credit or points,
  // once per referred member. maxPerReferrer caps how many rewards one referrer
  // can earn (0 = unlimited). Admin-editable from the "ระบบแนะนำเพื่อน" page.
  referral: {
    enabled: true,
    name: "ระบบแนะนำเพื่อน",
    bonusType: "credit", // credit | point
    bonusAmount: 50, // reward to referrer when referred member qualifies
    minDeposit: 100, // referred member must deposit >= this to trigger
    maxPerReferrer: 0, // 0 = unlimited rewarded referrals per referrer
    rules:
      "📣 ชวนเพื่อนมาสมัคร รับโบนัสทันที!\nเพื่อนสมัครผ่านลิงก์ของคุณ และฝากเงินขั้นต่ำ 100 บาท\nคุณจะได้รับเครดิตฟรี 50 บาท ต่อเพื่อน 1 คน",
    // ---- TAB 1 "เงื่อนไขการคำนวณ" (demowebs-style) — all optional/back-compat.
    // The simple single-tier bonusAmount above still works when tiers is empty.
    calcMode: "realtime", // realtime | manual — how commission is computed
    depositType: "both", // bonus | nobonus | both — which referred deposits count
    calcBasis: "deposit", // deposit | loss | play — what the % is applied to
    // ระดับขั้นแนะนำเพื่อน — multi-tier commission %. Each downline level pays
    // tiers[i].percent of the referred member's calcBasis. rank 1 = direct.
    tiers: [
      { rank: 1, percent: 1, enabled: true },
    ],
    // เงื่อนไขปลดล็อค — a referrer unlocks a rank once the referred member
    // reaches the loss/deposit/play thresholds. 0 = no requirement for that metric.
    unlockConditions: [
      { rank: 1, loss: 0, deposit: 0, play: 0, message: "", enabled: true },
    ],
    // ---- TAB 2 "กระเป๋าแนะนำเพื่อน" — the referral wallet's own withdraw rules,
    // with two independent modes: ถอนเครดิต (credit) + ถอนเงินสด (cash).
    wallet: {
      credit: {
        enabled: false,
        minWithdraw: 100, maxWithdraw: 500,
        turnover: 0, withdrawCap: 0, // 0 = ไม่กำหนด/ไม่อั้น
        calcType: "all", // all | slot | casino ... (ประเภทการคำนวณ)
        games: [],   // ประเภทเกมส์ที่เล่นได้ (empty = ทุกประเภท)
        vendors: [], // ค่ายเกมส์ที่เล่นได้ (empty = ทุกค่าย)
      },
      cash: {
        enabled: false,
        minWithdraw: 100, maxWithdraw: 500,
        turnover: 0, withdrawCap: 0,
        calcType: "all", games: [], vendors: [],
      },
    },
    // ---- TAB 3 "แนะนำเพื่อนรับเครดิตฟรี" — a referral free-credit campaign.
    freeCredit: {
      enabled: false,
      bonusName: "แนะนำเพื่อน พารวย",
      startAt: null, endAt: null,
      rounds: 1, // รับได้กี่รอบ
      creditInstant: 0, // เครดิตที่แจก (สมัครแล้วได้เลย)
      creditConditional: 50, // เครดิตที่แจก (ตามเงื่อนไข)
      creditMax: 100, // เครดิตที่แจก (สูงสุด)
      withdrawCap: 0, // อั้นถอน (เท่า)
      turnover: 1, // ทำเทิร์น (เท่า)
      turnoverMethod: "credit", // credit | overturn
      games: [], vendors: [],
      // เงื่อนไขสำหรับคนแนะนำ
      referrer: {
        calcFrom: "deposit", // deposit(รายการฝาก) | ...
        calcBasis: "total", // total(ยอดฝากทั้งหมด) | ...
        depositBonus: 100, // ยอดฝากแบบรับโบนัส
        depositNoBonus: 100, // ยอดฝากแบบไม่รับโบนัส
        perDeposit: 1, // จำนวนคนแนะนำต่อยอดฝาก
      },
      // เงื่อนไขสำหรับคนถูกแนะนำ
      referred: {
        mustDeposit: 100, // ยอดเงินที่เพื่อนต้องฝาก
        percent: 20, // คิดตามเปอร์เซ็นต์ x ยอดฝากเพื่อน
        depositType: "any", // any(ไม่มีเงื่อนไข) | ...
      },
      rules: "แนะนำเพื่อน พารวย",
    },
  },
  // VIP tier system. Members are placed into a tier based on lifetime/monthly
  // deposit, turnover (play) and loss thresholds. Highest matched tier wins.
  ranking: {
    enabled: true,
    name: "ระบบแรงกิ้ง VIP",
    // PG77 "activity-style" ranking. A member's POWER score blends three inputs
    // by weight: lifetime deposit, lifetime play (turnover), and accumulated
    // activity points (check-in / wheel / code / box / manual). Each tier has a
    // `power` threshold; the member sits at the highest tier whose power target
    // they have reached. `mode` selects how ranking is decided:
    //   - "power"   : combined weighted power vs tier.power  (สายกิจกรรม, default)
    //   - "deposit" : legacy — highest tier whose deposit (and play) is met
    mode: "power",
    // How much each baht/point contributes to the power score.
    weights: { deposit: 1, play: 0.2, activity: 5 },
    // Points granted per gamified action, feeding the "activity" input.
    activityPoints: {
      checkin: 50,   // complete a daily check-in
      wheel: 20,     // spin the lucky wheel
      code: 15,      // redeem a free-credit / promo code
      box: 25,       // open a random / mystery box
      referral: 100, // refer a friend who signs up
    },
    tiers: [
      { id: 1, name: "Supreme", deposit: 1000000, play: 5000000, loss: 0, power: 1200000 },
      { id: 2, name: "Diamond", deposit: 500000, play: 2500000, loss: 0, power: 700000 },
      { id: 3, name: "Platinum", deposit: 100000, play: 750000, loss: 0, power: 250000 },
      { id: 4, name: "Gold", deposit: 10000, play: 150000, loss: 5000, power: 50000 },
      { id: 5, name: "Silver", deposit: 5000, play: 80000, loss: 3000, power: 20000 },
      { id: 6, name: "Bronze", deposit: 1000, play: 0, loss: 1000, power: 3000 },
      { id: 7, name: "Starter", deposit: 300, play: 0, loss: 0, power: 0 },
    ],
  },
  // Point-reward activities (กิจกรรมแจกแต้ม). Each row grants points/diamonds
  // on an interval (minutes). Members claim when the interval has elapsed.
  point_rewards: {
    enabled: true,
    name: "กิจกรรมแจกแต้ม",
    rows: [
      { id: 1, name: "รับเพชร", rewardType: "diamond", amount: 10, intervalMinutes: 30 },
      { id: 2, name: "โบนัสล็อกอินรายวัน", rewardType: "point", amount: 20, intervalMinutes: 1440 },
    ],
  },
  // Help / contact links shown in the member footer strip. Each item is
  // admin-editable: label + action type (link | embed | image | text | modal).
  //  - link:  opens `url` in a new tab (e.g. LINE / Telegram / external page)
  //  - image: opens `url` as an image link
  //  - embed: shows raw `html` inside a modal (iframe / embedded content)
  //  - text:  shows `text` content inside a modal
  //  - modal: internal action (contact form etc.)
  // Site-wide on-page alerts / announcements shown to members (banner strip on
  // the home page). Admin toggles + edits the list. Each item has a title, body
  // detail, an optional link, a display window (startAt/endAt ISO or empty), and
  // an enabled flag. Members read the sanitized, enabled+in-window subset.
  web_alerts: {
    enabled: true,
    name: "แจ้งเตือนหน้าเว็บ",
    items: [
      { id: 1, title: "ยินดีต้อนรับ", detail: "โปรโมชั่นใหม่ทุกวัน อย่าลืมรับโบนัส", url: "", enabled: true, startAt: "", endAt: "" },
    ],
  },
  help_links: {
    enabled: true,
    name: "เมนูช่วยเหลือ / ลิงก์ติดต่อ",
    items: [
      { id: 1, label: "บริการ 24 ชม.", type: "text", text: "ทีมงานพร้อมให้บริการตลอด 24 ชั่วโมง", url: "", html: "" },
      { id: 2, label: "วิธีสมัครสมาชิก", type: "text", text: "กดปุ่มสมัครสมาชิก กรอกเบอร์โทรและรหัสผ่าน", url: "", html: "" },
      { id: 3, label: "วิธีฝากถอน", type: "text", text: "เข้าเมนูฝาก-ถอน ทำรายการตามขั้นตอน", url: "", html: "" },
      { id: 4, label: "ติดต่อแอดมิน", type: "modal", text: "", url: "", html: "" },
      { id: 5, label: "LINE", type: "link", text: "", url: "https://line.me/", html: "" },
      { id: 6, label: "Telegram", type: "link", text: "", url: "https://telegram.org/", html: "" },
    ],
  },
  // Featured game sections shown on the member home page. Admin picks real games
  // (by vendorCode + gameCode) into each section. Member reads this to render
  // the home highlight rows ("สาวหน้าร้าน"). Empty games[] = section hidden.
  featured_sections: {
    enabled: true,
    name: "หมวดเกมหน้าแรก (เกมเด่น)",
    sections: [
      { id: "hot", name: "เกมมาแรง", icon: "🔥", enabled: true, order: 1, games: [] },
      { id: "best-payout", name: "เกมแจกดี", icon: "💸", enabled: true, order: 2, games: [] },
      { id: "recommended", name: "เกมแนะนำ", icon: "⭐", enabled: true, order: 3, games: [] },
      { id: "new", name: "เกมใหม่", icon: "🆕", enabled: true, order: 4, games: [] },
      { id: "popular", name: "ยอดนิยม", icon: "👑", enabled: true, order: 5, games: [] },
    ],
  },
  // Home featured game sections. Admin picks REAL games (vendorCode + gameCode)
  // into each section; the member home renders these exact games. Each section
  // also has a `lobbyCategory` so the "NEXT »" card can jump into the full
  // lobby filtered to that category (empty = all games).
  featured_sections: {
    enabled: true,
    name: "หมวดเกมหน้าแรก",
    sections: [
      { id: "favorite", name: "เกมโปรด", icon: "⭐", enabled: true, order: 1, lobbyCategory: "", games: [] },
      { id: "slot-hot", name: "สล็อตยอดฮิต", icon: "🎰", enabled: true, order: 2, lobbyCategory: "slot", games: [] },
      { id: "casino", name: "คาสิโน", icon: "🎲", enabled: true, order: 3, lobbyCategory: "live", games: [] },
      { id: "new", name: "เกมใหม่", icon: "🆕", enabled: true, order: 4, lobbyCategory: "", games: [] },
      { id: "hot-break", name: "เกมแตก", icon: "💥", enabled: true, order: 5, lobbyCategory: "slot", games: [] },
    ],
  },
  // Avatar gallery. Admin uploads a set of ready-made avatar images (via the
  // shared /admin/uploads/image endpoint); members pick one for their profile.
  // Each item: { id, url, enabled }. Only enabled items with a real url are
  // shown to members, and a member can only set an avatar whose url is in this
  // gallery (the member endpoint validates against it — no free-form upload,
  // so no per-member storage cost or XSS surface).
  avatar_gallery: {
    enabled: true,
    name: "รูปโปรไฟล์สำเร็จรูป (ให้สมาชิกเลือก)",
    avatars: [],
  },
  // "ช่องทางการสมัคร" (how the member heard about us). Admin manages the list;
  // the member picks one on the register form ("รู้จักเราจากช่องทางไหน"), and it's
  // stored as user.referralSource (shown in the member detail "สมัครมาจาก"). Each
  // item: { id, key, name, enabled }. key = the stored code (e.g. FACEBOOK).
  register_sources: {
    enabled: true,
    name: "ช่องทางการสมัคร (รู้จักเราจากช่องทางไหน)",
    sources: [
      { id: 1, key: "YOUTUBE", name: "YOUTUBE", enabled: true },
      { id: 2, key: "AFFILIATE", name: "เพื่อนแนะนำมา", enabled: true },
      { id: 3, key: "ADVERTISEMENT", name: "ป้ายโฆษณาตามเว็บ", enabled: true },
      { id: 4, key: "FACEBOOK", name: "FACEBOOK", enabled: true },
      { id: 5, key: "GOOGLE", name: "GOOGLE", enabled: true },
      { id: 6, key: "LINE", name: "LINE", enabled: true },
    ],
  },
  // Deposit-earns-points ("ฝากรับแต้ม" from demowebs). When a deposit is approved,
  // the member earns `pointsPer` points for every `perAmount` baht deposited.
  // e.g. perAmount=1, pointsPer=1 => 1 point per 1 baht. bonusMode controls whether
  // it applies to deposits with a bonus, without, or both. maxPerUser caps lifetime
  // accrual from this feature (0 = no cap). Awarded in deposit.service.approveDeposit.
  deposit_points: {
    enabled: false, // off by default; admin turns it on
    name: "ฝากรับแต้ม",
    perAmount: 1, // per this many baht deposited
    pointsPer: 1, // earn this many points
    bonusMode: "both", // both | bonus | nobonus  (apply to deposits w/ bonus, w/o, or both)
    maxPerUser: 0, // lifetime cap of points earnable via this feature (0 = unlimited)
    rules: "",
  },
  // FLING77 Home Lobby layout ("ยก editor config → backend"). Mirrors the shape
  // the member home-editor.js used to keep only in localStorage: hero slides,
  // curated featured provider, per-vendor logo overrides, pill icons, social
  // links, promo images, and an optional ranking-tier override. Images stay as
  // data URLs (Render free-tier disk is ephemeral + no object storage yet), so
  // the config is fully self-contained. Admin edits it via
  // /admin/activity-configs/home_config; members read it via /site/home-config.
  home_config: {
    enabled: true,
    name: "หน้าแรก FLING77 (แบนเนอร์/ค่ายแนะนำ/โลโก้/โซเชียล)",
    slides: [
      {
        img: "",
        tag1: "PRIZES",
        tag2: "FLING77",
        title: "GIVES 1000FS + $50,000",
        sub: "โบนัสต้อนรับสำหรับการฝากครั้งแรก",
        btn: "Pay & play",
        link: "",
      },
    ],
    featuredProvider: "Popiplay",
    providerLogos: {}, // vendorCode -> dataURL
    pillIcons: {}, // promo|vip|wheel -> dataURL
    socialLinks: {}, // telegram|x|tiktok|... -> url
    promoImages: {}, // promoId -> dataURL
    rankingTiers: null, // [{id,name,power,icon}] override (null = ใช้ของ API)
  },
};

function defaultFor(key) {
  return DEFAULTS[key] ? JSON.parse(JSON.stringify(DEFAULTS[key])) : {};
}

// Read a config for a site, falling back to defaults (and persisting the
// default row so the admin UI has something to edit).
// Strip internal bookkeeping (version history) so callers/members never see it.
function stripInternal(value) {
  if (!value || typeof value !== "object") return value;
  const { __history, ...rest } = value;
  return rest;
}

// Raw get: keeps the internal __history marker (used by set/rollback).
async function getRaw(siteId, key) {
  let row = await prisma.activityConfig.findUnique({
    where: { siteId_key: { siteId, key } },
  });
  if (!row) {
    const value = defaultFor(key);
    row = await prisma.activityConfig.create({
      data: { siteId, key, enabled: value.enabled !== false, value },
    });
  }
  return { key: row.key, enabled: row.enabled, value: row.value, updatedAt: row.updatedAt };
}

// Resolve the effective enabled state given an optional schedule window in the
// config value (effectiveFrom / effectiveTo ISO strings). Outside the window the
// config is treated as disabled; scheduleStatus tells the UI which case it is.
function resolveSchedule(enabled, value) {
  const v = value && typeof value === "object" ? value : {};
  const now = Date.now();
  const from = v.effectiveFrom ? Date.parse(v.effectiveFrom) : NaN;
  const to = v.effectiveTo ? Date.parse(v.effectiveTo) : NaN;
  let status = "active";
  let effectiveEnabled = enabled;
  if (Number.isFinite(from) && now < from) { status = "scheduled"; effectiveEnabled = false; }
  else if (Number.isFinite(to) && now >= to) { status = "expired"; effectiveEnabled = false; }
  return { effectiveEnabled, scheduleStatus: status };
}

async function get(siteId, key) {
  const row = await getRaw(siteId, key);
  const clean = stripInternal(row.value);
  const sched = resolveSchedule(row.enabled, clean);
  return { key: row.key, enabled: sched.effectiveEnabled, configuredEnabled: row.enabled, scheduleStatus: sched.scheduleStatus, value: clean, updatedAt: row.updatedAt };
}

const MAX_HISTORY = 10;

async function set(siteId, key, { enabled, value, actor }) {
  const current = await getRaw(siteId, key);
  const currentValue = current.value && typeof current.value === "object" ? current.value : {};
  const prevHistory = Array.isArray(currentValue.__history) ? currentValue.__history : [];
  // Snapshot the CURRENT (pre-change) config so it can be rolled back to.
  const snapshot = {
    at: new Date().toISOString(),
    enabled: current.enabled,
    value: stripInternal(currentValue),
    by: (actor && (actor.username || actor.id)) || "admin",
  };
  const nextHistory = [snapshot, ...prevHistory].slice(0, MAX_HISTORY);
  const merged = value && typeof value === "object" ? { ...currentValue, ...value } : currentValue;
  const nextValue = { ...merged, __history: nextHistory };
  const nextEnabled = typeof enabled === "boolean" ? enabled : current.enabled;
  const row = await prisma.activityConfig.upsert({
    where: { siteId_key: { siteId, key } },
    update: { enabled: nextEnabled, value: nextValue },
    create: { siteId, key, enabled: nextEnabled, value: nextValue },
  });
  return { key: row.key, enabled: row.enabled, value: stripInternal(row.value), updatedAt: row.updatedAt };
}

// Version history for a config (most recent first, without the internal marker).
async function getHistory(siteId, key) {
  const current = await getRaw(siteId, key);
  const v = current.value && typeof current.value === "object" ? current.value : {};
  return Array.isArray(v.__history) ? v.__history : [];
}

// Roll back a config to a snapshot taken at `at` (ISO string). Records the
// rollback itself as a new history entry so it, too, is reversible.
async function rollback(siteId, key, at, actor) {
  const history = await getHistory(siteId, key);
  const target = history.find((h) => h.at === at);
  if (!target) {
    const error = new Error("ไม่พบเวอร์ชันที่ต้องการย้อนกลับ");
    error.statusCode = 404;
    throw error;
  }
  return set(siteId, key, { enabled: target.enabled, value: { ...target.value }, actor });
}

async function list(siteId) {
  const keys = Object.keys(DEFAULTS);
  const out = [];
  for (const key of keys) out.push(await get(siteId, key));
  return out;
}

// Is a per-site feature flag ON? Reads the "feature_flags" config. Fails OPEN
// (returns true) so a missing/broken config never accidentally disables a
// feature — flags are an opt-OUT switch, not a gate. Backend guards call this.
async function isFeatureEnabled(siteId, flagKey) {
  try {
    const row = await get(siteId, "feature_flags");
    if (row.enabled === false) return true; // whole flag system off -> nothing blocked
    const flags = (row.value && row.value.flags) || {};
    return flags[flagKey] !== false; // default true
  } catch (_e) {
    return true;
  }
}

module.exports = { get, set, list, DEFAULTS, defaultFor, getHistory, rollback, isFeatureEnabled };
