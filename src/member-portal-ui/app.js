
const storageKey = "demo-home-news-hidden";
const API_BASE_URL = "/api";
const AUTH_TOKEN_STORAGE_KEY = "pg77_member_token";
const REGISTRATION_BANK_CODES = Object.freeze([
  "KBANK",
  "SCB",
  "KTB",
  "BBL",
  "BAY",
  "TTB",
  "GSB",
  "BAAC",
  "UOB",
  "CIMB",
  "KK",
  "LHBANK",
]);
const DEMO_LOGIN_STORAGE_KEY = "pg77DemoLoggedIn";
const LEGACY_AUTH_STORAGE_KEYS = ["pg77_member_user"];
const DEMO_MEMBER_PROFILE = {
  username: "ima00180",
  phone: "0800000000",
  email: "demo@pg77.local",
  ranking: "ไดมอนด์",
  rank: "ไดมอนด์",
  points: 47,
  balance: 0
};
function stripSensitiveData(value) {
  if (Array.isArray(value)) return value.map(stripSensitiveData);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "passwordHash")
      .map(([key, item]) => [key, stripSensitiveData(item)])
  );
}

function getAuthHeaders() {
  const token = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function apiRequest(method, path, body, options = {}) {
  const normalizedPath = `/${String(path || "").replace(/^\/+/, "").replace(/^api\/?/, "")}`;
  const headers = {
    Accept: "application/json",
    ...(body == null ? {} : { "Content-Type": "application/json" }),
    ...(options.auth === false ? {} : getAuthHeaders()),
    ...(options.headers || {})
  };
  let response;
  let payload = null;
  try {
    const requestOptions = { method, headers };
    if (body != null) requestOptions.body = JSON.stringify(body);
    response = await fetch(`${API_BASE_URL}${normalizedPath}`, requestOptions);
    const contentType = response.headers.get("content-type") || "";
    payload = contentType.includes("application/json") ? await response.json() : null;
  } catch (error) {
    const networkError = new Error("Backend Offline");
    networkError.code = "BACKEND_OFFLINE";
    networkError.cause = error;
    throw networkError;
  }
  if (!response.ok || (payload && payload.success === false)) {
    const error = new Error((payload && payload.message) || `API error ${response.status}`);
    error.status = response.status;
    error.errors = payload && payload.errors;
    if (options.auth !== false && isAuthExpiredError(error)) {
      handleAuthExpired();
    }
    throw error;
  }
  return payload && Object.prototype.hasOwnProperty.call(payload, "data") ? stripSensitiveData(payload.data) : stripSensitiveData(payload);
}

function apiGet(path) { return apiRequest("GET", path); }
function apiPost(path, body) { return apiRequest("POST", path, body); }

function clearLegacyAuth() {
  LEGACY_AUTH_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
}

function saveAuth(token = "") {
  clearLegacyAuth();
  if (token) {
    localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    localStorage.removeItem(DEMO_LOGIN_STORAGE_KEY);
  } else {
    localStorage.setItem(DEMO_LOGIN_STORAGE_KEY, "true");
  }
  // Start the 30-min idle countdown for this fresh session.
  try { if (typeof resetIdleTimer === "function") resetIdleTimer(); } catch (_e) {}
}

function clearAuth() {
  localStorage.removeItem(DEMO_LOGIN_STORAGE_KEY);
  localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  clearLegacyAuth();
  // Reset the one-shot post-login reload guard so the NEXT login reloads once too.
  try { sessionStorage.removeItem("pg77_post_login_reloaded"); } catch (_e) {}
  try { sessionStorage.removeItem("pg77_impersonation"); } catch (_e) {}
  try { if (typeof stopIdleTimer === "function") stopIdleTimer(); } catch (_e) {}
}

function isLoggedIn() {
  return Boolean(localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)) || localStorage.getItem(DEMO_LOGIN_STORAGE_KEY) === "true";
}

const mock = {
  user: {
    username: "ima00180",
    ranking: "ไดมอนด์",
    level: "ไดมอนด์",
    diamonds: 47,
    creditDisplay: 0,
    balance: 0,
    cashBalance: 0,
    bonusBalance: 0,
    frozenCashBalance: 0,
    commission: 0,
    turnoverCurrent: 0,
    turnoverTarget: 20,
    promotion: "ไม่รับโปรโมชั่น"
  },
  newsText: "ยินดีต้อนรับสู่ PG77 — ศูนย์ข่าวสารและโปรโมชันอัปเดตจากทีมงานโดยตรง",
  // ข่าวสารทั้งหมดมาจาก CMS จริง (/site/articles) ผ่าน loadArticles() — ไม่มี mock อีกต่อไป
  notifications: [],
  banners: [
    { title: "เครดิตฟรี 100", text: "สมาชิกใหม่รับโบนัส ฝากง่าย ใช้งานเดโม่ได้ครบทุกเมนู", tag: "PG77 BONUS", bg: "linear-gradient(135deg, #0f1720 0%, #23405a 42%, #d7a12b 100%)" },
    { title: "สมาชิกใหม่รับโบนัส", text: "หน้า Home โทนคาสิโนพรีเมียม พร้อม modal และ drawer ฝั่งสมาชิก", tag: "NEW MEMBER", bg: "linear-gradient(135deg, #1a1918 0%, #6f131a 38%, #d7a12b 100%)" },
    { title: "สะสมแต้ม", text: "แต้ม เครดิต และระบบสร้างรายได้ทั้งหมดใช้ mock data เท่านั้น", tag: "POINT EVENT", bg: "linear-gradient(135deg, #101419 0%, #22394f 34%, #7fe3ff 100%)" }
  ],
  categories: ["เกมโปรด", "เกมใหม่", "เกมแตก", "สล็อต", "บาคาร่า", "แทงหวย", "กีฬา", "ยิงปลา", "ป๊อกเด้ง"],
  games: [
    { name: "Fortune Sheep", category: "เกมโปรด", provider: "PG", badge: "ยอดนิยม", bg: "linear-gradient(145deg, #18222e, #2f5470)" },
    { name: "Happy Scratch", category: "เกมโปรด", provider: "JILI", badge: "มาแรง", bg: "linear-gradient(145deg, #5b1416, #c98b23)" },
    { name: "BreakBones", category: "เกมโปรด", provider: "PRAGMATIC PLAY", badge: "เกมใหม่", bg: "linear-gradient(145deg, #112338, #4d7ca0)" },
    { name: "Divine Drop", category: "เกมโปรด", provider: "FA CHAI", badge: "แตกง่าย", bg: "linear-gradient(145deg, #2d1b15, #b57422)" },
    { name: "Stormborn", category: "เกมโปรด", provider: "RED TIGER", badge: "ฮิต", bg: "linear-gradient(145deg, #1b2230, #6a8ba7)" },
    { name: "Majestic Treasures", category: "เกมโปรด", provider: "PG", badge: "สมบัติ", bg: "linear-gradient(145deg, #463112, #d0a13c)" },
    { name: "Ultimate Striker", category: "เกมโปรด", provider: "JOKER", badge: "สปอร์ต", bg: "linear-gradient(145deg, #103348, #53a7bf)" },
    { name: "Shark Hunter", category: "เกมโปรด", provider: "CQ9", badge: "ยิงปลา", bg: "linear-gradient(145deg, #0c2f46, #4388a6)" },
    { name: "Raging Wings", category: "เกมใหม่", provider: "PG", badge: "มาใหม่", bg: "linear-gradient(145deg, #20191c, #7e2026)" },
    { name: "Coins Of Alkemor", category: "เกมแตก", provider: "PLAYSTAR", badge: "แตกบ่อย", bg: "linear-gradient(145deg, #3d2c17, #d1a23e)" },
    { name: "Money Coming", category: "สล็อต", provider: "JILI", badge: "สล็อตฮิต", bg: "linear-gradient(145deg, #23211d, #ba8f29)" },
    { name: "Zombie Outbreak", category: "สล็อต", provider: "HACKSAW", badge: "แอ็กชัน", bg: "linear-gradient(145deg, #1a1f25, #6f2027)" },
    { name: "Dragon Pit Live", category: "บาคาร่า", provider: "PRAGMATIC PLAY", badge: "ไลฟ์", bg: "linear-gradient(145deg, #141820, #41586f)" },
    { name: "Lucky Draw 9", category: "แทงหวย", provider: "VPLUS", badge: "รายวัน", bg: "linear-gradient(145deg, #401d12, #c68f2d)" },
    { name: "Goal Arena", category: "กีฬา", provider: "NEXTSPIN", badge: "บอลสด", bg: "linear-gradient(145deg, #163628, #55916e)" },
    { name: "Ocean Shooter", category: "ยิงปลา", provider: "CQ9", badge: "ปลดล็อก", bg: "linear-gradient(145deg, #0d2e40, #4e8fb3)" },
    { name: "Royal Pok Deng", category: "ป๊อกเด้ง", provider: "JOKER", badge: "โต๊ะฮิต", bg: "linear-gradient(145deg, #402116, #c08a2a)" }
  ],
  depositWithdrawData: {
    balance: 0,
    withdrawMin: 20,
    bank: "BIO",
    promotions: ["ไม่รับโปรโมชั่น", "สมาชิกใหม่", "ฝากครั้งแรกของวัน", "1 รับ 50"],
    banks: ["BIO 2398-2612-12", "นาย สุศักดิ์ บุตรพรหม 4161-8424-54", "ธุรดี ศรีจันทร์ 0955-0959-48"],
    depositTargets: ["KBANK / test test / 123-xxx-789", "SCB / Demo Account / 999-xxx-110", "QR Payment / BIO / QR-001"],
    paymentOptions: ["QR Payment", "Payment Mock"],
    quickAmounts: ["100", "200", "300", "400", "500", "2000"],
    qrQuickAmounts: ["100", "200", "300", "400", "500"],
    walletAccount: { phone: "080-xxx-9999", name: "PG77 Wallet Mock", min: 10, max: 5000 },
    depositMethods: [
      { id: "promptpay-qr", label: "PromptPay QR", icon: "▣", badge: "สแกนจ่าย", text: "สร้างยอด สแกน QR แล้วรอยืนยัน", status: "เปิดใช้งาน", accounts: [] },
      { id: "auto", label: "ฝากออโต้ ฝากไว", icon: "🏦", badge: "ยอดนิยม", text: "ฝากจากธนาคาร เครดิตเข้าไว", status: "เปิดใช้งาน", accounts: ["kbank", "scb"] },
      { id: "decimal", label: "ฝากทศนิยม", icon: "💯", badge: "แม่นยำ", text: "ใช้ยอดทศนิยมตรวจฝาก", status: "เปิดใช้งาน", accounts: ["kbank", "scb"] },
      { id: "qr-pay", label: "QR PAY", icon: "▣", badge: "ฝากเร็ว 1 วิ", text: "สแกน QR แล้วรอเครดิต", status: "Mock", accounts: ["qr"] },
      { id: "truemoney-wallet", label: "TrueMoney Wallet", icon: "◉", badge: "Wallet", text: "ฝากผ่านวอลเล็ต", status: "Mock", accounts: [] },
      { id: "slip", label: "แนบสลิป", icon: "🧾", badge: "กรณียอดไม่เข้า", text: "ใช้เมื่อฝากแล้วเครดิตไม่เข้า", status: "เปิดใช้งาน", accounts: ["kbank", "scb"] },
      { id: "true-wallet-gift", label: "True Wallet Gift", icon: "🎁", badge: "ซองของขวัญ", text: "วางลิงก์ซองของขวัญ", status: "Mock", accounts: [] },
      { id: "confirm-deposit", label: "ยืนยันยอดฝาก", icon: "✓", badge: "ตรวจสอบ", text: "แจ้งยอดฝากไม่เข้า", status: "เปิดใช้งาน", accounts: ["kbank", "scb"] }
    ],
    depositAccounts: [
      { id: "kbank", bank: "KBANK", owner: "test test", number: "1231231231", masked: "123-xxx-789", badge: "แนะนำ", methods: ["auto", "decimal", "slip", "confirm-deposit"] },
      { id: "scb", bank: "SCB", owner: "Demo Account", number: "9992221110", masked: "999-xxx-110", badge: "พร้อมใช้", methods: ["auto", "decimal", "slip", "confirm-deposit"] },
      { id: "truemoney", bank: "TrueMoney", owner: "Wallet Demo", number: "080xxx7950", masked: "080xxx7950", badge: "Wallet", methods: [] },
      { id: "qr", bank: "QR Payment", owner: "BIO", number: "QR-001", masked: "QR-001", badge: "QR PAY", methods: ["qr-pay"] }
    ],
    withdrawAccounts: [
      { id: "bio", bank: "BIO", owner: "BIO", masked: "2398-xxx-12", badge: "บัญชีหลัก" },
      { id: "kbank-withdraw", bank: "KBANK", owner: "test test", masked: "123-xxx-789", badge: "พร้อมใช้" },
      { id: "scb-withdraw", bank: "SCB", owner: "Demo Account", masked: "999-xxx-110", badge: "พร้อมใช้" }
    ],
    qrHistory: [],
    methods: [],
    histories: []
  },
  profileAccounts: [
    { bank: "BBL", number: "447-0-1122-0", owner: "PG77 MEMBER", status: "บัญชีหลัก" },
    { bank: "SCB", number: "889-2-7755-1", owner: "PG77 MEMBER", status: "รออนุมัติ" },
    { bank: "TRUEWALLET", number: "091-111-2299", owner: "PG77 MEMBER", status: "บัญชีหลัก" }
  ],
  history: {
    games: [
      { name: "Shark Hunter", type: "SLOT", playedAt: "30/04/2026 10:25" },
      { name: "Fortune Sheep", type: "SLOT", playedAt: "29/04/2026 21:40" }
    ],
    deposits: [
      { datetime: "07/05/2026 09:30", channel: "ฝากเงินออโต้", amount: 100, status: "สำเร็จ" },
      { datetime: "30/04/2026 10:28", channel: "QR PAY", amount: 300, status: "รอดำเนินการ" }
    ],
    withdraws: [
      { datetime: "07/05/2026 09:35", channel: "ถอนเงินธนาคาร", amount: 20, status: "รอตรวจสอบ" }
    ],
    bonus: [
      { title: "รายการโบนัส", amount: 120, date: "30/04/2026 09:15", status: "success" },
      { title: "รายการโบนัส", amount: 50, date: "29/04/2026 18:20", status: "warning" },
      { title: "รายการโบนัส", amount: 80, date: "28/04/2026 12:45", status: "success" }
    ]
  },
  promotions: [
    { id: "daily-first", title: "ฝากครั้งแรกของวัน", min: "100.00", max: "1,000.00", detail: "รับโบนัสฝากครั้งแรกของวันแบบ mock", image: "PROMO A", badge: "Hot", tone: "gold", bonus: "รับโบนัส 20%", turnover: "ทำเทิร์น 3 เท่า", withdraw: "ถอนได้สูงสุด 1,000.00" },
    { id: "new-member", title: "สมาชิกใหม่", min: "10.00", max: "100.00", detail: "โบนัสต้อนรับสมาชิกใหม่สำหรับหน้าเดโม่", image: "PROMO B", badge: "New", tone: "pink", bonus: "รับโบนัส 100%", turnover: "ทำเทิร์น 5 เท่า", withdraw: "ถอนได้สูงสุด 500.00" },
    { id: "one-get-50", title: "1 รับ 50", min: "39.00", max: "39.99", detail: "ฝากตามเงื่อนไขเพื่อรับเครดิตฟรีแบบ mock", image: "PROMO C", badge: "Limited", tone: "blue", bonus: "รับ 50 เครดิต", turnover: "ทำเทิร์น 2 เท่า", withdraw: "ถอนได้สูงสุด 300.00" }
  ],
  rebates: {
    lossbackItems: [
      { game: "สล็อต", reward: "คืนยอดเสีย 10%" },
      { game: "บาคาร่า", reward: "คืนยอดเสีย 0.5%" },
      { game: "ยิงปลา", reward: "คืนยอดเสีย 0%" }
    ],
    commissionSummary: { total: 0, today: 0, month: 0 },
    commissionGames: [
      { id: "bac", name: "บาคาร่า", detail: "คอมมิชชั่นบาคาร่า mock 0.30%" },
      { id: "slot", name: "สล็อต", detail: "คอมมิชชั่นสล็อต mock 0.10%" },
      { id: "fish", name: "ยิงปลา", detail: "คอมมิชชั่นยิงปลา mock 0.00%" }
    ]
  },
  revenue: {
    link: "https://demo.example/register?ref=ima00180",
    shareOptions: ["SMS", "LINE", "Facebook", "Twitter", "Email"],
    network: { level1: 0, level2: 0 },
    totals: { income: 0, minBank: 100, maxBank: 5000 },
    cards: ["ยอดเล่น", "ยอดเสีย", "ยอดฝาก", "รับเครดิตฟรี", "สมาชิกแนะนำ"]
  },
  walletQuickMenu: {
    balance: 0,
    diamond: 47,
    promotionStatus: "ไม่รับโปร",
    turnoverCurrent: 0,
    turnoverTarget: 20,
    menuItems: [
      { id: "freeCredit", label: "เครดิตฟรี", icon: "🎁" },
      { id: "promotion", label: "โปรโมชั่น", icon: "🎉" },
      { id: "freeDiamond", label: "รับเพชรฟรี", icon: "💎", badge: "2" },
      { id: "couponCode", label: "กรอกโค้ด", icon: "🎟️" },
      { id: "randomBox", label: "กล่องสุ่ม", icon: "📦" },
      { id: "wheel", label: "กงล้อ", icon: "🎡" },
      { id: "ranking", label: "Ranking", icon: "🏆" },
      { id: "income", label: "สร้างรายได้", icon: "💼" },
      { id: "cashback", label: "รับยอดเสีย", icon: "🪙" },
      { id: "checkin", label: "เช็คอิน", icon: "📅" },
      { id: "bonusTracker", label: "ตัวจับโบนัส", icon: "🎯" },
      { id: "shop", label: "ร้านค้า", icon: "🛍️" }
    ]
  },
  shop: {
    pointBalance: 47,
    rewards: [
      { id: "credit-10", title: "เครดิตฟรี 10", points: 30, icon: "🎁", tone: "pink" },
      { id: "credit-100", title: "เครดิตฟรี 100", points: 100, icon: "💎", tone: "blue" },
      { id: "credit-500", title: "เครดิตฟรี 500", points: 500, icon: "🪙", tone: "gold" },
      { id: "coupon-bonus", title: "Coupon Bonus", points: 45, icon: "🎟️", tone: "mint" },
      { id: "mystery-gift", title: "Mystery Gift", points: 250, icon: "✨", tone: "violet" },
      { id: "trophy-reward", title: "Trophy Reward", points: 1000, icon: "🏆", tone: "amber" }
    ],
    histories: [
      { datetime: "28/04/2026 13:49", reward: "10.00 เครดิต", status: "สำเร็จ" },
      { datetime: "28/04/2026 13:48", reward: "500.00 เครดิต", status: "สำเร็จ" },
      { datetime: "18/04/2026 10:46", reward: "500.00 เครดิต", status: "สำเร็จ" }
    ]
  },
  providers: [
    { id: "pg", name: "PG", category: "สล็อต" },
    { id: "jili", name: "JILI", category: "สล็อต" },
    { id: "fa-chai", name: "FA CHAI", category: "สล็อต" },
    { id: "pragmatic-play", name: "PRAGMATIC PLAY", category: "สล็อต" },
    { id: "joker", name: "JOKER", category: "สล็อต" },
    { id: "ygr", name: "YGR", category: "สล็อต" },
    { id: "fastspin", name: "FASTSPIN", category: "สล็อต" },
    { id: "amb-slot", name: "AMB SLOT", category: "สล็อต" },
    { id: "nextspin", name: "NEXTSPIN", category: "สล็อต" },
    { id: "relax", name: "RELAX", category: "สล็อต" },
    { id: "red-tiger", name: "RED TIGER", category: "สล็อต" },
    { id: "blueprint", name: "BLUEPRINT", category: "สล็อต" },
    { id: "hacksaw", name: "HACKSAW", category: "สล็อต" },
    { id: "play-n-go", name: "PLAY'N GO", category: "สล็อต" },
    { id: "cq9", name: "CQ9", category: "สล็อต" },
    { id: "spadegaming", name: "SPADEGAMING", category: "สล็อต" },
    { id: "sexy-baccarat", name: "SEXY BACCARAT", category: "คาสิโน" },
    { id: "sa-gaming", name: "SA GAMING", category: "คาสิโน" },
    { id: "evolution", name: "EVOLUTION", category: "คาสิโน" },
    { id: "pragmatic-live", name: "PRAGMATIC LIVE", category: "คาสิโน" },
    { id: "wm-casino", name: "WM CASINO", category: "คาสิโน" },
    { id: "dream-gaming", name: "DREAM GAMING", category: "คาสิโน" },
    { id: "jili-fishing", name: "JILI FISHING", category: "ยิงปลา" },
    { id: "ka-fishing", name: "KA FISHING", category: "ยิงปลา" },
    { id: "joker-fishing", name: "JOKER FISHING", category: "ยิงปลา" },
    { id: "cq9-fishing", name: "CQ9 FISHING", category: "ยิงปลา" },
    { id: "sbobet", name: "SBOBET", category: "กีฬา" },
    { id: "ibc", name: "IBC", category: "กีฬา" },
    { id: "bti", name: "BTI", category: "กีฬา" },
    { id: "cmd368", name: "CMD368", category: "กีฬา" },
    { id: "aviator", name: "AVIATOR", category: "กราฟ" },
    { id: "spaceman", name: "SPACEMAN", category: "กราฟ" },
    { id: "crash", name: "CRASH", category: "กราฟ" }
  ],
  providerGames: [
    { name: "Fortune Sheep", category: "สล็อต" },
    { name: "Happy Scratch", category: "สล็อต" },
    { name: "BreakBones", category: "สล็อต" },
    { name: "Divine Drop", category: "สล็อต" },
    { name: "Stormborn", category: "สล็อต" },
    { name: "Majestic Treasures", category: "สล็อต" },
    { name: "Ultimate Striker", category: "กีฬา" },
    { name: "Golden Mermaid", category: "ยิงปลา" },
    { name: "Lucky Pharaoh", category: "สล็อต" },
    { name: "Dragon Gems", category: "สล็อต" },
    { name: "Ocean King", category: "ยิงปลา" },
    { name: "Royal Baccarat", category: "คาสิโน" }
  ],
  memberRewards: {
    credits: [
      { title: "รับฟรี! 500.00 เครดิต", expires: "ใช้งานก่อน 01/05/2026" },
      { title: "รับฟรี! 100.00 เครดิต", expires: "ใช้งานก่อน 01/05/2026" }
    ],
    diamonds: [
      { title: "รับเพชรฟรี! 20.00 เพชร", expires: "ใช้งานก่อน 30/11/2026" },
      { title: "รับเพชรฟรี! 5.00 เพชร", expires: "ใช้งานก่อน 30/11/2026" }
    ]
  },
  couponCode: {
    sampleValidCode: "PG77FREE100"
  },
  randomBoxes: {
    pointBalance: 1000,
    boxes: [
      { id: "box-2", title: "กล่องสุ่ม2", points: 952, tone: "gold" },
      { id: "box-1", title: "กล่องสุ่ม", points: 27, tone: "blue" }
    ],
    rewards: ["100.00 เครดิต", "500.00 เครดิต"],
    histories: [
      { datetime: "28/04/2026 13:47", reward: "500.00 เครดิต", type: "เครดิตฟรี", status: "สำเร็จ" },
      { datetime: "28/04/2026 13:47", reward: "100.00 เครดิต", type: "เครดิตฟรี", status: "สำเร็จ" },
      { datetime: "28/04/2026 13:17", reward: "500.00 เครดิต", type: "เครดิตฟรี", status: "สำเร็จ" }
    ]
  },
  wheel: {
    balance: 47,
    costPerSpin: 10,
    credit: 0,
    remainingToday: null,
    dailyLimit: null,
    prizes: ["ได้รับเครดิตฟรี 20.00", "ได้รับเครดิตฟรี 50.00", "ได้รับเพชร 5.00", "ได้รับคูปองโบนัส", "ได้รับฝาหอยเพิ่ม", "ได้รับ Mystery Gift"],
    histories: [
      { datetime: "28/04/2026 13:52", reward: "ได้รับเครดิตฟรี 20.00", status: "สำเร็จ" },
      { datetime: "22/04/2026 09:18", reward: "ได้รับเพชร 5.00", status: "สำเร็จ" },
      { datetime: "18/04/2026 10:44", reward: "ได้รับคูปองโบนัส", status: "สำเร็จ" }
    ]
  },
  checkin: {
    checkedInCount: 1,
    totalDays: 30,
    todayReward: "10 เครดิต",
    legends: [
      "ฝากเงินเพื่อรับรางวัล",
      "ฝากของโบนัส, รับรางวัล",
      "รับรางวัลไปแล้ว",
      "ไม่ผ่านเงื่อนไขรับรางวัลฟรี",
      "ไม่ได้รับรางวัลภายในวันนี้",
      "กิจกรรมยังไม่ถึงวันที่กำหนด"
    ]
  },
  ranking: {
    levels: ["ซิลเวอร์", "ไดมอนด์", "เลเจนด์"],
    currentLevel: "ไดมอนด์",
    nextLevel: "มาสเตอร์",
    progress: [
      { label: "ฝากสะสมตลอดชีพ", current: 100, target: 1000 },
      { label: "ยอดเล่นสะสมตลอดชีพ", current: 100, target: 1000 },
      { label: "ฝากสะสม 1 เดือน", current: 0, target: 500 },
      { label: "ยอดเล่นสะสม 1 เดือน", current: 0, target: 500 }
    ]
  },
  settingsState: {
    musicEnabled: true,
    volume: 80,
    musicType: "chill",
    chatPopupEnabled: false
  }
};

// --- Home layout skins (re-arrange only; buttons/actions unchanged) ---
// V1 ships TWO home models only: classic (template 1) + pg77plus (template 2).
// The 3 experimental skins (modern / compact / sidebar) were removed on
// 2026-07-31 to lock the V1 lineup. Classic is LOCKED — do not restructure.
const LAYOUT_SKINS = [
  { id: "classic", name: "คลาสสิก", icon: "▦" },
  { id: "pg77plus", name: "PG77+ ม่วง-ทอง", icon: "◆" },
  { id: "flingneo", name: "FLING Neo ม่วง-ไลม์", icon: "✦" },
  { id: "fling", name: "FLING77 ไลม์-ทอง", icon: "✵" }
];
const LAYOUT_SKIN_KEY = "pg77_layout_skin";
function loadLayoutSkin() {
  try {
    const v = localStorage.getItem(LAYOUT_SKIN_KEY);
    return LAYOUT_SKINS.some((s) => s.id === v) ? v : "classic";
  } catch (_e) { return "classic"; }
}
function saveLayoutSkin(id) {
  try { localStorage.setItem(LAYOUT_SKIN_KEY, id); } catch (_e) { /* ignore */ }
}
function hasSavedLayoutSkin() {
  try { return LAYOUT_SKINS.some((s) => s.id === localStorage.getItem(LAYOUT_SKIN_KEY)); } catch (_e) { return false; }
}

const state = {
  loggedIn: isLoggedIn(),
  apiStatus: "checking",
  apiMessage: "กำลังตรวจ Backend...",
  loading: {},
  pushSubscribed: false,
  member: isLoggedIn() ? { ...DEMO_MEMBER_PROFILE } : {},
  walletLedger: [],
  gameHistory: [],
  bankAccounts: [],
  // Real receiving bank accounts from backoffice (GET /site/deposit-config).
  siteBankAccounts: [],
  promotionsLoaded: false,
  providersLoaded: false,
  gamesByProvider: {},
  catalogGames: [],
  checkinStatus: null,
  checkinCelebration: null,
  rankingBoard: null,
  freeCreditStatus: null,
  // Real reward wallet entries (GET /member/rewards): rewards the member already
  // received from coupons/boxes/promos. Replaces the demo mock.memberRewards cards.
  rewardWallet: null,
  pointRewards: null,
  shopItems: null,
  mysteryBoxes: null,
  boxOpenResult: "",
  selectedBoxId: "",
  selectedBoxCell: 0,
  boxRevealOn: false,
  boxRevealPrize: "",
  boxRevealTone: "win",
  boxRevealBig: false,
  boxRevealIcon: "💰",
  helpLinks: null,
  helpLinkView: null,
  featuredSections: null,
  // Admin-managed ready-made profile avatars the member can choose from.
  siteAvatars: [],
  avatarPickerOpen: false,
  savingAvatar: false,
  // Admin-managed "ช่องทางการสมัคร" list (รู้จักเราจากช่องทางไหน). Each: {key,name}.
  registerSources: [],
  playMessage: "",
  playUrl: "",
  drawerOpen: false,
  activeModal: "",
  // The currently launched real game (for the "กำลังเล่นเกม" modal + settle).
  liveGame: null, // { name, provider, launchUrl, transferred }
  liveSettling: false,
  search: "",
  activeCategory: "เกมโปรด",
  // Lobby view: when set, the home page shows the full game grid for that
  // category (all real games) instead of the 12-game teaser sections.
  lobbyCategory: null,
  lobbyProvider: "",
  lobbyLimit: 60,
  providerView: false,
  providerViewSearch: "",
  activeBanner: 0,
  // Member-selectable home layout skin (classic|pg77plus). Only re-arranges the
  // layout via CSS; buttons/actions are unchanged. Persisted in localStorage.
  // siteLayoutMode = admin-locked default per-site; layoutSkinUserSet = the user
  // tapped the 🎛️ switcher (their choice then wins over the site default).
  layoutSkin: loadLayoutSkin(),
  siteLayoutMode: "",
  layoutSkinUserSet: hasSavedLayoutSkin(),
  layoutSwitcherOpen: false,
  quickMenuOpen: false,
  walletPanelOpen: false,
  newsOpen: false,
  suppressNews: false,
  notificationFilter: "all",
  selectedNotificationId: "",
  notificationRead: loadNotificationRead(),
  favorites: loadFavorites(),
  promoPopup: null,
  quickTakeover: null,
  toasts: [],
  sharePopupOpen: false,
  promotionDetailId: "",
  commissionDetailId: "",
  lastDeposit: null,
  lastDepositTicket: null,
  lastGiftDeposit: null,
  lastWithdraw: null,
  depositHistory: [],
  withdrawHistory: [],
  bonusHistory: [],
  shopHistories: [],
  qrPaymentRef: "",
  depositEntry: "page",
  revenueView: "main",
  revenueMetricType: "deposit",
  selectedPromotionId: "",
  activePromotionId: "",
  hasActivePromotion: false,
  promotionConfirm: null,
  comingSoon: null, // { title, provider } -> shows the COMING SOON popup
  selectedDepositMethod: "slip",
  selectedDepositAccount: "kbank",
  // PromptPay QR (no-gateway) deposit state.
  promptpayEnabled: false,
  promptpayTimerSeconds: 600,
  promptpayNote: "",
  promptpaySourceBank: "",      // member's registered UserBankAccount id (source)
  promptpayAmount: "",          // decimal amount input
  promptpayQr: null,            // { qrDataUrl, payload, amount, expiresAt, promptPayId, merchantName }
  promptpayStatus: "",          // pending | approved | auto_rejected | ""
  promptpayCreating: false,
  promptpayNow: Date.now(),     // ticked by the countdown timer
  selectedWithdrawAccount: "bio",
  // Collapsible deposit sections (method/account pickers). key -> collapsed bool.
  depositCollapse: {},
  promotionClaimResult: null,
  claimedRewards: { credits: {}, diamonds: {} },
  rewardClaimResult: null,
  couponResult: null,
  giftCheckResult: null,
  shopPointBalance: mock.shop.pointBalance,
  shopReceipt: null,
  modalTabs: { auth: "login", deposit: "deposit", depositView: "main", history: "games", historyDeposit: "bank", historyWithdraw: "bank", rebate: "lossback", revenueMetric: "overview", freebies: "credits", shop: "rewards", provider: "ทั้งหมด" },
  registerStep: 1,
  registerMethod: "",
  registerLineConnected: false,
  registerTelegramConnected: false,
  selectedProviderId: "",
  activeBoxId: "box-2",
  selectedBoxReward: "",
  boxOpening: false,
  boxResult: null,
  couponSubmitted: false,
  wheelSubmitted: false,
  wheelSpinning: false,
  // Whether the in-page alignment panel is open (toggled by a button on the wheel).
  wheelTunerOpen: false,
  // Nudge step size (px) for the alignment panel.
  wheelTuneStep: 2,
  // Per-device alignment offsets for the wheel pointer/stand (px). PC and mobile
  // are stored separately so tuning one never shifts the other. Adjustable live in
  // the on-screen panel; saved to localStorage so each device stays fixed, then the
  // reported values get baked into the CSS defaults for everyone.
  wheelTune: (function () {
    const def = { pc: { dx: 0, dy: 0 }, mobile: { dx: 0, dy: 0 } };
    const ok = (o) => o && typeof o.dx === "number" && typeof o.dy === "number";
    try {
      const saved = JSON.parse(window.localStorage.getItem("pg77WheelTune3") || "null");
      if (saved && ok(saved.pc) && ok(saved.mobile)) return saved;
    } catch (e) {}
    return def;
  })(),
  wheelResult: null,
  // Real wheel state: rewards[] from backend (each {label,displayValue,segmentColor}),
  // current wheel rotation in degrees (accumulates so it always spins forward),
  // and the pending result to show after the spin animation finishes.
  wheelRewards: [],
  wheelRotation: 0,
  wheelPending: null,
  form: {
    loginPhone: "", loginPassword: "", loginRemember: true, loginReveal: false,
    registerPhone: "", registerEmail: "", registerPassword: "", registerConfirmPassword: "", registerReveal: false, registerBank: "", registerAccount: "", registerName: "", registerSource: "", registerBonus: "รับโบนัส", registerAccepted: false,
    depositPromo: "ไม่รับโปรโมชั่น", promotionSelect: "ไม่รับโปรโมชั่น", depositAmount: "", walletAmount: "", qrPayment: "", qrAccount: "", qrAmount: "", giftCode: "", slipOwnBank: "", slipTargetBank: "", slipAmount: "", slipBaht: "", slipSatang: "", slipDate: "", slipTime: "", slipAmPm: "AM", slipUploaded: false, slipImageData: "", confirmOwnBank: "", confirmTargetBank: "", confirmAmount: "", confirmDate: "2026-04-30", withdrawAccount: "BIO", withdrawAmount: "", withdrawNote: "", withdrawDemoPass: false,
    revenueWithdrawAmount: "", couponCode: "", wheelExchangeAmount: "", shopSearch: "", shopHistorySearch: "", shopCreditPoints: "", shopCreditAmount: "", shopCashPoints: "", shopCashAmount: "", providerSearch: "", addBank: "", addBankAccount: "", addBankName: "", musicEnabled: mock.settingsState.musicEnabled, volume: mock.settingsState.volume, musicType: mock.settingsState.musicType, chatPopupEnabled: mock.settingsState.chatPopupEnabled
  },
  errors: { login: {}, register: {}, depositAmount: "", walletAmount: "", qr: "", slip: {}, gift: "", confirm: {}, withdraw: "", coupon: "", shopCredit: "", shopCash: "", shopReward: "", addBank: {} }
};

window.resetDemoNewsPreference = () => { state.newsOpen = true; state.activeModal = "notifications"; state.suppressNews = false; render(); };

function readNewsPreference() { return false; }
function saveNewsPreference() { return; }
// Persist which news items the member has read, so the bell badge/unread state
// survives a page refresh (per-browser). DB per-user sync can come later.
function loadNotificationRead() {
  try { const raw = localStorage.getItem("pg77_notif_read"); const obj = raw ? JSON.parse(raw) : null; return obj && typeof obj === "object" ? obj : {}; } catch (_e) { return {}; }
}
function saveNotificationRead() {
  try { localStorage.setItem("pg77_notif_read", JSON.stringify(state.notificationRead || {})); } catch (_e) {}
}
// Favorite games (per-device, localStorage). Key = "vendorCode|gameCode".
function loadFavorites() {
  try { const raw = localStorage.getItem("pg77_fav_games"); const arr = raw ? JSON.parse(raw) : null; return Array.isArray(arr) ? arr : []; } catch (_e) { return []; }
}
function saveFavorites() {
  try { localStorage.setItem("pg77_fav_games", JSON.stringify(state.favorites || [])); } catch (_e) {}
}
function gameFavKey(game) {
  return `${game.vendorCode || game.provider || ""}|${game.gameCode || game.code || game.name || ""}`;
}
function isFavorite(game) {
  return (state.favorites || []).indexOf(gameFavKey(game)) >= 0;
}
function toggleFavorite(game) {
  const key = gameFavKey(game);
  const list = state.favorites || (state.favorites = []);
  const i = list.indexOf(key);
  if (i >= 0) list.splice(i, 1); else list.unshift(key);
  saveFavorites();
}
function favoriteGames() {
  const set = new Set(state.favorites || []);
  return (mock.games || []).filter((g) => set.has(gameFavKey(g)));
}
// Map an internal CTA target key (set in the admin CMS) to a real in-app action.
const NOTIF_CTA_ACTION = {
  promotions: "open-promotions", deposit: "open-deposit-page", withdraw: "home-v2-open-withdraw",
  wallet: "open-wallet", rebates: "open-rebates", tournaments: "open-tournaments",
  revenue: "open-revenue", shop: "home-v2-shop", games: "home-v2-focus-games",
  contact: "open-contact", home: "bottom-home"
};
// Safe mini rich-text: supports **bold**, *italic*, and [text](https url). We
// HTML-escape first (via text()), then tokenize, so no raw markup can inject.
function renderRichText(raw) {
  let html = text(raw);
  // [label](url) — url only http/https. After escaping, & became &amp; which is fine in href.
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, label, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`);
  html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  return html.split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
}
function text(value) { return String(value == null ? "" : value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;"); }
function money(value) { const parsed = Number(value); return (Number.isFinite(parsed) ? parsed : 0).toFixed(2); }
// Admin-configured deposit/withdraw limits (from ตั้งค่าระบบ). 0 = no limit.
// Falls back to sensible defaults when the site hasn't configured them.
function depositLimits() { const s = state.siteSystem || {}; return { min: Number(s.minDeposit) || 0, max: Number(s.maxDeposit) || 0 }; }
function withdrawLimits() { const s = state.siteSystem || {}; return { min: Number(s.minWithdraw) || 0, max: Number(s.maxWithdraw) || 0, perDay: Number(s.withdrawPerDay) || 0 }; }
function limitHintText(min, max, unit) {
  const u = unit || "บาท";
  const parts = [];
  if (min > 0) parts.push("ขั้นต่ำ " + money(min) + " " + u);
  if (max > 0) parts.push("สูงสุด " + money(max) + " " + u);
  return parts.join(" · ");
}
// Validate an amount against limits. Returns "" if OK, else an error message.
function checkAmountLimit(amount, min, max, label) {
  if (!Number.isFinite(amount) || amount <= 0) return "กรุณากรอกจำนวนเงิน";
  if (min > 0 && amount < min) return (label || "จำนวน") + "ขั้นต่ำ " + money(min) + " บาท";
  if (max > 0 && amount > max) return (label || "จำนวน") + "สูงสุด " + money(max) + " บาท";
  return "";
}
function brandLogoHtml(className = "site-logo") {
  const logo = state.siteLogo ? String(state.siteLogo) : "";
  // Fallback text = the site's real name (from /site/config), not a hardcoded brand.
  const brand = text(state.siteName || "");
  const inner = logo
    ? `<img src="${text(logo)}" alt="logo" loading="lazy" onerror="this.style.display='none';this.parentNode.querySelector('.brand-logo-fallback').style.display='';"><span class="brand-logo-fallback" style="display:none">${brand}</span>`
    : `<span class="brand-logo-fallback">${brand}</span>`;
  return `<span class="brand-logo ${text(className)}">${inner}</span>`;
}
function focusedFormControl() {
  const element = document.activeElement;
  return Boolean(element && element.matches && element.matches("input, textarea, select"));
}
function skipNonEssentialAutoRefresh() {
  return focusedFormControl() || Boolean(state.activeModal || document.querySelector(".modal-wrap"));
}
function renderToasts() {
  const stack = document.querySelector("#overlay-root .toast-stack");
  if (!stack) return false;
  stack.innerHTML = state.toasts.map((item) => `<div class="toast">${text(item.message)}</div>`).join("");
  return true;
}
function addToast(message) {
  const id = Date.now() + Math.random();
  state.toasts.push({ id, message: message || "ไม่มีข้อมูล" });
  if (!renderToasts()) render();
  window.setTimeout(() => {
    state.toasts = state.toasts.filter((item) => item.id !== id);
    if (!renderToasts() && !skipNonEssentialAutoRefresh()) render();
  }, 2400);
}
function showToast(message) { addToast(message); }
function apiStatusLabel() {
  if (state.apiStatus === "online") return "Backend Online";
  if (state.apiStatus === "offline") return "Backend Offline";
  return "Backend Checking";
}
function apiStatusPillHtml() {
  return `<span class="api-status-pill ${text(state.apiStatus)}" title="${text(state.apiMessage)}">${text(apiStatusLabel())}</span>`;
}
function updateApiStatusPills() {
  document.querySelectorAll(".api-status-pill").forEach((pill) => {
    pill.className = `api-status-pill ${state.apiStatus}`;
    pill.title = state.apiMessage;
    pill.textContent = apiStatusLabel();
  });
}
// Map known backend (English) messages to friendly Thai copy so members see a
// clear reason instead of a raw error or a silent no-op.
var API_ERROR_TH = {
  "daily spin limit reached": "วันนี้คุณหมุนกงล้อครบโควต้าแล้ว พรุ่งนี้ (รีเซ็ต 07:00 น.) มาหมุนใหม่นะ",
  "monthly spin limit reached": "เดือนนี้คุณหมุนกงล้อครบโควต้าแล้ว",
  "not enough points": "แต้มไม่พอสำหรับหมุนกงล้อ",
  "not enough tickets": "ตั๋วไม่พอสำหรับหมุนกงล้อ",
  "not enough mock credit": "เครดิตไม่พอสำหรับหมุนกงล้อ",
  "no rewards available": "ยังไม่มีรางวัลให้หมุนในขณะนี้ กรุณาลองใหม่ภายหลัง",
  "campaign not active": "กิจกรรมกงล้อปิดอยู่ในขณะนี้",
  "selected reward is no longer available": "รางวัลนี้เพิ่งหมด กรุณาลองหมุนใหม่อีกครั้ง",
};
function apiErrorMessage(error) {
  if (!error) return "เกิดข้อผิดพลาด";
  if (error.code === "BACKEND_OFFLINE") return "Backend Offline";
  const lc = String(error.message || "").toLowerCase().trim();
  if (API_ERROR_TH[lc]) return API_ERROR_TH[lc];
  if (lc.includes("authentication required")) return "กรุณาเข้าสู่ระบบใหม่";
  if (error.errors) {
    const first = Array.isArray(error.errors) ? error.errors[0] : Object.values(error.errors).flat().find(Boolean);
    if (first) return typeof first === "string" ? first : "ข้อมูลไม่ถูกต้อง";
  }
  return error.message || "เกิดข้อผิดพลาด";
}
function isAuthExpiredError(error) {
  const message = String(error && error.message || "").toLowerCase();
  // 401 = token missing/expired -> real logout. 403 must NOT force logout: it
  // means "logged in but this action is refused" (e.g. launching a lobby-only
  // room, or a maintenance/read-only block) — logging out there kicked members
  // out of their session when they tapped a not-yet-playable game.
  if (!error) return false;
  if (error.status === 401) return true;
  if (error.status === 403) return false;
  return message.includes("authentication required") || message.includes("unauthorized");
}
function handleAuthExpired(message) {
  stopIdleTimer();
  clearAuth();
  state.loggedIn = false;
  state.member = {};
  state.bankAccounts = [];
  state.walletLedger = [];
  state.depositHistory = [];
  state.withdrawHistory = [];
  state.drawerOpen = false;
  state.activeModal = "";
  addToast(message || "กรุณาเข้าสู่ระบบใหม่");
  render();
}

/* ---------------------------------------------------------------------------
 * Idle auto-logout: log the member out after 30 minutes with no interaction.
 * The timer is (re)started on login/activity and cleared on logout.
 * ------------------------------------------------------------------------- */
var IDLE_LOGOUT_MS = 30 * 60 * 1000; // 30 minutes
var idleLogoutTimer = null;
var idleListenersBound = false;

function stopIdleTimer() {
  if (idleLogoutTimer) { clearTimeout(idleLogoutTimer); idleLogoutTimer = null; }
}
function resetIdleTimer() {
  // Only track idleness while logged in.
  if (!isLoggedIn || typeof isLoggedIn !== "function" || !isLoggedIn()) { stopIdleTimer(); return; }
  stopIdleTimer();
  idleLogoutTimer = setTimeout(function () {
    handleAuthExpired("หมดเวลาการใช้งาน (ไม่มีการใช้งานเกิน 30 นาที) กรุณาเข้าสู่ระบบใหม่");
  }, IDLE_LOGOUT_MS);
}
function bindIdleActivityListeners() {
  if (idleListenersBound) return;
  idleListenersBound = true;
  var events = ["mousedown", "keydown", "touchstart", "scroll", "click"];
  // Throttle: reset at most once every 5s to avoid churning the timer.
  var lastReset = 0;
  var onActivity = function () {
    var now = Date.now();
    if (now - lastReset < 5000) return;
    lastReset = now;
    resetIdleTimer();
  };
  events.forEach(function (ev) {
    try { window.addEventListener(ev, onActivity, { passive: true }); } catch (_e) { window.addEventListener(ev, onActivity); }
  });
  // When returning to the tab, treat it as activity (and re-check).
  document.addEventListener("visibilitychange", function () { if (!document.hidden) resetIdleTimer(); });
}
function extractAuthToken(data = {}) {
  return data.token || data.accessToken || data.access_token || data.jwt || data.authToken || (data.auth && (data.auth.token || data.auth.accessToken)) || "";
}
function extractUserData(data = {}) {
  return data.user || data.member || data.profile || data;
}
function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value && Array.isArray(value.items)) return value.items;
  if (value && Array.isArray(value.rows)) return value.rows;
  if (value && Array.isArray(value.data)) return value.data;
  return [];
}
function displayDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (date.getTime() !== date.getTime()) return String(value);
  // Always render in Asia/Bangkok + Buddhist year (พ.ศ.) so history matches the
  // backend regardless of the member's device timezone.
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Bangkok",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(date).reduce((acc, p) => { acc[p.type] = p.value; return acc; }, {});
    const be = Number(parts.year) + 543;
    return `${parts.day}/${parts.month}/${be} ${parts.hour}:${parts.minute}`;
  } catch (_e) {
    const pad = (item) => String(item).padStart(2, "0");
    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear() + 543} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
}
function pickAmount(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function normalizeStatus(value) {
  const map = { pending: "รอตรวจสอบ", approved: "สำเร็จ", rejected: "ไม่สำเร็จ", paid: "จ่ายแล้ว", active: "เปิดใช้งาน", claimed: "รับแล้ว" };
  return map[value] || value || "-";
}
function statusPillClass(status) {
  const value = String(status || "").toLowerCase();
  if (["approved", "success", "paid", "completed", "สำเร็จ", "พร้อมใช้", "เปิดใช้งาน"].some((item) => value.includes(item.toLowerCase()))) return "success";
  if (["rejected", "failed", "cancelled", "error", "ไม่สำเร็จ"].some((item) => value.includes(item.toLowerCase()))) return "danger";
  return "warning";
}
function bankStatusLabel(status) {
  const value = String(status || "").toLowerCase();
  if (value === "approved") return "approved";
  if (value === "rejected") return "rejected";
  if (value === "pending") return "pending";
  return status || "-";
}
function bankStatusThai(status) {
  const value = String(status || "").toLowerCase();
  if (value === "approved") return "อนุมัติแล้ว";
  if (value === "rejected") return "ไม่อนุมัติ";
  if (value === "pending") return "รออนุมัติ";
  return status || "-";
}
// Count accounts that use up a member's 3-account slot (pending + approved).
function activeBankAccountCount() {
  return (state.bankAccounts || []).filter((account) => {
    const value = String(account.rawStatus || account.status || "").toLowerCase();
    return value === "pending" || value === "approved";
  }).length;
}
function promotionLabel(item) {
  if (!item) return "ไม่รับโปรโมชั่น";
  return item.title || item.name || item.code || "โปรโมชั่น";
}
function promotionIdFromSelection() {
  const label = state.form.depositPromo || state.form.promotionSelect || "";
  const promotion = mock.promotions.find((item) => item.id === state.selectedPromotionId || item.title === label);
  return promotion ? promotion.id : "";
}
function syncMemberToMock(data = {}) {
  const user = stripSensitiveData(data.user || data.member || data);
  const wallet = data.wallet || data.walletAccount || {};
  const points = data.points || data.point || {};
  if (user && typeof user === "object") {
    state.member = { ...state.member, ...user };
    mock.user.username = user.username || user.phone || mock.user.username || "สมาชิก";
    mock.user.phone = user.phone || mock.user.phone || "";
    mock.user.ranking = user.rank || user.ranking || mock.user.ranking || "-";
    mock.user.level = user.rank || user.level || mock.user.level || "-";
  }
  const balance = wallet.balance ?? user.walletBalance ?? user.balance ?? mock.user.balance;
  const pointBalance = points.balance ?? wallet.points ?? wallet.pointBalance ?? user.points ?? user.pointBalance ?? mock.user.diamonds;
  mock.user.balance = pickAmount(balance);
  mock.user.creditDisplay = pickAmount(balance);
  // Two-wallet breakdown (cash = เงินสดถอนได้, bonus = ติดเทิร์น, frozen = ล็อกระหว่างติดโปร)
  if (wallet.cashBalance !== undefined && wallet.cashBalance !== null) mock.user.cashBalance = pickAmount(wallet.cashBalance);
  if (wallet.bonusBalance !== undefined && wallet.bonusBalance !== null) mock.user.bonusBalance = pickAmount(wallet.bonusBalance);
  if (wallet.frozenCashBalance !== undefined && wallet.frozenCashBalance !== null) mock.user.frozenCashBalance = pickAmount(wallet.frozenCashBalance);
  mock.walletQuickMenu.balance = pickAmount(balance);
  mock.depositWithdrawData.balance = pickAmount(balance);
  mock.walletQuickMenu.turnoverCurrent = pickAmount(mock.user.turnoverCurrent);
  mock.user.diamonds = pickAmount(pointBalance);
  mock.shop.pointBalance = pickAmount(pointBalance);
  mock.randomBoxes.pointBalance = pickAmount(pointBalance);
  mock.wheel.balance = pickAmount(pointBalance);
  state.shopPointBalance = pickAmount(pointBalance);
}
function normalizeBankAccount(item) {
  return {
    id: item.id || item.user_bank_account_id || item.userBankAccountId || "",
    bank: item.bankCode || item.bank_code || item.bank || "-",
    owner: item.accountName || item.bank_account_name || item.owner || "-",
    number: item.accountNumber || item.bank_account_number || item.number || "-",
    masked: item.accountNumber || item.bank_account_number || item.masked || "-",
    status: item.status || "-",
    rawStatus: item.status || "",
    badge: item.status === "approved" ? "พร้อมใช้" : normalizeStatus(item.status)
  };
}
function syncBankAccounts(data) {
  state.bankAccounts = asArray(data).map(normalizeBankAccount);
  mock.profileAccounts = state.bankAccounts.map((account) => ({ bank: account.bank, owner: account.owner, number: account.number, status: bankStatusLabel(account.rawStatus || account.status), rawStatus: account.rawStatus }));
  const approved = state.bankAccounts.filter((account) => account.rawStatus === "approved");
  mock.depositWithdrawData.withdrawAccounts = approved.map((account) => ({
    id: account.id,
    bank: account.bank,
    owner: account.owner,
    masked: account.masked,
    badge: account.badge
  }));
  if (mock.depositWithdrawData.withdrawAccounts[0]) {
    state.selectedWithdrawAccount = mock.depositWithdrawData.withdrawAccounts[0].id;
  } else {
    state.selectedWithdrawAccount = "";
  }
}
function normalizePromotion(item, index) {
  // Admin-configured extra detail lives in metadata (description, image,
  // maxBonus, tags, days, games, brands).
  const meta = (item.metadata && typeof item.metadata === "object") ? item.metadata : {};
  const min = item.minDeposit ?? item.min_deposit ?? item.min ?? "0.00";
  const maxBonusRaw = meta.maxBonus ?? item.maxBonus ?? item.max_bonus ?? item.max ?? "-";
  const bonus = item.bonusType === "percent" ? `รับโบนัส ${money(item.bonusValue).replace(".00", "")}%` : item.bonusValue ? `รับโบนัส ${money(item.bonusValue)}` : "ตามเงื่อนไข";
  const imageUrl = meta.image || meta.imageUrl || "";
  const arr = (v) => Array.isArray(v) ? v.filter(Boolean).map(String) : [];
  // Customer-group targeting (from metadata.customerGroup / conditions) — used
  // to show a "เฉพาะกลุ่ม" badge; the backend claim endpoint is the hard gate.
  const customerGroup = meta.customerGroup || (meta.conditions && meta.conditions.customerGroup) || "any";
  const CUSTOMER_GROUP_LABEL = {
    new_member: "เฉพาะสมาชิกใหม่",
    deposit_today: "ต้องฝากวันนี้",
    no_deposit: "ยังไม่เคยฝาก",
    has_deposit: "เคยฝากแล้ว",
    line_member: "เชื่อม LINE",
  };
  return {
    id: item.id || item.code || `promotion-${index}`,
    title: item.title || item.name || `โปรโมชั่น ${index + 1}`,
    min: money(min),
    max: (maxBonusRaw === "-" || maxBonusRaw == null || maxBonusRaw === "") ? "-" : money(maxBonusRaw),
    detail: meta.description || item.description || item.detail || item.conditions || "ไม่มีรายละเอียดเพิ่มเติม",
    detailHtml: meta.description || "",
    imageUrl,
    image: item.code || `PROMO ${index + 1}`,
    badge: normalizeStatus(item.status || "active"),
    tone: ["gold", "pink", "blue", "mint"][index % 4],
    bonus,
    turnover: item.turnoverMultiplier ? `ทำเทิร์น ${money(item.turnoverMultiplier).replace(".00", "")} เท่า` : "ตามเงื่อนไข",
    withdraw: item.maxWithdraw ? `ถอนได้สูงสุด ${money(item.maxWithdraw)}` : "ตามเงื่อนไข",
    tags: arr(meta.tags),
    days: arr(meta.days),
    games: arr(meta.games),
    brands: arr(meta.brands),
    customerGroup,
    customerGroupLabel: (customerGroup && customerGroup !== "any") ? (CUSTOMER_GROUP_LABEL[customerGroup] || "") : "",
    requireDepositBeforeWithdraw: meta.requireDepositBeforeWithdraw === true,
    startAt: item.startAt || "",
    endAt: item.endAt || "",
    status: normalizeStatus(item.status || "active")
  };
}
function syncPromotions(data) {
  mock.promotions = asArray(data).map(normalizePromotion);
  mock.depositWithdrawData.promotions = ["ไม่รับโปรโมชั่น", ...mock.promotions.map((item) => item.title)];
  state.promotionsLoaded = true;
}
function normalizeDeposit(item) {
  return {
    id: item.id || item.transactionId || "",
    datetime: displayDate(item.createdAt || item.created_at || item.datetime),
    channel: item.channel || "ฝากเงิน",
    amount: pickAmount(item.amount),
    promo: promotionLabel(item.promotion),
    status: item.status || normalizeStatus(item.status)
  };
}
function normalizeWithdraw(item) {
  const account = item.userBankAccount || item.bankAccount || {};
  const bankCode = account.bankCode || account.bank_code || account.bank || "";
  const accountName = account.accountName || account.bank_account_name || account.owner || "-";
  const accountNumber = account.accountNumber || account.bank_account_number || account.number || "-";
  return {
    id: item.id || item.transactionId || "",
    datetime: displayDate(item.createdAt || item.created_at || item.datetime),
    channel: "ถอนเงินธนาคาร",
    account: bankCode ? `${bankCode} / ${accountName} / ${accountNumber}` : "-",
    amount: pickAmount(item.amount),
    status: item.status || normalizeStatus(item.status),
    note: item.note || ""
  };
}
function formatGameTitle(value) {
  return String(value || "local_mock")
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}
function normalizeGameHistory(item) {
  return {
    id: item.id || item.roundId || "",
    provider: item.provider || "-",
    gameCode: item.gameCode || item.game_code || "local_mock",
    betAmount: pickAmount(item.betAmount == null ? item.bet_amount : item.betAmount),
    winAmount: pickAmount(item.winAmount == null ? item.win_amount : item.winAmount),
    profitAmount: pickAmount(item.profitAmount == null ? item.profit_amount : item.profitAmount),
    playedAt: displayDate(item.playedAt || item.played_at || item.createdAt || item.created_at)
  };
}
function gameHistoryRows() {
  if (state.loading.gameHistory) return '<div class="empty-box">กำลังโหลด...</div>';
  if (!state.loggedIn) {
    return mock.history.games.map((item) => `<div class="table-row"><div class="menu-title">${text(item.name)}</div><div class="helper-text">ประเภท ${text(item.type)}</div><div class="helper-text">เวลาเล่นล่าสุด ${text(item.playedAt)}</div></div>`).join("");
  }
  if (!state.gameHistory.length) return '<div class="empty-box">ยังไม่มีประวัติการเล่น Local Mock</div>';
  return state.gameHistory.map((item) => `<div class="table-row"><div><div class="menu-title">${text(formatGameTitle(item.gameCode))}</div><div class="helper-text">ค่าย ${text(item.provider)}</div><div class="helper-text">เดิมพัน ${money(item.betAmount)} · ชนะ ${money(item.winAmount)} · สุทธิ ${money(item.profitAmount)}</div><div class="helper-text">เวลาเล่น ${text(item.playedAt)}</div></div></div>`).join("");
}
function normalizeProvider(item) {
  return { id: item.code || item.id || item.name, code: item.code || item.id || item.name, name: item.name || item.code || item.id || "-", category: item.category || "สล็อต" };
}
function syncProviders(data) {
  mock.providers = asArray(data).map(normalizeProvider);
  state.providersLoaded = true;
}
function normalizeGame(item, provider) {
  return {
    code: item.code || item.game_code || item.id || item.name,
    name: item.name || item.code || "-",
    category: item.category || "slot",
    provider: provider.code || provider.id || provider.name,
    bg: "linear-gradient(145deg, #18222e, #2f5470)"
  };
}
function syncProviderGames(providerCode, data) {
  state.gamesByProvider[providerCode] = asArray(data).map((item) => normalizeGame(item, { code: providerCode }));
}

// --- Real game catalog (from backend /api/games/catalog) ---
// Maps the DB-backed catalog into the home-v2 card shape. The admin backoffice
// controls which games appear here by toggling each game's status.
const CATALOG_CATEGORY_TH = {
  slot: "สล็อต",
  live: "บาคาร่า",
  fishing: "ยิงปลา",
  card: "โต๊ะ",
  lotto: "หวย",
  sport: "กีฬา",
  other: "เกมโปรด",
};
const CATALOG_CARD_GRADIENTS = [
  "linear-gradient(145deg, #18222e, #2f5470)",
  "linear-gradient(145deg, #5b1416, #c98b23)",
  "linear-gradient(145deg, #112338, #4d7ca0)",
  "linear-gradient(145deg, #2d1b15, #b57422)",
  "linear-gradient(145deg, #1b2230, #6a8ba7)",
  "linear-gradient(145deg, #463112, #d0a13c)",
  "linear-gradient(145deg, #103348, #53a7bf)",
  "linear-gradient(145deg, #20191c, #7e2026)",
];
const CATALOG_BADGE_BY_CATEGORY = {
  slot: "สล็อต",
  live: "ไลฟ์",
  fishing: "ยิงปลา",
  card: "โต๊ะ",
  lotto: "หวย",
  sport: "⚽ กีฬา",
  other: "ฮิต",
};

// Admin per-vendor badge (from OroPlay settings) -> Thai label. Overrides the
// default category badge when the admin has tagged the provider.
const CATALOG_ADMIN_BADGE_TH = { hit: "🔥 ฮิต", "new": "🆕 ใหม่", event: "🎉 กิจกรรม" };

function normalizeCatalogGame(item, index) {
  const category = String(item.category || "other").toLowerCase();
  const thumb = String(item.thumbnail || "").trim();
  const adminBadge = CATALOG_ADMIN_BADGE_TH[String(item.badge || "").toLowerCase()] || "";
  return {
    name: item.gameName || item.gameCode || "-",
    category: CATALOG_CATEGORY_TH[category] || "เกมโปรด",
    rawCategory: category,
    provider: item.provider || item.vendorCode || "",
    vendorCode: item.vendorCode || "",
    gameCode: item.gameCode || "",
    // Real game art from OroPlay (skip the placeholder svg).
    thumbnail: thumb && !thumb.includes("game-art.svg") ? thumb : "",
    // Admin-uploaded provider cover (fallback when the real art fails to load).
    vendorCover: String(item.vendorCover || "").trim(),
    // Admin-uploaded provider logo (shown on the lobby vendor rail).
    vendorLogo: String(item.vendorLogo || "").trim(),
    allLogo: String(item.allLogo || "").trim(),
    // Admin vendor badge wins; else "เกมใหม่" for new; else category default.
    badge: adminBadge || (item.isNew ? "เกมใหม่" : (CATALOG_BADGE_BY_CATEGORY[category] || "ฮิต")),
    adminBadge, // set when the provider is admin-tagged (for optional styling)
    underMaintenance: Boolean(item.underMaintenance),
    bg: CATALOG_CARD_GRADIENTS[index % CATALOG_CARD_GRADIENTS.length],
  };
}

async function loadCatalog(silent = false, attempt = 0) {
  try {
    const data = await apiGet("/games/catalog");
    const list = asArray(data)
      .filter((item) => item && item.gameCode)
      .map(normalizeCatalogGame);
    if (list.length) {
      state.catalogGames = list;
      // Replace the mock game list so all home-v2 sections use real games.
      mock.games = list;
      // Always re-render once real games are loaded so the lobby reflects the DB.
      render();
      return;
    }
  } catch (_error) {
    // Keep the existing mock.games fallback if the catalog is unavailable.
  }
  // The first paint uses the mock list (no thumbnails). If the catalog fetch
  // failed or came back empty, retry a couple of times so real game art appears
  // without the member having to reload the page.
  if (attempt < 2) {
    window.setTimeout(() => { loadCatalog(true, attempt + 1); }, 1500 * (attempt + 1));
  }
  if (!silent) render();
}
// Load the admin-curated home game sections (เกมมาแรง/แนะนำ/ฯลฯ). Each section
// already contains resolved real games (name/provider/thumbnail) from the API.
async function loadFeaturedSections(silent = false) {
  try {
    const res = await fetch(`${API_BASE_URL}/site/featured-sections`, {
      headers: { Accept: "application/json", "X-Site-Code": "PG77" },
    });
    const payload = await res.json().catch(() => null);
    if (payload && payload.success && payload.data) {
      const sections = Array.isArray(payload.data.sections) ? payload.data.sections : [];
      state.featuredSections = sections.map((s) => ({
        id: s.id,
        name: s.name,
        icon: s.icon || "🎮",
        lobbyCategory: String(s.lobbyCategory || "").trim(),
        games: (Array.isArray(s.games) ? s.games : []).map((g, i) => normalizeCatalogGame({
          gameName: g.gameName, gameCode: g.gameCode, vendorCode: g.vendorCode,
          provider: g.provider, category: g.category, thumbnail: g.thumbnail, badge: g.badge,
          vendorCover: g.vendorCover,
        }, i)),
      })).filter((s) => s.games.length > 0 || s.lobbyCategory);
      if (!silent) render();
      return;
    }
  } catch (_error) { /* keep previous */ }
  if (!silent) render();
}

function overlayVisible() { return state.drawerOpen || Boolean(state.activeModal) || state.newsOpen; }
function currentGames() { const query = state.search.trim().toLowerCase(); return mock.games.filter((game) => game.category === state.activeCategory && (!query || `${game.name} ${game.provider}`.toLowerCase().includes(query))); }
function nowText() { const now = new Date(); const pad = (value) => String(value).padStart(2, "0"); return `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`; }
function transactionRef(prefix) { return `${prefix}-${Date.now().toString().slice(-6)}`; }
function decimalTransferAmount(value) { const amount = Number(value || "0"); return Number.isFinite(amount) && amount > 0 ? (amount + 0.23).toFixed(2) : "0.00"; }
function fieldError(map, key) { const v = map && map[key]; if (!v) return ""; const msg = typeof v === "string" ? v : "กรุณากรอกข้อมูล"; return `<div class="validation">${text(msg)}</div>`; }
// Class added to a field wrapper when it has an error (turns the input red).
function fieldInvalidClass(map, key) { return map && map[key] ? " field-invalid" : ""; }
function validationText(message) { return message ? `<div class="validation">${text(message)}</div>` : ""; }
function resultCardHtml(title, rows, options = {}) {
  const tone = options.tone || "success";
  const message = options.message ? `<div class="helper-text result-message">${text(options.message)}</div>` : "";
  return `<div class="result-card ${text(tone)}"><div class="result-card-head"><div class="success-icon small">${tone === "error" ? "!" : "✓"}</div><div><div class="menu-title">${text(title)}</div>${message}</div></div>${transactionSummaryRows(null, rows)}</div>`;
}
function loginErrors() {
  return !state.form.loginPhone.trim() || !state.form.loginPassword.trim() ? { api: "กรุณากรอกข้อมูล" } : {};
}

function applyDemoMemberState() {
  state.member = { ...DEMO_MEMBER_PROFILE };
  mock.user.username = DEMO_MEMBER_PROFILE.username;
  mock.user.ranking = DEMO_MEMBER_PROFILE.ranking;
  mock.user.level = DEMO_MEMBER_PROFILE.ranking;
  mock.user.balance = DEMO_MEMBER_PROFILE.balance;
  mock.user.creditDisplay = DEMO_MEMBER_PROFILE.balance;
  mock.user.turnoverCurrent = DEMO_MEMBER_PROFILE.balance;
  mock.user.diamonds = DEMO_MEMBER_PROFILE.points;
  mock.walletQuickMenu.balance = DEMO_MEMBER_PROFILE.balance;
  mock.walletQuickMenu.diamond = DEMO_MEMBER_PROFILE.points;
  mock.walletQuickMenu.turnoverCurrent = DEMO_MEMBER_PROFILE.balance;
  mock.depositWithdrawData.balance = DEMO_MEMBER_PROFILE.balance;
  mock.shop.pointBalance = DEMO_MEMBER_PROFILE.points;
  mock.randomBoxes.pointBalance = DEMO_MEMBER_PROFILE.points;
  mock.wheel.balance = DEMO_MEMBER_PROFILE.points;
  state.shopPointBalance = DEMO_MEMBER_PROFILE.points;
  state.depositHistory = [...mock.history.deposits];
  state.withdrawHistory = [...mock.history.withdraws];
  state.bonusHistory = [...mock.history.bonus];
}

function completeDemoLogin(message = "เข้าสู่ระบบสำเร็จ") {
  saveAuth();
  state.loggedIn = true;
  applyDemoMemberState();
  state.drawerOpen = false;
  state.activeModal = "";
  state.errors.login = {};
  state.form.loginPassword = "";
  addToast(message);
  forceFullRerenderAfterLogin();
}
function registerMethodLabel(method = state.registerMethod) {
  return ({ phone: "เบอร์โทรศัพท์", line: "LINE", telegram: "Telegram", email: "Email" })[method] || "ยังไม่ได้เลือก";
}
function registerIdentityValue() {
  if (state.registerMethod === "phone") return state.form.registerPhone.trim();
  if (state.registerMethod === "email") return state.form.registerEmail.trim();
  if (state.registerMethod === "line") return state.registerLineConnected ? "LINE mock connected" : "";
  if (state.registerMethod === "telegram") return state.registerTelegramConnected ? "Telegram mock connected" : "";
  return "";
}
function registerStepErrors(step = state.registerStep) {
  const errors = {};
  if (step === 1) {
    if (!state.registerMethod) errors.method = "กรุณาเลือกวิธีสมัคร";
  }
  if (step === 2) {
    if (state.registerMethod === "phone") {
      const phone = state.form.registerPhone.replace(/[\s-]/g, "");
      if (!phone) errors.phone = "กรุณากรอกเบอร์โทรศัพท์";
      else if (!/^0[0-9]{9}$/.test(phone)) errors.phone = "เบอร์โทรต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0";
    }
    if (state.registerMethod === "email") {
      const email = state.form.registerEmail.trim();
      if (!email) errors.email = "กรุณากรอก Email";
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "รูปแบบ Email ไม่ถูกต้อง";
    }
    if (state.registerMethod === "line" && !state.registerLineConnected) errors.line = "กรุณาเชื่อมต่อ LINE mock";
    if (state.registerMethod === "telegram" && !state.registerTelegramConnected) errors.telegram = "กรุณาเชื่อมต่อ Telegram mock";
    if (!state.form.registerPassword.trim()) errors.password = "กรุณากรอกรหัสผ่าน";
    if (!state.form.registerConfirmPassword.trim()) errors.confirmPassword = "กรุณายืนยันรหัสผ่าน";
    else if (state.form.registerPassword !== state.form.registerConfirmPassword) errors.confirmPassword = "รหัสผ่านไม่ตรงกัน";
  }
  if (step === 3) {
    if (!state.form.registerBank.trim()) errors.bank = "กรุณาเลือกธนาคาร";
    const account = state.form.registerAccount.replace(/[\s-]/g, "");
    if (!account) errors.account = "กรุณากรอกเลขบัญชีธนาคาร";
    else if (!/^[0-9]{10,15}$/.test(account)) errors.account = "เลขบัญชีต้องเป็นตัวเลข 10-15 หลัก";
    const name = state.form.registerName.trim().replace(/\s+/g, " ");
    if (!name) errors.name = "กรุณากรอกชื่อ - นามสกุล";
    else if (/[0-9]/.test(name) || !/^[\u0E00-\u0E7Fa-zA-Z]+(?:\s[\u0E00-\u0E7Fa-zA-Z]+)+$/.test(name)) errors.name = "กรอกชื่อ-นามสกุลจริง (ตัวอักษร เว้นวรรคระหว่างชื่อกับนามสกุล)";
    if (!state.form.registerSource.trim()) errors.source = "กรุณาเลือกช่องทางที่รู้จักเรา";
    if (!state.form.registerAccepted) errors.accepted = "กรุณายอมรับเงื่อนไข";
  }
  return errors;
}
function registerErrors() { return { ...registerStepErrors(1), ...registerStepErrors(2), ...registerStepErrors(3) }; }
function resetRegisterWizard() { state.registerStep = 1; state.registerMethod = ""; state.registerLineConnected = false; state.registerTelegramConnected = false; state.errors.register = {}; }
function setModal(name) { state.activeModal = name; render(); }
function closeModal() { if (state.activeModal === "telegram-otp") { state.telegramOtp = null; try { localStorage.removeItem("pg77_tg_otp"); } catch (_e) {} } if (state.activeModal === "recovery") { state.recovery = {}; if (recoveryPollTimer) clearInterval(recoveryPollTimer); } state.activeModal = ""; state.newsOpen = false; state.sharePopupOpen = false; state.checkinCelebration = null; state.promotionDetailId = ""; state.commissionDetailId = ""; state.selectedNotificationId = ""; state.revenueView = "main"; state.revenueMetricType = "deposit"; state.modalTabs.revenueMetric = "overview"; state.modalTabs.depositView = "main"; state.modalTabs.freebies = "credits"; state.modalTabs.shop = "rewards"; state.modalTabs.provider = "ทั้งหมด"; state.selectedProviderId = ""; state.selectedBoxReward = ""; state.boxOpening = false; state.couponSubmitted = false; state.wheelSubmitted = false; state.wheelSpinning = false; state.form.slipUploaded = false; state.form.slipImageData = ""; state.form.slipDate = ""; state.form.slipTime = ""; state.form.slipAmount = ""; state.form.slipBaht = ""; state.form.slipSatang = ""; state.errors.shopCredit = ""; state.errors.shopCash = ""; render(); }
function closeDrawer() { state.drawerOpen = false; render(); }
function openAuth(tab) { state.drawerOpen = false; state.modalTabs.auth = tab; if (tab === "register" && state.activeModal !== "auth") resetRegisterWizard(); setModal("auth"); }
function requireLogin(action) { if (state.loggedIn) { action(); return; } addToast("กรุณาเข้าสู่ระบบก่อน"); openAuth("login"); }
function requireLoginModal(name, beforeOpen) {
  requireLogin(() => {
    if (beforeOpen) beforeOpen();
    setModal(name);
  });
}
async function checkApiHealth(silent = false) {
  state.apiStatus = "checking";
  state.apiMessage = "กำลังตรวจ Backend...";
  if (!silent && !skipNonEssentialAutoRefresh()) render();
  else updateApiStatusPills();
  try {
    await apiRequest("GET", "/health", null, { auth: false });
    state.apiStatus = "online";
    state.apiMessage = "Backend พร้อมใช้งาน";
  } catch (error) {
    state.apiStatus = "offline";
    state.apiMessage = apiErrorMessage(error);
  }
  updateApiStatusPills();
}
async function loadPromotions(silent = false) {
  state.loading.promotions = true;
  if (!silent) render();
  try {
    const data = await apiGet("/promotions");
    syncPromotions(data);
  } catch (error) {
    state.apiMessage = apiErrorMessage(error);
    syncPromotions([]);
    if (!silent) addToast(state.apiMessage);
  }
  state.loading.promotions = false;
  if (!silent) render();
}
async function loadProviders() {
  if (!state.loggedIn || state.loading.providers) return;
  if (!getAuthHeaders().Authorization) {
    window.location.assign("/member/games");
    return;
  }
  state.loading.providers = true;
  render();
  try {
    const data = await apiGet("/game/providers");
    syncProviders(data);
  } catch (error) {
    state.apiMessage = apiErrorMessage(error);
    syncProviders([]);
    if (!isAuthExpiredError(error)) addToast(state.apiMessage);
  }
  state.loading.providers = false;
  render();
}
async function loadProviderGames(providerCode) {
  if (!state.loggedIn || !providerCode || state.loading.providerGames) return;
  state.loading.providerGames = true;
  render();
  try {
    const data = await apiGet(`/game/providers/${encodeURIComponent(providerCode)}/games`);
    syncProviderGames(providerCode, data);
  } catch (error) {
    state.apiMessage = apiErrorMessage(error);
    syncProviderGames(providerCode, []);
    if (!isAuthExpiredError(error)) addToast(state.apiMessage);
  }
  state.loading.providerGames = false;
  render();
}
async function loadDeposits(silent = false) {
  if (!state.loggedIn) return false;
  state.loading.deposits = true;
  if (!silent) render();
  try {
    const data = await apiGet("/deposits");
    state.depositHistory = asArray(data).map(normalizeDeposit);
    state.loading.deposits = false;
    if (!silent) render();
    return true;
  } catch (error) {
    state.apiMessage = apiErrorMessage(error);
    if (!isAuthExpiredError(error) && !silent) addToast(state.apiMessage);
    state.depositHistory = [];
  }
  state.loading.deposits = false;
  if (!silent) render();
  return false;
}
async function loadGameHistory(silent = false) {
  if (!state.loggedIn) return false;
  state.loading.gameHistory = true;
  if (!silent) render();
  try {
    const data = await apiGet("/game/bet-history/mock");
    state.gameHistory = asArray(data).map(normalizeGameHistory);
    state.loading.gameHistory = false;
    if (!silent) render();
    return true;
  } catch (error) {
    state.apiMessage = apiErrorMessage(error);
    if (!isAuthExpiredError(error) && !silent) addToast(state.apiMessage);
    state.gameHistory = [];
  }
  state.loading.gameHistory = false;
  if (!silent) render();
  return false;
}
async function loadWithdrawals(silent = false) {
  if (!state.loggedIn) return false;
  state.loading.withdrawals = true;
  if (!silent) render();
  try {
    const data = await apiGet("/withdrawals");
    state.withdrawHistory = asArray(data).map(normalizeWithdraw);
    state.loading.withdrawals = false;
    if (!silent) render();
    return true;
  } catch (error) {
    state.apiMessage = apiErrorMessage(error);
    if (!isAuthExpiredError(error) && !silent) addToast(state.apiMessage);
    state.withdrawHistory = [];
  }
  state.loading.withdrawals = false;
  if (!silent) render();
  return false;
}
async function loadCurrentUser() {
  if (!state.loggedIn) return;
  const data = await apiGet("/me");
  syncMemberToMock({ user: extractUserData(data) });
}
// Silently pull back any credit still sitting in OroPlay (e.g. the member
// closed the game tab without pressing the settle button). This makes the
// wallet feel seamless — the balance is always the real spendable amount,
// the member never has to think about "moving credit". Safe & idempotent:
// if there is nothing to settle the API returns 0.00 and nothing happens.
let autoSettleInFlight = false;
// Pull the member's remaining credit out of OroPlay back into the wallet. This
// reflects what actually happened in the game (e.g. 2000 in, lost 100 -> 1900
// back). Safe & idempotent: returns 0.00 when nothing is parked. Returns the
// amount recovered (number).
async function autoSettleLiveCredit() {
  if (!state.loggedIn || autoSettleInFlight) return 0;
  autoSettleInFlight = true;
  try {
    const data = await apiPost("/games/settle", {});
    return Number(data && data.returned) || 0;
  } catch (_error) {
    /* settle disabled (mock) or no live credit — ignore silently */
    return 0;
  } finally {
    autoSettleInFlight = false;
  }
}

async function loadWallet() {
  if (!state.loggedIn) return;
  // NOTE: settle is NEVER triggered automatically anymore. Auto-settle on
  // tab focus/visibility was unreliable — the browser cannot tell "closed the
  // game" from "briefly switched tabs", so it kept pulling the just-deposited
  // credit out of OroPlay mid-play, leaving the game showing 0 / "insufficient".
  // Credit is now returned ONLY when the member presses the explicit
  // "ดึงเครดิตกลับ" button (settleLiveGameNow). So loadWallet just reads the
  // wallet — during active play the game keeps the credit.
  const data = await apiGet("/wallet");
  syncMemberToMock({ wallet: data.wallet || data });
  await refreshTurnoverDisplay();
}

// Load and display the wallet balance. Kept as a distinct name for the launch
// path; identical to loadWallet now that neither settles automatically.
async function refreshWalletBalanceOnly() {
  return loadWallet();
}

async function refreshTurnoverDisplay() {
  try {
    const t = await apiGet("/wallet/turnover");
    if (t && t.requiredTotal !== undefined) {
      const required = Number(t.requiredTotal) || 0;
      const current = Number(t.currentTotal) || 0;
      mock.user.turnoverCurrent = current;
      mock.user.turnoverTarget = required;
      if (mock.walletQuickMenu) {
        mock.walletQuickMenu.turnoverCurrent = current;
        mock.walletQuickMenu.turnoverTarget = required;
      }
      // Track which promotion the member currently has an ACTIVE turnover for,
      // so its card button locks ("รับแล้ว") while other cards stay clickable
      // (they just show a "you already have a promo" toast on click).
      const reqs = Array.isArray(t.requirements) ? t.requirements : [];
      const activePromo = reqs.find((r) => r && r.status === "active" && r.promotionId);
      state.activePromotionId = activePromo ? activePromo.promotionId : "";
      state.hasActivePromotion = Boolean(activePromo);
    }
  } catch (error) {
    /* turnover is optional; ignore if unavailable */
  }
}
async function loadBankAccounts(silent = false) {
  if (!state.loggedIn) return false;
  if (!silent) { state.loading.bankAccounts = true; render(); }
  try {
    const data = await apiGet("/bank-accounts");
    syncBankAccounts(data);
    state.loading.bankAccounts = false;
    if (!silent) render();
    return true;
  } catch (error) {
    state.apiMessage = apiErrorMessage(error);
    if (!isAuthExpiredError(error) && !silent) addToast(state.apiMessage);
    syncBankAccounts([]);
  }
  state.loading.bankAccounts = false;
  if (!silent) render();
  return false;
}
async function loadMemberData(silent = false) {
  if (!state.loggedIn) return;
  if (!silent) { state.loading.member = true; render(); }
  if (localStorage.getItem(DEMO_LOGIN_STORAGE_KEY) === "true" && !localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)) {
    applyDemoMemberState();
    state.loading.member = false;
    if (!silent) render();
    return;
  }
  try {
    await Promise.all([loadCurrentUser(), loadWallet(), loadBankAccounts(true)]);
  } catch (error) {
    state.apiMessage = apiErrorMessage(error);
    if (!isAuthExpiredError(error)) addToast(state.apiMessage);
  }
  state.loading.member = false;
  if (!silent) render();
}
async function refreshWallet() {
  if (!state.loggedIn || state.loading.walletRefresh) return;
  state.loading.walletRefresh = true;
  render();
  try {
    // The ↻ button next to the balance is the member's manual "pull my credit
    // back from the game" action. Settle first (safe/idempotent: returns 0 when
    // nothing is parked in OroPlay), then load the fresh wallet. This is the
    // ONLY place credit is pulled back — there is no auto-settle — so the game
    // keeps the credit until the member taps this refresh button.
    const returned = await autoSettleLiveCredit();
    if (returned > 0) {
      state.liveGame = null; // live session ended, clear the flag
      addToast(`ดึงเครดิตกลับเข้ากระเป๋าแล้ว ฿${returned.toFixed(2)}`);
    } else {
      addToast("รีเฟรชกระเป๋าสำเร็จ");
    }
    await loadWallet();
  } catch (error) {
    state.apiMessage = apiErrorMessage(error);
    if (!isAuthExpiredError(error)) addToast(state.apiMessage);
  }
  state.loading.walletRefresh = false;
  render();
}
async function refreshProfileBankAccounts() {
  if (!state.loggedIn || state.loading.profileRefresh) return;
  state.loading.profileRefresh = true;
  render();
  const [userResult, bankResult] = await Promise.allSettled([loadCurrentUser(), loadBankAccounts(true)]);
  if (userResult.status === "fulfilled" && bankResult.status === "fulfilled" && bankResult.value) {
    addToast("รีเฟรชโปรไฟล์สำเร็จ");
  } else {
    const error = userResult.status === "rejected" ? userResult.reason : null;
    if (error) state.apiMessage = apiErrorMessage(error);
    if (!error || !isAuthExpiredError(error)) addToast(state.apiMessage || "โหลดข้อมูลโปรไฟล์ไม่สำเร็จ");
  }
  state.loading.profileRefresh = false;
  render();
}
async function refreshHistory() {
  if (!state.loggedIn || state.loading.historyRefresh) return;
  state.loading.historyRefresh = true;
  render();
  const [depositsOk, withdrawalsOk, gamesOk] = await Promise.all([loadDeposits(true), loadWithdrawals(true), loadGameHistory(true)]);
  state.loading.historyRefresh = false;
  if (depositsOk && withdrawalsOk && gamesOk) addToast("รีเฟรชประวัติสำเร็จ");
  else addToast(state.apiMessage || "โหลดประวัติไม่สำเร็จ");
  render();
}
// คัดลอกแบบทนทาน: ลอง Clipboard API ก่อน ถ้าไม่ได้ (insecure context / permission)
// ค่อย fallback ไป execCommand('copy') ที่ทำงานได้ทุกเบราว์เซอร์
function copyToClipboardRobust(textValue) {
  return new Promise((resolve) => {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(textValue).then(() => resolve(true)).catch(() => resolve(fallbackCopy(textValue)));
      return;
    }
    resolve(fallbackCopy(textValue));
  });
}
function fallbackCopy(textValue) {
  try {
    const ta = document.createElement("textarea");
    ta.value = textValue;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, textValue.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch (_e) { return false; }
}
function copyTextToClipboard(value, message) {
  const textValue = String(value || "").trim();
  if (!textValue || textValue === "-") {
    addToast("ไม่มีข้อมูลให้คัดลอก");
    return;
  }
  copyToClipboardRobust(textValue).then((ok) => {
    addToast(ok ? message : "คัดลอกไม่สำเร็จ กรุณากดค้างเพื่อคัดลอก");
  });
}
// คัดลอกเลขบัญชีฝาก — เรียกตรงจากปุ่มในการ์ด (onclick) เพราะปุ่มอยู่ในการ์ดที่มี
// data-action="select-deposit-account" และต้อง stopPropagation กันไม่ให้ไปเลือก
// การ์ด ซึ่งทำให้ event ไม่ถึง delegated handler ที่ document. จึงคัดลอกเองตรงนี้.
window.pg77CopyAccount = function (accountId) {
  try {
    const pool = (typeof depositAccountPool === "function") ? depositAccountPool() : [];
    const account = pool.find((item) => item.id === accountId) || null;
    const number = account ? String(account.number || account.masked || "").replace(/[^0-9]/g, "") : "";
    if (!number) { addToast("ไม่มีบัญชีที่สามารถทำรายการได้ในตอนนี้"); return; }
    copyToClipboardRobust(number).then((ok) => {
      addToast(ok ? ("คัดลอกเลขบัญชีแล้ว: " + number) : "คัดลอกไม่สำเร็จ กรุณากดค้างที่เลขบัญชีเพื่อคัดลอก");
    });
  } catch (_e) { addToast("คัดลอกไม่สำเร็จ"); }
};
async function submitLogin(phone, password) {
  if (state.loading.login) return;
  state.loading.login = true;
  state.errors.login = {};
  render();
  if (!String(phone || "").trim() || !String(password || "").trim()) {
    state.errors.login = { api: "กรุณากรอกข้อมูล" };
    state.loading.login = false;
    render();
    return;
  }
  try {
    const data = await apiRequest("POST", "/auth/login", { phone: String(phone).trim(), password }, { auth: false });
    const token = extractAuthToken(data);
    if (!token) throw new Error("API ไม่ได้ส่ง token กลับมา");
    saveAuth(token);
    state.loggedIn = true;
    syncMemberToMock({ user: extractUserData(data), wallet: data.wallet || {} });
    await Promise.all([loadCurrentUser(), loadWallet(), loadBankAccounts(true)]);
    state.drawerOpen = false;
    state.activeModal = "";
    state.errors.login = {};
    state.form.loginPassword = "";
    addToast("เข้าสู่ระบบสำเร็จ");
    // หลังล็อกอิน: บังคับรีเฟรชหน้า 1 รอบให้สมบูรณ์ — โหลด banner/โลโก้/เมนูจริง
    // (siteConfig) + ค่ายเกม แล้ว "รีเซ็ต view" ด้วยการล้าง render cache +
    // renderNow. แก้อาการ banner เดโมค้าง และปุ่มกดไม่ติดจนกว่าจะรีเฟรชเอง.
    forceFullRerenderAfterLogin();
    return;
  } catch (error) {
    clearAuth();
    state.loggedIn = false;
    state.errors.login = { api: apiErrorMessage(error) };
  }
  state.loading.login = false;
  render();
}

// One-shot post-login refresh. We do a single, guaranteed page reload right
// after a successful login so the member lands on a fully-hydrated home (real
// banners/logo/menus + working buttons) exactly as if they had refreshed once
// themselves. A sessionStorage flag prevents any reload loop: it is set just
// before reloading and consumed on the next boot.
async function forceFullRerenderAfterLogin() {
  state.loading.login = false;
  // Immediate soft repaint so the UI switches to the member layout instantly
  // (the reload below then finishes the hydration cleanly).
  invalidateRenderCache();
  renderNow();
  try {
    // Prefetch real banners/menus + providers so the post-reload paint is instant.
    await Promise.allSettled([
      (typeof loadSiteConfig === "function" ? loadSiteConfig() : Promise.resolve()),
      (typeof loadProviders === "function" ? loadProviders() : Promise.resolve()),
    ]);
  } catch (_e) { /* best-effort */ }
  // Guaranteed single reset: reload once (guarded so it never loops).
  try {
    if (!sessionStorage.getItem("pg77_post_login_reloaded")) {
      sessionStorage.setItem("pg77_post_login_reloaded", "1");
      window.location.reload();
      return;
    }
  } catch (_e) { /* sessionStorage unavailable -> just repaint */ }
  invalidateRenderCache();
  renderNow();
}

// Drop the diff cache so the next renderNow() always rewrites the DOM. Used
// after login (and anywhere a guaranteed full repaint is required).
function invalidateRenderCache() {
  _lastAppHtml = "";
  _lastOverlayHtml = "";
}
// Load the tenant's public auth config (which sign-up / login methods are on).
// Drives the OTP steps in the register/login modals. Silent + best-effort.
async function loadAuthConfig() {
  try {
    const data = await apiRequest("GET", "/public/auth/config", null, { auth: false });
    state.authConfig = data && (data.data || data);
  } catch (_error) {
    // Default to the simplest working config if it can't be loaded.
    state.authConfig = {
      phoneSignup: { enabled: true, otpMode: "DISABLED" },
      phoneLogin: { mode: "PASSWORD" },
      providers: { google: false, line: false, telegram: false },
    };
  }
  render();
}

function signupOtpRequired() {
  return Boolean(state.authConfig && state.authConfig.phoneSignup && state.authConfig.phoneSignup.otpMode === "REQUIRED");
}

// --- Telegram login (Login Widget) ---------------------------------------
// Telegram's widget calls a global callback with the signed auth payload. We
// forward that payload to the backend which verifies the HMAC with the bot
// token and returns a member session.
// Submit the complete-profile form (phone + bank) for a social account.
async function submitCompleteProfile() {
  const cp = state.completeProfile || {};
  const phone = String(state.form.cpPhone || "").trim();
  const bank = String(state.form.cpBank || "").trim();
  const account = String(state.form.cpAccount || "").trim();
  const name = String(state.form.cpName || "").trim();
  const errs = {};
  if (phone.length < 6) errs.cpPhone = "เบอร์โทรศัพท์ไม่ถูกต้อง";
  if (!bank) errs.cpBank = "กรุณาเลือกธนาคาร";
  if (!account) errs.cpAccount = "กรุณากรอกเลขบัญชี";
  if (!name) errs.cpName = "กรุณากรอกชื่อบัญชี";
  if (Object.keys(errs).length) { state.completeProfile = { ...cp, errors: errs }; render(); return; }
  if (state.loading.completeProfile) return;
  state.loading.completeProfile = true;
  state.completeProfile = { ...cp, errors: {} };
  render();
  try {
    const data = await apiRequest("POST", "/member/complete-profile", {
      phone, bank_code: bank, bank_account_number: account, bank_account_name: name,
    });
    syncMemberToMock({ user: extractUserData(data), wallet: data.wallet || {} });
    await Promise.all([loadCurrentUser(), loadBankAccounts(true)]);
    const resumeFeature = cp.returnFeature || "";
    state.completeProfile = null;
    state.activeModal = "";
    addToast("✅ บันทึกข้อมูลบัญชีแล้ว พร้อมใช้บริการ");
    render();
    // Resume the action the member was trying to do before the gate.
    resumeAfterProfile(resumeFeature);
    return;
  } catch (error) {
    const mapped = {};
    const fe = error && error.errors && error.errors.fieldErrors;
    if (fe) {
      if (fe.phone) mapped.cpPhone = "เบอร์โทรศัพท์ไม่ถูกต้อง";
      if (fe.bank_code) mapped.cpBank = "กรุณาเลือกธนาคาร";
      if (fe.bank_account_number) mapped.cpAccount = "เลขบัญชีไม่ถูกต้อง";
      if (fe.bank_account_name) mapped.cpName = "กรุณากรอกชื่อบัญชี";
    }
    state.completeProfile = { ...cp, errors: mapped };
    addToast("❌ " + apiErrorMessage(error));
  }
  state.loading.completeProfile = false;
  render();
}

// Send a Telegram password-recovery link.
let recoveryPollTimer = null;
// Start Telegram-OTP recovery: open the bot, poll until the code is sent.
async function sendRecoveryLink() {
  const identifier = String(state.form.recoveryIdentifier || "").trim();
  if (!identifier) { addToast("กรุณากรอกเบอร์หรือชื่อผู้ใช้"); return; }
  if (state.loading.recovery) return;
  state.loading.recovery = true;
  render();
  try {
    const data = await apiRequest("POST", "/auth/recovery/telegram/start", { identifier }, { auth: false });
    state.recovery = { sessionId: data.sessionId, botUrl: data.botUrl, phase: "start" };
    window.open(data.botUrl, "_blank", "noopener");
    pollRecoveryStatus();
  } catch (error) {
    addToast("❌ " + apiErrorMessage(error));
  }
  state.loading.recovery = false;
  render();
}

function pollRecoveryStatus() {
  if (recoveryPollTimer) clearInterval(recoveryPollTimer);
  recoveryPollTimer = setInterval(async () => {
    const r = state.recovery;
    if (!r || !r.sessionId || state.activeModal !== "recovery") { clearInterval(recoveryPollTimer); return; }
    try {
      const st = await apiRequest("GET", `/auth/recovery/telegram/status?sessionId=${encodeURIComponent(r.sessionId)}`, null, { auth: false });
      if (st.expired) { state.recovery = { ...r, phase: "expired" }; clearInterval(recoveryPollTimer); render(); return; }
      if (st.codeSent && r.phase !== "code") { state.recovery = { ...r, phase: "code" }; render(); }
    } catch (_e) {}
  }, 2000);
}

// Verify recovery OTP + set the new password.
async function submitRecoveryReset() {
  const r = state.recovery;
  if (!r || !r.sessionId) return;
  const code = String(state.form.recoveryCode || "").trim();
  const p1 = String(state.form.recoveryNewPass1 || "");
  const p2 = String(state.form.recoveryNewPass2 || "");
  if (!code) { addToast("กรุณากรอกรหัส OTP"); return; }
  if (p1.length < 6) { addToast("รหัสผ่านใหม่อย่างน้อย 6 ตัว"); return; }
  if (p1 !== p2) { addToast("รหัสผ่านไม่ตรงกัน"); return; }
  if (state.loading.recovery) return;
  state.loading.recovery = true;
  render();
  try {
    await apiRequest("POST", "/auth/recovery/telegram/verify", { sessionId: r.sessionId, code, newPassword: p1 }, { auth: false });
    if (recoveryPollTimer) clearInterval(recoveryPollTimer);
    state.recovery = { done: true };
    state.form.recoveryCode = "";
    state.form.recoveryNewPass1 = "";
    state.form.recoveryNewPass2 = "";
    addToast("✅ ตั้งรหัสผ่านใหม่สำเร็จ");
  } catch (error) {
    addToast("❌ " + apiErrorMessage(error));
  }
  state.loading.recovery = false;
  render();
}

// Submit a new password from the reset-password page (token+uid come from the URL).
async function submitResetPassword() {
  const rp = state.resetPassword || {};
  const p1 = String(state.form.resetPassword1 || "");
  const p2 = String(state.form.resetPassword2 || "");
  if (p1.length < 6) { state.resetPassword = { ...rp, error: "รหัสผ่านต้องมีอย่างน้อย 6 ตัว" }; render(); return; }
  if (p1 !== p2) { state.resetPassword = { ...rp, error: "รหัสผ่านไม่ตรงกัน" }; render(); return; }
  if (state.loading.resetPassword) return;
  state.loading.resetPassword = true;
  state.resetPassword = { ...rp, error: "" };
  render();
  try {
    await apiRequest("POST", "/auth/recovery/password/reset", { userId: rp.uid, token: rp.token, newPassword: p1 }, { auth: false });
    state.resetPassword = { ...rp, done: true };
    state.form.resetPassword1 = "";
    state.form.resetPassword2 = "";
  } catch (error) {
    state.resetPassword = { ...rp, error: apiErrorMessage(error) };
  }
  state.loading.resetPassword = false;
  render();
}

// --- Telegram deep-link OTP login -----------------------------------------
// Flow: start -> open the bot deep link (user presses START) -> the bot DMs an
// OTP -> user enters it here -> verify -> logged in. No widget, no CSP issues.
let telegramOtpPollTimer = null;
async function startTelegramLogin() {
  if (state.loading.telegramLogin) return;
  state.loading.telegramLogin = true;
  render();
  try {
    const data = await apiRequest("POST", "/auth/telegram/otp/start", { purpose: "login" }, { auth: false });
    state.telegramOtp = { sessionId: data.sessionId, botUrl: data.botUrl, phase: "start", code: "" };
    // Persist so returning from the Telegram app (which may reload our tab)
    // restores the OTP modal instead of dropping the member back to home.
    try { localStorage.setItem("pg77_tg_otp", JSON.stringify(state.telegramOtp)); } catch (_e) {}
    setModal("telegram-otp");
    // Open the bot so the user can press START. On mobile this switches to the
    // Telegram app; when they come back our tab may have been reloaded — the
    // persisted session above brings the modal back.
    window.open(data.botUrl, "_blank", "noopener");
    pollTelegramOtpStatus();
  } catch (error) {
    addToast("❌ " + apiErrorMessage(error));
  }
  state.loading.telegramLogin = false;
  render();
}

// Poll whether the member has pressed START (code sent) so we can advance the UI.
function pollTelegramOtpStatus() {
  if (telegramOtpPollTimer) clearInterval(telegramOtpPollTimer);
  telegramOtpPollTimer = setInterval(async () => {
    const s = state.telegramOtp;
    if (!s || state.activeModal !== "telegram-otp") { clearInterval(telegramOtpPollTimer); return; }
    try {
      const st = await apiRequest("GET", `/auth/telegram/otp/status?sessionId=${encodeURIComponent(s.sessionId)}`, null, { auth: false });
      if (st.expired) { state.telegramOtp = { ...s, phase: "expired" }; clearInterval(telegramOtpPollTimer); render(); return; }
      if (st.codeSent && s.phase !== "code") { state.telegramOtp = { ...s, phase: "code" }; render(); }
    } catch (_e) { /* keep polling */ }
  }, 2000);
}

// Verify the OTP the member received in Telegram.
async function verifyTelegramOtp() {
  const s = state.telegramOtp;
  if (!s) { addToast("เซสชันหาย กรุณาเริ่มใหม่"); return; }
  // Read the code from state, falling back to the live DOM input in case the
  // input listener didn't sync state.form (e.g. autofill / paste on mobile).
  let code = String(state.form.telegramOtpCode || "").trim();
  if (!code) {
    const el = document.querySelector('[data-field="telegramOtpCode"]');
    code = String((el && el.value) || "").trim();
  }
  if (!code) { addToast("กรุณากรอกรหัส"); return; }
  if (state.loading.telegramVerify) return; // dedicated flag so it can't get stuck
  state.loading.telegramVerify = true;
  render();
  try {
    const data = await apiRequest("POST", "/auth/telegram/otp/verify", { sessionId: s.sessionId, code }, { auth: false });
    if (telegramOtpPollTimer) clearInterval(telegramOtpPollTimer);
    state.loading.telegramVerify = false;
    handleTelegramLoginSuccess(data);
  } catch (error) {
    const code2 = (error && error.errors && error.errors.code) || "";
    if (code2 === "no_session" || code2 === "expired" || code2 === "consumed") {
      // Session is stale (e.g. old localStorage). Reset cleanly and restart.
      if (telegramOtpPollTimer) clearInterval(telegramOtpPollTimer);
      state.telegramOtp = null;
      state.form.telegramOtpCode = "";
      try { localStorage.removeItem("pg77_tg_otp"); } catch (_e) {}
      state.loading.telegramVerify = false;
      state.loading.telegramLogin = false;
      addToast("เซสชันหมดอายุ กำลังเริ่มใหม่...");
      render();
      startTelegramLogin();
      return;
    }
    addToast("❌ " + apiErrorMessage(error));
  }
  state.loading.telegramVerify = false;
  render();
}

// Shared success handler for a Telegram login (OTP). Saves the session and, for
// brand-new accounts, forces profile completion (phone + bank) for auto deposit.
async function handleTelegramLoginSuccess(data) {
  const token = extractAuthToken(data);
  if (!token) { addToast("API ไม่ได้ส่ง token กลับมา"); return; }
  saveAuth(token);
  state.loggedIn = true;
  const userData = extractUserData(data);
  syncMemberToMock({ user: userData, wallet: data.wallet || {} });
  await Promise.all([loadCurrentUser(), loadWallet(), loadBankAccounts(true)]);
  state.drawerOpen = false;
  state.telegramOtp = null;
  try { localStorage.removeItem("pg77_tg_otp"); } catch (_e) {}
  // Progressive profiling: log in straight to the lobby. We only ask for phone +
  // bank later, when the member tries an action that actually needs it
  // (free credit, wheel, launch game, shop, deposit/withdraw, etc.) via
  // requireProfile(). This avoids friction for people just browsing.
  state.activeModal = "";
  addToast("✅ เข้าสู่ระบบด้วย Telegram สำเร็จ");
  forceFullRerenderAfterLogin();
}

// --- LINE OA entry --------------------------------------------------------
// Business flow: the "LINE" button opens our LINE Official Account (add-friend
// link). Inside the OA chat the customer taps the LINE Login link we pinned,
// which then runs the real LINE OAuth. So the on-site button just deep-links to
// the OA instead of starting OAuth directly.
//
// The OA link is admin-editable: หลังบ้าน > ตั้งค่าเว็บไซต์ > 💬 LINE (URL).
// It arrives via /site/config -> contact.lineUrl (state.siteContact.lineUrl).
// A hardcoded default keeps the button working if the admin field is empty.
const PG77_LINE_OA_URL_DEFAULT = "https://lin.ee/T3Guebw";
function pg77LineOaUrl() {
  const c = state.siteContact || {};
  const url = (c.lineUrl && String(c.lineUrl).trim()) || "";
  return url || PG77_LINE_OA_URL_DEFAULT;
}
async function startLineLogin() {
  const target = pg77LineOaUrl();
  try { window.open(target, "_blank", "noopener,noreferrer"); } catch (_e) {
    try { window.location.assign(target); } catch (_e2) {}
  }
}

// On page load, detect a LINE OAuth redirect (?code&state) and finish login.
// Returns true when a callback was handled (so init can stop early).
async function handleLineCallback() {
  const params = new URLSearchParams(location.search || "");
  const code = params.get("code");
  const stateParam = params.get("state");
  const lineError = params.get("error");
  // Only treat this as a LINE callback if we actually started one.
  let pending = false;
  try { pending = localStorage.getItem("pg77_line_pending") === "1"; } catch (_e) {}
  if (!pending || (!code && !lineError)) return false;
  try { localStorage.removeItem("pg77_line_pending"); } catch (_e) {}

  // Clean the OAuth params out of the URL so a reload doesn't re-trigger.
  const cleanUrl = location.origin + location.pathname + (location.hash || "");
  try { window.history.replaceState({}, document.title, cleanUrl); } catch (_e) {}

  if (lineError) {
    // ACCESS_DENIED = user cancelled on the consent screen; other codes are
    // real errors (INVALID_REQUEST/SERVER_ERROR/...). Show the LINE-provided
    // description when present so the member knows what went wrong.
    const desc = params.get("error_description");
    if (lineError === "ACCESS_DENIED") {
      addToast("❌ ยกเลิกการเข้าสู่ระบบด้วย LINE");
    } else {
      addToast("❌ เข้าสู่ระบบด้วย LINE ไม่สำเร็จ" + (desc ? " (" + desc + ")" : " (" + lineError + ")"));
    }
    return false;
  }
  if (!code || !stateParam) return false;

  state.loading.lineLogin = true; render();
  try {
    const data = await apiRequest("POST", "/auth/line/callback", { code, state: stateParam }, { auth: false });
    await handleLineLoginSuccess(data && (data.data || data));
  } catch (error) {
    addToast("❌ " + (apiErrorMessage(error) || "เข้าสู่ระบบด้วย LINE ไม่สำเร็จ"));
  }
  state.loading.lineLogin = false;
  render();
  return true;
}

// Shared success handler for a LINE login. Same progressive-profiling behaviour
// as Telegram: log straight into the lobby; ask for phone + bank only later when
// the member uses a feature that needs it (via requireProfile()).
async function handleLineLoginSuccess(data) {
  const token = extractAuthToken(data);
  if (!token) { addToast("API ไม่ได้ส่ง token กลับมา"); return; }
  saveAuth(token);
  state.loggedIn = true;
  const userData = extractUserData(data);
  syncMemberToMock({ user: userData, wallet: data.wallet || {} });
  await Promise.all([loadCurrentUser(), loadWallet(), loadBankAccounts(true)]);
  state.drawerOpen = false;
  state.activeModal = "";
  addToast("✅ เข้าสู่ระบบด้วย LINE สำเร็จ");
  // First-login LINE welcome bonus: celebrate the credited amount so the
  // "login ผ่าน LINE +เครดิต" campaign is visible to the member.
  const bonus = data && data.loginBonus;
  if (bonus && bonus.granted && Number(bonus.amount) > 0) {
    addToast("🎁 รับโบนัสล็อกอิน LINE +" + money(bonus.amount) + " เครดิต");
  }
  forceFullRerenderAfterLogin();
}

// --- Google Sign-In (Google Identity Services) --------------------------------
// Loads Google's GIS script once, then triggers the One-Tap / popup flow. When
// the member picks a Google account we receive an ID token (credential) which we
// POST to /auth/google; the backend verifies it and logs the member in / creates
// the account. Same progressive-profiling as LINE/Telegram (ask phone+bank later).
let _gisLoaded = false;
function loadGoogleScript() {
  return new Promise(function (resolve, reject) {
    if (_gisLoaded && window.google && window.google.accounts) return resolve();
    if (document.getElementById("gis-script")) {
      // already loading — wait for it
      var t = setInterval(function () {
        if (window.google && window.google.accounts) { clearInterval(t); _gisLoaded = true; resolve(); }
      }, 100);
      setTimeout(function () { clearInterval(t); if (!(window.google && window.google.accounts)) reject(new Error("โหลด Google ไม่สำเร็จ")); }, 8000);
      return;
    }
    var s = document.createElement("script");
    s.id = "gis-script";
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.defer = true;
    s.onload = function () { _gisLoaded = true; resolve(); };
    s.onerror = function () { reject(new Error("โหลด Google ไม่สำเร็จ")); };
    document.head.appendChild(s);
  });
}
async function startGoogleLogin() {
  if (state.loading.googleLogin) return;
  var cfg = (state.authConfig && state.authConfig.googleConfig) || null;
  var clientId = cfg && cfg.clientId;
  if (!clientId) { addToast("❌ ยังไม่ได้ตั้งค่า Google Client ID"); return; }
  state.loading.googleLogin = true; render();
  try {
    await loadGoogleScript();
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: function (resp) { onGoogleCredential(resp); },
      ux_mode: "popup",
      auto_select: false,
      cancel_on_tap_outside: true,
      use_fedcm_for_prompt: false,
    });
    // Show the official Google button immediately (a real click -> popup account
    // chooser). This is far more reliable than One-Tap, which silently fails when
    // the browser has no Google session (the "ทำไม่ได้" the owner hit).
    renderGoogleButtonFallback(clientId);
  } catch (err) {
    state.loading.googleLogin = false;
    addToast("❌ " + (apiErrorMessage(err) || "เปิด Google ไม่สำเร็จ"));
    render();
  }
}
// Fallback: render Google's official button into a small overlay so the member
// can click it (used when One-Tap is suppressed by the browser/user).
function renderGoogleButtonFallback(clientId) {
  var host = document.getElementById("google-btn-fallback");
  if (!host) {
    host = document.createElement("div");
    host.id = "google-btn-fallback";
    // Dark backdrop so it reads as a real dialog; click backdrop = cancel.
    host.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(6,8,20,.6);display:flex;align-items:center;justify-content:center";
    var card = document.createElement("div");
    card.style.cssText = "background:#fff;padding:22px 24px;border-radius:16px;box-shadow:0 24px 60px rgba(0,0,0,.5);display:flex;flex-direction:column;align-items:center;gap:12px;min-width:280px";
    var title = document.createElement("div");
    title.textContent = "เข้าสู่ระบบด้วย Google";
    title.style.cssText = "color:#17324d;font-weight:800;font-size:16px";
    var hint = document.createElement("div");
    hint.className = "g-fallback-hint";
    hint.textContent = "กดปุ่มด้านล่างเพื่อเลือกบัญชี Google ของคุณ";
    hint.style.cssText = "color:#68819f;font-size:12.5px;text-align:center";
    card.appendChild(title); card.appendChild(hint);
    var slot = document.createElement("div"); slot.id = "google-btn-slot";
    // Give the slot an explicit size so Google's renderButton iframe isn't 0x0
    // (a race where the container has no layout box yields an invisible button).
    slot.style.cssText = "min-width:260px;min-height:44px;display:flex;justify-content:center";
    card.appendChild(slot);
    var close = document.createElement("button");
    close.textContent = "ยกเลิก";
    close.style.cssText = "margin-top:2px;padding:8px 18px;border:1px solid #d9e6f5;border-radius:9px;background:#f4f8ff;color:#17324d;cursor:pointer;font-weight:600";
    close.onclick = function () { host.remove(); state.loading.googleLogin = false; render(); };
    card.appendChild(close);
    host.appendChild(card);
    host.onclick = function (e) { if (e.target === host) { host.remove(); state.loading.googleLogin = false; render(); } };
    document.body.appendChild(host);
  }
  // GIS renderButton needs the target to have a real layout box (width>0) at the
  // moment it runs, or it produces a 0x0 invisible iframe (the blank-card bug).
  // Poll until the slot has width, then render; verify it painted and retry once,
  // finally fall back to the One-Tap prompt so the member is never stuck.
  var attempts = 0;
  function tryRender() {
    var target = document.getElementById("google-btn-slot");
    if (!target) return;
    if (target.offsetWidth < 40 && attempts < 20) { attempts += 1; requestAnimationFrame(tryRender); return; }
    target.innerHTML = "";
    try {
      window.google.accounts.id.renderButton(target, { type: "standard", theme: "filled_blue", size: "large", width: 260, text: "signin_with", shape: "pill", logo_alignment: "left" });
    } catch (_e) { /* ignore */ }
    setTimeout(function () {
      var ifr = target.querySelector("iframe");
      var painted = ifr && (ifr.offsetWidth > 20 && ifr.offsetHeight > 10);
      if (painted) return;
      if (attempts < 22) { attempts += 1; requestAnimationFrame(tryRender); return; }
      // Still 0x0 after retries -> fall back to One-Tap so the user can pick an account.
      var hint = document.querySelector("#google-btn-fallback .g-fallback-hint");
      if (hint) hint.textContent = "กำลังเปิดหน้าต่างเลือกบัญชี Google...";
      try { window.google.accounts.id.prompt(); } catch (_e2) { /* ignore */ }
    }, 700);
  }
  requestAnimationFrame(function () { requestAnimationFrame(tryRender); });
}
async function onGoogleCredential(resp) {
  var credential = resp && resp.credential;
  var host = document.getElementById("google-btn-fallback");
  if (host) host.remove();
  if (!credential) { state.loading.googleLogin = false; addToast("❌ ไม่ได้รับข้อมูลจาก Google"); render(); return; }
  try {
    const data = await apiRequest("POST", "/auth/google", { credential }, { auth: false });
    await handleGoogleLoginSuccess(data && (data.data || data));
  } catch (err) {
    addToast("❌ " + (apiErrorMessage(err) || "เข้าสู่ระบบด้วย Google ไม่สำเร็จ"));
  }
  state.loading.googleLogin = false;
  render();
}
async function handleGoogleLoginSuccess(data) {
  const token = extractAuthToken(data);
  if (!token) { addToast("API ไม่ได้ส่ง token กลับมา"); return; }
  saveAuth(token);
  state.loggedIn = true;
  syncMemberToMock({ user: extractUserData(data), wallet: data.wallet || {} });
  await Promise.all([loadCurrentUser(), loadWallet(), loadBankAccounts(true)]);
  state.drawerOpen = false;
  state.activeModal = "";
  addToast("✅ เข้าสู่ระบบด้วย Google สำเร็จ");
  forceFullRerenderAfterLogin();
}

// Gate for actions that need a completed profile (phone + approved bank account).
// If the member hasn't completed it, open the complete-profile modal and return
// false so the caller can stop. Returns true when the profile is ready.
// `feature` is an optional key so the backoffice can turn gating on/off per feature.
function requireProfile(feature) {
  // Backoffice switch: state.profileGates maps feature -> boolean (default true).
  const gates = state.profileGates || {};
  const gateOn = feature ? gates[feature] !== false : true;
  if (!gateOn) return true;
  if (!memberNeedsProfile(state.member || {})) return true;
  // If they already added a bank account that is just awaiting admin approval,
  // don't reopen the (already-filled) profile form — tell them to wait instead.
  const banks = state.bankAccounts || [];
  const hasPending = Array.isArray(banks) && banks.some((b) => String(b.rawStatus || b.status || "").toLowerCase() === "pending");
  if (hasPending) {
    addToast("บัญชีของคุณกำลังรอแอดมินอนุมัติ กรุณารอสักครู่ก่อนทำรายการ");
    return false;
  }
  state.completeProfile = { returnFeature: feature || "" };
  state.activeModal = "complete-profile";
  addToast("กรอกข้อมูลบัญชีก่อนใช้บริการนี้");
  render();
  return false;
}

// After the member completes their profile, re-open whatever they were trying
// to do (deposit modal, wheel, etc). We skip the gate here since the profile was
// just completed (avoids a re-gate race if state.currentUser hasn't refreshed).
function resumeAfterProfile(feature) {
  switch (feature) {
    case "deposit":
      requireLogin(() => { state.depositEntry = "page"; state.modalTabs.deposit = "deposit"; state.modalTabs.depositView = "main"; setModal("deposit"); });
      break;
    case "withdraw":
      requireLogin(() => { state.depositEntry = "page"; state.modalTabs.deposit = "withdraw"; state.modalTabs.depositView = "main"; setModal("deposit"); });
      break;
    case "shop": setModal("shop"); break;
    // For freeCredit / wheel / checkin / coupon / launchGame the member can just
    // tap again; we don't auto-fire money/game actions to avoid surprises.
    default: break;
  }
}

// A member needs to complete their profile if the backend says so (needsProfile),
// their phone is a placeholder (tg:/tg_<id>), or they have no bank account yet.
function memberNeedsProfile(user) {
  const phone = String((user && user.phone) || "");
  if (!phone || phone.startsWith("tg:") || phone.startsWith("tg_")) return true;
  // Must have at least one APPROVED bank account: a pending (รออนุมัติ) account
  // is not enough to deposit, because the name/phone aren't verified yet.
  const banks = state.bankAccounts || [];
  const hasApproved = Array.isArray(banks) && banks.some((b) => String(b.rawStatus || b.status || "").toLowerCase() === "approved");
  return !hasApproved;
}

// Send a sign-up OTP to the phone the member entered. Shows the code entry step.
async function sendSignupOtp() {
  const phone = String(state.form.registerPhone || "").trim();
  if (phone.length < 6) {
    state.errors.register = { api: "กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง" };
    render();
    return;
  }
  if (state.loading.otpSend) return;
  state.loading.otpSend = true;
  render();
  try {
    await apiRequest("POST", "/auth/phone/register/start", { phone }, { auth: false });
    state.otp = { ...(state.otp || {}), phase: "code", phone, verified: false };
    addToast("ส่งรหัส OTP แล้ว (โหมดทดสอบใช้ 123456)");
  } catch (error) {
    state.errors.register = { api: apiErrorMessage(error) };
  }
  state.loading.otpSend = false;
  render();
}

// Verify the entered sign-up OTP code. On success mark verified so the member
// can complete registration.
async function verifySignupOtp() {
  const phone = String(state.form.registerPhone || "").trim();
  const code = String(state.form.otpCode || "").trim();
  if (!code) {
    state.errors.register = { api: "กรุณากรอกรหัส OTP" };
    render();
    return;
  }
  if (state.loading.otpVerify) return;
  state.loading.otpVerify = true;
  render();
  try {
    await apiRequest("POST", "/auth/phone/register/verify", { phone, code }, { auth: false });
    state.otp = { ...(state.otp || {}), phase: "verified", phone, verified: true };
    state.errors.register = {};
    addToast("ยืนยัน OTP สำเร็จ");
  } catch (error) {
    state.errors.register = { api: apiErrorMessage(error) };
  }
  state.loading.otpVerify = false;
  render();
}

async function submitRegisterMember() {
  if (state.loading.register) return;
  const phone = state.form.registerPhone.trim();

  // Enforce sign-up OTP when the tenant requires it: the phone must be verified
  // in this session before we submit the registration.
  if (signupOtpRequired()) {
    const verified = state.otp && state.otp.verified && state.otp.phone === phone;
    if (!verified) {
      if (!state.otp || state.otp.phase !== "code") {
        await sendSignupOtp();
      } else {
        state.errors.register = { api: "กรุณายืนยันรหัส OTP ก่อนสมัคร" };
        render();
      }
      return;
    }
  }

  state.loading.register = true;
  state.errors.register = {};
  render();
  const payload = {
    phone,
    username: phone || state.form.registerEmail.trim(),
    password: state.form.registerPassword,
    bank_code: state.form.registerBank.trim(),
    bank_account_number: state.form.registerAccount.trim(),
    bank_account_name: state.form.registerName.trim(),
    referral_source: state.form.registerSource.trim(),
    referral_code: referralCodeFromUrl(),
    accept_bonus: state.form.registerBonus !== "ไม่รับโบนัส",
    accept_terms: Boolean(state.form.registerAccepted)
  };
  try {
    const data = await apiRequest("POST", "/auth/register", payload, { auth: false });
    const token = extractAuthToken(data);
    if (!token) throw new Error("API ไม่ได้ส่ง token กลับมา");
    saveAuth(token);
    state.loggedIn = true;
    syncMemberToMock({ user: extractUserData(data), wallet: data.wallet || {} });
    await Promise.all([loadCurrentUser(), loadWallet(), loadBankAccounts(true)]);
    state.drawerOpen = false;
    state.activeModal = "";
    state.form.registerPassword = "";
    state.form.registerConfirmPassword = "";
    state.form.otpCode = "";
    state.otp = null;
    state.loading.register = false;
    addToast("สมัครสมาชิกสำเร็จ");
    forceFullRerenderAfterLogin();
    return;
  } catch (error) {
    // Map backend validation errors to the exact fields so they turn red.
    const mapped = mapRegisterServerErrors(error);
    state.errors.register = { ...mapped, api: apiErrorMessage(error) };
    // Jump the wizard to the earliest step that has an error so the member sees
    // the highlighted field.
    if (Object.keys(registerStepErrorsFrom(mapped, 1)).length) state.registerStep = 1;
    else if (Object.keys(registerStepErrorsFrom(mapped, 2)).length) state.registerStep = 2;
    else if (Object.keys(registerStepErrorsFrom(mapped, 3)).length) state.registerStep = 3;
    addToast(apiErrorMessage(error) || "ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบช่องที่เป็นสีแดง");
    state.loading.register = false;
    render();
  }
}

// Backend field name (snake_case zod) -> frontend register field key.
const REGISTER_FIELD_MAP = {
  phone: "phone",
  password: "password",
  bank_code: "bank",
  bank_account_number: "account",
  bank_account_name: "name",
  referral_source: "source",
  accept_terms: "accepted",
  username: "email",
};

// Extract per-field messages from a backend validation error (zod flatten:
// errors.fieldErrors) and translate to our field keys.
function mapRegisterServerErrors(error) {
  const out = {};
  const fe = error && error.errors && error.errors.fieldErrors;
  if (fe && typeof fe === "object") {
    for (const [serverKey, msgs] of Object.entries(fe)) {
      const key = REGISTER_FIELD_MAP[serverKey] || serverKey;
      const msg = Array.isArray(msgs) ? msgs[0] : msgs;
      if (msg) out[key] = translateFieldError(serverKey, String(msg));
    }
  }
  return out;
}

function translateFieldError(serverKey, msg) {
  const m = msg.toLowerCase();
  if (serverKey === "phone") return "เบอร์โทรศัพท์ไม่ถูกต้อง";
  if (serverKey === "password") return m.includes("6") ? "รหัสผ่านอย่างน้อย 6 ตัว" : "รหัสผ่านไม่ถูกต้อง";
  if (serverKey === "bank_code") return "กรุณาเลือกธนาคาร";
  if (serverKey === "bank_account_number") return "เลขบัญชีไม่ถูกต้อง";
  if (serverKey === "bank_account_name") return "กรุณากรอกชื่อบัญชี";
  if (serverKey === "accept_terms") return "กรุณายอมรับเงื่อนไข";
  return msg;
}

// Which of the given error keys belong to a wizard step.
function registerStepErrorsFrom(errors, step) {
  const byStep = {
    1: ["method"],
    2: ["phone", "email", "password", "confirmPassword", "line", "telegram"],
    3: ["bank", "account", "name", "source", "accepted"],
  };
  const keys = byStep[step] || [];
  const out = {};
  for (const k of keys) if (errors[k]) out[k] = errors[k];
  return out;
}
function logoutMember() {
  // Best-effort: stamp the sign-out time on the server while we still hold the
  // token (fire-and-forget; never block the local logout on it).
  try {
    if (localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)) {
      apiPost("/auth/logout").catch(() => {});
    }
  } catch (_e) {}
  clearAuth();
  state.loggedIn = false;
  state.member = {};
  state.bankAccounts = [];
  state.walletLedger = [];
  state.gameHistory = [];
  state.depositHistory = [];
  state.withdrawHistory = [];
  state.drawerOpen = false;
  state.activeModal = "";
  addToast("ออกจากระบบแล้ว");
  render();
}
async function loginDemoMember() {
  state.form.loginPhone = "";
  state.form.loginPassword = "";
  completeDemoLogin("เข้าสู่ระบบเดโม่สำเร็จ");
}
if (state.member && Object.keys(state.member).length) {
  applyDemoMemberState();
}
function openDeposit(entry) { requireLogin(() => { if (!requireProfile("deposit")) return; state.drawerOpen = false; state.depositEntry = entry || "page"; state.modalTabs.deposit = "deposit"; state.modalTabs.depositView = "main"; ensureValidDepositMethod(); setModal("deposit"); }); }
// Make sure the selected deposit method is one that is actually available,
// and pre-select a real receiving account for it.
function ensureValidDepositMethod() {
  const available = availableDepositMethods();
  if (!available.length) return;
  const current = normalizeDepositMethodId(state.selectedDepositMethod);
  if (!available.some((m) => m.id === current)) {
    state.selectedDepositMethod = available[0].id;
  }
  const accounts = depositAccountsForMethod(state.selectedDepositMethod);
  if (!accounts.some((a) => a.id === state.selectedDepositAccount)) {
    state.selectedDepositAccount = accounts[0] ? accounts[0].id : "";
  }
}
function depositData() { return mock.depositWithdrawData; }
function apiDepositChannel(channel) {
  if (channel === "ฝากแนบสลิป") return "slip_upload_mock";
  if (channel === "QR PAY") return "qr_pay_mock";
  return "bank_transfer";
}
async function createDepositRequest(channel, amount, note = "", slipFileUrl = "") {
  const promotionId = promotionIdFromSelection();
  const payload = { amount, channel: apiDepositChannel(channel), note };
  if (promotionId) payload.promotion_id = promotionId;
  // Attach the slip image (compressed data URL) so the admin can view the
  // actual slip while approving — this is what makes manual review fast & safe.
  if (slipFileUrl) payload.slip_file_url = slipFileUrl;
  const data = await apiPost("/deposits", payload);
  return normalizeDeposit(data.deposit || data.transaction || data);
}
// Shrink a slip data URL before upload so the payload stays small (admins only
// need it legible, not full-res). Falls back to the original on any failure.
function compressSlipDataUrl(dataUrl, maxDim = 1280, quality = 0.72) {
  return new Promise((resolve) => {
    try {
      if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image")) { resolve(dataUrl || ""); return; }
      const img = new Image();
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = maxDim / Math.max(width, height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width; canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          const out = canvas.toDataURL("image/jpeg", quality);
          resolve(out && out.length < dataUrl.length ? out : dataUrl);
        } catch (_e) { resolve(dataUrl); }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    } catch (_e) { resolve(dataUrl); }
  });
}
function turnoverBar() { const data = depositData(); return `<div class="turnover-bar">ทำเทิร์น ${money(data.balance)} / ${money(data.withdrawMin)} ถอนสูงสุด</div>`; }
function modalParent(name) { if (name === "promotion-detail") return "promotions"; if (name === "commission-detail") return "rebates"; if (name === "revenue-detail") return "revenue"; if (name === "notification-detail") return "notifications"; if (name === "random-box-open" || name === "random-box-history" || name === "random-box-result") return "random-box"; if (name === "wheel-result" || name === "wheel-history" || name === "wheel-rules") return "wheel"; return ""; }
function hasModalParent() { return (state.activeModal === "deposit" && state.modalTabs.depositView !== "main") || modalParent(state.activeModal) !== ""; }
function overlayCloseAction() { if (state.drawerOpen) { closeDrawer(); return; } if (state.newsOpen && !state.activeModal) { state.newsOpen = false; render(); return; } if (state.activeModal && !hasModalParent()) closeModal(); }
function modalShell(title, body, options = {}) { const backButton = options.backAction ? `<button class="icon-btn" data-action="${text(options.backAction)}">←</button>` : '<span class="modal-spacer"></span>'; const panelClass = options.panelClass ? ` ${text(options.panelClass)}` : ""; return `<div class="modal-wrap"><div class="modal-panel${panelClass}"><div class="modal-head">${backButton}<h3 class="modal-title">${text(title)}</h3><button class="icon-btn" data-action="close-modal">✕</button></div><div class="modal-content">${body}</div></div></div>`; }
function notificationIsRead(item) { return Object.prototype.hasOwnProperty.call(state.notificationRead, item.id) ? state.notificationRead[item.id] : !item.unread; }
function unreadCount() { return mock.notifications.filter((item) => !notificationIsRead(item)).length; }
function bellHtml(className = "") { const count = unreadCount(); return `<button class="notification-bell ${count > 0 ? "unread" : "read"} ${text(className)}" data-action="open-notifications" aria-label="ศูนย์ข่าวสาร"><span class="bell-icon">🔔</span>${count > 0 ? `<span class="bell-badge">${count}</span>` : ""}</button>`; }
function homeV2Icon(name) {
  const icons = {
    menu: '<svg viewBox="0 0 24 24"><path d="M5 7.5h14M5 12h14M5 16.5h14"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="m16 16 3.5 3.5"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="m7 7 10 10M17 7 7 17"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M18 10.6a6 6 0 0 0-12 0c0 4.5-1.4 6.2-2.5 7h17c-1.1-.8-2.5-2.5-2.5-7Z"/><path d="M9.6 20a2.6 2.6 0 0 0 4.8 0"/></svg>',
    user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20a7.2 7.2 0 0 1 14.4 0"/></svg>',
    credit: '<svg viewBox="0 0 24 24"><rect x="3.5" y="6.4" width="17" height="11.2" rx="3"/><path d="M3.5 10.2h17"/><path d="M7.2 14.1h4.6"/></svg>',
    diamond: '<svg viewBox="0 0 24 24"><path d="M6.7 4.8h10.6L21 9.2 12 20 3 9.2l3.7-4.4Z"/><path d="M8 9.2h8M9.2 4.8 12 20l2.8-15.2"/></svg>',
    ticket: '<svg viewBox="0 0 24 24"><path d="M4.5 8.2V6.8c0-1 .8-1.8 1.8-1.8h11.4c1 0 1.8.8 1.8 1.8v1.4a2.8 2.8 0 0 0 0 5.6v1.4c0 1-.8 1.8-1.8 1.8H6.3c-1 0-1.8-.8-1.8-1.8v-1.4a2.8 2.8 0 0 0 0-5.6Z"/><path d="M9 8h6M9 12h4.2M16 5v14"/></svg>',
    coin: '<svg viewBox="0 0 24 24"><circle cx="11" cy="12" r="6.5"/><path d="M11 8.2v7.6M8.8 10.1c.5-.8 1.3-1.2 2.3-1.2 1.3 0 2.1.6 2.1 1.5 0 2-4.4.8-4.4 3 0 1 .9 1.7 2.3 1.7 1.1 0 2-.4 2.6-1.2"/><path d="m17 5 1-2 1 2 2 .9-2 .9-1 2-1-2-2-.9 2-.9Z"/></svg>',
    box: '<svg viewBox="0 0 24 24"><path d="M5 9.5 12 6l7 3.5v8.2L12 21l-7-3.3V9.5Z"/><path d="m5 9.5 7 3.4 7-3.4M12 12.9V21"/><path d="M8.5 7.2c-.9-1.6.2-3.1 1.7-2.4.8.4 1.3 1.2 1.8 2.2.5-1 1-1.8 1.8-2.2 1.5-.7 2.6.8 1.7 2.4"/></svg>',
    wheel: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.2"/><circle cx="12" cy="12" r="2.1"/><path d="M12 4.8V10m0 4v5.2M4.8 12H10m4 0h5.2M7 7l3.6 3.6M13.4 13.4 17 17M17 7l-3.6 3.6M10.6 13.4 7 17"/></svg>',
    checkin: '<svg viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14" rx="2.4"/><path d="M8 3.8v3.4M16 3.8v3.4M4 9.5h16M8.2 14l2.2 2.2 5-5"/></svg>',
    shop: '<svg viewBox="0 0 24 24"><path d="M6.5 8.5h11l1.1 11H5.4l1.1-11Z"/><path d="M9 8.5a3 3 0 0 1 6 0"/><path d="M8.5 12.5h7"/></svg>',
    arrowLeft: '<svg viewBox="0 0 24 24"><path d="M15 5.5 8.5 12 15 18.5"/></svg>',
    arrowRight: '<svg viewBox="0 0 24 24"><path d="m9 5.5 6.5 6.5L9 18.5"/></svg>'
  };
  return `<span class="home-v2-icon home-v2-icon-${text(name)}" aria-hidden="true">${icons[name] || icons.search}</span>`;
}
function homeV2BellHtml() { const count = unreadCount(); return `<button class="notification-bell ${count > 0 ? "unread" : "read"} home-v2-bell" data-action="open-notifications" aria-label="ศูนย์ข่าวสาร"><span class="bell-icon">${homeV2Icon("bell")}</span>${count > 0 ? `<span class="bell-badge">${count}</span>` : ""}</button>`; }
function homeV2MetricPillHtml(type, label, value) {
  return `<div class="home-v2-pill ${text(type)}">${homeV2Icon(type)}<span>${text(label)}</span><strong>${money(value)}</strong></div>`;
}
function announcementItems() { return mock.notifications.filter((item) => item.broadcast); }
function announcementHtml() { const items = announcementItems(); const clickable = items.length ? items.map((item) => `<button class="announcement-item" data-action="open-announcement-detail" data-id="${text(item.id)}">${text(item.summary)}</button>`).join("<span class=\"announcement-dot\">•</span>") : `<span class="announcement-empty">${text(mock.newsText)}</span>`; const repeat = items.length ? items.map((item) => `<span class="announcement-item ghost">${text(item.summary)}</span>`).join("<span class=\"announcement-dot\">•</span>") : ""; return `<section class="announcement-strip"><div class="announcement-label">ประกาศ</div><div class="announcement-marquee"><div class="announcement-track">${clickable}<span class="announcement-dot">•</span>${repeat}</div></div></section>`; }
function isLegacyHome() { return new URLSearchParams(location.search).get("home") === "legacy"; }
function isHomeV2() { return !isLegacyHome(); }
// Detect a real handheld device. Width alone is unreliable: when the member
// returns from the Telegram app the tab can momentarily report a desktop-wide
// innerWidth, which flipped the mobile lobby to the PC layout ("เด้งเป็นหน้า PC").
// If the device is actually a phone (UA / coarse touch pointer), we lock to the
// mobile layout regardless of the reported width.
function isHandheldDevice() {
  try {
    const ua = String(navigator.userAgent || navigator.vendor || "");
    if (/Android|iPhone|iPod|Windows Phone|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return true;
    // iPadOS 13+ reports as Mac but is touch-capable.
    if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 1)) return true;
    if (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches && window.matchMedia("(max-width: 900px)").matches) return true;
  } catch (_e) {}
  return false;
}
function homeV2ModeClass() {
  const width = window.innerWidth || document.documentElement.clientWidth || 1024;
  if (isHandheldDevice()) return "home-v2-mobile";
  if (width <= 768) return "home-v2-mobile";
  if (width >= 1024) return "home-v2-desktop";
  return "home-v2-tablet";
}
// Hide real game-type tabs that currently have zero games in the catalog (e.g.
// กีฬา/โต๊ะ when nothing is synced) so members don't tap into an empty lobby.
// Highlight tabs (เกมโปรด/เกมใหม่/เกมแตก) always show.
function homeV2Categories() {
  const HIGHLIGHT = ["เกมโปรด", "เกมใหม่", "เกมแตก"];
  const GAME_TABS = ["สล็อต", "คาสิโน", "กีฬา", "ยิงปลา", "หวย", "โต๊ะ"];
  const games = Array.isArray(mock.games) ? mock.games : [];
  const hasGames = (tab) => {
    const raws = LOBBY_CATEGORY_RAW[tab] || [];
    return raws.length ? games.some((g) => raws.includes(g.rawCategory)) : true;
  };
  // Before the catalog loads (empty), show all so the UI isn't blank on first paint.
  const filtered = games.length ? GAME_TABS.filter(hasGames) : GAME_TABS;
  return HIGHLIGHT.concat(filtered);
}
function homeV2Banners() {
  // Polished default hero slides shown when no real admin banner is set up yet.
  // Brand prefix comes from the site config (siteName) so each tenant shows its
  // own name, not a hardcoded "PG77".
  const brand = String(state.siteName || "").trim().toUpperCase();
  const defaults = [
    { eyebrow: `${brand} BONUS`.trim(), title: "เครดิตฟรี 100", text: "หน้าเดโมโทนพรีเมียม สมัครง่าย ดูโปรชัด เล่นต่อได้ไว", primaryLabel: "เริ่มใช้งาน", primaryAction: state.loggedIn ? "home-v2-focus-games" : "open-register", secondaryLabel: "ดูโปร", secondaryAction: "open-promotions", tone: "bonus", accent: "#f4c85d", bg: "linear-gradient(135deg, #071018 0%, #0f3b4e 46%, #b98522 100%)" },
    { eyebrow: `${brand} MEMBER`.trim(), title: "ฝาก ถอน กระเป๋า", text: "จัดเมนูสมาชิกให้กดง่าย มองยอดเงินและแต้มได้ทันที", primaryLabel: "ฝากเงิน", primaryAction: state.loggedIn ? "open-deposit-page" : "open-login", secondaryLabel: "กระเป๋า", secondaryAction: state.loggedIn ? "open-wallet" : "open-register", tone: "wallet", accent: "#39d5c8", bg: "linear-gradient(135deg, #050d16 0%, #0e3448 48%, #239f9a 112%)" },
    { eyebrow: `${brand} GAME LOBBY`.trim(), title: "รวมค่ายเกมยอดนิยม", text: "จัดหมวดเกม ค่ายเกม และการค้นหาให้อยู่เป็นสัดส่วน", primaryLabel: "ดูค่ายเกม", primaryAction: "open-provider", secondaryLabel: "เล่นเกม", secondaryAction: "home-v2-focus-games", tone: "lobby", accent: "#64d6ff", bg: "linear-gradient(135deg, #06101a 0%, #163d55 50%, #c49736 100%)" }
  ];
  // Prefer real admin-managed banners (from ตั้งค่าเว็บไซต์ > แบนเนอร์), but only
  // keep ones that actually have content (image or text). Empty placeholder
  // banners are dropped so the slider never shows blank/unfinished slides.
  if (Array.isArray(state.siteBanners) && state.siteBanners.length) {
    // จอมือถือ (≤768px) ใช้รูปแบนเนอร์มือถือ (imageUrlMobile) ถ้าแอดมินตั้งไว้;
    // ถ้าเว้นว่างจะใช้รูป PC (imageUrl) แทน. จอใหญ่ใช้รูป PC เสมอ.
    var isMobileScreen = (window.innerWidth || document.documentElement.clientWidth || 1024) <= 768;
    var pickImg = function(b){
      var pc = (b.imageUrl && String(b.imageUrl).trim()) || "";
      var mo = (b.imageUrlMobile && String(b.imageUrlMobile).trim()) || "";
      return isMobileScreen ? (mo || pc) : pc;
    };
    const usable = state.siteBanners.filter((b) => b && (
      (b.imageUrl && String(b.imageUrl).trim()) ||
      (b.imageUrlMobile && String(b.imageUrlMobile).trim()) ||
      (b.title && String(b.title).trim()) ||
      (b.text && String(b.text).trim())
    ));
    if (usable.length) {
      return usable.map((b, i) => {
        var img = pickImg(b);
        // ถ้าใช้รูปมือถือแยก (แนวตั้ง/จัตุรัส) ให้ contain เพื่อไม่ตัด; ถ้าใช้รูป PC
        // บนมือถือ (fallback) ปล่อยให้ CSS จัดการตามปกติ.
        var usingMobileArt = isMobileScreen && (b.imageUrlMobile && String(b.imageUrlMobile).trim());
        return {
          eyebrow: "",
          title: b.title || "",
          text: b.text || "",
          imageUrl: img,
          usingMobileArt: usingMobileArt,
          primaryLabel: b.linkUrl ? "ดูเพิ่มเติม" : "เริ่มใช้งาน",
          primaryAction: b.linkUrl ? "open-banner-link" : (state.loggedIn ? "home-v2-focus-games" : "open-register"),
          primaryLink: b.linkUrl || "",
          linkUrl: b.linkUrl || "",
          secondaryLabel: "ดูโปร",
          secondaryAction: "open-promotions",
          tone: ["bonus", "wallet", "lobby"][i % 3],
          accent: "#64d6ff",
          bg: img ? `center/cover no-repeat url("${text(img)}")` : "linear-gradient(135deg, #071018 0%, #0f3b4e 46%, #b98522 100%)"
        };
      });
    }
    // The admin HAS configured the banner list but every entry is empty
    // (placeholder rows). In that case DON'T fall back to the 3-slide demo —
    // that is exactly the "รูปแบบเก่า" the user wants gone. Show a single clean
    // brand hero instead (no demo art, no fake copy).
    return [{
      eyebrow: "",
      title: state.siteName || "",
      text: "",
      primaryLabel: state.loggedIn ? "เล่นเกม" : "สมัครสมาชิก",
      primaryAction: state.loggedIn ? "home-v2-focus-games" : "open-register",
      secondaryLabel: "ดูโปร",
      secondaryAction: "open-promotions",
      tone: "lobby",
      accent: "#64d6ff",
      bg: "linear-gradient(135deg, #06101a 0%, #163d55 55%, #0e2a3c 100%)"
    }];
  }
  return defaults;
}
function bannerCount() { return isHomeV2() ? homeV2Banners().length : mock.banners.length; }
function setActiveBanner(index) {
  const count = bannerCount();
  const parsed = Number(index);
  state.activeBanner = count ? ((Number.isFinite(parsed) ? parsed : 0) % count + count) % count : 0;
  if (updateActiveBannerDom()) return;
  if (!skipNonEssentialAutoRefresh()) render();
}
function updateActiveBannerDom() {
  if (!isHomeV2()) return false;
  const slider = document.querySelector(".home-v2-slider");
  if (!slider) return false;
  const slides = slider.querySelectorAll(".home-v2-slide");
  if (!slides.length) return false;
  const activeIndex = state.activeBanner % slides.length;
  slider.style.setProperty("--active-index", activeIndex);
  slides.forEach((slide, index) => {
    const active = index === activeIndex;
    slide.classList.toggle("active", active);
    slide.setAttribute("aria-hidden", active ? "false" : "true");
  });
  slider.querySelectorAll(".home-v2-dots button").forEach((dot, index) => {
    dot.classList.toggle("active", index === activeIndex);
  });
  // We just mutated the banner DOM in place (class/attr only, no full re-render).
  // Invalidate the app-html cache so the next render() re-syncs from the current
  // state instead of diffing against a stale banner index (which would otherwise
  // force a full repaint of the whole page and re-trigger card animations).
  _lastAppHtml = "";
  return true;
}
function homeV2CategoryMatches(category, game) {
  const map = {
    "คาสิโน": ["คาสิโน", "บาคาร่า"],
    "หวย": ["หวย", "แทงหวย"],
    "โต๊ะ": ["โต๊ะ", "ป๊อกเด้ง", "บาคาร่า"],
    "ยิงปลา": ["ยิงปลา"],
    "กีฬา": ["กีฬา"]
  };
  const accepted = map[category] || [category];
  return accepted.includes(game.category);
}
function homeV2GamesFor(category = state.activeCategory, limit = 12) {
  const query = state.search.trim().toLowerCase();
  const list = mock.games.filter((game) => homeV2CategoryMatches(category, game) && (!query || `${game.name} ${game.provider}`.toLowerCase().includes(query)));
  if (list.length) return list.slice(0, limit);
  if (query) return [];
  return mock.games.slice(0, limit);
}
function homeV2SearchHtml(extraClass = "") {
  return `<div class="home-v2-search ${text(extraClass)}"><span class="home-v2-search-icon">${homeV2Icon("search")}</span><input data-field="search" value="${text(state.search)}" placeholder="ค้นหาเกมหรือค่ายเกม"><button data-action="clear-search" aria-label="clear-search">${homeV2Icon("close")}</button></div>`;
}
function homeV2HeaderHtml() {
  if (state.loggedIn) {
    return `<header class="home-v2-header"><div class="home-v2-header-inner"><button class="home-v2-icon-btn" data-action="toggle-drawer" aria-label="menu">${homeV2Icon("menu")}</button><div class="home-v2-brand">${brandLogoHtml("home-v2-logo")}<span>${text(state.siteName || "")}</span></div>${apiStatusPillHtml()}${homeV2SearchHtml("home-v2-header-search")}<div class="home-v2-head-actions">${homeV2MetricPillHtml("credit", "เครดิต", mock.user.balance)}${homeV2MetricPillHtml("diamond", "แต้ม", mock.user.diamonds)}<button class="home-v2-icon-btn${state.liveGame && state.liveGame.active ? " live-active" : ""}" data-action="refresh-wallet" aria-label="ดึงเครดิตกลับจากเกม" title="${state.liveGame && state.liveGame.active ? "กดเพื่อดึงเครดิตกลับจากเกม" : "รีเฟรสกระเป๋า"}" ${state.loading.walletRefresh ? "disabled" : ""}>↻</button>${homeV2BellHtml()}<button class="home-v2-profile" data-action="open-profile" aria-label="profile">${homeV2Icon("user")}</button></div></div><div class="home-v2-member-strip${state.walletPanelOpen ? " open" : ""}"><button class="home-v2-wallet-trigger" data-action="toggle-wallet-panel" aria-expanded="${state.walletPanelOpen ? "true" : "false"}"><div class="home-v2-pill cash">💵<span>เงินสด</span><strong>${money(mock.user.cashBalance)}</strong></div><div class="home-v2-pill bonus">🎁<span>โบนัส</span><strong>${money(mock.user.bonusBalance)}</strong></div><span class="home-v2-wallet-caret" aria-hidden="true">⌄</span></button><div class="home-v2-wallet-drop">${homeV2WalletDropHtml()}</div></div></header>`;
  }
  return `<header class="home-v2-header"><div class="home-v2-header-inner"><button class="home-v2-icon-btn" data-action="toggle-drawer" aria-label="menu">${homeV2Icon("menu")}</button><div class="home-v2-brand">${brandLogoHtml("home-v2-logo")}<span>${text(state.siteName || "")}</span></div>${apiStatusPillHtml()}${homeV2SearchHtml("home-v2-header-search")}<div class="home-v2-head-actions guest"><button class="home-v2-login-btn" data-action="open-login">เข้าสู่ระบบ</button><button class="home-v2-register-btn" data-action="open-register">สมัคร</button>${homeV2BellHtml()}</div></div></header>`;
}
function homeV2AnnouncementHtml() {
  // The marquee bar shows only NON-popup alerts (quickTakeover ones live in the
  // full-screen popup instead, so the two are separate). Fall back to the site
  // announcement / mock defaults when there are no marquee alerts.
  const marqueeAlerts = (Array.isArray(state.webAlerts) ? state.webAlerts : []).filter((a) => a && !a.quickTakeover);
  const items = marqueeAlerts.length
    ? marqueeAlerts.map((a) => {
        const title = (a.title || "").trim();
        const detail = (a.detail || "").trim();
        const label = title && detail ? `${title} — ${detail}` : (title || detail || "");
        return ["webalert-" + a.id, label];
      })
    : (state.siteAnnouncement
      ? [["site-announcement", state.siteAnnouncement]]
      : [
        ["new-member-bonus", "สมาชิกใหม่รับโบนัสเพิ่มวันนี้"],
        ["weekly-lossback", "คืนยอดเสียทุกวันศุกร์"],
        ["maintenance", "แจ้งปิดปรับปรุงระบบคืนนี้ 02:00-03:00"],
        ["shop-wheel", "โปรโมชันใหม่อัปเดตแล้วที่ PG77"]
      ]);
  if (!items.length) return "";
  const row = items.map(([id, label]) => `<button data-action="open-announcement-detail" data-id="${text(id)}">${text(label)}</button>`).join('<span class="home-v2-announcement-dot">•</span>');
  return `<section class="home-v2-announcement" data-action="open-announcement-detail" data-id="${text(items[0][0])}"><span>ประกาศ</span><div class="home-v2-announcement-marquee"><div class="home-v2-announcement-track">${row}<span class="home-v2-announcement-dot">•</span>${row}</div></div></section>`;
}
// ปรับกรอบแบนเนอร์มือถือให้พอดีสัดส่วนภาพจริง (เรียกตอนภาพ mobile-art โหลดเสร็จ).
// อ่าน naturalWidth/Height ของภาพที่ใหญ่สุดในสไลด์ที่ active แล้วเซ็ต aspect-ratio
// ของ .home-v2-hero-main ให้ตรง → ภาพเต็มกรอบเป๊ะ ไม่มีขอบว่างบน-ล่าง.
window.pg77FitMobileBanner = function (imgEl) {
  try {
    if (!imgEl || !imgEl.naturalWidth || !imgEl.naturalHeight) return;
    var isMobile = (window.innerWidth || document.documentElement.clientWidth || 1024) <= 768;
    if (!isMobile) return;
    var hero = imgEl.closest(".home-v2-hero-full") && imgEl.closest(".home-v2-hero-full").querySelector(".home-v2-hero-main");
    if (!hero) return;
    // ใช้สัดส่วนของภาพ mobile-art (ทุก slide มักสัดส่วนเดียวกัน). เซ็ตให้กรอบตรงภาพ.
    var ratio = imgEl.naturalWidth / imgEl.naturalHeight;
    if (ratio > 0.2 && ratio < 6) hero.style.aspectRatio = String(ratio);
  } catch (_e) { /* ignore */ }
};
function homeV2HeroHtml() {
  const banners = homeV2Banners();
  const activeIndex = ((state.activeBanner % banners.length) + banners.length) % banners.length;
  const slides = banners.map((banner, index) => {
    const active = index === activeIndex ? "active" : "";
    // When the admin uploaded a real banner image, show it full-bleed with no
    // text/buttons on top. Clicking the banner follows its link (if any).
    if (banner.imageUrl) {
      const clickAttr = banner.linkUrl ? ` data-action="open-banner-link" data-link="${text(banner.linkUrl)}" style="cursor:pointer"` : "";
      // Render the admin banner as a real <img> (not a CSS background) so it can
      // fade in smoothly, keep a locked aspect ratio (no layout shift / "รก"
      // flashing on load), and hide itself cleanly if the URL ever 404s.
      const eager = index === activeIndex ? ` fetchpriority="high"` : "";
      // เมื่อใช้รูปมือถือแยก: พอภาพโหลดเสร็จ อ่านสัดส่วนจริง (naturalWidth/Height)
      // แล้วเซ็ต aspect-ratio ของกรอบ hero ให้ตรงภาพเป๊ะ → ภาพเต็มกรอบพอดี ไม่มี
      // ขอบว่างบน-ล่าง ไม่ว่าจะอัปโหลดรูปขนาด/สัดส่วนใดก็ตาม.
      const fitAttr = banner.usingMobileArt
        ? ` onload="this.classList.add('loaded');window.pg77FitMobileBanner&&window.pg77FitMobileBanner(this)"`
        : ` onload="this.classList.add('loaded')"`;
      const img = `<img class="home-v2-slide-img" alt="" decoding="async" loading="eager"${eager} src="${text(banner.imageUrl)}"${fitAttr} onerror="this.style.display='none'">`;
      // has-mobile-art = แอดมินตั้งรูปมือถือแยก → กรอบปรับตามสัดส่วนภาพจริง (JS)
      // + แสดงแบบ cover เต็มกรอบพอดี ไม่มีขอบว่าง.
      const mobileArtCls = banner.usingMobileArt ? " has-mobile-art" : "";
      return `<div class="home-v2-slide home-v2-slide-image${mobileArtCls} ${active}" aria-hidden="${index === activeIndex ? "false" : "true"}"${clickAttr}>${img}</div>`;
    }
    // Fallback slide (no admin image yet): clean brand copy only.
    // The old decorative "แท่งทอง/วงกลม" art (.home-v2-slide-art) AND the two
    // hero action buttons (เล่นเกม / ดูโปร) were REMOVED — the banner is now a
    // clean brand hero with no buttons on top.
    return `<div class="home-v2-slide home-v2-slide-${text(banner.tone)} ${active}" style="--banner-bg:${text(banner.bg)};--banner-accent:${text(banner.accent)}" aria-hidden="${index === activeIndex ? "false" : "true"}"><div class="home-v2-hero-copy"><span>${text(banner.eyebrow)}</span><h1>${text(banner.title)}</h1><p>${text(banner.text)}</p></div></div>`;
  }).join("");
  return `<section class="home-v2-hero home-v2-hero-full"><article class="home-v2-hero-main home-v2-slider" style="--active-index:${activeIndex}"><div class="home-v2-slider-track">${slides}</div><button class="home-v2-hero-nav prev" data-action="banner-prev" aria-label="previous banner">${homeV2Icon("arrowLeft")}</button><button class="home-v2-hero-nav next" data-action="banner-next" aria-label="next banner">${homeV2Icon("arrowRight")}</button><div class="home-v2-dots">${banners.map((banner, index) => `<button class="${index === activeIndex ? "active" : ""}" data-action="banner-${index}" aria-label="home-v2-banner-${index + 1}"></button>`).join("")}</div></article></section>`;
}
function homeV2CategoryHtml() {
  const catBtns = homeV2Categories().map((item) => `<button class="${item === state.activeCategory ? "active" : ""}" data-action="category-${text(item)}">${text(item)}</button>`).join("");
  const allProvBtn = `<button class="home-v2-allprov-btn" data-action="open-provider">🎰 ค่ายเกมทั้งหมด</button>`;
  return `<section class="home-v2-category"><div class="home-v2-scroll-row">${catBtns}${allProvBtn}</div>${homeV2SearchHtml()}</section>`;
}
function homeV2ProviderHtml() {
  return `<section class="home-v2-section home-v2-provider-section"><div class="home-v2-section-head"><div><h2>ค่ายยอดนิยม</h2><p>ค่ายเกมแนะนำ</p></div><button data-action="open-provider">ทั้งหมด</button></div><div class="home-v2-provider-row">${mock.providers.slice(0, 10).map((provider) => `<button class="home-v2-provider-chip" data-action="open-provider"><strong>${text(provider.name)}</strong><span>${text(provider.category)}</span></button>`).join("")}</div></section>`;
}
// Retry a failed game-art image a couple of times (cache-busted) before hiding
// it so the gradient underneath shows. This recovers first-load CDN misses that
// previously required a full page reload to fix ("ภาพหน้าปกเกมหาย ต้องรีเซท").
function gameImgError(img) {
  try {
    const tries = parseInt(img.getAttribute("data-retry") || "0", 10);
    if (tries < 2) {
      img.setAttribute("data-retry", String(tries + 1));
      const base = img.getAttribute("data-src") || img.src.split("?")[0];
      window.setTimeout(() => {
        img.src = base + (base.indexOf("?") > -1 ? "&" : "?") + "_r=" + Date.now();
      }, 500 * (tries + 1));
    } else if (img.getAttribute("data-cover") && img.getAttribute("data-cover-used") !== "1") {
      // Real game art failed for good — fall back to the admin-uploaded provider
      // cover image (served from our own /uploads, so it's fast + reliable) before
      // finally giving up to the gradient placeholder underneath.
      img.setAttribute("data-cover-used", "1");
      img.setAttribute("data-retry", "0");
      img.src = img.getAttribute("data-cover");
    } else {
      img.style.display = "none";
    }
  } catch (_e) {
    try { img.style.display = "none"; } catch (_e2) {}
  }
}
if (typeof window !== "undefined") window.gameImgError = gameImgError;
function homeV2GameCardHtml(game, index) {
  const badge = game.badge || (index % 3 === 0 ? "HOT" : index % 3 === 1 ? "NEW" : "แตกบ่อย");
  const dataAttrs = `${game.vendorCode ? ` data-vendor="${text(game.vendorCode)}"` : ""}${game.gameCode ? ` data-game="${text(game.gameCode)}"` : ""}${game.name ? ` data-name="${text(game.name)}"` : ""}${game.provider ? ` data-provider-name="${text(game.provider)}"` : ""}`;
  const maint = game.underMaintenance ? '<i class="home-v2-card-maint">ปรับปรุง</i>' : "";
  // Use the real game art when available; fall back to the gradient placeholder.
  // Always paint the gradient as the base so a slow/failed CDN image never leaves
  // a blank/black card. The real art is layered on top as an <img> that can retry
  // and, on permanent failure, hide itself to reveal the gradient underneath.
  const bg = game.bg || CATALOG_CARD_GRADIENTS[index % CATALOG_CARD_GRADIENTS.length];
  const artStyle = `background:${text(bg)};`;
  // Use the real game art when present, else the provider cover (e.g. the COMING
  // SOON placeholder on not-live lobby rooms). Either one gives the card an image.
  const primaryArt = game.thumbnail || game.vendorCover || "";
  const artClass = primaryArt ? "home-v2-card-art has-thumb" : "home-v2-card-art";
  const coverAttr = game.vendorCover ? ` data-cover="${text(game.vendorCover)}"` : "";
  const thumbImg = primaryArt
    ? `<img class="home-v2-card-thumb" loading="lazy" decoding="async" alt="" src="${text(primaryArt)}" data-src="${text(primaryArt)}"${coverAttr} onerror="gameImgError(this)">`
    : "";
  const fav = isFavorite(game);
  const favBtn = `<button class="home-v2-card-fav ${fav ? "is-fav" : ""}" data-action="toggle-fav"${dataAttrs} aria-label="favorite" title="${fav ? "เอาออกจากเกมโปรด" : "เพิ่มเป็นเกมโปรด"}">${fav ? "★" : "☆"}</button>`;
  return `<article class="home-v2-card" data-action="home-v2-play-game"${dataAttrs}><div class="${artClass}" style="${artStyle}">${thumbImg}${favBtn}<span>${text(badge)}</span>${primaryArt ? "" : `<strong>${String(index + 1).padStart(2, "0")}</strong>`}<em>${text(game.provider)}</em>${maint}</div><div class="home-v2-card-body"><h3>${text(game.name)}</h3><p>${text(game.provider)}</p><button data-action="home-v2-play-game"${dataAttrs}>เล่น</button></div></article>`;
}
// Map a raw DB category ("slot"/"live"/...) to the Thai lobby tab name.
function lobbyRawToThai(raw) {
  const r = String(raw || "").trim().toLowerCase();
  const keys = Object.keys(LOBBY_CATEGORY_RAW);
  for (const k of keys) {
    if ((LOBBY_CATEGORY_RAW[k] || []).includes(r)) return k;
  }
  return "";
}
function homeV2NextCardHtml(lobbyCategory) {
  // "NEXT »" card that runs into the full lobby (optionally filtered to a category).
  const cat = String(lobbyCategory || "").trim();
  const label = cat ? (lobbyRawToThai(cat) || "เกมทั้งหมด") : "เกมทั้งหมด";
  return `<button class="home-v2-card home-v2-next-card" data-action="lobby-next" data-category="${text(cat)}"><span class="home-v2-next-arrow">»</span><strong>ดูทั้งหมด</strong><small>${text(label)}</small></button>`;
}
function homeV2GameSectionHtml(title, subtitle, games, sectionId = "", lobbyCategory = "") {
  const list = games.length ? games : [];
  const idAttr = sectionId ? ` id="${text(sectionId)}"` : "";
  const nextCard = homeV2NextCardHtml(lobbyCategory);
  return `<section class="home-v2-section"${idAttr}><div class="home-v2-section-head"><div><h2>${text(title)}</h2><p>${text(subtitle)}</p></div></div>${list.length ? `<div class="home-v2-grid">${list.map(homeV2GameCardHtml).join("")}${nextCard}</div>` : `<div class="home-v2-grid"><div class="home-v2-empty"><strong>ยังไม่มีเกมในหมวดนี้</strong><span>กด "ดูทั้งหมด" เพื่อเข้าล็อบบี้</span></div>${nextCard}</div>`}</section>`;
}
// Two-wallet breakdown cells shared by the home wallet card and the wallet modal.
// เงินสด = ถอนได้อิสระ · โบนัส = ติดเทิร์นต้องทำยอดก่อนถอน · ล็อกไว้ = เงินสดที่ถูกกันระหว่างติดโปร (โชว์เฉพาะเมื่อมี)
function walletBreakdownCells() {
  const frozen = Number(mock.user.frozenCashBalance) || 0;
  const frozenCell = frozen > 0
    ? `<div class="wallet-cell-frozen"><span>🔒 เงินล็อก</span><strong>${money(mock.user.frozenCashBalance)}</strong></div>`
    : "";
  return `<div class="wallet-cell-cash"><span>💵 เงินสด (ถอนได้)</span><strong>${money(mock.user.cashBalance)}</strong></div>`
    + `<div class="wallet-cell-bonus"><span>🎁 โบนัส (ติดเทิร์น)</span><strong>${money(mock.user.bonusBalance)}</strong></div>`
    + `<div><span>แต้ม</span><strong>${money(mock.user.diamonds)}</strong></div>`
    + `<div><span>โปรโมชั่น</span><strong>${text(mock.user.promotion)}</strong></div>`
    + `<div><span>เทิร์น</span><strong>${money(mock.user.turnoverCurrent)} / ${money(mock.user.turnoverTarget)}</strong></div>`
    + frozenCell;
}
function homeV2WalletHtml() {
  return `<section class="home-v2-wallet"><div class="home-v2-wallet-head"><span>Wallet</span><strong>${money(mock.user.balance)}</strong><button class="mini-refresh-btn" data-action="refresh-wallet" ${state.loading.walletRefresh ? "disabled" : ""}>${state.loading.walletRefresh ? "..." : "รีเฟรช"}</button></div><div class="home-v2-wallet-grid">${walletBreakdownCells()}</div><div class="home-v2-wallet-actions"><button data-action="open-deposit-page">ฝากเงิน</button><button data-action="home-v2-open-withdraw">ถอนเงิน</button><button data-action="open-wallet">กระเป๋า</button></div></section>`;
}
// Compact wallet dropdown shown under the mobile header (member-strip).
// Same content as the wallet card but slides open from the top pills.
function homeV2WalletDropHtml() {
  const frozen = Number(mock.user.frozenCashBalance) || 0;
  const frozenCell = frozen > 0
    ? `<div class="home-v2-drop-pill"><span>🔒 เงินล็อก</span><strong>${money(mock.user.frozenCashBalance)}</strong></div>`
    : "";
  return `<div class="home-v2-wallet-drop-inner"><div class="home-v2-wallet-drop-grid">`
    + `<div class="home-v2-drop-pill"><span>💎 แต้ม</span><strong>${money(mock.user.diamonds)}</strong></div>`
    + `<div class="home-v2-drop-pill"><span>🎟️ โปรฯ</span><strong>${text(mock.user.promotion)}</strong></div>`
    + `<div class="home-v2-drop-pill"><span>🔁 เทิร์น</span><strong>${money(mock.user.turnoverCurrent)} / ${money(mock.user.turnoverTarget)}</strong></div>`
    + frozenCell
    + `</div></div>`;
}
function homeV2QuickActionsHtml() {
  const actions = [
    ["โปรโมชั่น", "open-promotions", "ticket"],
    ["เครดิตฟรี", "home-v2-free-credit", "coin"],
    ["กล่องสุ่ม", "home-v2-random-box", "box"],
    ["กงล้อ", "home-v2-wheel", "wheel"],
    ["เช็คอิน", "home-v2-checkin", "checkin"],
    ["ร้านค้า", "home-v2-shop", "shop"]
  ];
  return `<section class="home-v2-actions"><div class="home-v2-section-head"><div><h2>เมนูด่วน</h2><p>เมนูสมาชิกใช้งานบ่อย</p></div></div><div class="home-v2-actions-grid">${actions.map(([label, action, icon]) => `<button data-action="${text(action)}"><span class="home-v2-action-icon">${homeV2Icon(icon)}</span><strong>${text(label)}</strong></button>`).join("")}</div></section>`;
}
// Admin-configured custom menus (from ตั้งค่าเว็บไซต์ > เมนูหน้าเว็บ). Rendered
// as an extra grid on the home page when the admin has added any.
function homeV2SiteMenusHtml() {
  const menus = Array.isArray(state.siteMenus) ? state.siteMenus.filter((m) => m && m.name) : [];
  if (!menus.length) return "";
  return `<section class="home-v2-actions"><div class="home-v2-section-head"><div><h2>เมนูเว็บไซต์</h2><p>เมนูที่แอดมินตั้งค่า</p></div></div><div class="home-v2-actions-grid">${menus.map((m) => {
    const inner = m.imageUrl
      ? `<span class="home-v2-action-icon"><img src="${text(m.imageUrl)}" alt="${text(m.name)}" style="width:100%;height:100%;object-fit:cover;border-radius:12px" loading="lazy" /></span>`
      : `<span class="home-v2-action-icon">${homeV2Icon("ticket")}</span>`;
    const attr = m.linkUrl ? `data-site-menu-link="${text(m.linkUrl)}"` : `data-action="service-toast"`;
    return `<button ${attr} title="${text(m.detail || m.name)}">${inner}<strong>${text(m.name)}</strong></button>`;
  }).join("")}</div></section>`;
}
function homeV2GuestCtaHtml() {
  return `<section class="home-v2-guest-cta"><h2>สมัครสมาชิกเพื่อรับโบนัส</h2><p>เข้าสู่ระบบหรือสมัครสมาชิกเพื่อใช้งานเมนูสมาชิก ฝาก ถอน และกระเป๋า</p><div><button data-action="open-login">เข้าสู่ระบบ</button><button data-action="open-register">สมัครสมาชิก</button></div></section>`;
}
function homeV2RightPanelHtml() {
  if (state.loggedIn) {
    const news = mock.notifications.slice(0, 3).map((item) => `<button data-action="open-notification-detail" data-id="${text(item.id)}"><strong>${text(item.title)}</strong><span>${text(item.summary)}</span></button>`).join("");
    return `<aside class="home-v2-right-panel">${homeV2WalletHtml()}${homeV2QuickActionsHtml()}<section class="home-v2-mini-list"><h2>ข่าวสาร</h2>${news}</section><section class="home-v2-contact"><span>CONTACT MOCK</span><strong>บริการสมาชิก 24 ชั่วโมง</strong><button data-action="open-contact">ติดต่อเรา</button></section></aside>`;
  }
  return `<aside class="home-v2-right-panel"><section class="home-v2-mini-list"><h2>ข่าวสารล่าสุด</h2>${mock.notifications.slice(0, 3).map((item) => `<button data-action="open-notification-detail" data-id="${text(item.id)}"><strong>${text(item.title)}</strong><span>${text(item.summary)}</span></button>`).join("")}</section><section class="home-v2-guest-panel muted"><h2>โปรโมชั่นเด่น</h2><button data-action="open-promotions">ดูโปรโมชั่น</button></section></aside>`;
}
function homeV2ProviderShowcaseHtml() {
  return `<section class="home-v2-bottom-section home-v2-provider-showcase"><div class="home-v2-bottom-head"><div><h2>ค่ายเกมยอดนิยม</h2><p>รวมค่ายเกมสำหรับหน้าเดโม</p></div><button data-action="open-provider">ดูทั้งหมด</button></div><div class="home-v2-provider-showcase-grid">${mock.providers.slice(0, 12).map((provider) => `<button class="home-v2-provider-card" data-action="open-provider"><span>${text(providerInitials(provider.name))}</span><strong>${text(provider.name)}</strong><em>${text(provider.category)}</em></button>`).join("")}</div></section>`;
}
function homeV2PromoNewsHtml() {
  const promos = mock.promotions.slice(0, 3).map((promo) => `<button class="home-v2-promo-card" data-action="open-promotion-detail" data-id="${text(promo.id)}"><span>${text(promo.image)}</span><strong>${text(promo.title)}</strong><p>${text(promo.detail)}</p><em>ฝากขั้นต่ำ ${text(promo.min)}</em></button>`).join("");
  const news = mock.notifications.slice(0, 3).map((item) => `<button class="home-v2-news-card ${notificationIsRead(item) ? "read" : "unread"}" data-action="open-notification-detail" data-id="${text(item.id)}"><div><strong>${text(item.title)}</strong><span>${notificationIsRead(item) ? "read" : "unread"}</span></div><p>${text(item.summary)}</p><em>${text(item.date)}</em></button>`).join("");
  return `<section class="home-v2-bottom-split"><div class="home-v2-bottom-section"><div class="home-v2-bottom-head"><div><h2>โปรโมชั่นเด่น</h2><p>โปรโมชันเด่นจัดไว้ให้เห็นง่าย</p></div><button data-action="open-promotions">ดูโปรโมชั่น</button></div><div class="home-v2-promo-grid">${promos}</div></div><div class="home-v2-bottom-section"><div class="home-v2-bottom-head"><div><h2>ข่าวสารล่าสุด</h2><p>ข่าวสารสำคัญของสมาชิก</p></div><button data-action="open-notifications">ข่าวสาร</button></div><div class="home-v2-news-list">${news}</div></div></section>`;
}
function homeV2HelpStripHtml() {
  // Use admin-configured help links when available, else fall back to mock.
  const links = state.helpLinks && state.helpLinks.items ? state.helpLinks.items : null;
  if (links && links.length) {
    return `<section class="home-v2-help-strip">${links.map((it, idx) => {
      const badge = it.type === "link" ? "ลิงก์" : it.type === "embed" ? "embed" : it.type === "image" ? "รูป" : it.type === "modal" ? "modal" : "info";
      return `<button data-action="open-help-link" data-help-index="${idx}"><strong>${text(it.label)}</strong><span>${text(badge)}</span></button>`;
    }).join("")}</section>`;
  }
  const items = [
    ["บริการ 24 ชม.", "service-toast"],
    ["วิธีสมัครสมาชิก", "footer-guide-register"],
    ["วิธีฝากถอน", "footer-guide-deposit"],
    ["ติดต่อแอดมิน", "open-contact"],
    ["LINE", "line-toast"],
    ["Telegram", "tg-toast"]
  ];
  return `<section class="home-v2-help-strip">${items.map(([label, action]) => `<button data-action="${text(action)}"><strong>${text(label)}</strong><span>${action.includes("toast") || action.includes("guide") ? "mock" : "modal"}</span></button>`).join("")}</section>`;
}
// Handle a configured help link based on its type.
function openHelpLink(index) {
  const links = state.helpLinks && state.helpLinks.items ? state.helpLinks.items : [];
  const item = links[Number(index)];
  if (!item) return;
  if (item.type === "link" || item.type === "image") {
    if (item.url) { window.open(item.url, "_blank", "noopener"); return; }
    addToast("ยังไม่ได้ตั้งค่าลิงก์");
    return;
  }
  if (item.type === "modal") { setModal("contact"); return; }
  // text / embed -> open an info modal
  state.helpLinkView = item;
  setModal("help-link");
}
function helpLinkModalHtml() {
  const item = state.helpLinkView;
  if (!item) return modalShell("ช่วยเหลือ", '<div class="modal-block">ไม่มีข้อมูล</div>');
  let body = "";
  if (item.type === "embed" && item.html) {
    // Render embed inside a sandboxed iframe using srcdoc for safety.
    const safe = String(item.html).replace(/"/g, "&quot;");
    body = `<div class="help-embed-wrap"><iframe class="help-embed-frame" sandbox="allow-scripts allow-popups allow-forms allow-same-origin" srcdoc="${safe}"></iframe></div>`;
  } else {
    body = `<div class="help-text-body">${text(item.text || "ไม่มีรายละเอียด")}</div>`;
  }
  return modalShell(item.label || "ช่วยเหลือ", `<div class="modal-block field-stack">${body}<button class="primary-btn" data-action="close-modal">ปิด</button></div>`, { panelClass: "modal-panel-wide" });
}
async function loadHelpLinks() {
  try {
    const res = await fetch(`${API_BASE_URL}/site/help-links`, { headers: { Accept: "application/json", "X-Site-Code": "PG77" } });
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload.success && payload.data && payload.data.enabled) {
      state.helpLinks = payload.data;
      render();
    }
  } catch (_e) { /* keep mock strip */ }
}

// Load real site-wide alerts (admin "แจ้งเตือนหน้าเว็บ"). When present + enabled,
// they replace the mock announcement items in the home marquee.
async function loadWebAlerts() {
  try {
    const res = await fetch(`${API_BASE_URL}/site/web-alerts`, { headers: { Accept: "application/json", "X-Site-Code": "PG77" } });
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload.success && payload.data && payload.data.enabled && Array.isArray(payload.data.items) && payload.data.items.length) {
      state.webAlerts = payload.data.items;
      maybeShowQuickTakeover();
      render();
    }
  } catch (_e) { /* keep mock announcements */ }
}

// ⚡ "เมนูด่วน" takeover: pop an alert full-screen on page load. The frequency
// is per-alert (a.takeoverFreq): "always" (every visit/reload — default),
// "daily" (once per calendar-ish 12h), or "once" (once then never for 12h).
// "always" only suppresses within the current tab session (so it re-shows on a
// fresh reload) — this fixes the owner's "เห็นแวบ แล้วรีไม่ขึ้น".
function takeoverFreqOf(a) { const f = a && a.takeoverFreq; return (f === "daily" || f === "once") ? f : "always"; }
function quickTakeoverSeen(a) {
  const id = "webalert-" + a.id;
  const freq = takeoverFreqOf(a);
  if (freq === "always") {
    try { return sessionStorage.getItem("pg77_qtakeover_session_" + id) === "1"; } catch (_e) { return false; }
  }
  try { const raw = localStorage.getItem("pg77_qtakeover_seen"); const m = raw ? JSON.parse(raw) : {}; return m[id] && (Date.now() - m[id]) < 12 * 60 * 60 * 1000; } catch (_e) { return false; }
}
function markQuickTakeoverSeen(a) {
  const id = "webalert-" + a.id;
  if (takeoverFreqOf(a) === "always") { try { sessionStorage.setItem("pg77_qtakeover_session_" + id, "1"); } catch (_e) {} return; }
  try { const raw = localStorage.getItem("pg77_qtakeover_seen"); const m = raw ? JSON.parse(raw) : {}; m[id] = Date.now(); localStorage.setItem("pg77_qtakeover_seen", JSON.stringify(m)); } catch (_e) {}
}
function maybeShowQuickTakeover() {
  if (state.quickTakeover) return;
  const list = Array.isArray(state.webAlerts) ? state.webAlerts : [];
  const hit = list.find((a) => a && a.quickTakeover && !quickTakeoverSeen(a));
  if (hit) state.quickTakeover = hit;
}
function dismissQuickTakeover() {
  if (!state.quickTakeover) return;
  markQuickTakeoverSeen(state.quickTakeover);
  state.quickTakeover = null;
  // Remove the node directly (don't rely on the render diff guard, which can be
  // desynced by background poll re-renders) then force the next render to rewrite.
  try { const n = document.querySelector(".qtakeover-overlay"); if (n) n.remove(); } catch (_e) {}
  _lastOverlayHtml = "";
  render();
}
function quickTakeoverHtml() {
  const a = state.quickTakeover;
  if (!a) return "";
  // Template (per owner spec): 4:3 image on top -> title -> detail -> CTA button
  // (embeds a link) -> ✕ top-right. Any part is optional: image-only, text-only,
  // or both — the card renders only the parts that have content.
  // /uploads/... is served at the site root (not under /api), and http(s) URLs
  // are absolute — use both as-is; only relative paths get the API base.
  const img = a.image ? (/^(https?:|\/)/.test(a.image) ? a.image : (API_BASE_URL || "") + a.image) : "";
  const title = (a.title || "").trim();
  const detail = (a.detail || "").trim();
  const hasUrl = a.url && /^https?:\/\//i.test(a.url);
  const heroHtml = img
    ? `<div class="qtakeover-hero"><img src="${text(img)}" alt="${text(title || "ประกาศ")}" loading="eager" onerror="this.parentElement.style.display='none'"></div>`
    : "";
  const hasText = !!(title || detail);
  const cta = hasUrl ? `<a class="qtakeover-cta" href="${text(a.url)}" target="_blank" rel="noopener" data-action="qtakeover-cta">เปิดดูรายละเอียด</a>` : "";
  const bodyHtml = (hasText || cta)
    ? `<div class="qtakeover-body">
        ${title ? `<h3 class="qtakeover-title">${text(title)}</h3>` : ""}
        ${detail ? `<p class="qtakeover-detail">${text(detail)}</p>` : ""}
        <div class="qtakeover-actions">${cta}<button class="qtakeover-ok" data-action="qtakeover-close">รับทราบ</button></div>
      </div>`
    : "";
  // No backdrop action: clicking outside must NOT close the popup — it closes
  // only via ✕, รับทราบ, or the CTA button (owner's request).
  return `<div class="qtakeover-overlay">
    <div class="qtakeover-card${img && !hasText ? " qtakeover-image-only" : ""}" data-stop>
      <button class="qtakeover-x" data-action="qtakeover-close" aria-label="ปิด">✕</button>
      ${heroHtml}
      ${bodyHtml}
    </div>
  </div>`;
}

// Load real site branding (admin "ตั้งค่าเว็บไซต์"): applies the primary color as
// a CSS variable, sets the brand/site name, the announcement text, and the app
// download links. Reads the public /site/config endpoint (no auth).
// Play the first admin-configured background music track via a hidden YouTube
// iframe. Respects the member's "เสียงเพลง" toggle (state.form.musicEnabled).
// Autoplay requires a user gesture in most browsers, so we (re)apply on first
// interaction as a fallback.
function applySiteMusic() {
  if (typeof document === "undefined") return;
  const list = Array.isArray(state.siteMusic) ? state.siteMusic : [];
  const track = list[0];
  const wantOn = track && state.form && state.form.musicEnabled !== false;
  let holder = document.getElementById("site-music-frame");
  if (!wantOn) { if (holder) holder.remove(); return; }
  const vid = String(track.youtubeId || "").trim()
    || (function () { const m = String(track.youtubeUrl || "").match(/(?:v=|youtu\.be\/|embed\/)([\w-]{6,})/); return m ? m[1] : ""; })();
  if (!vid) return;
  const start = Number(track.startTime) || 0;
  const src = "https://www.youtube.com/embed/" + encodeURIComponent(vid)
    + "?autoplay=1&loop=1&playlist=" + encodeURIComponent(vid)
    + "&start=" + start + "&controls=0&modestbranding=1&playsinline=1";
  if (holder && holder.getAttribute("data-vid") === vid) return; // already playing
  if (!holder) {
    holder = document.createElement("div");
    holder.id = "site-music-frame";
    holder.style.cssText = "position:fixed;width:1px;height:1px;left:-9999px;top:-9999px;pointer-events:none;opacity:0";
    document.body.appendChild(holder);
  }
  holder.setAttribute("data-vid", vid);
  holder.innerHTML = '<iframe title="bg-music" width="1" height="1" frameborder="0" allow="autoplay" src="' + text(src) + '"></iframe>';
  if (!window.__siteMusicGesture) {
    window.__siteMusicGesture = true;
    const kick = function () { applySiteMusic(); };
    document.addEventListener("click", kick, { once: true });
    document.addEventListener("touchstart", kick, { once: true });
  }
}

// Full-screen maintenance takeover: when the admin turns on maintenance mode
// (ตั้งค่าระบบ) the WHOLE site is replaced by the maintenance image + message.
function applyMaintenanceBanner() {
  if (typeof document === "undefined") return;
  let overlay = document.getElementById("site-maintenance-overlay");
  if (!state.maintenanceOn) {
    if (overlay) overlay.remove();
    document.body.classList.remove("maintenance-locked");
    return;
  }
  const msg = state.maintenanceMessage || "ขออภัย กำลังดำเนินการปรับปรุงเว็บไซต์ ! ระบบจะกลับมาให้บริการเร็ว ๆ นี้";
  const img = (state.maintenanceImage && typeof state.maintenanceImage === "string") ? state.maintenanceImage : "";
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "site-maintenance-overlay";
    document.body.appendChild(overlay);
  }
  overlay.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#0e1420;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;overflow:auto";
  const imgHtml = img
    ? '<img src="' + text(img) + '" alt="ปิดปรับปรุง" style="max-width:min(920px,94vw);width:100%;height:auto;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,.5);object-fit:contain" />'
    : '<div style="font-size:64px;line-height:1;margin-bottom:16px">🚧</div>';
  overlay.innerHTML =
    imgHtml +
    '<div style="margin-top:22px;color:#fff;font-weight:800;font-size:clamp(18px,4.5vw,30px);max-width:820px;line-height:1.4">' + text(msg) + '</div>';
  // Lock the underlying page (no scroll / interaction leak behind the overlay).
  document.body.classList.add("maintenance-locked");
}

async function loadSiteConfig() {
  try {
    const res = await fetch(`${API_BASE_URL}/site/config`, { headers: { Accept: "application/json", "X-Site-Code": "PG77" } });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok || !payload.success || !payload.data) return;
    const d = payload.data;
    state.siteConfig = d;
    // Brand / site name
    const siteName = (d.site && (d.site.siteName || d.site.brandName || d.site.name)) || "";
    if (siteName) state.siteName = siteName;
    // Announcement -> feed the home marquee (takes priority over mock; web_alerts
    // still wins if present since it's a richer list).
    if (d.announcement) state.siteAnnouncement = String(d.announcement);
    // Contact links (LINE / Telegram / customer service) for the "ติดต่อฝ่ายบริการ"
    // links on the login + register screens.
    if (d.contact && typeof d.contact === "object") state.siteContact = d.contact;
    // Download links
    if (d.downloads) state.downloads = d.downloads;
    // Real admin-managed home banners (override the mock hero carousel).
    if (Array.isArray(d.banners) && d.banners.length) state.siteBanners = d.banners;
    // Admin-uploaded site logo (header/footer brand mark).
    const logoUrl = d.theme && d.theme.logoUrl;
    if (logoUrl && typeof logoUrl === "string") state.siteLogo = logoUrl;
    // Admin-locked home layout skin per-site. When the site sets theme.layoutMode
    // it OVERRIDES the user's local skin toggle so every member of this site sees
    // the same layout (the 🎛️ switcher still works after, saved locally as before).
    const siteSkin = d.theme && d.theme.layoutMode;
    if (siteSkin && LAYOUT_SKINS.some((s) => s.id === siteSkin)) {
      state.siteLayoutMode = siteSkin;
      if (!state.layoutSkinUserSet) state.layoutSkin = siteSkin;
    }
    // Admin-managed quick menus (home page shortcuts).
    if (Array.isArray(d.menus) && d.menus.length) state.siteMenus = d.menus;
    // Admin-managed background music playlist.
    if (Array.isArray(d.music) && d.music.length) { state.siteMusic = d.music; applySiteMusic(); }
    // System config (deposit/withdraw limits, opening hours, CS note) +
    // maintenance mode. Used by deposit/withdraw validation + a maintenance banner.
    if (d.system && typeof d.system === "object") state.siteSystem = d.system;
    state.maintenanceOn = Boolean(d.features && d.features.maintenanceMode);
    state.maintenanceMessage = (d.system && d.system.maintenanceMessage) || "";
    state.maintenanceImage = (d.system && d.system.maintenanceImage) || "";
    applyMaintenanceBanner();
    // Apply theme colors as CSS custom properties on the root. primary drives
    // the brand accent; secondary + background come from Theme Presets (skins).
    try {
      const isHex = (c) => typeof c === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(c);
      const theme = d.theme || {};
      if (typeof document !== "undefined") {
        if (isHex(theme.primaryColor)) {
          document.documentElement.style.setProperty("--brand-primary", theme.primaryColor);
          document.documentElement.style.setProperty("--home-v2-accent", theme.primaryColor);
        }
        if (isHex(theme.secondaryColor)) {
          document.documentElement.style.setProperty("--brand-secondary", theme.secondaryColor);
        }
        if (isHex(theme.backgroundColor)) {
          document.documentElement.style.setProperty("--brand-background", theme.backgroundColor);
        }
      }
    } catch (_e) { /* ignore */ }
    render();
  } catch (_e) { /* keep mock branding */ }
}

// Load real published articles (CMS) and surface them in the news feed. Real
// articles are mapped into the notification shape and prepended so they show up
// in "ข่าวสารล่าสุด" + the notifications modal + detail modal, alongside mock.
function articleToNotification(a) {
  const tagMap = { promotion: "โปรโมชั่น", guide: "วิธีใช้", review: "รีวิว", news: "ข่าวสาร" };
  const dateStr = a.publishedAt || a.createdAt || "";
  const rawContent = String(a.content || a.summary || "");
  const body = rawContent.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  const ctaType = a.ctaType || "none";
  return {
    id: "article-" + a.id,
    title: a.title,
    summary: a.summary || (body[0] || "").slice(0, 100),
    date: String(dateStr).slice(0, 10),
    tag: tagMap[a.category] || "ข่าวสาร",
    type: a.category === "promotion" ? "promotion" : (a.category === "news" ? "system" : "campaign"),
    unread: true,
    broadcast: true,
    cover: (a.badge && String(a.badge).trim()) || (tagMap[a.category] || "ข่าวสาร").toUpperCase(),
    coverImage: a.coverImage || "",
    body: body.length ? body : [a.summary || a.title],
    content: rawContent,
    ctaType,
    ctaLabel: a.ctaLabel || "",
    ctaTarget: a.ctaTarget || "",
    ctaUrl: a.ctaUrl || "",
    popup: !!a.popup,
    isArticle: true,
  };
}
async function loadArticles() {
  try {
    const res = await fetch(`${API_BASE_URL}/site/articles?limit=30`, { headers: { Accept: "application/json", "X-Site-Code": "PG77" } });
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload.success && Array.isArray(payload.data)) {
      // Remove any previously-injected articles, then prepend the fresh set.
      mock.notifications = mock.notifications.filter((n) => !n.isArticle);
      const mapped = payload.data.map(articleToNotification);
      mock.notifications = mapped.concat(mock.notifications);
      render();
      maybeShowPromoPopup();
    }
  } catch (_e) { /* keep mock news only */ }
}

// Entry/login promo popup: surface the first CMS article flagged popup=true,
// at most once per day per browser. Dismissible; CTA reuses the news CTA logic.
function promoPopupDayKey() { return new Date().toISOString().slice(0, 10); }
function promoPopupSeenToday() { try { return localStorage.getItem("pg77_promo_popup_seen") === promoPopupDayKey(); } catch (_e) { return false; } }
function dismissPromoPopup() { try { localStorage.setItem("pg77_promo_popup_seen", promoPopupDayKey()); } catch (_e) {} state.promoPopup = null; render(); }
function maybeShowPromoPopup() {
  if (state.promoPopup || promoPopupSeenToday()) return;
  const item = mock.notifications.find((n) => n.isArticle && n.popup);
  if (item) { state.promoPopup = item; render(); }
}
function promoPopupHtml() {
  const item = state.promoPopup;
  if (!item) return "";
  const hero = item.coverImage
    ? `<div class="promo-popup-hero" style="background-image:url('${text(item.coverImage)}')"></div>`
    : `<div class="promo-popup-hero promo-popup-hero-text">${text(item.cover)}</div>`;
  const cta = (item.ctaType && item.ctaType !== "none") ? notificationCtaButtonHtml(item) : "";
  return `<div class="promo-popup-overlay show" data-action="close-promo-popup"></div>`
    + `<div class="promo-popup-wrap"><div class="promo-popup-card">`
    + `<button class="promo-popup-close" data-action="close-promo-popup" aria-label="ปิด">✕</button>`
    + hero
    + `<div class="promo-popup-body">`
    + `<div class="promo-popup-meta"><span class="notification-tag">${text(item.tag)}</span></div>`
    + `<h3>${text(item.title)}</h3>`
    + `<p>${text(item.summary)}</p>`
    + `<div class="promo-popup-actions">${cta}<button class="promo-popup-more" data-action="open-popup-detail" data-id="${text(item.id)}">อ่านต่อ</button></div>`
    + `<button class="promo-popup-suppress" data-action="promo-popup-suppress">ไม่แสดงอีกวันนี้</button>`
    + `</div></div></div>`;
}

// Load which features require a completed profile (backoffice-configurable).
async function loadProfileGates() {
  try {
    const res = await fetch(`${API_BASE_URL}/site/profile-gates`, { headers: { Accept: "application/json", "X-Site-Code": "PG77" } });
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload.success && payload.data && payload.data.gates) {
      state.profileGates = payload.data.gates;
    }
  } catch (_e) { /* default: all gates on */ }
}
// Load the admin-managed ready-made avatar gallery (members pick one).
async function loadAvatars() {
  try {
    const res = await fetch(`${API_BASE_URL}/site/avatars`, { headers: { Accept: "application/json", "X-Site-Code": "PG77" } });
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload.success && payload.data && Array.isArray(payload.data.avatars)) {
      state.siteAvatars = payload.data.avatars;
      invalidateRenderCache();
      renderNow();
    }
  } catch (_e) { /* no avatars configured */ }
}
// Load the admin-managed "ช่องทางการสมัคร" list for the register form dropdown.
async function loadRegisterSources() {
  try {
    const res = await fetch(`${API_BASE_URL}/site/register-sources`, { headers: { Accept: "application/json", "X-Site-Code": "PG77" } });
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload.success && payload.data && Array.isArray(payload.data.sources)) {
      state.registerSources = payload.data.sources;
      invalidateRenderCache();
      renderNow();
    }
  } catch (_e) { /* fall back to built-in list */ }
}
// Options for the "รู้จักเราจากช่องทางไหน" register dropdown. Prefer the admin-
// managed list (state.registerSources from /site/register-sources); fall back to a
// built-in set so the form still works before the config loads / if it's empty.
function registerSourceOptions() {
  const list = Array.isArray(state.registerSources) ? state.registerSources : [];
  const labels = list.map((s) => String((s && s.label) || "").trim()).filter(Boolean);
  if (labels.length) return labels;
  return ["YOUTUBE", "เพื่อนแนะนำมา", "ป้ายโฆษณาตามเว็บ", "FACEBOOK", "GOOGLE", "Line", "TIKTOK", "อื่นๆ"];
}
// Save the member's chosen avatar (must be one from the gallery). Empty = clear.
async function submitSetAvatar(url) {
  if (state.savingAvatar) return;
  state.savingAvatar = true;
  invalidateRenderCache();
  renderNow();
  try {
    const data = await apiRequest("POST", "/member/avatar", { url: url || "" });
    if (data && data.user) {
      state.member = { ...state.member, ...data.user };
    }
    state.avatarPickerOpen = false;
    showToast(url ? "เปลี่ยนรูปโปรไฟล์แล้ว" : "ลบรูปโปรไฟล์แล้ว");
  } catch (e) {
    showToast(apiErrorMessage(e) || "บันทึกรูปไม่สำเร็จ");
  }
  state.savingAvatar = false;
  invalidateRenderCache();
  renderNow();
}
// Load whether slip auto-verify (EasySlip) is active, so the slip form can
// auto-credit instead of always waiting for admin approval.
async function loadDepositConfig() {
  try {
    // Send the member token (when logged in) so the backend can report
    // hasPendingSlip for THIS member (route is public but reads the token softly).
    const headers = { Accept: "application/json", "X-Site-Code": "PG77", ...getAuthHeaders() };
    const res = await fetch(`${API_BASE_URL}/site/deposit-config`, { headers });
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload.success && payload.data) {
      state.hasPendingSlip = Boolean(payload.data.hasPendingSlip);
      state.slipAutoEnabled = Boolean(payload.data.slipAuto);
      state.truemoneyEnabled = Boolean(payload.data.truemoney);
      state.truemoneyMobile = payload.data.truemoneyMobile || null;
      // The webhook provider powers both real-time transfers AND gift redeem.
      state.truemoneyWebhookEnabled = Boolean(payload.data.truemoneyWebhook);
      state.truemoneyGiftEnabled = Boolean(payload.data.truemoneyWebhook);
      state.truemoneyWebhookMobile = payload.data.truemoneyWebhookMobile || null;
      state.omiseEnabled = Boolean(payload.data.omise);
      state.omisePublicKey = payload.data.omisePublicKey || null;
      // PromptPay QR (no-gateway) — admin enables + configurable timer/note.
      state.promptpayEnabled = Boolean(payload.data.promptpayQr);
      state.promptpayTimerSeconds = Number(payload.data.promptpayTimerSeconds) || 600;
      state.promptpayNote = payload.data.promptpayNote || "";
      // Real receiving bank accounts configured in backoffice.
      state.siteBankAccounts = Array.isArray(payload.data.bankAccounts)
        ? payload.data.bankAccounts.map(normalizeSiteBankAccount)
        : [];
    }
  } catch (_e) { /* default: manual */ }
}

// Map a public SiteBankAccount payload to the deposit-account card shape used
// by the deposit UI (bank/owner/masked/number/methods).
function normalizeSiteBankAccount(row) {
  const bank = row.bankName || row.bankCode || "ธนาคาร";
  const number = row.accountNumber || "";
  // manual = customer transfers themselves, admin tops up by hand (works even
  // when the account cannot bind to an auto API). auto = automated check exists.
  const depositMode = row.depositMode === "auto" ? "auto" : "manual";
  return {
    id: row.id,
    bank,
    bankCode: row.bankCode || "",
    owner: row.accountName || "-",
    number,
    masked: row.masked || number,
    badge: row.isDefault ? "แนะนำ" : (depositMode === "manual" ? "โอนเอง" : "รับฝาก"),
    phone: row.phone || null,
    logoUrl: typeof row.logoUrl === "string" ? row.logoUrl : "",
    depositMode,
    note: typeof row.note === "string" ? row.note : "",
    // Real bank accounts serve the bank-transfer methods.
    methods: ["auto", "decimal", "slip", "confirm-deposit"],
    real: true,
  };
}
function homeV2BottomSectionsHtml() {
  return `<div class="home-v2-bottom-sections">${homeV2PromoNewsHtml()}${homeV2HelpStripHtml()}</div>`;
}
function homeV2FooterLink(label, action) {
  return `<button data-action="${text(action)}">${text(label)}</button>`;
}
function homeV2FooterHtml() {
  return `<footer class="home-v2-footer"><div class="home-v2-footer-inner"><div class="home-v2-footer-brand">${brandLogoHtml("home-v2-footer-logo")}<strong>${text(state.siteName || "")}</strong><p>Member frontend demo</p><div class="home-v2-footer-badges"><span>18+</span><span>Responsible play mock</span></div></div><div class="home-v2-footer-col"><h3>เมนูหลัก</h3>${homeV2FooterLink("หน้าแรก", "bottom-home")}${homeV2FooterLink("โปรโมชั่น", "open-promotions")}${homeV2FooterLink("ฝากเงิน", "open-deposit-page")}${homeV2FooterLink("ถอนเงิน", "home-v2-open-withdraw")}${homeV2FooterLink("ร้านค้า", "home-v2-shop")}${homeV2FooterLink("ข่าวสาร", "open-notifications")}</div><div class="home-v2-footer-col"><h3>ช่วยเหลือ</h3>${homeV2FooterLink("วิธีสมัครสมาชิก", "footer-guide-register")}${homeV2FooterLink("วิธีฝากถอน", "footer-guide-deposit")}${homeV2FooterLink("ติดต่อเรา", "open-contact")}${homeV2FooterLink("FAQ", "footer-faq")}${homeV2FooterLink("กฎและเงื่อนไข", "rules-toast")}</div><div class="home-v2-footer-col home-v2-footer-contact"><h3>ติดต่อ / Social</h3>${homeV2FooterLink("LINE", "line-toast")}${homeV2FooterLink("Telegram", "tg-toast")}${homeV2FooterLink("Email mock", "footer-email")}${homeV2FooterLink("เวลาให้บริการ 24 ชม.", "service-toast")}<button class="home-v2-footer-admin" data-action="open-contact">ติดต่อแอดมิน</button></div></div><div class="home-v2-footer-bottom"><span>© 2026 PG77</span><span>Static mock only</span><span>หน้าเดโมสำหรับทดสอบ UI</span></div></footer>`;
}
function homeV2MobileBottomNavHtml() {
  // Guest (not logged in): center action is LOGIN; member-only actions route to login.
  if (!state.loggedIn) {
    return `<nav class="home-v2-bottom-nav"><button class="active" data-action="bottom-home"><span>⌂</span><strong>หน้าหลัก</strong></button><button data-action="open-login"><span>＋</span><strong>ฝากเงิน</strong></button><button class="home-v2-center-nav" data-action="open-login"><span>↩</span><strong>LOGIN</strong></button><button data-action="open-login"><span>↧</span><strong>ถอนเงิน</strong></button><button data-action="open-login"><span>◇</span><strong>กระเป๋า</strong></button></nav>`;
  }
  return `<nav class="home-v2-bottom-nav"><button class="active" data-action="bottom-home"><span>⌂</span><strong>หน้าหลัก</strong></button><button data-action="open-deposit-page"><span>＋</span><strong>ฝากเงิน</strong></button><button class="home-v2-center-nav" data-action="home-v2-focus-games"><span>▶</span><strong>เล่นเกม</strong></button><button data-action="home-v2-open-withdraw"><span>↧</span><strong>ถอนเงิน</strong></button><button data-action="open-wallet"><span>◇</span><strong>กระเป๋า</strong></button></nav>`;
}
// Map a Thai lobby category tab -> the raw DB categories it should include.
// Tabs like "เกมโปรด/เกมใหม่/เกมแตก" are cross-category highlight tabs.
const LOBBY_CATEGORY_RAW = {
  "สล็อต": ["slot"],
  "คาสิโน": ["live"],
  "ยิงปลา": ["fishing"],
  "หวย": ["lotto"],
  "โต๊ะ": ["card"],
  "กีฬา": ["sport"],
};

function lobbyCategoryIsFull(category) {
  // Only real DB categories open a full lobby. Highlight tabs stay on home.
  return Boolean(LOBBY_CATEGORY_RAW[category]);
}

// All games for a lobby category (no 12-item cap), with search + provider filter.
// When the member is searching, we match ACROSS ALL categories so a game name
// (e.g. "Aviator", which is a slot) is found even from the "คาสิโน" tab.
function lobbyGamesFor(category, options = {}) {
  const raws = LOBBY_CATEGORY_RAW[category] || [];
  const query = (options.query || "").trim().toLowerCase();
  const provider = (options.provider || "").trim();
  const searching = query.length > 0;
  return mock.games.filter((game) => {
    if (!searching && raws.length && !raws.includes(game.rawCategory)) return false;
    if (provider && game.provider !== provider) return false;
    if (query && !`${game.name} ${game.provider}`.toLowerCase().includes(query)) return false;
    return true;
  });
}

// Distinct providers present in a lobby category (for the filter chips).
function lobbyProvidersFor(category) {
  const raws = LOBBY_CATEGORY_RAW[category] || [];
  const set = new Map();
  for (const game of mock.games) {
    if (raws.length && !raws.includes(game.rawCategory)) continue;
    if (game.provider && !set.has(game.provider)) set.set(game.provider, true);
  }
  return Array.from(set.keys()).sort();
}

// Every provider that actually has games in the catalog, with a game count and
// the lobby category it belongs to. Powers the "ค่ายเกมทั้งหมด" grid.
function allProvidersWithGames() {
  const map = new Map();
  for (const game of mock.games) {
    const name = game.provider;
    if (!name) continue;
    const cur = map.get(name) || { name, count: 0, rawCategory: game.rawCategory, logo: game.vendorLogo || "", sample: game };
    cur.count += 1;
    if (!cur.logo && game.vendorLogo) cur.logo = game.vendorLogo;
    map.set(name, cur);
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

// Thai lobby tab for a raw DB category (so tapping a provider opens the right lobby).
function rawCategoryToThaiTab(raw) {
  const r = String(raw || "").toLowerCase();
  const keys = Object.keys(LOBBY_CATEGORY_RAW);
  for (const k of keys) { if ((LOBBY_CATEGORY_RAW[k] || []).includes(r)) return k; }
  return "สล็อต";
}

function homeV2AllProvidersViewHtml() {
  const provs = allProvidersWithGames();
  const q = (state.providerViewSearch || "").trim().toLowerCase();
  const shown = q ? provs.filter((p) => p.name.toLowerCase().includes(q)) : provs;
  const cards = shown.length
    ? shown.map((p) => {
        const initials = String(p.name).split(/[\s'-]+/).filter(Boolean).slice(0, 2).map((s) => s[0]).join("").toUpperCase();
        return `<button class="all-prov-card" data-action="open-provider-lobby" data-provider="${text(p.name)}" data-raw="${text(p.rawCategory)}"><span class="all-prov-logo">${text(initials)}</span><strong>${text(p.name)}</strong><em>${p.count} เกม</em></button>`;
      }).join("")
    : `<div class="home-v2-empty"><strong>ไม่พบค่ายเกม</strong><span>ลองค้นด้วยชื่อค่าย</span></div>`;
  return `<main class="home-v2-main home-v2-lobby-view">
    <div class="lobby-view-head">
      <button class="lobby-back-btn" data-action="lobby-back">← กลับหน้าแรก</button>
      <div class="lobby-view-title"><h1>ค่ายเกมทั้งหมด</h1><span>${provs.length} ค่าย</span></div>
    </div>
    <div class="home-v2-search"><span class="home-v2-search-icon">${homeV2Icon("search")}</span><input data-field="providerViewSearch" value="${text(state.providerViewSearch || "")}" placeholder="ค้นหาค่ายเกม"></div>
    <div class="all-prov-grid">${cards}</div>
  </main>`;
}

// All games matching the current lobby state. A selected provider filters ACROSS
// all categories (the vendor rail is the primary nav); otherwise show the
// category (default สล็อต). A search query overrides both and matches everything.
function lobbyGamesForState() {
  const query = (state.search || "").trim().toLowerCase();
  const provider = (state.lobbyProvider || "").trim();
  // Special provider value "__fav__" = the member's favorite games room.
  const favMode = provider === "__fav__";
  const base = favMode ? favoriteGames() : mock.games;
  return base.filter((game) => {
    if (query && !`${game.name} ${game.provider}`.toLowerCase().includes(query)) return false;
    if (query) return true;
    if (favMode) return true;
    if (provider) return game.provider === provider;
    const raws = LOBBY_CATEGORY_RAW[state.lobbyCategory] || LOBBY_CATEGORY_RAW["สล็อต"] || [];
    return !(raws.length && !raws.includes(game.rawCategory));
  });
}

// After a re-render rebuilds the vendor rail, put it back where it was so the
// chip the member tapped stays under their finger. If that chip ended up just
// off-screen, nudge it into view (centered) instead of jumping to the start.
function restoreVendorRailScroll(keepScroll, activeProvider) {
  const rail = document.getElementById("lobby-vendor-rail");
  if (!rail) return;
  rail.scrollLeft = keepScroll || 0;
  const active = rail.querySelector(".lobby-vendor-chip.active");
  if (!active) return;
  const railBox = rail.getBoundingClientRect();
  const chipBox = active.getBoundingClientRect();
  if (chipBox.left < railBox.left || chipBox.right > railBox.right) {
    const target = active.offsetLeft - (rail.clientWidth - active.clientWidth) / 2;
    rail.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
  }
}

function homeV2LobbyViewHtml() {
  const all = lobbyGamesForState();
  const shown = all.slice(0, state.lobbyLimit);
  // Header rail = every provider that has games, horizontally scrollable, with
  // an "ทั้งหมด" entry first. Tapping a vendor swaps the games below. Each chip
  // shows the admin-uploaded logo (full-frame) with name+count overlaid; falls
  // back to letter initials when no logo is set.
  const provs = allProvidersWithGames();
  const chipInner = (logo, initials, name, count, logoClass) => {
    const media = logo
      ? `<img class="lobby-vendor-logo-img" loading="lazy" decoding="async" alt="" src="${text(logo)}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"><span class="lobby-vendor-logo ${logoClass || ""}" style="display:none">${text(initials)}</span>`
      : `<span class="lobby-vendor-logo ${logoClass || ""}">${text(initials)}</span>`;
    return `${media}<b>${text(name)}</b><em>${text(count)}</em>`;
  };
  const favCount = favoriteGames().length;
  const favChip = `<button class="lobby-vendor-chip ${state.lobbyProvider === "__fav__" ? "active" : ""}" data-action="lobby-provider" data-provider="__fav__">${chipInner("", "★", "เกมโปรด", String(favCount), "fav")}</button>`;
  // Admin-uploaded image for the "ทั้งหมด" chip (any game carries it); else ALL text.
  const allLogo = (mock.games.find((g) => g.allLogo) || {}).allLogo || "";
  const allChip = `<button class="lobby-vendor-chip ${state.lobbyProvider || state.lobbyProvider === "__fav__" ? "" : "active"}${allLogo ? " has-logo" : ""}" data-action="lobby-provider" data-provider="">${chipInner(allLogo, "ALL", "ทั้งหมด", String(mock.games.length), "all")}</button>`;
  const vendorRail = [favChip, allChip]
    .concat(provs.map((p) => {
      const initials = String(p.name).split(/[\s'-]+/).filter(Boolean).slice(0, 2).map((s) => s[0]).join("").toUpperCase();
      const active = state.lobbyProvider === p.name ? "active" : "";
      return `<button class="lobby-vendor-chip ${active}${p.logo ? " has-logo" : ""}" data-action="lobby-provider" data-provider="${text(p.name)}" data-raw="${text(p.rawCategory)}">${chipInner(p.logo, initials, p.name, String(p.count))}</button>`;
    }))
    .join("");
  const heading = state.search ? "ผลการค้นหา" : (state.lobbyProvider === "__fav__" ? "⭐ เกมโปรดของฉัน" : (state.lobbyProvider || state.lobbyCategory || "เกมทั้งหมด"));
  const emptyMsg = state.lobbyProvider === "__fav__"
    ? `<div class="home-v2-empty"><strong>ยังไม่มีเกมโปรด</strong><span>กดรูปดาว ☆ ที่มุมการ์ดเกมเพื่อเพิ่มเข้าห้องนี้</span></div>`
    : `<div class="home-v2-empty"><strong>ไม่พบเกม</strong><span>ลองเลือกค่ายอื่นหรือค้นหาด้วยชื่อเกม</span></div>`;
  const grid = shown.length
    ? `<div class="home-v2-grid lobby-grid">${shown.map(homeV2GameCardHtml).join("")}</div>`
    : emptyMsg;
  const more = all.length > shown.length
    ? `<div class="lobby-more"><button data-action="lobby-more">ดูเพิ่ม (${all.length - shown.length})</button></div>`
    : "";
  return `<main class="home-v2-main home-v2-lobby-view">
    <div class="lobby-view-head">
      <button class="lobby-back-btn" data-action="lobby-back">← กลับหน้าแรก</button>
      <div class="lobby-view-title"><h1>${text(heading)}</h1><span>พบ ${all.length} เกม</span></div>
    </div>
    ${homeV2SearchHtml("lobby-search")}
    <div class="lobby-vendor-rail-wrap">
      <button class="lobby-rail-arrow prev" data-action="lobby-rail-prev" aria-label="เลื่อนซ้าย">${homeV2Icon("arrowLeft")}</button>
      <div class="lobby-vendor-rail" id="lobby-vendor-rail">${vendorRail}</div>
      <button class="lobby-rail-arrow next" data-action="lobby-rail-next" aria-label="เลื่อนขวา">${homeV2Icon("arrowRight")}</button>
    </div>
    ${grid}
    ${more}
  </main>`;
}

// Map a highlight tab (เกมโปรด/เกมใหม่/เกมแตก) to a featured section id/name so
// clicking the tab pins that section to the top of the home game rows.
const HIGHLIGHT_TAB_TO_SECTION = {
  "เกมโปรด": ["favorite"],
  "เกมใหม่": ["new"],
  "เกมแตก": ["hot-break"],
};
function orderedFeaturedSections(sections, activeCategory) {
  const wantIds = HIGHLIGHT_TAB_TO_SECTION[activeCategory] || null;
  if (!wantIds) return sections;
  const matched = [];
  const rest = [];
  sections.forEach((s) => {
    if (wantIds.includes(s.id)) matched.push(s);
    else rest.push(s);
  });
  return matched.concat(rest);
}

function homeV2MainHtml() {
  // "ค่ายเกมทั้งหมด" grid takes priority when opened.
  if (state.providerView) {
    return homeV2AllProvidersViewHtml();
  }
  // When a real category is selected, show the full lobby view for it.
  if (state.lobbyCategory && lobbyCategoryIsFull(state.lobbyCategory)) {
    return homeV2LobbyViewHtml();
  }
  // Admin-curated featured sections take priority. We only show 3 rows at a
  // time. The row that matches the active highlight tab (เกมโปรด/เกมใหม่/
  // เกมแตก/…) is pinned to the top, then the next sections follow in order.
  let sectionsHtml = "";
  const featured = Array.isArray(state.featuredSections) ? state.featuredSections : null;
  if (featured && featured.length) {
    const ordered = orderedFeaturedSections(featured, state.activeCategory);
    sectionsHtml = ordered
      .slice(0, 3)
      .map((s, idx) => homeV2GameSectionHtml(`${s.icon} ${s.name}`, `${s.games.length} เกม`, s.games.slice(0, 12), idx === 0 ? "home-v2-games" : "", s.lobbyCategory || ""))
      .join("");
  } else {
    const recommended = homeV2GamesFor(state.activeCategory, 12);
    const slots = mock.games.filter((game) => game.rawCategory === "slot").slice(0, 12);
    const live = mock.games.filter((game) => game.rawCategory === "live").slice(0, 12);
    sectionsHtml = homeV2GameSectionHtml("เกมแนะนำ", `${recommended.length ? `พบ ${recommended.length} เกม` : "ไม่พบเกม"}`, recommended, "home-v2-games")
      + homeV2GameSectionHtml("สล็อตยอดนิยม", "เกมสล็อตจริงจากระบบ", slots)
      + homeV2GameSectionHtml("คาสิโนสด", "โต๊ะไลฟ์คาสิโน", live);
  }
  return `<main class="home-v2-main"><div class="home-v2-content"><div class="home-v2-left">${homeV2AnnouncementHtml()}${homeV2HeroHtml()}${homeV2CategoryHtml()}${state.loggedIn ? `<div class="home-v2-member-mobile">${homeV2QuickActionsHtml()}</div>` : `${homeV2QuickActionsHtml()}`}${homeV2SiteMenusHtml()}${sectionsHtml}</div>${homeV2RightPanelHtml()}</div>${homeV2BottomSectionsHtml()}</main>`;
}
function homeV2LayoutSwitcherHtml() {
  const cur = state.layoutSkin || "classic";
  const open = state.layoutSwitcherOpen ? " open" : "";
  const options = LAYOUT_SKINS.map((s) => `<button class="home-v2-layout-opt${s.id === cur ? " active" : ""}" data-action="set-layout-skin" data-skin="${text(s.id)}"><span class="home-v2-layout-opt-icon">${text(s.icon)}</span><span>${text(s.name)}</span>${s.id === cur ? '<span class="home-v2-layout-opt-check">✓</span>' : ""}</button>`).join("");
  return `<div class="home-v2-layout-switcher${open}"><button class="home-v2-layout-fab" data-action="toggle-layout-switcher" title="เปลี่ยนรูปแบบหน้าจอ"><span>🎛️</span></button><div class="home-v2-layout-menu"><div class="home-v2-layout-menu-head">รูปแบบหน้าจอ</div>${options}</div></div>`;
}
function homeV2PageHtml() {
  const skin = `home-v2-layout-${state.layoutSkin || "classic"}`;
  return `<div class="home-v2 home-v2-shell ${homeV2ModeClass()} ${skin} ${state.loggedIn ? "home-v2-member" : "home-v2-guest"}">${homeV2HeaderHtml()}${homeV2MainHtml()}${homeV2MobileBottomNavHtml()}${drawerHtml()}${homeV2LayoutSwitcherHtml()}</div>`;
}
function quickMenuHtml() {
  const memberItems = state.loggedIn
    ? `<button class="quick-menu-chip" data-action="open-profile">สมาชิก</button><button class="quick-menu-chip" data-action="open-wallet">กระเป๋า</button><button class="quick-menu-chip" data-action="open-promotions">โปรโมชั่น</button><button class="quick-menu-chip" data-action="service-toast">บริการ 24 ชม.</button>`
    : `<button class="quick-menu-chip" data-action="open-promotions">โปรโมชั่น</button><button class="quick-menu-chip" data-action="open-contact">ติดต่อเรา</button><button class="quick-menu-chip" data-action="service-toast">บริการ 24 ชม.</button>`;
  return `<div class="quick-menu ${state.quickMenuOpen ? "open" : ""}"><div class="quick-menu-inner">${memberItems}</div></div>`;
}
function headerHtml() {
  const menuLabel = state.quickMenuOpen ? "ย่อเมนูด่วน" : "ดูเมนูด่วน";
  if (state.loggedIn) {
    return `<header class="topbar"><div class="topbar-inner"><div class="topbar-card compact-header"><div class="top-row member-top-row"><button class="icon-btn" data-action="toggle-drawer">☰</button><div class="logo-pill">${brandLogoHtml("site-logo")}<span class="logo-wordmark">${text(state.siteName || "")}</span></div>${apiStatusPillHtml()}<div class="member-mini"><span>${text(mock.user.username)}</span><strong>${money(mock.user.balance)}</strong></div><button class="icon-btn" data-action="refresh-wallet" ${state.loading.walletRefresh ? "disabled" : ""}>↻</button>${bellHtml("top-bell")}</div><div class="header-status-row"><div class="balance-box"><span class="balance-label">เพชร / แต้ม</span><span class="balance-value">${money(mock.user.diamonds)}</span></div><div class="balance-box"><span class="balance-label">เครดิต</span><span class="balance-value">${money(mock.user.creditDisplay)}</span></div><button class="quick-toggle" data-action="toggle-quick-menu">${text(menuLabel)} <span>${state.quickMenuOpen ? "⌃" : "⌄"}</span></button></div>${quickMenuHtml()}</div></div></header>`;
  }
  return `<header class="topbar"><div class="topbar-inner"><div class="topbar-card compact-header"><div class="top-row guest-top-row"><button class="icon-btn" data-action="toggle-drawer">☰</button><div class="logo-pill">${brandLogoHtml("site-logo")}<span class="logo-wordmark">${text(state.siteName || "")}</span></div>${apiStatusPillHtml()}<button class="secondary-btn" data-action="open-login">เข้าสู่ระบบ</button><button class="primary-btn" data-action="open-register">สมัครสมาชิก</button>${bellHtml("top-bell")}</div><div class="header-status-row guest-status-row"><div class="guest-state-pill">ผู้เยี่ยมชม</div><button class="quick-toggle" data-action="toggle-quick-menu">${text(menuLabel)} <span>${state.quickMenuOpen ? "⌃" : "⌄"}</span></button></div>${quickMenuHtml()}</div></div></header>`;
}

function bannerHtml() { const item = mock.banners[state.activeBanner]; return `<section class="section"><div class="banner-stage"><div class="banner-slide" style="background:${item.bg}"><div class="banner-content"><div class="banner-tag">${text(item.tag)}</div><h1 class="banner-title">${text(item.title)}</h1><p class="banner-text">${text(item.text)}</p></div><div class="banner-meta"><div class="banner-dots">${mock.banners.map((banner, index) => `<button class="dot-btn ${index === state.activeBanner ? "active" : ""}" data-action="banner-${index}" aria-label="banner-${index + 1}"></button>`).join("")}</div><div class="carousel-nav"><button class="banner-arrow" data-action="banner-prev">←</button><button class="banner-arrow" data-action="banner-next">→</button></div></div></div></div></section>`; }

function categoriesHtml() { return `<section class="section section-card"><div class="section-head"><div><h2 class="section-title">หมวดเกม</h2><div class="section-subtitle">ค้นหาเกมหรือค่ายเกมจาก mock data</div></div></div><div class="category-row">${mock.categories.map((item) => `<button class="category-btn ${item === state.activeCategory ? "active" : ""}" data-action="category-${item}">${text(item)}</button>`).join("")}</div><div class="search-row"><div class="search-shell"><input class="search-input" data-field="search" value="${text(state.search)}" placeholder="ค้นหาเกมหรือค่ายเกม"></div><button class="mini-btn" data-action="clear-search" aria-label="clear-search">✕</button></div></section>`; }

function gamesHtml() { const games = currentGames(); return `<section class="section section-card"><div class="section-head"><div><h2 class="section-title">รายการเกม</h2><div class="section-subtitle">${games.length > 0 ? `พบ ${games.length} เกม` : "ไม่พบข้อมูล"}</div></div></div>${games.length > 0 ? `<div class="games-grid">${games.map((game, index) => `<article class="game-card"><div class="game-rank">${index + 1}</div><div class="game-thumb" style="--thumb-bg:${game.bg}"><div class="game-provider">${text(game.provider)}</div><div class="game-badge">${text(game.badge)}</div></div><div class="game-name">${text(game.name)}</div><div class="helper-text">โหมดเดโม่</div><div class="game-actions"><button class="secondary-btn" data-action="mock-toast">รายการโปรด</button><button class="primary-btn" data-action="play-game">เล่นเกม</button></div></article>`).join("")}</div>` : '<div class="empty-box">ไม่พบข้อมูล</div>'}</section>`; }

function guestPanelsHtml() { return `<section class="section section-card guest-home-panel"><div class="section-head"><div><h2 class="section-title">เข้าสู่ ${text(state.siteName || "เว็บไซต์")} แบบผู้เยี่ยมชม</h2><div class="section-subtitle">ดู lobby เกม โปรโมชัน และข่าวสารได้โดยไม่ต้องเข้าสู่ระบบ</div></div></div><div class="guest-action-grid"><button class="primary-btn" data-action="open-register">สมัครสมาชิก</button><button class="secondary-btn" data-action="open-login">เข้าสู่ระบบ</button><button class="secondary-btn" data-action="open-promotions">ดูโปรโมชั่น</button></div></section>`; }
function memberPanelsHtml() { return `<div class="page-grid"><section class="section section-card"><div class="section-head"><div><h2 class="section-title">เมนูสมาชิก</h2><div class="section-subtitle">ทุกปุ่มที่ยังไม่ทำงานจริงจะใช้ toast หรือ modal mock</div></div></div><div class="menu-grid"><button class="menu-card" data-action="open-wallet"><div class="menu-title">กระเป๋า</div><div class="menu-desc">ดูเครดิต โปร และเมนูกิจกรรม</div></button><button class="menu-card" data-action="open-settings"><div class="menu-title">ตั้งค่า</div><div class="menu-desc">เสียงเพลง แอนิเมชัน และระดับเสียง</div></button><button class="menu-card" data-action="open-deposit-page"><div class="menu-title">ฝาก - ถอน</div><div class="menu-desc">เปิด flow ฝากเงินและถอนเงิน</div></button><button class="menu-card" data-action="open-promotions"><div class="menu-title">โปรโมชั่น</div><div class="menu-desc">รายการโปรโมชันตัวอย่าง</div></button><button class="menu-card" data-action="open-rebates"><div class="menu-title">รับยอดเสีย / คอมมิชชั่น</div><div class="menu-desc">ดูสิทธิ์รับยอดเสียและคอมมิชชั่น</div></button><button class="menu-card" data-action="open-tournaments"><div class="menu-title">ทัวร์นาเมนต์</div><div class="menu-desc">จัดอันดับแข่งขันชิงรางวัล</div></button><button class="menu-card" data-action="open-revenue"><div class="menu-title">สร้างรายได้</div><div class="menu-desc">ลิงก์แนะนำเพื่อนและรายได้เครือข่าย</div></button></div></section><section class="section section-card"><div class="section-head"><div><h2 class="section-title">สถานะสมาชิก PG77</h2><div class="section-subtitle">ทุกข้อมูลเป็น mock data</div></div></div><div class="wallet-grid"><div class="stat-card"><div class="menu-title">Username</div><div class="menu-desc">${text(mock.user.username)}</div></div><div class="stat-card"><div class="menu-title">Ranking</div><div class="menu-desc">${text(mock.user.ranking)}</div></div><div class="stat-card"><div class="menu-title">เครดิต</div><div class="menu-desc">${money(mock.user.creditDisplay)}</div></div><div class="stat-card"><div class="menu-title">ยอดเงินคงเหลือ</div><div class="menu-desc">${money(mock.user.balance)}</div></div></div></section></div>`; }
function quickPanelsHtml() { return state.loggedIn ? memberPanelsHtml() : guestPanelsHtml(); }

function floatingHtml() { return `<div class="float-stack">${bellHtml("floating-bell")}<button class="float-btn" data-action="line-toast"><div class="float-label">LINE</div></button><button class="float-btn" data-action="tg-toast"><div class="float-label">TG</div></button>${state.loggedIn ? `<button class="float-btn wallet-float-btn" data-action="open-wallet"><div class="float-icon">👛</div><div class="float-label">กระเป๋า</div></button><button class="float-btn settings-float-btn" data-action="open-settings"><div class="float-icon">⚙️</div><div class="float-label">ตั้งค่า</div></button>` : ""}</div>`; }
function bottomHtml() { if (!state.loggedIn) return `<div class="bottom-dock guest-bottom"><div class="bottom-nav"><button class="bottom-btn active" data-action="bottom-home">หน้าหลัก</button><button class="bottom-btn" data-action="open-promotions">โปรโมชั่น</button><button class="bottom-btn center active" data-action="game-center">🎮</button><button class="bottom-btn" data-action="open-contact">ติดต่อ</button><button class="bottom-btn" data-action="open-login">Login</button></div></div>`; return `<div class="bottom-dock"><div class="bottom-nav"><button class="bottom-btn active" data-action="bottom-home">หน้าหลัก</button><button class="bottom-btn" data-action="open-deposit-bottom">ฝากเงิน</button><button class="bottom-btn center active" data-action="game-center">🎮</button><button class="bottom-btn" data-action="open-deposit-bottom">ถอนเงิน</button><button class="bottom-btn" data-action="open-wallet">กระเป๋า</button></div></div>`; }
function homePageHtml() { return `<div class="app-shell ${state.loggedIn ? "member-state" : "guest-state"} ${state.quickMenuOpen ? "quick-open" : ""}">${headerHtml()}<main class="page-wrap">${announcementHtml()}${bannerHtml()}${categoriesHtml()}${gamesHtml()}${quickPanelsHtml()}</main>${floatingHtml()}${bottomHtml()}${drawerHtml()}</div>`; }
function drawerIcon(label) {
  const icons = {
    "ฝาก - ถอน": "💳",
    "ข้อมูลโปรไฟล์": "👤",
    "ประวัติการใช้งาน": "🕘",
    "โปรโมชั่น": "🎁",
    "รับยอดเสีย": "🪙",
    "สร้างรายได้": "💼",
    "รับเครดิตฟรี": "🎁",
    "กรอกโค้ด": "🎟️",
    "กล่องสุ่ม": "📦",
    "กงล้อ": "🎡",
    "เช็คอิน": "📅",
    Ranking: "👑",
    "ร้านค้า": "🛍️",
    "ติดต่อเรา": "🎧",
    "เปลี่ยนภาษา": "🌐",
    "คู่มือ": "📘",
    "คู่มือการดาวน์โหลด": "⬇️",
    "ดาวน์โหลดแอป": "📱",
    "ออกจากระบบ": "🚪",
    "เข้าสู่ระบบ": "🔐",
    "สมัครสมาชิก": "📝",
    "ติดต่อบริการ 24 ชั่วโมง": "🛟"
  };
  return icons[label] || "•";
}
function drawerLinkHtml(item) { return `<button class="side-link" data-action="drawer-item" data-item="${text(item)}"><span class="side-link-icon">${text(drawerIcon(item))}</span><span class="side-link-text">${text(item)}</span></button>`; }
function drawerSection(title, items) { return `<div class="side-section"><h3 class="side-title">${text(title)}</h3><div class="side-list">${items.map(drawerLinkHtml).join("")}</div></div>`; }

function drawerHtml() {
  if (!state.loggedIn) {
    return `<aside class="drawer ${state.drawerOpen ? "open" : ""}"><div class="drawer-panel"><div class="drawer-head"><div class="drawer-title">${text(state.siteName || "MENU")} MENU</div><button class="icon-btn" data-action="close-drawer">✕</button></div><div class="drawer-card guest-drawer-card">${brandLogoHtml("modal-logo")}<div class="menu-title">ยังไม่ได้เข้าสู่ระบบ</div><div class="menu-desc">กดเข้าสู่ระบบหรือสมัครสมาชิกเพื่อดูเมนูสมาชิกเต็มรูปแบบ</div></div><div class="side-section"><div class="side-list"><button class="side-link" data-action="open-login"><span class="side-link-icon">🔐</span><span class="side-link-text">เข้าสู่ระบบ</span></button><button class="side-link" data-action="open-register"><span class="side-link-icon">📝</span><span class="side-link-text">สมัครสมาชิก</span></button><button class="side-link" data-action="service-toast"><span class="side-link-icon">🛟</span><span class="side-link-text">ติดต่อบริการ 24 ชั่วโมง</span></button><button class="side-link" data-action="open-app-download"><span class="side-link-icon">📱</span><span class="side-link-text">ดาวน์โหลดแอป</span></button></div></div></div></aside>`;
  }
  return `<aside class="drawer ${state.drawerOpen ? "open" : ""}"><div class="drawer-panel"><div class="drawer-head"><div class="drawer-title">${text(state.siteName || "MEMBER")} MEMBER</div><button class="icon-btn" data-action="close-drawer">✕</button></div><div class="drawer-card member-drawer-card">${brandLogoHtml("modal-logo")}<div class="drawer-user"><div class="avatar-badge">👤</div><div><div class="menu-title">${text(mock.user.username)}</div><div class="menu-desc member-subline">Ranking: ${text(mock.user.ranking)}</div></div></div></div>${drawerSection("เมนูหลัก", ["ฝาก - ถอน", "ข้อมูลโปรไฟล์", "ประวัติการใช้งาน", "โปรโมชั่น"])}${drawerSection("รับรายได้", ["รับยอดเสีย", "สร้างรายได้"])}${drawerSection("กิจกรรมรับโชค", ["รับเครดิตฟรี", "กรอกโค้ด", "กล่องสุ่ม", "กงล้อ", "เช็คอิน", "Ranking", "ร้านค้า"])}${drawerSection("เพิ่มเติม", ["ดาวน์โหลดแอป", "ติดต่อเรา", "เปลี่ยนภาษา", "คู่มือ", "คู่มือการดาวน์โหลด", "ออกจากระบบ"])}</div></aside>`;
}

function authTabsHtml() { return `<div class="auth-tabs"><button class="auth-toggle ${state.modalTabs.auth === "login" ? "active" : ""}" data-action="auth-login">เข้าสู่ระบบ</button><button class="auth-toggle ${state.modalTabs.auth === "register" ? "active" : ""}" data-action="auth-register">สมัครสมาชิก</button></div>`; }
function authIcon(name) {
  const icons = {
    phone: '<svg viewBox="0 0 24 24"><path d="M8 3.8h8a2 2 0 0 1 2 2v12.4a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5.8a2 2 0 0 1 2-2Z"/><path d="M10 17.4h4"/></svg>',
    line: '<svg viewBox="0 0 24 24"><path d="M4 11.2C4 7.3 7.6 4.5 12 4.5s8 2.8 8 6.7-3.6 6.7-8 6.7h-.7L7.5 20v-3.3C5.4 15.5 4 13.5 4 11.2Z"/><path d="M8 10.2v3M11 10.2v3M14 10.2h2M14 13.2h2"/></svg>',
    telegram: '<svg viewBox="0 0 24 24"><path d="M20.5 4.5 3.7 11.1c-.7.3-.7 1.3.1 1.5l4.3 1.3 1.7 4.7c.2.7 1.1.8 1.5.2l2.4-3.2 4.2 3c.6.4 1.3.1 1.4-.6l2.3-12.5c.1-.7-.5-1.2-1.1-1Z"/><path d="m8.2 13.8 8.5-5.2-6.9 7.1"/></svg>',
    email: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m5 8 7 5 7-5"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="m5 12 4.2 4.2L19 6.8"/></svg>'
  };
  return `<span class="auth-icon auth-icon-${text(name)}" aria-hidden="true">${icons[name] || icons.phone}</span>`;
}
// Official LINE brand logo (filled glyph) for the real "Log in with LINE" button.
function lineOfficialIcon() {
  return '<span class="auth-icon auth-icon-line-official" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.281.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/></svg></span>';
}
// Official Google "G" brand logo (4-colour) for the real "Sign in with Google" button.
function googleOfficialIcon() {
  return '<span class="auth-icon auth-icon-google-official" aria-hidden="true"><svg viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.99.66-2.26 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"/></svg></span>';
}
function registerField(label, key, value, error, opts) { const id = `${key}Input`; const inv = error ? " field-invalid" : ""; const o = opts || {}; const ph = o.placeholder != null ? o.placeholder : label; const extra = `${o.inputmode ? ` inputmode="${text(o.inputmode)}"` : ""}${o.maxlength ? ` maxlength="${text(o.maxlength)}"` : ""}`; const hint = o.hint ? `<div class="field-hint">${text(o.hint)}</div>` : ""; return `<div><label class="field-label" for="${text(id)}">${text(label)}</label><div class="field-shell${inv}"><input id="${text(id)}" class="field-input" data-field="${key}" value="${text(value)}" placeholder="${text(ph)}"${extra}></div>${hint}${error ? `<div class="validation">${text(typeof error === "string" ? error : "กรุณากรอกข้อมูล")}</div>` : ""}</div>`; }
function registerPasswordField(key = "registerPassword", label = "รหัสผ่าน", error = state.errors.register.password) { const id = `${key}Input`; return `<div><label class="field-label" for="${text(id)}">${text(label)}</label><div class="field-shell field-input-wrap"><input id="${text(id)}" class="field-input" type="${state.form.registerReveal ? "text" : "password"}" data-field="${text(key)}" value="${text(state.form[key])}" placeholder="${text(label)}"><button class="field-toggle" type="button" data-action="toggle-register-reveal">${state.form.registerReveal ? "ซ่อน" : "แสดง"}</button></div>${validationText(error)}</div>`; }
function selectField(label, key, value, options, error) { const id = `${key}Input`; const inv = error ? " field-invalid" : ""; return `<div><label class="field-label" for="${text(id)}">${text(label)}</label><div class="select-shell${inv}"><select id="${text(id)}" class="select-input" data-field="${key}"><option value="">${text(label)}</option>${options.map((item) => `<option value="${text(item)}" ${item === value ? "selected" : ""}>${text(item)}</option>`).join("")}</select></div>${error ? `<div class="validation">${text(typeof error === "string" ? error : "กรุณากรอกข้อมูล")}</div>` : ""}</div>`; }
function amountInputField(label, key, value) { return `<div><label class="field-label">${text(label)}</label><div class="field-shell field-input-wrap"><input class="field-input" inputmode="numeric" data-field="${key}" value="${text(value)}" placeholder="${text(label)}"><span class="input-suffix">บาท</span></div></div>`; }
function amountButtons(field) { const values = field === "qrAmount" ? depositData().qrQuickAmounts : depositData().quickAmounts; return `<div class="amount-grid">${values.map((item) => `<button class="amount-btn ${state.form[field] === item ? "active" : ""}" data-action="amount-pick" data-field-key="${field}" data-value="${item}">${Number(item).toLocaleString("en-US")}</button>`).join("")}</div>`; }
function depositAmountBlock(field, label, error) { return `${amountInputField(label, field, state.form[field])}${error ? `<div class="validation">${text(error)}</div>` : ""}${amountButtons(field)}`; }
function authErrorSummary(errors) {
  const messages = Object.values(errors || {}).filter(Boolean).map((item) => typeof item === "string" ? item : "กรุณากรอกข้อมูลให้ครบ");
  return messages.length ? `<div class="auth-error-summary"><strong>ตรวจสอบข้อมูล</strong><span>${text(messages[0])}${messages.length > 1 ? ` และอีก ${messages.length - 1} รายการ` : ""}</span></div>` : "";
}
// Real social logins only (LINE / Telegram when the tenant has them active).
// The mock Email button + mock fallbacks are dropped. Returns "" if none active.
function authRealSocialHtml() {
  const providers = (state.authConfig && state.authConfig.providers) || {};
  const btns = [];
  if (providers.google) btns.push(`<button class="auth-social-button google-real" data-action="google-login"${state.loading.googleLogin ? " disabled" : ""}>${googleOfficialIcon()}<span>${state.loading.googleLogin ? "กำลังเปิด Google..." : "เข้าสู่ระบบด้วย Google"}</span></button>`);
  if (providers.line) btns.push(`<button class="auth-social-button line-real" data-action="line-login"${state.loading.lineLogin ? " disabled" : ""}>${lineOfficialIcon()}<span>${state.loading.lineLogin ? "กำลังเปิด LINE..." : "เข้าสู่ระบบด้วย LINE"}</span></button>`);
  if (providers.telegram) btns.push(`<button class="auth-social-button telegram-real" data-action="telegram-login">${authIcon("telegram")}<span>Telegram</span></button>`);
  if (!btns.length) return "";
  return `<div class="auth-divider"><span>หรือเข้าสู่ระบบด้วย</span></div><div class="auth-social-row">${btns.join("")}</div>`;
}
function authSocialButtonsHtml(prefix = "login-social") {
  const providers = (state.authConfig && state.authConfig.providers) || {};
  // Telegram / LINE are REAL logins when the tenant has them enabled + active;
  // otherwise they are shown as mocks like the others.
  const telegramReal = Boolean(providers.telegram);
  const lineReal = Boolean(providers.line);
  const telegramBtn = telegramReal
    ? `<button class="auth-social-button telegram-real" data-action="telegram-login">${authIcon("telegram")}<span>Telegram</span></button>`
    : `<button class="auth-social-button" data-action="${text(prefix)}" data-method="telegram">${authIcon("telegram")}<span>Telegram</span></button>`;
  const lineBtn = lineReal
    ? `<button class="auth-social-button line-real" data-action="line-login"${state.loading.lineLogin ? " disabled" : ""}>${lineOfficialIcon()}<span>${state.loading.lineLogin ? "กำลังเปิด LINE..." : "LINE"}</span></button>`
    : `<button class="auth-social-button" data-action="${text(prefix)}" data-method="line">${authIcon("line")}<span>LINE</span></button>`;
  return `<div class="auth-social-row">${lineBtn}${telegramBtn}<button class="auth-social-button" data-action="${text(prefix)}" data-method="email">${authIcon("email")}<span>Email</span></button></div>`;
}
function registerStepperHtml() {
  const steps = [["1", "วิธีสมัคร"], ["2", "ข้อมูลบัญชี"], ["3", "ยืนยัน"]];
  return `<div class="auth-stepper">${steps.map(([index, label]) => `<div class="auth-step ${state.registerStep === Number(index) ? "active" : ""} ${state.registerStep > Number(index) ? "done" : ""}"><span>${text(index)}</span><strong>${text(label)}</strong></div>`).join("")}</div>`;
}
function registerMethodsHtml() {
  const providers = (state.authConfig && state.authConfig.providers) || {};
  const telegramReal = Boolean(providers.telegram);
  const lineReal = Boolean(providers.line);
  const googleReal = Boolean(providers.google);
  const methods = [
    ["phone", "สมัครด้วยเบอร์โทรศัพท์", "ใช้เบอร์โทรและตั้งรหัสผ่าน", "phone"],
    ["google", "สมัครด้วย Google", googleReal ? "กดครั้งเดียว เข้าผ่าน Google (Email)" : "เชื่อมต่อ Google mock", "google"],
    ["line", "สมัครด้วย LINE", lineReal ? "กดครั้งเดียว เข้าผ่าน LINE" : "เชื่อมต่อ LINE mock", "line"],
    ["telegram", "สมัครด้วย Telegram", telegramReal ? "กดครั้งเดียว เข้าผ่าน Telegram" : "เชื่อมต่อ Telegram mock", "telegram"]
  ];
  var iconFor = function (id) { return id === "google" ? googleOfficialIcon() : authIcon(id); };
  return `<div class="auth-method-grid">${methods.map(([id, title, desc, icon]) => `<button class="auth-method-card ${state.registerMethod === id ? "active" : ""}${id === "telegram" && telegramReal ? " telegram-real-card" : ""}${id === "google" && googleReal ? " google-real-card" : ""}" data-action="register-method" data-method="${text(id)}">${iconFor(icon)}<strong>${text(title)}</strong><span>${text(desc)}</span></button>`).join("")}</div>`;
}
function registerConnectBox(method, connected) {
  const label = method === "line" ? "LINE" : "Telegram";
  return `<div class="auth-connect-card ${connected ? "connected" : ""}"><div>${authIcon(method)}<div><strong>เชื่อมต่อ ${text(label)} mock</strong><span>${connected ? "เชื่อมต่อ mock แล้ว" : "กดปุ่มเพื่อจำลองการเชื่อมต่อ"}</span></div></div><button class="${connected ? "secondary-btn" : "primary-btn"}" data-action="register-connect-${text(method)}">${connected ? "เชื่อมต่อแล้ว" : `เชื่อมต่อ ${text(label)}`}</button>${validationText(state.errors.register[method])}</div>`;
}
function registerStepOneHtml() {
  return `<div class="auth-wizard-body">${authErrorSummary(state.errors.register)}<div class="auth-step-title"><h4>เลือกวิธีสมัคร</h4><p>เลือกช่องทางที่สะดวกที่สุดสำหรับคุณ</p></div>${registerMethodsHtml()}</div>`;
}
function registerStepTwoHtml() {
  const errors = state.errors.register;
  const identity = state.registerMethod === "email"
    ? registerField("Email *", "registerEmail", state.form.registerEmail, errors.email)
    : state.registerMethod === "line"
      ? registerConnectBox("line", state.registerLineConnected)
      : state.registerMethod === "telegram"
        ? registerConnectBox("telegram", state.registerTelegramConnected)
        : registerField("เบอร์โทรศัพท์ *", "registerPhone", state.form.registerPhone, errors.phone, { placeholder: "เช่น 0812345678", inputmode: "tel", maxlength: 10, hint: "เบอร์มือถือ 10 หลัก ขึ้นต้นด้วย 0 (ใช้ยืนยันตัวตน)" });
  return `<div class="auth-wizard-body">${authErrorSummary(errors)}<div class="auth-step-title"><h4>ข้อมูลบัญชี</h4><p>ช่องทาง: ${text(registerMethodLabel())}</p></div><div class="auth-form-grid compact">${identity}${registerPasswordField("registerPassword", "รหัสผ่าน *", errors.password)}${registerPasswordField("registerConfirmPassword", "ยืนยันรหัสผ่าน *", errors.confirmPassword)}</div></div>`;
}
function registerStepThreeHtml() {
  const errors = state.errors.register;
  const reviewRows = [
    ["ช่องทางสมัคร", registerMethodLabel()],
    ["ข้อมูลติดต่อ", registerIdentityValue() || "-"],
    ["ธนาคาร", state.form.registerBank || "-"],
    ["ชื่อบัญชี", state.form.registerName || "-"],
    ["โบนัส", state.form.registerBonus || "-"]
  ];
  return `<div class="auth-wizard-body">${authErrorSummary(errors)}<div class="auth-step-title"><h4>บัญชีธนาคาร + ยืนยัน</h4><p>ตรวจสอบข้อมูลก่อนสมัครสมาชิก</p></div><div class="auth-form-grid">${selectField("เลือกธนาคารของคุณ *", "registerBank", state.form.registerBank, REGISTRATION_BANK_CODES, errors.bank)}${registerField("เลขบัญชีธนาคาร *", "registerAccount", state.form.registerAccount, errors.account, { placeholder: "เช่น 1234567890", inputmode: "numeric", maxlength: 15, hint: "เลขบัญชี 10-15 หลัก (ตัวเลขเท่านั้น ต้องตรงกับชื่อ)" })}${registerField("ชื่อ - นามสกุล *", "registerName", state.form.registerName, errors.name, { placeholder: "เช่น สมชาย ใจดี", hint: "ชื่อ-นามสกุลจริง ตรงกับบัญชีธนาคาร (ใช้ยืนยันตัวตน)" })}${selectField("รู้จักเราจากช่องทางไหน *", "registerSource", state.form.registerSource, registerSourceOptions(), errors.source)}<div><label class="field-label">รับโบนัส</label><div class="radio-row"><label class="radio-chip ${state.form.registerBonus === "รับโบนัส" ? "active" : ""}"><input type="radio" name="registerBonus" data-field="registerBonus" value="รับโบนัส" ${state.form.registerBonus === "รับโบนัส" ? "checked" : ""}> รับโบนัส</label><label class="radio-chip ${state.form.registerBonus === "ไม่รับโบนัส" ? "active" : ""}"><input type="radio" name="registerBonus" data-field="registerBonus" value="ไม่รับโบนัส" ${state.form.registerBonus === "ไม่รับโบนัส" ? "checked" : ""}> ไม่รับโบนัส</label></div></div><div class="auth-accept-row"><div class="auth-check-line"><input id="registerAccepted" type="checkbox" data-field="registerAccepted" ${state.form.registerAccepted ? "checked" : ""}><label for="registerAccepted">ยอมรับเงื่อนไขในการสมัครสมาชิก *</label></div>${validationText(errors.accepted)}</div></div><div class="auth-review-card"><h4>สรุปข้อมูลสมัคร</h4>${reviewRows.map(([label, value]) => `<div><span>${text(label)}</span><strong>${text(value)}</strong></div>`).join("")}</div></div>`;
}
// OTP block shown on the last register step when the tenant requires sign-up OTP.
function registerOtpBlockHtml() {
  if (state.registerStep !== 3 || !signupOtpRequired()) return "";
  const otp = state.otp || {};
  const verified = otp.verified && otp.phone === String(state.form.registerPhone || "").trim();
  if (verified) {
    return `<div class="auth-otp-block verified"><div class="auth-otp-title">✅ ยืนยันเบอร์แล้ว</div><div class="helper-text">พร้อมสมัครสมาชิก</div></div>`;
  }
  if (otp.phase === "code") {
    return `<div class="auth-otp-block"><div class="auth-otp-title">ยืนยันรหัส OTP</div><div class="helper-text">ส่งรหัสไปที่ ${text(otp.phone || "")} (โหมดทดสอบใช้ 123456)</div><div class="field-shell"><input class="field-input" data-field="otpCode" inputmode="numeric" maxlength="6" value="${text(state.form.otpCode || "")}" placeholder="กรอกรหัส 6 หลัก"></div><div class="auth-otp-actions"><button class="secondary-btn" data-action="otp-resend" ${state.loading.otpSend ? "disabled" : ""}>${state.loading.otpSend ? "กำลังส่ง..." : "ส่งรหัสใหม่"}</button><button class="auth-submit" data-action="otp-verify" ${state.loading.otpVerify ? "disabled" : ""}>${state.loading.otpVerify ? "กำลังยืนยัน..." : "ยืนยัน OTP"}</button></div></div>`;
  }
  return `<div class="auth-otp-block"><div class="auth-otp-title">ยืนยันเบอร์ด้วย OTP</div><div class="helper-text">เว็บนี้ต้องยืนยันเบอร์ก่อนสมัคร</div><button class="auth-submit" data-action="otp-send" ${state.loading.otpSend ? "disabled" : ""}>${state.loading.otpSend ? "กำลังส่ง..." : "ส่งรหัส OTP"}</button></div>`;
}
function registerWizardHtml() {
  const body = state.registerStep === 1 ? registerStepOneHtml() : state.registerStep === 2 ? registerStepTwoHtml() : registerStepThreeHtml();
  const back = state.registerStep > 1 ? `<button class="secondary-btn" data-action="register-back">ย้อนกลับ</button>` : "";
  const otpBlock = registerOtpBlockHtml();
  // When OTP is required and not yet verified, the submit button acts as
  // "send OTP" (handled in submitRegisterMember); label stays the same.
  const next = state.registerStep < 3 ? `<button class="auth-submit" data-action="register-next">ถัดไป</button>` : `<button class="${state.loading.register ? "disabled-btn" : "auth-submit"}" data-action="submit-register" ${state.loading.register ? "disabled" : ""}>${state.loading.register ? "กำลังสมัคร..." : "ยืนยันสมัครสมาชิก"}</button>`;
  return `<div class="auth-wizard">${registerStepperHtml()}${body}${otpBlock}<div class="auth-wizard-footer">${back}${next}</div></div>`;
}
// "พบปัญหา? ติดต่อฝ่ายบริการลูกค้า" — a real clickable link to the admin-set
// customer-service URL (from ตั้งค่าเว็บไซต์ > ติดต่อ). Falls back to LINE/Telegram
// contact if CS is not set; hidden entirely if nothing is configured.
function csContactHtml() {
  const c = state.siteContact || {};
  const url = c.customerServiceUrl || c.lineUrl || c.telegramUrl || "";
  if (!url) return "";
  return `<div class="helper-text auth-cs-line">พบปัญหา? <a class="link-btn" href="${text(url)}" target="_blank" rel="noopener noreferrer">ติดต่อฝ่ายบริการลูกค้า</a></div>`;
}
function authModalHtml() {
  const tabs = authTabsHtml();
  if (state.modalTabs.auth === "login") {
    return modalShell("เข้าสู่ระบบ", `${tabs}<div class="auth-brand">${brandLogoHtml("modal-logo")}<div class="auth-title">${text(state.siteName || "")}</div></div><div class="auth-panel field-stack">${authErrorSummary(state.errors.login)}<div><label class="field-label" for="loginPhoneInput">เบอร์โทรศัพท์ / Email</label><div class="field-shell"><input id="loginPhoneInput" class="field-input" data-field="loginPhone" value="${text(state.form.loginPhone)}" placeholder="กรอกเบอร์โทรศัพท์หรือ Email"></div>${fieldError(state.errors.login, "phone")}</div><div><label class="field-label" for="loginPasswordInput">รหัสผ่าน</label><div class="field-shell field-input-wrap"><input id="loginPasswordInput" class="field-input" type="${state.form.loginReveal ? "text" : "password"}" data-field="loginPassword" value="${text(state.form.loginPassword)}" placeholder="กรอกรหัสผ่าน"><button class="field-toggle" type="button" data-action="toggle-login-reveal">${state.form.loginReveal ? "ซ่อน" : "แสดง"}</button></div>${fieldError(state.errors.login, "password")}</div><div class="checkbox-row"><div class="auth-check-line"><input id="loginRemember" type="checkbox" data-field="loginRemember" ${state.form.loginRemember ? "checked" : ""}><label for="loginRemember">จดจำฉันไว้ในระบบ</label></div><button class="link-btn" type="button" data-action="forgot-password">ลืมรหัสผ่าน?</button></div><button class="${state.loading.login ? "disabled-btn" : "auth-submit"}" data-action="submit-login" ${state.loading.login ? "disabled" : ""}>${state.loading.login ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ"}</button>${authRealSocialHtml()}${csContactHtml()}</div>`, { panelClass: "auth-modal-panel" });
  }
  return modalShell("สมัครสมาชิก", `${tabs}<div class="auth-brand auth-brand-compact">${brandLogoHtml("modal-logo")}<div><div class="auth-title">${text(state.siteName || "")}</div><div class="helper-text">สมัครสมาชิกใหม่</div></div></div>${registerWizardHtml()}${csContactHtml()}`, { panelClass: "auth-modal-panel auth-register-panel" });
}

function depositTabsHtml() { return `<div class="deposit-top-tabs"><button class="auth-toggle ${state.modalTabs.deposit === "deposit" ? "active" : ""}" data-action="deposit-tab">ฝากเงิน</button><button class="auth-toggle ${state.modalTabs.deposit === "withdraw" ? "active" : ""}" data-action="withdraw-tab">ถอนเงิน</button></div>`; }
function depositPromoField() { const options = [...depositData().promotions]; if (state.selectedPromotionId && !options.includes(state.form.depositPromo)) options.push(state.form.depositPromo); return selectField("โปรโมชั่น", "depositPromo", state.form.depositPromo, options, false); }
function depositBackAction() { return state.depositEntry === "drawer" ? "deposit-back-drawer" : "close-modal"; }
function depositMethodTestId(id) { return `deposit-method-${text(id)}`; }

// Bank brand theme: brand color + short label used to render a colored logo
// chip on each receiving-account card. A real PNG logo is used when present at
// /admin/assets/banks/<code>.png; otherwise the colored initials chip shows
// (so it looks good even before logo files are uploaded).
const BANK_THEME = {
  KBANK: { color: "#138f2d", label: "KBANK", short: "K" },
  SCB: { color: "#4e2a84", label: "SCB", short: "SCB" },
  BBL: { color: "#1e4598", label: "BBL", short: "BBL" },
  KTB: { color: "#00a4e4", label: "KTB", short: "KTB" },
  BAY: { color: "#fec20e", label: "BAY", short: "BAY" },
  TTB: { color: "#1279be", label: "TTB", short: "ttb" },
  GSB: { color: "#eb198d", label: "GSB", short: "GSB" },
  BAAC: { color: "#4b9e46", label: "BAAC", short: "ธกส" },
  UOB: { color: "#005eb8", label: "UOB", short: "UOB" },
  CIMB: { color: "#7a1e1e", label: "CIMB", short: "CIMB" },
  KKP: { color: "#635f98", label: "KKP", short: "KKP" },
  TISCO: { color: "#00408f", label: "TISCO", short: "TIS" },
  LHB: { color: "#6d6e71", label: "LH BANK", short: "LH" },
  TRUEWALLET: { color: "#f04e23", label: "TrueMoney", short: "TMN" },
  TRUEMONEY: { color: "#f04e23", label: "TrueMoney", short: "TMN" },
};
function bankThemeFor(code) {
  const key = String(code || "").toUpperCase().replace(/\s+/g, "");
  return BANK_THEME[key] || { color: "#2b6cb0", label: key || "BANK", short: (key || "B").slice(0, 3) };
}
// Colored bank logo chip. Priority: uploaded logoUrl (from backoffice) > PNG at
// /admin/assets/banks/<code>.png > colored initials chip (fallback).
function bankLogoHtml(code, size = 44, logoUrl = "") {
  const key = String(code || "").toUpperCase().replace(/\s+/g, "");
  const theme = bankThemeFor(key);
  const px = Number(size) || 44;
  const uploaded = String(logoUrl || "").trim();
  const src = uploaded || `/admin/assets/banks/${text(key.toLowerCase())}.png`;
  const fallback = `<span class="bank-logo-fallback" style="background:${theme.color}">${text(theme.short)}</span>`;
  if (!key && !uploaded) return `<span class="bank-logo" style="width:${px}px;height:${px}px">${fallback}</span>`;
  return `<span class="bank-logo" style="width:${px}px;height:${px}px;background:${theme.color}"><img src="${text(src)}" alt="${text(theme.label)}" onerror="this.style.display='none';this.parentElement.classList.add('bank-logo-noimg');this.parentElement.setAttribute('data-short','${text(theme.short)}')"></span>`;
}

function normalizeDepositMethodId(id) {
  const aliases = { qr: "qr-pay", wallet: "truemoney-wallet", gift: "true-wallet-gift", confirm: "confirm-deposit" };
  return aliases[id] || id || "auto";
}
function currentDepositMethod() { const methodId = normalizeDepositMethodId(state.selectedDepositMethod); return depositData().depositMethods.find((item) => item.id === methodId) || depositData().depositMethods[0]; }
// Prefer real backoffice bank accounts; fall back to mock only if none set.
function depositAccountPool() {
  const real = Array.isArray(state.siteBankAccounts) ? state.siteBankAccounts : [];
  return real.length ? real : depositData().depositAccounts;
}
function depositAccountsForMethod(methodId = state.selectedDepositMethod) { const normalized = normalizeDepositMethodId(methodId); return depositAccountPool().filter((account) => account.methods.includes(normalized)); }
function selectedDepositAccount() { return depositAccountPool().find((account) => account.id === state.selectedDepositAccount) || depositAccountsForMethod()[0] || null; }
function sectionTitle(label, sub = "") { return `<div class="deposit-section-head"><h4>${text(label)}</h4>${sub ? `<span>${text(sub)}</span>` : ""}</div>`; }

// A collapsible section head. Clicking it toggles state.depositCollapse[key].
// Used so the member can fold away the method/account pickers once chosen.
function collapsibleSectionHead(key, label, sub = "") {
  const collapsed = state.depositCollapse && state.depositCollapse[key];
  return `<button type="button" class="deposit-section-head deposit-collapse-head${collapsed ? " is-collapsed" : ""}" data-action="deposit-collapse" data-collapse="${text(key)}" aria-expanded="${collapsed ? "false" : "true"}"><h4>${text(label)}</h4>${sub ? `<span>${text(sub)}</span>` : ""}<span class="deposit-collapse-caret">${collapsed ? "▸" : "▾"}</span></button>`;
}
function isSectionCollapsed(key) { return Boolean(state.depositCollapse && state.depositCollapse[key]); }

function amountButtons(field) {
  const values = field === "qrAmount" ? depositData().qrQuickAmounts : depositData().quickAmounts;
  return `<div class="amount-chip-row">${values.map((item) => `<button class="amount-chip ${state.form[field] === item ? "active" : ""}" data-action="amount-pick" data-field-key="${field}" data-value="${text(item)}">${Number(item).toLocaleString("en-US")}</button>`).join("")}</div>`;
}

function depositAmountBlock(field, label, error) { return `${amountInputField(label, field, state.form[field])}${error ? `<div class="validation">${text(error)}</div>` : ""}${amountButtons(field)}`; }

// Which deposit methods to actually show the member. Bank-transfer methods
// (auto/decimal/slip/confirm) only when real receiving accounts exist. Gateway
// methods only when that provider is active in backoffice. Hides pure mock.
function availableDepositMethods() {
  // PRODUCT DECISION (2026-07-28): the member deposit page shows ONLY the
  //   แนบสลิป (slip upload) channel. ฝากออโต้ ฝากไว (auto) และ TrueMoney wallet
  //   ถูกซ่อนไว้ชั่วคราวตามคำขอ (code kept for future use, not deleted).
  return depositData().depositMethods.filter((m) => {
    switch (m.id) {
      // PromptPay QR (no-gateway): shown when the admin enabled it.
      case "promptpay-qr": return !!state.promptpayEnabled;
      // แนบสลิป: the only visible channel for now.
      case "slip": return true;
      // Hidden channels (temporarily): ฝากออโต้ / TrueMoney / อื่น ๆ
      case "auto":
      case "truemoney-wallet":
      case "decimal":
      case "qr-pay":
      case "true-wallet-gift":
      case "confirm-deposit":
        return false;
      default:
        return false;
    }
  });
}

function depositMethodCarouselHtml() {
  const items = availableDepositMethods();
  if (!items.length) return `<section class="deposit-section">${sectionTitle("ช่องทางแนะนำ", "เลื่อนเพื่อเลือกช่องทาง")}<div class="notice-alert danger">ยังไม่มีช่องทางฝากเปิดให้บริการ กรุณาติดต่อฝ่ายบริการลูกค้า</div></section>`;
  const collapsed = isSectionCollapsed("methods");
  const current = currentDepositMethod();
  const sub = collapsed && current ? `เลือกอยู่: ${current.label}` : "เลื่อนเพื่อเลือกช่องทาง";
  // Real methods are all live; drop the "Mock" chips since we only show real ones.
  const body = collapsed ? "" : `<div class="method-carousel" data-testid="deposit-method-list">${items.map((item) => `<button type="button" class="method-card ${state.selectedDepositMethod === item.id ? "active" : ""}" data-action="select-deposit-method" data-method="${text(item.id)}" data-testid="${depositMethodTestId(item.id)}" aria-pressed="${state.selectedDepositMethod === item.id ? "true" : "false"}"><div class="method-card-top"><span class="method-icon">${text(item.icon)}</span><span class="method-badge">${text(item.badge)}</span></div><strong>${text(item.label)}</strong><p>${text(item.text)}</p><div class="method-status success">เปิดใช้งาน</div></button>`).join("")}</div>`;
  return `<section class="deposit-section">${collapsibleSectionHead("methods", "ช่องทางแนะนำ", sub)}${body}</section>`;
}

function depositAccountCarouselHtml() {
  const accounts = depositAccountsForMethod();
  if (!accounts.length) return `<section class="deposit-section">${sectionTitle("บัญชี / Payment ที่สะดวกที่สุด", "ตามช่องทางที่เลือก")}<div class="notice-alert danger">ไม่มีบัญชีที่สามารถทำรายการได้ในตอนนี้</div></section>`;
  const collapsed = isSectionCollapsed("accounts");
  const selected = selectedDepositAccount();
  const sub = collapsed && selected ? `${selected.bank} · ${text(selected.number || selected.masked)}` : "แตะการ์ดเพื่อเลือกบัญชี";
  // Card layout: colored bank logo + owner/bank + FULL account number + copy.
  // The whole card is the selector (no separate "เลือกบัญชีนี้" button); the
  // number is shown in full so members can copy it exactly.
  const body = collapsed ? "" : `<div class="account-carousel">${accounts.map((account) => {
    const code = account.bankCode || account.bank;
    const number = account.number || account.masked || "";
    const isActive = state.selectedDepositAccount === account.id;
    return `<article class="account-card bank-account-card${isActive ? " active" : ""}" data-action="select-deposit-account" data-account="${text(account.id)}" role="button" tabindex="0" style="--bank-accent:${bankThemeFor(code).color}">
      <div class="account-card-head">${bankLogoHtml(code, 46, account.logoUrl)}<div class="account-card-name"><span>${text(account.bank)}</span><strong>${text(account.owner)}</strong></div>${isActive ? '<span class="account-selected-check">✓</span>' : `<em>${text(account.badge)}</em>`}</div>
      <div class="account-number-row"><div class="account-number">${text(number)}</div><button type="button" class="account-copy-btn" data-account="${text(account.id)}" onclick="event.stopPropagation();window.pg77CopyAccount(this.getAttribute('data-account'));return false;">คัดลอก</button></div>
    </article>`;
  }).join("")}</div>`;
  return `<section class="deposit-section">${collapsibleSectionHead("accounts", "บัญชี / Payment ที่สะดวกที่สุด", sub)}${body}</section>`;
}

function depositAutoFormHtml(method) {
  const amount = Number(state.form.depositAmount || "0");
  const lim = depositLimits();
  const withinLimits = !checkAmountLimit(amount, lim.min, lim.max, "ฝาก");
  const canSubmit = Number.isFinite(amount) && amount > 0 && withinLimits;
  const action = method.id === "decimal" ? "submit-decimal" : "submit-auto-deposit";
  const decimalNote = method.id === "decimal" ? `<div class="info-strip decimal-preview"><strong>ยอดโอนทศนิยม mock: ${decimalTransferAmount(state.form.depositAmount)}</strong><span>ใช้ยอดนี้สำหรับตรวจฝากแบบ mock</span></div>` : "";
  const enabled = canSubmit && !state.loading.depositSubmit;
  const limitText = limitHintText(lim.min, lim.max) || "ฝากขั้นต่ำ 1.00 บาท";
  return `${manualDepositNoticeHtml()}${depositPromoField()}${turnoverBar()}${depositAmountBlock("depositAmount", "จำนวนเงิน", state.errors.depositAmount)}<div class="deposit-limit-text">ฝาก ${limitText}</div>${decimalNote}<button class="${enabled ? "auth-submit" : "disabled-btn"}" data-action="${action}" ${enabled ? "" : "disabled"}>${state.loading.depositSubmit ? "กำลังสร้างรายการ..." : "ยืนยันฝากเงิน"}</button>`;
}

// When the selected receiving account is in "manual" mode (no auto API binding),
// tell the member to transfer to the shown account then submit — an admin will
// verify and top up the credit by hand. Shows the account's custom note if any.
function manualDepositNoticeHtml() {
  const account = selectedDepositAccount();
  if (!account || !account.real || account.depositMode !== "manual") return "";
  const noteLine = account.note ? `<span>${text(account.note)}</span>` : `<span>โอนเงินเข้าบัญชีด้านบน แล้วกด "ยืนยันฝากเงิน" ระบบจะแจ้งแอดมินให้ตรวจสอบและเติมเครดิตให้</span>`;
  return `<div class="notice-alert warning manual-deposit-note"><strong>ฝากแบบโอนเอง (แอดมินยืนยันเติมเครดิต)</strong>${noteLine}</div>`;
}

function qrHistoryHtml() {
  const rows = depositData().qrHistory;
  return `<div class="qr-history-card"><div class="menu-title">ประวัติการฝาก QR PAY</div>${rows.length ? rows.map((item) => `<div class="table-row"><span>${text(item.datetime)}</span><strong>${money(item.amount)}</strong></div>`).join("") : '<div class="empty-box">ไม่มีข้อมูล</div>'}</div>`;
}

function depositQrFormHtml() {
  const amount = Number(state.form.qrAmount || "0");
  // Real PromptPay QR via Omise when active: just enter an amount -> generate QR.
  if (state.omiseEnabled) {
    const okAmount = Number.isFinite(amount) && amount >= 20 && amount <= 150000;
    const canSubmit = okAmount && !state.loading.omiseCharge;
    const qr = state.omiseCharge;
    const qrBlock = qr && qr.qrImageUri
      ? `<div class="notice-alert">สแกน QR ด้วยแอปธนาคารเพื่อจ่าย ฿${money(qr.amount)} — เมื่อจ่ายแล้วเครดิตเข้าอัตโนมัติ</div>
         <div class="qr-omise-box" style="text-align:center;padding:12px">${qr.qrImageUri.startsWith("mock://") ? `<div class="empty-box">QR (mock) · charge ${text(qr.chargeId).slice(0, 16)}</div>` : `<img src="${text(qr.qrImageUri)}" alt="PromptPay QR" style="max-width:240px;width:100%" />`}</div>
         <button class="secondary-btn" data-action="omise-poll" data-deposit="${text(qr.depositId)}"${state.loading.omisePoll ? " disabled" : ""}>${state.loading.omisePoll ? "กำลังตรวจสอบ..." : "ตรวจสอบการชำระเงิน"}</button>`
      : "";
    return `${depositPromoField()}<div class="notice-alert">ฝากผ่าน PromptPay QR (Omise) — ขั้นต่ำ ฿20 สูงสุด ฿150,000</div>${amountInputField("จำนวนเงิน", "qrAmount", state.form.qrAmount)}${amountButtons("qrAmount")}${state.errors.qr ? `<div class="validation">${text(state.errors.qr)}</div>` : ""}<button class="${canSubmit ? "auth-submit" : "disabled-btn"}" data-action="omise-create-qr" ${canSubmit ? "" : "disabled"}>${state.loading.omiseCharge ? "กำลังสร้าง QR..." : "สร้าง QR PromptPay"}</button>${qrBlock}${qrHistoryHtml()}`;
  }
  const canSubmit = state.form.qrPayment && state.form.qrAccount && Number.isFinite(amount) && amount > 0 && !state.loading.depositSubmit;
  return `${depositPromoField()}${selectField("เลือก Payment", "qrPayment", state.form.qrPayment, depositData().paymentOptions, false)}${selectField("เลือกบัญชี", "qrAccount", state.form.qrAccount, ["BIO"], false)}${amountInputField("จำนวนเงิน", "qrAmount", state.form.qrAmount)}${amountButtons("qrAmount")}${state.errors.qr ? `<div class="validation">${text(state.errors.qr)}</div>` : ""}<button class="${canSubmit ? "auth-submit" : "disabled-btn"}" data-action="submit-qr" ${canSubmit ? "" : "disabled"}>ไปยัง PAYMENT เพื่อสแกน</button>${qrHistoryHtml()}`;
}
// Create an Omise PromptPay charge and show its QR.
async function submitOmisePromptPay() {
  if (!requireProfile("deposit")) return;
  const amount = Number(state.form.qrAmount || "0");
  if (!Number.isFinite(amount) || amount < 20 || amount > 150000) { state.errors.qr = "จำนวนเงิน ฿20 - ฿150,000"; render(); return; }
  if (state.loading.omiseCharge) return;
  state.loading.omiseCharge = true; state.errors.qr = ""; render();
  try {
    const data = await apiPost("/deposits/omise/promptpay", { amount });
    state.omiseCharge = { chargeId: data.chargeId, qrImageUri: data.qrImageUri, depositId: data.deposit && data.deposit.id, amount };
    addToast("สร้าง QR สำเร็จ สแกนเพื่อชำระเงิน");
  } catch (error) {
    state.errors.qr = apiErrorMessage(error) || "สร้าง QR ไม่สำเร็จ";
    addToast(state.errors.qr);
  }
  state.loading.omiseCharge = false; render();
}
// Poll a pending Omise charge (fallback if the webhook is delayed).
async function pollOmiseCharge(depositId) {
  if (state.loading.omisePoll) return;
  state.loading.omisePoll = true; render();
  try {
    const data = await apiPost("/deposits/omise/poll", { deposit_id: depositId });
    if (data.credited) {
      if (data.wallet && data.wallet.balance !== undefined) { mock.user.balance = data.wallet.balance; if (state.loggedIn) loadWallet().catch(() => {}); }
      state.omiseCharge = null; state.form.qrAmount = "";
      await loadDeposits(true);
      addToast(`ชำระเงินสำเร็จ เข้าเครดิตแล้ว 🎉`);
    } else {
      addToast(data.reason === "still_pending" ? "ยังไม่ได้รับการชำระเงิน" : "สถานะ: " + (data.status || "รอตรวจสอบ"));
    }
  } catch (error) {
    addToast(apiErrorMessage(error) || "ตรวจสอบไม่สำเร็จ");
  }
  state.loading.omisePoll = false; render();
}

// ---- PromptPay QR (no-gateway) member flow ----
let _ppqrTimer = null;
let _ppqrPollAt = 0; // last time we polled the backend (throttle)
function stopPromptpayTimer() { if (_ppqrTimer) { clearInterval(_ppqrTimer); _ppqrTimer = null; } }
function startPromptpayTimer() {
  stopPromptpayTimer();
  _ppqrPollAt = Date.now();
  _ppqrTimer = setInterval(() => {
    state.promptpayNow = Date.now();
    const q = state.promptpayQr;
    const expired = q && q.expiresAt && new Date(q.expiresAt).getTime() <= state.promptpayNow;
    // Poll the backend every ~7s while pending so an admin approval shows up
    // automatically (member no longer has to press "เช็คสถานะ" themselves).
    if (state.promptpayStatus === "pending" && state.promptpayNow - _ppqrPollAt >= 7000) {
      _ppqrPollAt = state.promptpayNow;
      pollPromptpayStatus();
    }
    if (!expired) {
      // Just tick the countdown text in place (no full re-render -> no QR flicker).
      const el = document.querySelector(".ppqr-timer strong");
      if (el) el.textContent = promptpayQrCountdownText();
      else render();
      return;
    }
    // EXPIRED: poll once so the backend marks it auto_rejected, then collapse the
    // QR view to the "หมดเวลา" result. If the backend is slow, force the client
    // to auto_rejected after a short grace so the member is never stuck staring
    // at a dead QR ("ยอดเก่าไม่ยกเลิกเอง").
    if (state.promptpayStatus === "pending") {
      pollPromptpayStatus();
      const overdueMs = state.promptpayNow - new Date(q.expiresAt).getTime();
      if (overdueMs > 6000) state.promptpayStatus = "auto_rejected";
    }
    stopPromptpayTimer();
    render();
  }, 1000);
}

async function createPromptpayQr() {
  if (!requireProfile("deposit")) return;
  const amount = Number(state.promptpayAmount || "0");
  if (!Number.isFinite(amount) || amount <= 0) { addToast("กรอกจำนวนเงินที่ต้องการฝาก"); return; }
  if (state.promptpayCreating) return;
  state.promptpayCreating = true; render();
  try {
    const data = await apiPost("/deposits/promptpay-qr", { amount, bank_account_id: state.promptpaySourceBank || null });
    state.promptpayQr = data.qr || null;
    if (state.promptpayQr) state.promptpayQr.createdAt = state.promptpayQr.createdAt || Date.now();
    state.promptpayStatus = (data.deposit && data.deposit.status) || "pending";
    state.promptpayNow = Date.now();
    addToast("สร้างยอดฝากแล้ว สแกน QR เพื่อโอน 📲");
    startPromptpayTimer();
  } catch (error) {
    addToast(apiErrorMessage(error) || "สร้างยอดฝากไม่สำเร็จ");
  }
  state.promptpayCreating = false; render();
}

async function pollPromptpayStatus() {
  try {
    const res = await fetch(`${API_BASE_URL}/deposits/promptpay-qr/status`, { headers: { Accept: "application/json", "X-Site-Code": "PG77", ...getAuthHeaders() } });
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload.success && payload.data && payload.data.deposit) {
      const dep = payload.data.deposit;
      state.promptpayStatus = dep.status;
      if (state.promptpayQr) state.promptpayQr.expiresAt = dep.expiresAt || state.promptpayQr.expiresAt;
      if (dep.status === "approved") {
        stopPromptpayTimer();
        if (state.loggedIn) loadWallet().catch(() => {});
        addToast("เติมเครดิตสำเร็จ 🎉");
      } else if (dep.status === "auto_rejected") {
        stopPromptpayTimer();
      }
      render();
    }
  } catch (_e) { /* ignore */ }
}

// Draw the QR onto a canvas with the amount + PromptPay id + created date-time
// burned in (dark grey) so the DOWNLOADED image also shows when it was made.
function downloadPromptpayQr() {
  const q = state.promptpayQr;
  if (!q || !q.qrDataUrl) { addToast("ยังไม่มี QR ให้ดาวน์โหลด"); return; }
  const doPlainDownload = () => {
    try {
      const a = document.createElement("a");
      a.href = q.qrDataUrl; a.download = `promptpay-${q.amount || "qr"}.png`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      addToast("ดาวน์โหลด QR แล้ว");
    } catch (_e) { addToast("ดาวน์โหลดไม่สำเร็จ"); }
  };
  try {
    const img = new Image();
    img.onload = () => {
      try {
        const pad = 24, footer = 92;
        const size = img.naturalWidth || 512;
        const cv = document.createElement("canvas");
        cv.width = size + pad * 2;
        cv.height = size + pad + footer;
        const ctx = cv.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(img, pad, pad, size, size);
        // burned-in caption (dark grey)
        ctx.textAlign = "center";
        ctx.fillStyle = "#333a44";
        ctx.font = "bold " + Math.round(size * 0.058) + "px Kanit, sans-serif";
        ctx.fillText("฿" + money(q.amount) + "  ·  " + (q.promptPayId || ""), cv.width / 2, size + pad + 30);
        ctx.fillStyle = "#5a6675";
        ctx.font = Math.round(size * 0.042) + "px Kanit, sans-serif";
        ctx.fillText("สร้างเมื่อ " + promptpayCreatedStampText(q), cv.width / 2, size + pad + 62);
        const out = cv.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = out; a.download = `promptpay-${q.amount || "qr"}.png`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        addToast("ดาวน์โหลด QR แล้ว");
      } catch (_e) { doPlainDownload(); }
    };
    img.onerror = doPlainDownload;
    img.src = q.qrDataUrl;
  } catch (_e) { doPlainDownload(); }
}

// Cancel the current pending QR on the BACKEND too (so an admin can no longer
// approve it after the member pressed ยกเลิก), then clear the client view.
async function cancelPromptpayQr() {
  stopPromptpayTimer();
  const wasPending = state.promptpayStatus === "pending";
  state.promptpayQr = null; state.promptpayStatus = ""; state.promptpayAmount = "";
  render();
  if (wasPending) {
    try { await apiPost("/deposits/promptpay-qr/cancel", {}); addToast("ยกเลิกรายการแล้ว"); }
    catch (_e) { /* client already cleared; ignore */ }
  }
}

function walletUnavailableFormHtml() {
  // When TrueMoney auto-deposit is active, show a real "declare transfer" form:
  // the member transfers to our wallet number, enters the exact amount, and the
  // backend reconciles the incoming transfer and auto-credits.
  if (state.truemoneyEnabled) {
    const amount = state.form.walletAmount || "";
    const canSubmit = amount.trim() && Number(amount) > 0 && !state.loading.truemoneyDeposit;
    const walletNo = state.truemoneyMobile || "-";
    return `${depositPromoField()}
      <div class="notice-alert">โอนเข้า TrueMoney Wallet เบอร์ <strong>${text(walletNo)}</strong> แล้วกรอกยอดที่โอนให้ตรงเป๊ะ ระบบจะตรวจและเข้าเครดิตอัตโนมัติ</div>
      <div><label class="field-label">จำนวนเงินที่โอน (บาท) *</label><div class="field-shell field-input-wrap"><input class="field-input" inputmode="decimal" data-field="walletAmount" value="${text(amount)}" placeholder="0.00"><span class="input-suffix">บาท</span></div></div>
      <button class="${canSubmit ? "auth-submit" : "disabled-btn"}" data-action="submit-truemoney-deposit" ${canSubmit ? "" : "disabled"}>${state.loading.truemoneyDeposit ? "กำลังตรวจสอบ..." : "แจ้งฝาก TrueMoney"}</button>
      <div class="helper-text">ถ้าเงินยังไม่เข้าระบบจะพักไว้และตรวจซ้ำอัตโนมัติ</div>`;
  }
  return `${depositPromoField()}<div class="notice-alert danger">ไม่มีบัญชีที่สามารถทำรายการได้ในตอนนี้</div><button class="line-btn" data-action="line-bot-toast">ไลน์บอทแจ้งเตือน</button><button class="link-btn" data-action="mock-toast">ฟีเจอร์นี้เป็น mock</button><button class="link-btn" data-action="rules-toast">อ่านกฎกติกา</button>`;
}
// Submit a TrueMoney deposit declaration -> backend reconciles + auto-credits.
async function submitTrueMoneyDeposit() {
  if (!requireProfile("deposit")) return;
  const amount = Number(state.form.walletAmount || "0");
  if (!Number.isFinite(amount) || amount <= 0) { addToast("กรุณากรอกจำนวนเงิน"); return; }
  if (state.loading.truemoneyDeposit) return;
  state.loading.truemoneyDeposit = true; render();
  try {
    const data = await apiPost("/deposits/truemoney", { amount });
    const credited = data && data.credited;
    const item = { ref: (data.deposit && data.deposit.transactionId) || transactionRef("WALLET"), title: credited ? "ฝาก TrueMoney สำเร็จ เข้าเครดิตอัตโนมัติ" : "แจ้งฝากแล้ว กำลังตรวจสอบ", datetime: nowText(), channel: "TrueMoney Wallet", customerAccount: "-", targetAccount: state.truemoneyMobile || "-", amount, status: (data.deposit && data.deposit.status) || (credited ? "auto_approved" : "checking"), message: credited ? "เข้าเครดิตอัตโนมัติแล้ว" : "รอเงินเข้า / ระบบตรวจซ้ำ" };
    state.lastDepositTicket = item;
    state.depositHistory.unshift({ datetime: item.datetime, channel: item.channel, amount: item.amount, status: item.status });
    state.activeModal = "deposit-ticket";
    if (credited && data.wallet && data.wallet.balance !== undefined) { mock.user.balance = data.wallet.balance; if (state.loggedIn) loadWallet().catch(() => {}); }
    await loadDeposits(true);
    addToast(credited ? `ฝาก ฿${money(amount)} เข้าเครดิตอัตโนมัติ 🎉` : "แจ้งฝากแล้ว ระบบกำลังตรวจสอบเงินเข้า");
  } catch (error) {
    addToast(apiErrorMessage(error) || "แจ้งฝากไม่สำเร็จ");
  }
  state.loading.truemoneyDeposit = false; render();
}

function giftFormHtml() {
  const hasGift = state.form.giftCode.trim().length > 0;
  return `${depositPromoField()}<div><label class="field-label">ซองของขวัญ</label><div class="field-shell"><input class="field-input" data-field="giftCode" value="${text(state.form.giftCode)}" placeholder="วางลิงก์ซองของขวัญ"></div>${validationText(state.errors.gift)}</div><button class="${hasGift ? "auth-submit" : "disabled-btn"}" data-action="submit-gift" ${hasGift ? "" : "disabled"}>ยืนยันรับยอด</button>`;
}

// Real receiving accounts (from backoffice) as slip target options; fall back to
// mock targets only if none configured.
function slipTargetOptions() {
  const real = Array.isArray(state.siteBankAccounts) ? state.siteBankAccounts : [];
  if (real.length) return real.map((a) => `${a.bank} / ${a.owner} / ${a.masked}`);
  return depositData().depositTargets;
}

function slipFormHtml() {
  // Anti-duplicate: if a previous slip is still awaiting admin review, block a
  // new one. Show a clear notice + disable the form until the admin clears it.
  if (state.hasPendingSlip) {
    return `<div class="slip-pending-block">
      <div class="slip-pending-icon">⏳</div>
      <h4>มีสลิปรอตรวจสอบอยู่</h4>
      <p>คุณได้แนบสลิปไว้แล้ว และแอดมินกำลังตรวจสอบ<br>กรุณารอให้แอดมินยืนยันรายการก่อน จึงจะแนบสลิปใหม่ได้</p>
      <button class="secondary-btn" data-action="refresh-deposit-config">รีเฟรชสถานะ</button>
    </div>`;
  }
  // Product copy: slip is a SAFETY NET only — use it when a deposit is late.
  const headNote = '<div class="notice-alert warning slip-head-note">แนบสลิปใช้เพียงกรณีฝากเงินเกิน 5 นาที แล้วเครดิตไม่เข้าเท่านั้น</div>';
  // จำนวนเงิน — แยกช่อง บาท : สตางค์ ให้อยู่แนวเดียวกับช่องเวลา (HH:MM)
  const amountField = `<div class="slip-field"><label class="field-label">💰 จำนวนเงินตามสลิป <span class="field-hint">(บาท : สตางค์)</span></label>
    <div class="slip-amount-row">
      <div class="field-shell field-input-wrap slip-amount-baht"><input class="field-input" inputmode="numeric" data-field="slipBaht" value="${text(state.form.slipBaht)}" placeholder="0"></div>
      <span class="slip-amount-colon">:</span>
      <div class="field-shell field-input-wrap slip-amount-satang"><input class="field-input" inputmode="numeric" maxlength="2" data-field="slipSatang" value="${text(state.form.slipSatang)}" placeholder="00"></div>
      <span class="input-suffix slip-amount-suffix">บาท</span>
    </div>${validationText(state.errors.slip.amount)}</div>`;
  // วันที่ตามสลิป — ใช้ date picker ในตัวเบราว์เซอร์ (แตะแล้วมีปฏิทินเลือก)
  const dateField = `<div class="slip-field"><label class="field-label">📅 วันที่ตามสลิป</label><div class="field-shell field-input-wrap"><input class="field-input slip-date-input" type="date" data-field="slipDate" value="${text(state.form.slipDate)}"></div>${validationText(state.errors.slip.date)}</div>`;
  // เวลาตามสลิป — HH:MM + AM/PM ตามตัวอย่างที่ผู้ใช้ส่งมา
  const timeField = `<div class="slip-field"><label class="field-label">⏰ เวลาตามสลิป <span class="field-hint">(ชั่วโมง:นาที)</span></label>
    <div class="slip-time-row">
      <div class="field-shell field-input-wrap slip-time-hhmm"><input class="field-input" type="time" data-field="slipTime" value="${text(state.form.slipTime)}" placeholder="HH:MM"></div>
      <div class="select-shell slip-time-ampm">${selectField("", "slipAmPm", state.form.slipAmPm || "AM", ["AM", "PM"], false)}</div>
    </div>${validationText(state.errors.slip.time)}</div>`;
  // Preview: show the uploaded slip image inline so the member can double-check
  // before submitting (no need to re-open the picker).
  const preview = state.form.slipUploaded && state.form.slipImageData
    ? `<div class="slip-preview"><img src="${text(state.form.slipImageData)}" alt="สลิป"></div>`
    : "";
  const uploadBoxText = state.form.slipUploaded ? "แนบสลิปแล้ว ✓ แตะปุ่มด้านล่างเพื่อเปลี่ยนรูป" : "แตะปุ่ม \"เลือกรูปสลิป\" ด้านล่างเพื่อแนบ";
  const uploadState = state.form.slipUploaded ? " is-uploaded" : "";
  return `${headNote}
    <div class="slip-field"><label class="field-label">บัญชีธนาคารของท่าน (ต้นทาง)</label>${selectField("", "slipOwnBank", state.form.slipOwnBank, depositData().banks, false)}${validationText(state.errors.slip.ownBank)}</div>
    <div class="slip-field"><label class="field-label">บัญชีที่โอนเข้า (ปลายทาง)</label>${selectField("", "slipTargetBank", state.form.slipTargetBank, slipTargetOptions(), false)}${validationText(state.errors.slip.targetBank)}</div>
    ${amountField}
    ${dateField}
    ${timeField}
    <div class="slip-field"><label class="field-label">อัปโหลดสลิป</label><div class="upload-shell${uploadState}">${uploadBoxText}</div>${preview}${validationText(state.errors.slip.file)}</div>
    <div class="inline-actions slip-actions"><button class="secondary-btn" data-action="upload-slip">${state.form.slipUploaded ? "เปลี่ยนรูปสลิป" : "เลือกรูปสลิป"}</button><button class="${state.loading.depositSubmit ? "disabled-btn" : "auth-submit"}" data-action="submit-slip" ${state.loading.depositSubmit ? "disabled" : ""}>${state.loading.depositSubmit ? "กำลังสร้างรายการ..." : "ยืนยันยอดฝาก"}</button></div>`;
}

function confirmFormHtml() {
  return `<div class="notice-alert warning">ใช้ในกรณีที่ธนาคารมีปัญหาหรือยอดฝากไม่เข้า</div><div>${selectField("เลือกบัญชีธนาคารของท่าน", "confirmOwnBank", state.form.confirmOwnBank, depositData().banks, false)}${validationText(state.errors.confirm.ownBank)}</div><div>${selectField("เลือกบัญชีธนาคารที่ฝากเงินเข้า", "confirmTargetBank", state.form.confirmTargetBank, depositData().depositTargets, false)}${validationText(state.errors.confirm.targetBank)}</div>${amountInputField("จำนวนเงินตามสลิป", "confirmAmount", state.form.confirmAmount)}${validationText(state.errors.confirm.amount)}<div><label class="field-label">วันที่ทำรายการฝาก</label><div class="select-shell"><input class="date-input" type="date" data-field="confirmDate" value="${text(state.form.confirmDate)}"></div>${validationText(state.errors.confirm.date)}</div><button class="auth-submit" data-action="submit-confirm">ยืนยันยอดฝาก</button><button class="link-btn" data-action="rules-toast">อ่านกฎกติกา</button>`;
}

function depositFormPanelHtml() {
  const method = currentDepositMethod();
  const form = method.id === "promptpay-qr" ? promptpayFormHtml() : method.id === "qr-pay" ? depositQrFormHtml() : method.id === "truemoney-wallet" ? walletUnavailableFormHtml() : method.id === "true-wallet-gift" ? giftFormHtml() : method.id === "slip" ? slipFormHtml() : method.id === "confirm-deposit" ? confirmFormHtml() : depositAutoFormHtml(method);
  return `<section class="deposit-section">${sectionTitle(`ฟอร์มฝากเงิน: ${method.label}`, method.text)}<div class="deposit-form-panel field-stack">${form}</div></section>`;
}

// PromptPay QR (no-gateway): source bank picker + round quick-amount buttons +
// decimal input -> "สร้างยอดฝาก" -> QR + countdown timer + download.
function PROMPTPAY_QUICK() { return ["100", "300", "500", "1000", "2000", "5000"]; }

function promptpaySourceBankOptions() {
  const accts = Array.isArray(state.bankAccounts) ? state.bankAccounts : [];
  return accts.map((a) => {
    const bank = a.bankCode || a.bank || a.bankName || "บัญชี";
    const num = a.accountNumber || a.number || "";
    return { value: a.id, label: `${bank} ${num ? "•" + String(num).slice(-4) : ""}`.trim() };
  });
}

function promptpayQrCountdownText() {
  const q = state.promptpayQr;
  if (!q || !q.expiresAt) return "";
  const ms = new Date(q.expiresAt).getTime() - state.promptpayNow;
  if (ms <= 0) return "หมดเวลา";
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60), s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

// The faint "created at" stamp shown under the QR (Thai date + HH:MM). Derives
// the time from the QR's createdAt (set on create); falls back to now.
function promptpayCreatedStampText(q) {
  try {
    const ms = (q && q.createdAt) ? Number(q.createdAt) : Date.now();
    const d = new Date(ms);
    if (!isFinite(d.getTime())) return "";
    return d.toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " น.";
  } catch (_e) { return ""; }
}

function promptpayFormHtml() {
  const q = state.promptpayQr;
  const st = state.promptpayStatus;
  // Result states (after a QR was created).
  if (q) {
    if (st === "approved") {
      return `<div class="ppqr-result ok"><div class="ppqr-result-icon">✅</div><h4>เติมเครดิตสำเร็จ</h4><p>ยอด ฿${money(q.amount)} เข้าเครดิตแล้ว</p><button class="secondary-btn" data-action="ppqr-reset">สร้างยอดใหม่</button></div>`;
    }
    if (st === "auto_rejected") {
      return `<div class="ppqr-result expired"><div class="ppqr-result-icon">⌛</div><h4>หมดเวลาชำระ</h4><p>QR หมดอายุแล้ว กรุณาสร้างยอดฝากใหม่</p><button class="auth-submit" data-action="ppqr-reset">สร้างยอดใหม่</button></div>`;
    }
    const countdown = promptpayQrCountdownText();
    const expired = countdown === "หมดเวลา";
    const stamp = promptpayCreatedStampText(q);
    return `<div class="ppqr-box">
      <div class="ppqr-timer ${expired ? "is-expired" : ""}">⏱ เหลือเวลา <strong>${text(countdown)}</strong></div>
      <div class="ppqr-qr-wrap">${q.qrDataUrl ? `<img class="ppqr-img" src="${text(q.qrDataUrl)}" alt="PromptPay QR" />` : `<div class="ppqr-img placeholder">กำลังสร้าง QR...</div>`}</div>
      <div class="ppqr-amount">฿${money(q.amount)}</div>
      <div class="ppqr-payto">พร้อมเพย์: ${text(q.promptPayId || "-")}${q.merchantName ? " · " + text(q.merchantName) : ""}</div>
      ${stamp ? `<div class="ppqr-stamp">สร้างเมื่อ ${text(stamp)}</div>` : ""}
      <p class="ppqr-note">${text(state.promptpayNote || "สแกน QR เพื่อโอนผ่านแอปธนาคาร แล้วรอระบบยืนยัน")}</p>
      <div class="ppqr-actions">
        ${q.qrDataUrl ? `<button class="secondary-btn" data-action="ppqr-download">⬇️ ดาวน์โหลด QR</button>` : ""}
        <button class="secondary-btn" data-action="ppqr-refresh">🔄 เช็คสถานะ</button>
        <button class="link-btn" data-action="ppqr-reset">ยกเลิก / สร้างใหม่</button>
      </div>
      <div class="ppqr-hint">โอนตามยอดนี้เป๊ะ แล้วแจ้งยอดจะเข้าหลังบ้านให้แอดมินยืนยันทันที</div>
    </div>`;
  }
  // Create form.
  const sources = promptpaySourceBankOptions();
  const sourceOptionsHtml = `<option value="">— เลือกบัญชีต้นทาง —</option>` + sources.map((o) => `<option value="${text(o.value)}" ${o.value === state.promptpaySourceBank ? "selected" : ""}>${text(o.label)}</option>`).join("");
  const sourceField = sources.length
    ? `<div class="ppqr-field"><label class="field-label">โอนมาจากบัญชีไหน</label><div class="select-shell"><select class="select-input" data-field="promptpaySourceBank">${sourceOptionsHtml}</select></div></div>`
    : `<div class="notice-alert warning">ยังไม่มีบัญชีที่ลงทะเบียน — เพิ่มบัญชีในโปรไฟล์ก่อนได้ (ไม่บังคับ)</div>`;
  const quick = PROMPTPAY_QUICK();
  const amountVal = state.promptpayAmount || "";
  const canCreate = Number(amountVal) > 0 && !state.promptpayCreating;
  return `${sourceField}
    <div class="ppqr-field"><label class="field-label">💰 จำนวนเงินที่ต้องการฝาก <span class="field-hint">(กรอกเศษได้)</span></label>
      <div class="field-shell field-input-wrap"><input class="field-input" inputmode="decimal" data-field="promptpayAmount" value="${text(amountVal)}" placeholder="0.00"><span class="input-suffix">บาท</span></div>
    </div>
    <div class="ppqr-quick">${quick.map((v) => `<button type="button" class="ppqr-chip ${amountVal === v ? "active" : ""}" data-action="ppqr-amount" data-value="${v}">${Number(v).toLocaleString("en-US")}</button>`).join("")}</div>
    <button class="${canCreate ? "auth-submit" : "disabled-btn"}" data-action="ppqr-create" ${canCreate ? "" : "disabled"}>${state.promptpayCreating ? "กำลังสร้างยอด..." : "สร้างยอดฝาก + รับ QR"}</button>`;
}

function depositMainHtml() {
  // PromptPay QR has its own source-bank picker inside the form, so hide the
  // generic receiving-account carousel for it.
  const accountCarousel = normalizeDepositMethodId(state.selectedDepositMethod) === "promptpay-qr" ? "" : depositAccountCarouselHtml();
  return `${depositTabsHtml()}<div class="deposit-hub">${depositMethodCarouselHtml()}${accountCarousel}${depositFormPanelHtml()}</div>`;
}

function updateDepositModalBody() {
  const panel = document.querySelector(".deposit-modal-panel");
  const content = panel ? panel.querySelector(".modal-content") : null;
  if (!content) { render(); return; }
  content.innerHTML = state.modalTabs.deposit === "withdraw" ? withdrawHtml() : depositMainHtml();
  // We just mutated the overlay DOM directly, so invalidate the cached overlay
  // HTML to keep the render diff-cache consistent with the real DOM.
  _lastOverlayHtml = "";
}

function selectDepositMethod(element) {
  const methodId = normalizeDepositMethodId(element.getAttribute("data-method"));
  state.modalTabs.deposit = "deposit";
  state.modalTabs.depositView = "main";
  state.selectedDepositMethod = methodId;
  const account = depositAccountsForMethod(methodId)[0];
  state.selectedDepositAccount = account ? account.id : "";
  state.errors.depositAmount = "";
  state.errors.walletAmount = "";
  state.errors.qr = "";
  state.errors.slip = {};
  state.errors.gift = "";
  state.errors.confirm = {};
  updateDepositModalBody();
  const next = document.querySelector(`[data-testid="${depositMethodTestId(methodId)}"]`);
  if (next) {
    next.setAttribute("aria-pressed", "true");
    next.scrollIntoView({ inline: "center", block: "nearest", behavior: "auto" });
  }
}

function depositMethodFromCarouselPoint(carousel, clientX) {
  const x = clientX - carousel.getBoundingClientRect().left + carousel.scrollLeft;
  return Array.from(carousel.querySelectorAll("[data-action='select-deposit-method']")).find((button) => {
    const left = button.offsetLeft;
    return x >= left && x <= left + button.offsetWidth;
  }) || null;
}

function withdrawAccountCarouselHtml() {
  if (!depositData().withdrawAccounts.length) return `<section class="deposit-section">${sectionTitle("บัญชีถอนของคุณ", "เลือกบัญชีปลายทาง")}<div class="empty-box">ไม่พบข้อมูล</div></section>`;
  return `<section class="deposit-section">${sectionTitle("บัญชีถอนของคุณ", "เลือกบัญชีปลายทาง")}<div class="account-carousel withdraw-account-carousel">${depositData().withdrawAccounts.map((account) => `<button class="account-card withdraw-account-card ${state.selectedWithdrawAccount === account.id ? "active" : ""}" data-action="select-withdraw-account" data-account="${text(account.id)}"><div class="account-card-head"><div><span>${text(account.bank)}</span><strong>${text(account.owner)}</strong></div><em>${text(account.badge)}</em></div><div class="account-number">${text(account.masked)}</div></button>`).join("")}</div></section>`;
}

function withdrawHtml() {
  const wlim = withdrawLimits();
  const withdrawMin = wlim.min > 0 ? wlim.min : depositData().withdrawMin;
  const canWithdraw = mock.user.balance >= withdrawMin;
  const selected = depositData().withdrawAccounts.find((account) => account.id === state.selectedWithdrawAccount) || depositData().withdrawAccounts[0];
  const options = depositData().withdrawAccounts.map((account) => `${account.bank} / ${account.owner} / ${account.masked}`);
  if (selected) state.form.withdrawAccount = `${selected.bank} / ${selected.owner} / ${selected.masked}`;
  const amount = Number(state.form.withdrawAmount || "0");
  const amountOverWallet = state.form.withdrawAmount.trim() && Number.isFinite(amount) && amount > mock.user.balance;
  const withdrawLimitErr = state.form.withdrawAmount.trim() ? checkAmountLimit(amount, wlim.min, wlim.max, "ถอน") : "";
  const withdrawLimitHint = limitHintText(wlim.min, wlim.max);
  const canSubmit = canWithdraw && Boolean(selected) && !state.loading.withdrawSubmit && !amountOverWallet && !withdrawLimitErr;
  const noApprovedMessage = "ยังไม่มีบัญชีธนาคารที่อนุมัติ กรุณาให้ Backoffice อนุมัติก่อน";
  const bankError = selected ? "" : `<div class="validation">${noApprovedMessage}</div>`;
  const validation = state.errors.withdraw || withdrawLimitErr || (amountOverWallet ? "จำนวนเงินมากกว่าเครดิต" : "");
  const accountSelect = `<div><label class="field-label" for="withdrawAccountInput">ถอนเข้าบัญชี</label><div class="select-shell"><select id="withdrawAccountInput" class="select-input" data-field="withdrawAccount" ${selected ? "" : "disabled"}><option value="">ถอนเข้าบัญชี</option>${options.map((item) => `<option value="${text(item)}" ${item === state.form.withdrawAccount ? "selected" : ""}>${text(item)}</option>`).join("")}</select></div></div>`;
  return `${depositTabsHtml()}<div class="withdraw-hub">${withdrawAccountCarouselHtml()}<section class="deposit-section"><div class="withdraw-condition-card field-stack">${turnoverBar()}${!selected ? `<div class="notice-alert danger">${noApprovedMessage}</div>` : canWithdraw ? '<div class="notice-alert success">พร้อมส่งคำขอถอนเงิน</div>' : '<div class="notice-alert danger">คุณไม่ผ่านเงื่อนไขการถอนเงิน ต้องมีเครดิตมากกว่า 20.00 บาท</div>'}<div class="withdraw-balance-grid"><div><span>ยอดถอนได้</span><strong>${money(canWithdraw ? mock.user.balance : 0)}</strong></div><div><span>เครดิตคงเหลือ</span><strong>${money(mock.user.balance)}</strong></div></div></div></section><section class="deposit-section">${sectionTitle("ฟอร์มถอน", "กรอกข้อมูลถอนเงิน")}<div class="deposit-form-panel field-stack">${accountSelect}${bankError}<div><label class="field-label">จำนวนเงินถอน</label><div class="field-shell field-input-wrap"><input class="field-input" inputmode="numeric" data-field="withdrawAmount" value="${text(state.form.withdrawAmount)}" placeholder="จำนวนเงินถอน" ${selected && !state.loading.withdrawSubmit ? "" : "disabled"}><span class="input-suffix">บาท</span></div>${withdrawLimitHint ? `<div class="deposit-limit-text">ถอน ${text(withdrawLimitHint)}${wlim.perDay > 0 ? ` · สูงสุด ${wlim.perDay} ครั้ง/วัน` : ""}</div>` : ""}</div><div><label class="field-label">หมายเหตุ</label><div class="field-shell"><input class="field-input" data-field="withdrawNote" value="${text(state.form.withdrawNote)}" placeholder="หมายเหตุ" ${selected && !state.loading.withdrawSubmit ? "" : "disabled"}></div></div>${validation ? `<div class="validation">${text(validation)}</div>` : ""}<button class="${canSubmit ? "auth-submit" : "disabled-btn"}" data-action="submit-withdraw" ${canSubmit ? "" : "disabled"}>${state.loading.withdrawSubmit ? "กำลังส่งคำขอ..." : "ส่งคำขอถอนเงิน"}</button><button class="link-btn" data-action="rules-toast">อ่านกฎกติกา</button></div></section></div>`;
}

function depositModalHtml() { return modalShell("ฝาก - ถอน", state.modalTabs.deposit === "withdraw" ? withdrawHtml() : depositMainHtml(), { backAction: depositBackAction(), panelClass: "mobile-sheet deposit-modal-panel" }); }
function transactionSummaryRows(item, rows) { return `<div class="success-summary">${rows.map(([label, value, status]) => `<div class="success-row"><span>${text(label)}</span><strong class="${status ? "status-pill success" : ""}">${text(value)}</strong></div>`).join("")}</div>`; }
function depositSuccessModalHtml() { const item = state.lastDeposit || { channel: "ฝากเงินออโต้", amount: 0, promo: state.form.depositPromo, datetime: nowText(), status: "pending" }; const note = String(item.status || "").includes("mock") ? "รายการนี้เป็น mock" : "รอแอดมินอนุมัติ"; return modalShell("สร้างรายการฝากสำเร็จ", `<div class="modal-block field-stack success-modal-card"><div class="success-icon">✓</div>${transactionSummaryRows(item, [["ช่องทาง", item.channel], ["จำนวนเงิน", money(item.amount)], ["โปรโมชั่นที่เลือก", item.promo || "ไม่รับโปรโมชั่น"], ["วันที่ทำรายการ", item.datetime], ["สถานะ", item.status, true], ["หมายเหตุ", note]])}<div class="inline-actions"><button class="secondary-btn" data-action="close-modal">ปิด</button><button class="primary-btn" data-action="view-deposit-history">ดูประวัติฝาก</button></div></div>`); }
function depositTicketModalHtml() { const item = state.lastDepositTicket || { ref: "SLIP-20260507-001", title: "ส่งรายการฝากแนบสลิปสำเร็จ mock", channel: "ฝากแนบสลิป", customerAccount: "-", targetAccount: "-", amount: 0, datetime: nowText(), status: "รอตรวจสอบ", message: "แอดมินจะตรวจสอบรายการจากสลิป" }; return modalShell(item.title, `<div class="modal-block field-stack success-modal-card"><div class="success-icon">✓</div>${transactionSummaryRows(item, [["เลขที่รายการ", item.ref], ["ช่องทาง", item.channel], ["บัญชีลูกค้า", item.customerAccount], ["บัญชีที่ฝากเข้า", item.targetAccount], ["จำนวนเงิน", money(item.amount)], ["สถานะ", item.status, true], ["วันที่ทำรายการ", item.datetime], ["ข้อความ", item.message]])}<div class="inline-actions"><button class="secondary-btn" data-action="close-modal">ปิด</button><button class="primary-btn" data-action="view-deposit-history">ดูประวัติฝาก</button></div></div>`); }
function giftSuccessModalHtml() { const item = state.lastGiftDeposit || { ref: "GIFT-20260507-001", amount: 100, datetime: nowText(), status: "สำเร็จ mock" }; return modalShell("รับยอดจาก True Wallet Gift สำเร็จ mock", `<div class="modal-block field-stack success-modal-card"><div class="success-icon">✓</div>${transactionSummaryRows(item, [["เลขที่รายการ", item.ref], ["ช่องทาง", "True Wallet Gift"], ["จำนวนเงิน", money(item.amount)], ["สถานะ", item.status, true], ["วันที่ทำรายการ", item.datetime]])}<div class="inline-actions"><button class="secondary-btn" data-action="close-modal">ปิด</button><button class="primary-btn" data-action="view-deposit-history">ดูประวัติฝาก</button></div></div>`); }
function withdrawSuccessModalHtml() { const item = state.lastWithdraw || { account: depositData().bank, amount: 0, datetime: nowText(), status: "รอตรวจสอบ" }; return modalShell("สร้างรายการถอนสำเร็จ", `<div class="modal-block field-stack success-modal-card"><div class="success-icon">✓</div>${transactionSummaryRows(item, [["จำนวนเงิน", money(item.amount)], ["บัญชีถอน", item.account], ["สถานะ", item.status, true], ["วันที่ทำรายการ", item.datetime]])}<div class="inline-actions"><button class="secondary-btn" data-action="close-modal">ปิด</button><button class="primary-btn" data-action="view-withdraw-history">ดูประวัติถอน</button></div></div>`); }
function qrPaymentModalHtml() { const amount = Number(state.form.qrAmount || "0"); return modalShell("QR PAY mock", `<div class="modal-block field-stack qr-modal-card"><div class="qr-placeholder">QR<br>MOCK</div>${transactionSummaryRows(null, [["จำนวนเงิน", money(amount)], ["หมายเลขรายการ", state.qrPaymentRef || "QR-MOCK"], ["เวลาหมดอายุ", "10 นาที"]])}<div class="inline-actions"><button class="${state.loading.depositSubmit ? "disabled-btn" : "primary-btn"}" data-action="simulate-qr-paid" ${state.loading.depositSubmit ? "disabled" : ""}>${state.loading.depositSubmit ? "กำลังสร้างรายการ..." : "จำลองชำระสำเร็จ"}</button><button class="secondary-btn" data-action="close-modal">ปิด</button></div></div>`); }

function bankCardHtml(account) { const raw = account.rawStatus || account.status; const status = bankStatusLabel(raw); const rejectHint = String(raw || "").toLowerCase() === "rejected" ? '<div class="helper-text bank-reject-hint">บัญชีถูกปฏิเสธ กรุณาเพิ่มบัญชีใหม่</div>' : ""; return `<div class="bank-card"><div class="bank-card-head"><div class="menu-title">${text(account.bank)}</div><span class="status-pill ${statusPillClass(status)}">${text(bankStatusThai(raw))}</span></div><div class="menu-desc">${text(account.owner)}</div><div class="helper-text">${text(account.number || account.masked)}</div>${rejectHint}</div>`; }
function isLocalDebugHost() {
  return ["localhost", "127.0.0.1", "::1"].includes(location.hostname);
}
function localDebugInfoHtml() {
  if (!isLocalDebugHost()) return "";
  const phone = state.member.phone || mock.user.phone || "-";
  const username = state.member.username || mock.user.username || "-";
  const userId = state.member.id || state.member.user_id || state.member.userId || "-";
  const bankStatus = state.bankAccounts.length ? state.bankAccounts.map((account) => bankStatusLabel(account.rawStatus || account.status)).join(", ") : "-";
  return `<div class="local-debug-panel"><div class="menu-title">Local Debug Info</div><div class="debug-grid"><span>phone</span><strong>${text(phone)}</strong><span>username</span><strong>${text(username)}</strong><span>user id</span><strong>${text(userId)}</strong><span>bank status</span><strong>${text(bankStatus)}</strong><span>wallet balance</span><strong>${money(mock.user.balance)}</strong></div><div class="inline-actions"><button class="secondary-btn" data-action="copy-debug-phone" ${phone === "-" ? "disabled" : ""}>Copy phone</button><button class="secondary-btn" data-action="copy-debug-user-id" ${userId === "-" ? "disabled" : ""}>Copy user id</button></div></div>`;
}
// Avatar shown in the profile header. Uses the member's chosen avatar image if
// set (state.member.avatarUrl), else a letter badge fallback.
function profileAvatarHtml() {
  const url = String(state.member && state.member.avatarUrl ? state.member.avatarUrl : "").trim();
  const initials = String(mock.user.username || "PG").slice(0, 2).toUpperCase();
  if (url) {
    return `<div class="avatar-badge avatar-badge-img"><img src="${text(url)}" alt="avatar" onerror="this.style.display='none';this.parentElement.textContent='${text(initials)}'" /></div>`;
  }
  return `<div class="avatar-badge">${text(initials)}</div>`;
}

function profileModalHtml() {
  const phone = state.member.phone || "-";
  const email = state.member.email || "";
  const telegramId = state.member.telegramId || "";
  // Contact lines: phone always; email + Telegram only when linked.
  const contactRows = `<div class="helper-text">โทรศัพท์: ${text(phone)}</div>`
    + (email ? `<div class="helper-text">อีเมล: ${text(email)}</div>` : "")
    + (telegramId ? `<div class="helper-text">Telegram ID: ${text(telegramId)}</div>` : "");
  const loadingBanks = state.loading.member || state.loading.bankAccounts;
  const bankList = loadingBanks ? '<div class="empty-box">กำลังโหลด...</div>' : mock.profileAccounts.length ? mock.profileAccounts.map(bankCardHtml).join("") : '<div class="empty-box">ไม่พบบัญชีธนาคาร</div>';
  const activeCount = activeBankAccountCount();
  const atLimit = activeCount >= 3;
  const addButton = atLimit
    ? `<button class="disabled-btn" disabled>เพิ่มบัญชีได้สูงสุด 3 บัญชี</button>`
    : `<button class="secondary-btn" data-action="open-add-bank" ${loadingBanks ? "disabled" : ""}>เพิ่มบัญชี</button>`;
  const bankHeadRow = `<div class="bank-list-head"><div class="menu-title">รายการบัญชีธนาคาร</div><span class="bank-count-pill">${activeCount}/3</span></div>`;
  // Show the "เปลี่ยนรูปโปรไฟล์" button only when the admin has published avatars.
  const hasGallery = Array.isArray(state.siteAvatars) && state.siteAvatars.length > 0;
  const changeAvatarBtn = hasGallery
    ? `<button class="link-btn" data-action="open-avatar-picker" style="margin-top:4px">🖼️ เปลี่ยนรูปโปรไฟล์</button>`
    : "";
  return modalShell("ข้อมูลโปรไฟล์", `<div class="modal-block field-stack"><div class="drawer-user">${profileAvatarHtml()}<div><div class="menu-title">${text(mock.user.username)}</div>${contactRows}${changeAvatarBtn}</div></div><button class="${state.loading.profileRefresh ? "disabled-btn" : "secondary-btn"}" data-action="refresh-profile-bank" ${state.loading.profileRefresh ? "disabled" : ""}>${state.loading.profileRefresh ? "กำลังรีเฟรช..." : "Refresh Profile / Bank Accounts"}</button><div class="wallet-grid"><div class="stat-card"><div class="menu-title">แต้มของคุณ</div><div class="menu-desc">${money(mock.user.diamonds)}</div></div><div class="stat-card"><div class="menu-title">ยอดเงินคงเหลือ</div><div class="menu-desc">${money(mock.user.balance)}</div></div><div class="stat-card"><div class="menu-title">Ranking</div><div class="menu-desc">${text(mock.user.ranking)}</div></div></div>${bankHeadRow}<div class="helper-text">บัญชีที่เพิ่มใหม่ต้องรอแอดมินอนุมัติก่อนจึงจะใช้ถอนได้</div><div class="bank-list">${bankList}</div>${addButton}${localDebugInfoHtml()}</div>`);
}

// Modal: pick a ready-made avatar from the admin gallery (or remove current).
function avatarPickerModalHtml() {
  const avatars = Array.isArray(state.siteAvatars) ? state.siteAvatars : [];
  const currentUrl = String(state.member && state.member.avatarUrl ? state.member.avatarUrl : "").trim();
  const busy = state.savingAvatar;
  const grid = avatars.length
    ? `<div class="avatar-pick-grid">${avatars
        .map((a) => {
          const url = String(a.url || "").trim();
          if (!url) return "";
          const active = url === currentUrl ? " active" : "";
          return `<button class="avatar-pick-item${active}" data-action="pick-avatar" data-avatar-url="${text(url)}" ${busy ? "disabled" : ""}><img src="${text(url)}" alt="avatar" onerror="this.style.opacity=0.25" />${active ? '<span class="avatar-pick-check">✓</span>' : ""}</button>`;
        })
        .join("")}</div>`
    : '<div class="empty-box">ยังไม่มีรูปโปรไฟล์ให้เลือก</div>';
  const removeBtn = currentUrl
    ? `<button class="${busy ? "disabled-btn" : "secondary-btn"}" data-action="remove-avatar" ${busy ? "disabled" : ""}>เอารูปออก (ใช้ตัวอักษร)</button>`
    : "";
  const body = `<div class="modal-block field-stack"><div class="helper-text">เลือกรูปโปรไฟล์ที่ต้องการ</div>${grid}${removeBtn}</div>`;
  return modalShell("เลือกรูปโปรไฟล์", body, { backAction: "open-profile" });
}
function bankPickerHtml(selected, error) {
  const inv = error ? " field-invalid" : "";
  const chips = REGISTRATION_BANK_CODES.map((code) => `<button type="button" class="bank-chip ${code === selected ? "active" : ""}" data-action="pick-add-bank" data-bank="${text(code)}">${text(code)}</button>`).join("");
  return `<div><label class="field-label">เลือกธนาคาร *</label><div class="bank-chip-grid${inv}">${chips}</div>${error ? `<div class="validation">${text(typeof error === "string" ? error : "กรุณาเลือกธนาคาร")}</div>` : ""}</div>`;
}

function addBankModalHtml() {
  const errors = state.errors.addBank || {};
  const submitting = state.loading.addBankSubmit;
  const formError = errors.form ? `<div class="validation">${text(errors.form)}</div>` : "";
  const body = `<div class="modal-block field-stack"><div class="notice-alert warning">เพิ่มบัญชีธนาคารของคุณ ระบบจะส่งให้แอดมินตรวจสอบและอนุมัติก่อนใช้งาน</div>${formError}${bankPickerHtml(state.form.addBank, errors.bank)}${registerField("เลขบัญชีธนาคาร *", "addBankAccount", state.form.addBankAccount, errors.account)}${registerField("ชื่อบัญชี (ชื่อ-นามสกุล) *", "addBankName", state.form.addBankName, errors.name)}<button class="${submitting ? "disabled-btn" : "auth-submit"}" data-action="submit-add-bank" ${submitting ? "disabled" : ""}>${submitting ? "กำลังส่ง..." : "ส่งขออนุมัติบัญชี"}</button></div>`;
  return modalShell("เพิ่มบัญชีธนาคาร", body, { backAction: "open-profile" });
}

function historyTabsHtml() { const tab = state.modalTabs.history; return `<div class="auth-tabs"><button class="auth-toggle ${tab === "games" ? "active" : ""}" data-action="history-games">รายการเกม</button><button class="auth-toggle ${tab === "deposits" ? "active" : ""}" data-action="history-deposits">รายการฝาก</button><button class="auth-toggle ${tab === "withdraws" ? "active" : ""}" data-action="history-withdraws">รายการถอน</button><button class="auth-toggle ${tab === "bonus" ? "active" : ""}" data-action="history-bonus">รายการโบนัส</button></div>`; }
function depositHistoryRows() {
  if (state.loading.deposits) return '<div class="empty-box">กำลังโหลด...</div>';
  const rows = state.loggedIn ? state.depositHistory : [...state.depositHistory, ...mock.history.deposits];
  return rows.length ? rows.map((item) => `<div class="table-row"><div><div class="helper-text">${text(item.datetime)}</div><div class="menu-title">${text(item.channel)}</div><div class="helper-text">จำนวนเงิน ${money(item.amount)}</div></div><span class="status-pill ${statusPillClass(item.status)}">${text(item.status)}</span></div>`).join("") : '<div class="empty-box">ไม่พบข้อมูล</div>';
}
function withdrawHistoryRows() {
  if (state.loading.withdrawals) return '<div class="empty-box">กำลังโหลด...</div>';
  const rows = state.loggedIn ? state.withdrawHistory : [...state.withdrawHistory, ...mock.history.withdraws];
  return rows.length ? rows.map((item) => `<div class="table-row"><div><div class="helper-text">${text(item.datetime)}</div><div class="menu-title">${text(item.channel)}</div><div class="helper-text">จำนวนเงิน ${money(item.amount)}</div></div><span class="status-pill ${statusPillClass(item.status)}">${text(item.status)}</span></div>`).join("") : '<div class="empty-box">ไม่พบข้อมูล</div>';
}
function historyModalHtml() { const tab = state.modalTabs.history; let content = ""; const refreshButton = `<div class="history-refresh-row"><button class="${state.loading.historyRefresh ? "disabled-btn" : "secondary-btn"}" data-action="refresh-history" ${state.loading.historyRefresh ? "disabled" : ""}>${state.loading.historyRefresh ? "กำลังรีเฟรช..." : "Refresh History"}</button></div>`; if (tab === "games") content = `<div class="modal-block field-stack"><div class="date-filter">${state.loggedIn ? "ประวัติ Local Mock จากฐานข้อมูล" : "ช่วงวันที่ mock: 01/04/2026 - 30/04/2026"}</div><div class="table-list">${gameHistoryRows()}</div></div>`; if (tab === "deposits") content = `<div class="modal-block field-stack"><div class="auth-tabs"><button class="auth-toggle ${state.modalTabs.historyDeposit === "bank" ? "active" : ""}" data-action="history-deposit-bank">ฝากเงินธนาคาร</button><button class="auth-toggle ${state.modalTabs.historyDeposit === "peer" ? "active" : ""}" data-action="history-deposit-peer">ฝากเงิน Peer2Pay</button></div><div class="table-list">${depositHistoryRows()}</div></div>`; if (tab === "withdraws") content = `<div class="modal-block field-stack"><div class="auth-tabs"><button class="auth-toggle ${state.modalTabs.historyWithdraw === "bank" ? "active" : ""}" data-action="history-withdraw-bank">ถอนเงินธนาคาร</button><button class="auth-toggle ${state.modalTabs.historyWithdraw === "peer" ? "active" : ""}" data-action="history-withdraw-peer">ถอนเงิน Peer2Pay</button></div><div class="table-list">${withdrawHistoryRows()}</div></div>`; if (tab === "bonus") { const bonusRows = [...state.bonusHistory, ...mock.history.bonus]; content = `<div class="modal-block field-stack"><div class="table-list">${bonusRows.map((item) => `<div class="table-row bonus-row"><div><div class="menu-title">${text(item.title)}</div><div class="helper-text">${text(item.date)}</div></div><div class="bonus-side"><div class="menu-title">${money(item.amount)}</div><span class="status-pill ${item.status === "success" ? "success" : "warning"}">${item.status === "success" ? "สำเร็จ" : "รอตรวจสอบ"}</span></div></div>`).join("")}</div><div class="pagination-mock">หน้า 1 / 1</div></div>`; } return modalShell("ประวัติการใช้งาน", `${historyTabsHtml()}${refreshButton}${content}`); }
function promotionResultHtml() { const item = state.promotionClaimResult; return item ? resultCardHtml("รับโปรโมชั่นสำเร็จ mock", [["ชื่อโปรโมชั่น", item.title], ["ฝากขั้นต่ำ", item.min], ["โบนัส", item.detail], ["สถานะ", item.status, true]]) : ""; }
function promotionOptions() { return ["ไม่รับโปรโมชั่น", ...mock.promotions.map((item) => item.title)]; }
function promotionDropdownHtml() {
  const value = state.form.promotionSelect || state.form.depositPromo || "ไม่รับโปรโมชั่น";
  return `<div class="promotion-select-card"><label class="field-label">โปรโมชั่น</label><div class="select-shell promotion-select-shell"><select class="select-input" data-field="promotionSelect">${promotionOptions().map((item) => `<option value="${text(item)}" ${item === value ? "selected" : ""}>${text(item)}</option>`).join("")}</select></div></div>`;
}
function promoThumbHtml(item, size = "") {
  // Show the admin-uploaded promotion image when available, else the colored fallback.
  if (item && item.imageUrl) {
    return `<div class="promo-thumb-large ${text(size)}" style="border-radius:14px;overflow:hidden;background:#0b0b17"><img src="${text(item.imageUrl)}" alt="${text(item.title)}" style="width:100%;height:100%;object-fit:cover;display:block" loading="lazy" onerror="this.parentNode.innerHTML='<div class=\\'promo-thumb-large promo-mock-thumb ${text(item.tone || "gold")}\\'><span>${text(item.badge || "Promo")}</span><strong>${text(item.title)}</strong></div>'"></div>`;
  }
  return `<div class="promo-thumb-large promo-mock-thumb ${text(item.tone || "gold")} ${text(size)}"><span>${text(item.badge || "Promo")}</span><strong>${text(item.title)}</strong></div>`;
}
function promotionCardHtml(item) {
  // A promo card is LOCKED ("รับแล้ว", disabled) only when it is the promotion
  // the member currently holds an active turnover for. Other cards stay
  // clickable — tapping them shows a "you already have a promo" toast, but the
  // claimed card's button collapses so they can't double-claim it.
  const claimed = state.activePromotionId && state.activePromotionId === item.id;
  const selected = claimed || state.selectedPromotionId === item.id;
  const groupBadge = item.customerGroupLabel
    ? `<span class="status-pill" style="background:#ff6b6b;color:#fff;font-size:11px">👥 ${text(item.customerGroupLabel)}</span>`
    : "";
  const claimedBadge = claimed ? '<span class="status-pill success">รับแล้ว · กำลังทำเทิร์น</span>' : (selected ? '<span class="status-pill success">เลือกแล้ว</span>' : "");
  const btn = claimed
    ? `<button class="disabled-btn" disabled>รับแล้ว</button>`
    : `<button class="primary-btn" data-action="claim-promotion" data-id="${text(item.id)}">รับโปรโมชั่น</button>`;
  return `<article class="promo-card promotion-card ${selected ? "active" : ""}">${promoThumbHtml(item)}<div class="promotion-card-body"><div class="promotion-card-title"><div class="menu-title">${text(item.title)}</div><span class="status-pill primary">${text(item.badge || "Promo")}</span></div><div class="helper-text">ฝากขั้นต่ำ ${text(item.min)} / สูงสุดไม่เกิน ${text(item.max)}</div>${groupBadge}${claimedBadge}<div class="promotion-card-actions"><button class="secondary-btn" data-action="open-promotion-detail" data-id="${text(item.id)}">ดูเพิ่มเติม</button>${btn}</div></div></article>`;
}
function promotionsModalHtml() {
  const cards = state.loading.promotions ? '<div class="empty-box promotion-empty">กำลังโหลด...</div>' : mock.promotions.length ? `<div class="promotion-grid">${mock.promotions.map(promotionCardHtml).join("")}</div>` : '<div class="empty-box promotion-empty"><div class="promotion-empty-icon">🎁</div><div>ยังไม่มีโปรโมชั่น</div></div>';
  return modalShell("โปรโมชันที่เลือก", `<div class="promotions-modal field-stack"><div class="modal-block field-stack promotion-shell-card">${promotionDropdownHtml()}${cards}</div></div>`, { panelClass: "modal-panel-wide promotion-modal-panel" });
}
function promotionDetailModalHtml() {
  const promotion = mock.promotions.find((item) => item.id === state.promotionDetailId) || mock.promotions[0];
  if (!promotion) return modalShell("รายละเอียดโปรโมชัน", '<div class="empty-box promotion-empty">ยังไม่มีโปรโมชั่น</div>', { backAction: "back-promotions", panelClass: "modal-panel-wide promotion-modal-panel promotion-detail-panel" });
  const selected = state.selectedPromotionId === promotion.id;
  const conditions = [["ฝากขั้นต่ำ", promotion.min], ["รับโบนัส", promotion.bonus]];
  if (promotion.max && promotion.max !== "-") conditions.push(["โบนัสสูงสุด", promotion.max]);
  conditions.push(["เทิร์น", promotion.turnover], ["ถอนสูงสุด", promotion.withdraw]);
  // Extra detail rows (only shown when the admin filled them in).
  const dateRange = (promotion.startAt || promotion.endAt)
    ? `<div class="promotion-condition-card" style="grid-column:1/-1"><span>ช่วงเวลาโปรโมชั่น</span><strong>${text(String(promotion.startAt || "").slice(0, 10) || "-")} ถึง ${text(String(promotion.endAt || "").slice(0, 10) || "-")}</strong></div>`
    : "";
  const chipRow = (label, items) => (Array.isArray(items) && items.length)
    ? `<div style="margin-top:8px"><div class="helper-text" style="margin-bottom:4px">${text(label)}</div><div style="display:flex;flex-wrap:wrap;gap:6px">${items.map((x) => `<span class="status-pill primary" style="font-size:12px">${text(x)}</span>`).join("")}</div></div>`
    : "";
  const extraChips = chipRow("วันที่ใช้ได้", promotion.days) + chipRow("เกมที่ร่วมรายการ", promotion.games) + chipRow("ค่ายที่ร่วมรายการ", promotion.brands) + chipRow("แท็ก", promotion.tags);
  // Group badge + "ต้องฝากก่อนถอน" notice under the title.
  const groupBadge = promotion.customerGroupLabel
    ? `<span class="status-pill" style="background:#ff6b6b;color:#fff;font-size:12px;margin-top:6px;display:inline-block">👥 ${text(promotion.customerGroupLabel)}</span>`
    : "";
  const depositNote = promotion.requireDepositBeforeWithdraw
    ? `<div class="helper-text" style="margin-top:6px;color:#ffb020">💳 ต้องฝากอย่างน้อย 1 ครั้งก่อน จึงจะถอนโปรนี้ได้</div>`
    : "";
  // The admin description is rich-text HTML (sanitized server-side). Render it
  // as HTML; fall back to plain text when it looks like plain text.
  const detailBody = promotion.detailHtml
    ? `<div class="helper-text promo-rich-detail" style="line-height:1.6">${sanitizePromoDetailHtml(promotion.detailHtml)}</div>`
    : `<div class="helper-text" style="white-space:pre-line">${text(promotion.detail)}</div>`;
  return modalShell("รายละเอียดโปรโมชัน", `<div class="promotions-modal field-stack"><div class="modal-block field-stack promotion-detail-card">${promoThumbHtml(promotion, "large")}<div class="promotion-detail-head"><div><div class="menu-title">${text(promotion.title)}</div>${groupBadge}${detailBody}${depositNote}</div><span class="status-pill primary">${text(promotion.badge || "Promo")}</span></div><div class="promotion-condition-grid">${conditions.map(([label, value]) => `<div class="promotion-condition-card"><span>${text(label)}</span><strong>${text(value)}</strong></div>`).join("")}${dateRange}</div>${extraChips}${selected ? '<span class="status-pill success">เลือกแล้ว</span>' : ""}<div class="promotion-detail-actions"><button class="secondary-btn" data-action="back-promotions">ย้อนกลับ</button><button class="${selected ? "disabled-btn" : "primary-btn"}" data-action="claim-promotion" data-id="${text(promotion.id)}" ${selected ? "disabled" : ""}>${selected ? "เลือกแล้ว" : "รับโปรโมชั่น"}</button></div></div></div>`, { backAction: "back-promotions", panelClass: "modal-panel-wide promotion-modal-panel promotion-detail-panel" });
}

// Defense-in-depth client sanitizer for the promo rich-text (already sanitized
// server-side). Strips script/style/iframe + on* handlers + javascript: URLs.
function sanitizePromoDetailHtml(html) {
  let s = String(html || "");
  s = s.replace(/<\s*(script|style|iframe|object|embed|link|meta)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "");
  s = s.replace(/<\s*(script|style|iframe|object|embed|link|meta)[^>]*\/?>/gi, "");
  s = s.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  s = s.replace(/(href|src)\s*=\s*("javascript:[^"]*"|'javascript:[^']*')/gi, '$1="#"');
  return s;
}

// Confirmation popup shown BEFORE claiming a promo (guards against an
// accidental tap locking the member's cash). Sits on top of everything, stays
// until the member confirms / cancels / taps ×.
function promoPopupHtml() {
  const p = state.promotionConfirm;
  if (!p) return "";
  const busy = state.loading && state.loading.promotionClaim;
  const row = (label, value) => `<div class="promo-confirm-row"><span>${text(label)}</span><strong>${text(value)}</strong></div>`;
  const rows = [
    ["ฝากขั้นต่ำ", p.min],
    ["รับโบนัส", p.bonus],
  ];
  if (p.max && p.max !== "-") rows.push(["โบนัสสูงสุด", p.max]);
  rows.push(["เทิร์น", p.turnover], ["ถอนสูงสุด", p.withdraw]);
  const depositNote = p.requireDepositBeforeWithdraw
    ? `<div class="promo-confirm-note">💳 ต้องฝากอย่างน้อย 1 ครั้งก่อน จึงจะถอนโปรนี้ได้</div>`
    : "";
  return `<div class="promo-confirm-wrap" data-action="promo-confirm-dismiss">
    <div class="promo-confirm-card" data-stop="1">
      <div class="promo-confirm-head">
        <div class="promo-confirm-title">ยืนยันรับโปรโมชั่น</div>
        <button class="promo-confirm-x" data-action="cancel-claim-promotion" aria-label="ปิด">×</button>
      </div>
      ${promoThumbHtml(p, "confirm")}
      <div class="promo-confirm-name">${text(p.title)}</div>
      <div class="promo-confirm-grid">${rows.map(([l, v]) => row(l, v)).join("")}</div>
      ${depositNote}
      <div class="promo-confirm-warn">⚠️ เมื่อยืนยัน ระบบจะหักเงินสดตามยอดฝากขั้นต่ำ + โบนัส เข้ากระเป๋าโบนัส และล็อกเงินสดที่เหลือจนกว่าจะทำเทิร์นครบ</div>
      <div class="promo-confirm-actions">
        <button class="secondary-btn" data-action="cancel-claim-promotion" ${busy ? "disabled" : ""}>ยกเลิก</button>
        <button class="primary-btn" data-action="confirm-claim-promotion" ${busy ? "disabled" : ""}>${busy ? "กำลังรับ..." : "ยืนยันรับโบนัส"}</button>
      </div>
    </div>
  </div>`;
}

// Popup shown when a member taps a not-yet-live room (Evolution / Sexy /
// Sportsbook = placeholder "-lobby" games). Shows the COMING SOON art.
function comingSoonPopupHtml() {
  const c = state.comingSoon;
  if (!c) return "";
  return `<div class="coming-soon-wrap" data-action="coming-soon-backdrop">
    <div class="coming-soon-card" data-stop="1">
      <button class="coming-soon-x" data-action="coming-soon-dismiss" aria-label="ปิด">×</button>
      <img class="coming-soon-img" src="/member/vendor-logos/coming-soon-cover.svg" alt="Coming soon">
      <div class="coming-soon-name">${text(c.provider || c.title || "")}</div>
      <div class="coming-soon-note">เปิดให้บริการเร็ว ๆ นี้ ขออภัยในความไม่สะดวก</div>
      <button class="primary-btn coming-soon-ok" data-action="coming-soon-dismiss">รับทราบ</button>
    </div>
  </div>`;
}

function rebatesTabsHtml() { const tab = state.modalTabs.rebate; return `<div class="auth-tabs"><button class="auth-toggle ${tab === "lossback" ? "active" : ""}" data-action="rebate-lossback">รับยอดเสีย</button><button class="auth-toggle ${tab === "commission" ? "active" : ""}" data-action="rebate-commission">คอมมิชชั่น</button></div>`; }
function lossbackRealBody() {
  const r = state.rebate;
  if (!r) return `<div class="modal-block field-stack"><div class="empty-box">กำลังโหลดข้อมูลคืนยอดเสีย…</div></div>`;
  const periodLabel = { daily: "วันนี้", weekly: "สัปดาห์นี้", monthly: "เดือนนี้" }[r.periodType] || "รอบนี้";
  const busy = Boolean(state.loading && state.loading.rebate);
  let action = "";
  if (r.claimed) action = `<div class="helper-text">✅ รับคืนยอดเสียรอบนี้แล้ว: ${money(r.claimedAmount)} ${r.bonusType === "point" ? "แต้ม" : "บาท"}</div>`;
  else if (r.eligible) action = `<button class="primary-btn" data-action="claim-rebate" ${busy ? "disabled" : ""}>${busy ? "กำลังรับ…" : `รับคืน ${money(r.rebate)} ${r.bonusType === "point" ? "แต้ม" : "บาท"}`}</button>`;
  else action = `<div class="helper-text">ยอดเสียสุทธิ${periodLabel} ${money(r.loss)} บาท — ยังไม่ถึงขั้นต่ำ ${money(r.minLoss)} บาท</div>`;
  const rules = r.rules ? `<div class="helper-text" style="white-space:pre-line">${text(r.rules)}</div>` : "";
  return `<div class="modal-block field-stack"><div class="wallet-grid"><div class="stat-card"><div class="menu-title">ยอดเสียสุทธิ${periodLabel}</div><div class="menu-desc">${money(r.loss)} บาท</div></div><div class="stat-card"><div class="menu-title">คืนให้ ${money(r.rebatePercent)}%</div><div class="menu-desc">${money(r.rebate)} ${r.bonusType === "point" ? "แต้ม" : "บาท"}</div></div></div><div class="inline-actions">${action}</div>${rules}</div>`;
}
function commissionRealBody() {
  const c = state.commission;
  if (!c) return `<div class="modal-block field-stack"><div class="empty-box">กำลังโหลดข้อมูลคอมมิชชั่น…</div></div>`;
  const periodLabel = { daily: "วันนี้", weekly: "สัปดาห์นี้", monthly: "เดือนนี้" }[c.periodType] || "รอบนี้";
  const basisLabel = c.basis === "loss" ? "ยอดเสีย" : "ยอดเล่น";
  const busy = Boolean(state.loading && state.loading.commission);
  let action = "";
  if (c.claimed) action = `<div class="helper-text">✅ รับคอมมิชชั่นรอบนี้แล้ว: ${money(c.claimedAmount)} ${c.bonusType === "point" ? "แต้ม" : "บาท"}</div>`;
  else if (c.eligible) action = `<button class="primary-btn" data-action="claim-commission" ${busy ? "disabled" : ""}>${busy ? "กำลังรับ…" : `รับคอมมิชชั่น ${money(c.commission)} ${c.bonusType === "point" ? "แต้ม" : "บาท"}`}</button>`;
  else if (c.downlineCount === 0) action = `<div class="helper-text">ยังไม่มีเพื่อนในสายแนะนำ — ชวนเพื่อนก่อนเพื่อรับคอมมิชชั่น</div>`;
  else action = `<div class="helper-text">คอมมิชชั่น${periodLabel} ${money(c.commission)} บาท — ยังไม่ถึงขั้นต่ำ ${money(c.minPayout)} บาท</div>`;
  const rules = c.rules ? `<div class="helper-text" style="white-space:pre-line">${text(c.rules)}</div>` : "";
  return `<div class="modal-block field-stack"><div class="wallet-grid"><div class="stat-card"><div class="menu-title">เพื่อนในสาย</div><div class="menu-desc">${c.downlineCount} คน</div></div><div class="stat-card"><div class="menu-title">${basisLabel}${periodLabel}</div><div class="menu-desc">${money(c.base)} บาท</div></div><div class="stat-card"><div class="menu-title">คอมฯ ${money(c.commissionPercent)}%</div><div class="menu-desc">${money(c.commission)} ${c.bonusType === "point" ? "แต้ม" : "บาท"}</div></div></div><div class="inline-actions">${action}</div>${rules}</div>`;
}
function rebatesModalHtml() { const tab = state.modalTabs.rebate; const body = tab === "lossback" ? lossbackRealBody() : commissionRealBody(); return modalShell(tab === "lossback" ? "คืนยอดเสีย" : "คอมมิชชั่น", `${rebatesTabsHtml()}${body}`); }
function tournamentCardHtml(t) {
  const busy = Boolean(state.loading && state.loading.tournament);
  const rewardsHtml = (t.rewards || []).map((r) => {
    const rank = r.startRank === r.endRank ? `อันดับ ${r.startRank}` : `อันดับ ${r.startRank}-${r.endRank}`;
    return `<div class="table-row"><div class="menu-title">${text(rank)}</div><div class="helper-text">${money(r.amount)} ${r.rewardType === "point" ? "แต้ม" : "บาท"}</div></div>`;
  }).join("") || `<div class="empty-box">ยังไม่มีรางวัล</div>`;
  const board = (t.leaderboard || []).slice(0, 10).map((row) =>
    `<div class="table-row ${row.isMe ? "active" : ""}"><div class="menu-title">#${row.rank} ${text(row.name)}${row.isMe ? " (คุณ)" : ""}</div><div class="helper-text">${money(row.score)}</div></div>`
  ).join("") || `<div class="empty-box">ยังไม่มีผู้เข้าแข่งขัน</div>`;
  let mine = "";
  if (t.claimed) mine = `<div class="helper-text">✅ รับรางวัลอันดับ ${t.myRank} แล้ว: ${money(t.claimedAmount)} บาท</div>`;
  else if (t.claimable) mine = `<button class="primary-btn" data-action="claim-tournament" data-id="${text(t.id)}" ${busy ? "disabled" : ""}>${busy ? "กำลังรับ…" : `รับรางวัลอันดับ ${t.myRank} (${money(t.myReward.amount)} ${t.myReward.rewardType === "point" ? "แต้ม" : "บาท"})`}</button>`;
  else if (t.myRank) mine = `<div class="helper-text">อันดับของคุณ: #${t.myRank} · ${text(t.metricLabel)} ${money(t.myScore)}${t.ended ? "" : " (ยังแข่งอยู่)"}</div>`;
  else mine = `<div class="helper-text">คุณยังไม่ติดอันดับ — เล่นเกมเพื่อสะสม${text(t.metricLabel)}</div>`;
  const statusChip = t.ended ? `<span class="notification-tag">จบแล้ว</span>` : `<span class="notification-tag">กำลังแข่ง</span>`;
  return `<div class="modal-block field-stack"><div class="section-head"><div><div class="menu-title">${text(t.name)} ${statusChip}</div><div class="helper-text">จัดอันดับตาม${text(t.metricLabel)} · ${text(String(t.startAt).slice(0,10))} ถึง ${text(String(t.endAt).slice(0,10))}</div></div></div>${t.description ? `<div class="helper-text">${text(t.description)}</div>` : ""}<div class="inline-actions">${mine}</div><div class="menu-title" style="margin-top:8px">🏆 รางวัล</div><div class="table-list">${rewardsHtml}</div><div class="menu-title" style="margin-top:8px">📊 อันดับ (Top 10)</div><div class="table-list">${board}</div></div>`;
}
function tournamentsModalHtml() {
  const list = state.tournaments || [];
  const body = list.length
    ? list.map(tournamentCardHtml).join("")
    : `<div class="modal-block field-stack"><div class="empty-box">ยังไม่มีทัวร์นาเมนต์ในขณะนี้</div></div>`;
  return modalShell("ทัวร์นาเมนต์", body, { panelClass: "modal-panel-wide" });
}
function commissionDetailModalHtml() { const detail = mock.rebates.commissionGames.find((item) => item.id === state.commissionDetailId) || mock.rebates.commissionGames[0]; return modalShell("รายละเอียดคอมมิชชั่น", `<div class="modal-block field-stack"><div class="menu-title">${text(detail.name)}</div><div class="helper-text">${text(detail.detail)}</div><div class="table-list"><div class="table-row"><strong>รูปแบบการคำนวณ:</strong> mock detail</div><div class="table-row"><strong>สถานะ:</strong> ไม่มีข้อมูล</div></div></div>`, { backAction: "back-rebates" }); }

function revenueCardButton(label) { const map = { "ยอดเล่น": "turnover", "ยอดเสีย": "loss", "ยอดฝาก": "deposit", "รับเครดิตฟรี": "freebies", "สมาชิกแนะนำ": "members" }; const target = map[label] || "deposit"; return `<button class="menu-card" data-action="open-revenue-detail" data-target="${text(target)}"><div class="menu-title">${text(label)}</div><div class="menu-desc">ดูรายละเอียด mock</div></button>`; }
function revenueSharePopupHtml() { return `<div class="share-popup"><div class="share-popup-head"><div class="menu-title">แชร์ลิงก์แนะนำเพื่อน</div><button class="icon-btn" data-action="close-share-popup">✕</button></div><div class="share-grid-box">${mock.revenue.shareOptions.map((item) => `<button class="secondary-btn" data-action="share-option" data-label="${text(item)}">${text(item)}</button>`).join("")}</div></div>`; }
function revenueMetricTabsHtml() { const tab = state.modalTabs.revenueMetric; return `<div class="auth-tabs"><button class="auth-toggle ${tab === "overview" ? "active" : ""}" data-action="revenue-metric-overview">ภาพรวม</button><button class="auth-toggle ${tab === "income" ? "active" : ""}" data-action="revenue-metric-income">รายได้</button><button class="auth-toggle ${tab === "withdraw" ? "active" : ""}" data-action="revenue-metric-withdraw">ถอนรายได้</button></div>`; }
function revenueMetricModalHtml() { const labelMap = { deposit: "ยอดฝาก", loss: "ยอดเสีย", turnover: "ยอดเล่น" }; const current = labelMap[state.revenueMetricType] || "ยอดฝาก"; let content = ""; if (state.modalTabs.revenueMetric === "overview") content = `<div class="wallet-grid"><div class="stat-card"><div class="menu-title">ยอดรวมทั้งหมด</div><div class="menu-desc">${money(0)}</div></div><div class="stat-card"><div class="menu-title">รายได้วันนี้</div><div class="menu-desc">${money(0)}</div></div><div class="stat-card"><div class="menu-title">รายได้ทั้งหมด</div><div class="menu-desc">${money(0)}</div></div><div class="stat-card"><div class="menu-title">สมาชิกเครือข่าย ชั้น 1 / 2</div><div class="menu-desc">${mock.revenue.network.level1} / ${mock.revenue.network.level2}</div></div></div>`; if (state.modalTabs.revenueMetric === "income") content = `<div class="field-stack"><div class="date-filter">ช่วงวันที่ mock: 01/04/2026 - 30/04/2026</div><div class="empty-box">ไม่พบข้อมูล</div></div>`; if (state.modalTabs.revenueMetric === "withdraw") content = `<div class="field-stack"><div class="date-filter">ช่วงวันที่ mock: 01/04/2026 - 30/04/2026</div><div class="empty-box">ไม่พบข้อมูล</div></div>`; return modalShell(current, `${revenueMetricTabsHtml()}<div class="modal-block field-stack">${content}</div>`, { backAction: "back-revenue" }); }
function revenueMembersModalHtml() {
  const r = state.referral;
  const statusLabel = { pending: "รอเงื่อนไข", qualified: "ครบเงื่อนไข", rewarded: "ได้โบนัสแล้ว" };
  const rows = (r && r.invited) || [];
  const bodyRows = rows.length
    ? rows.map((it) => `<div class="table-header-row"><div class="table-header-cell">${text(String(it.joinedAt || "").slice(0, 10))}</div><div class="table-header-cell">${text(it.name)}</div><div class="table-header-cell">${text(statusLabel[it.status] || it.status)}</div></div>`).join("")
    : `<div class="empty-box">ยังไม่มีเพื่อนที่แนะนำ</div>`;
  return modalShell("แนะนำเพื่อน", `<div class="modal-block field-stack"><div class="table-shell"><div class="table-header-row"><div class="table-header-cell">วันที่</div><div class="table-header-cell">ยูสเซอร์</div><div class="table-header-cell">สถานะ</div></div>${bodyRows}</div></div>`, { backAction: "back-revenue" });
}
function revenueFreebiesModalHtml() { return modalShell("รับเครดิตฟรี", `<div class="modal-block field-stack"><div class="table-shell"><div class="table-header-row"><div class="table-header-cell">ยูสเซอร์</div><div class="table-header-cell">ชั้นที่ชวน</div><div class="table-header-cell">ยอดฝาก</div><div class="table-header-cell">ชั้นที่ 1</div><div class="table-header-cell">ชั้นที่ 2</div></div><div class="empty-box">ไม่พบข้อมูล</div></div></div>`, { backAction: "back-revenue" }); }
function revenueModalHtml() {
  const r = state.referral;
  const link = r ? r.link : mock.revenue.link;
  const earned = r ? Number(r.summary.totalEarned) : mock.revenue.totals.income;
  const bonusLabel = r ? `รับ ${money(r.bonusAmount)} ${r.bonusType === "point" ? "แต้ม" : "บาท"} ต่อเพื่อน 1 คน (เพื่อนต้องฝากขั้นต่ำ ${money(r.minDeposit)} บาท)` : "";
  const codeRow = r ? `<div class="helper-text" style="margin-top:6px">โค้ดแนะนำของคุณ: <strong>${text(r.code)}</strong></div>` : "";
  const statRow = r
    ? `<div class="wallet-grid"><div class="stat-card"><div class="menu-title">รายได้แนะนำเพื่อน</div><div class="menu-desc">${money(earned)} บาท</div></div><div class="stat-card"><div class="menu-title">ชวนแล้ว</div><div class="menu-desc">${r.summary.invited} คน</div></div><div class="stat-card"><div class="menu-title">ได้โบนัสแล้ว</div><div class="menu-desc">${r.summary.rewarded} คน</div></div></div>`
    : `<div class="wallet-grid"><div class="stat-card"><div class="menu-title">รายได้จากการแนะนำเพื่อน</div><div class="menu-desc">${money(earned)}</div></div></div>`;
  const rulesRow = r && r.rules ? `<div class="helper-text" style="white-space:pre-line;margin-top:8px">${text(r.rules)}</div>` : "";

  // Referral wallet pocket: balance + a "โอนเข้ากระเป๋าหลัก" button. The button
  // is disabled when empty or while a redeem is in flight. Withdraw min/max/cap
  // hints come from the admin Tab 2 rule.
  const refBal = r ? Number(r.referralBalance || 0) : 0;
  const wr = (r && r.walletRule) || { enabled: false };
  const wrHint = (wr.enabled && (wr.minWithdraw > 0 || wr.maxWithdraw > 0 || wr.withdrawCap > 0))
    ? `<div class="helper-text" style="margin-top:4px">${[
        wr.minWithdraw > 0 ? `ถอนขั้นต่ำ ${money(wr.minWithdraw)}` : "",
        wr.maxWithdraw > 0 ? `สูงสุด ${money(wr.maxWithdraw)}/ครั้ง` : "",
        wr.withdrawCap > 0 ? `เพดาน ${money(wr.withdrawCap)}` : "",
      ].filter(Boolean).join(" · ")}</div>`
    : "";
  const redeeming = state.loading.referralRedeem;
  const refWalletCard = r
    ? `<div class="referral-wallet-card"><div class="referral-wallet-top"><div><div class="menu-desc">กระเป๋าแนะนำเพื่อน</div><div class="referral-wallet-amount">${money(refBal)} บาท</div></div><button class="primary-btn" data-action="redeem-referral-wallet"${(refBal <= 0 || redeeming) ? " disabled" : ""}>${redeeming ? "กำลังโอน..." : "โอนเข้ากระเป๋าหลัก"}</button></div>${wrHint}</div>`
    : "";

  // Tier ladder: show the member how much % they earn per tier and the deposit
  // a referred friend must reach to unlock each tier.
  const basisLabel = { deposit: "ยอดฝาก", loss: "ยอดเสีย", play: "ยอดเล่น" }[(r && r.calcBasis) || "deposit"] || "ยอดฝาก";
  const ladder = (r && Array.isArray(r.tierLadder)) ? r.tierLadder : [];
  const tierRows = ladder.length
    ? `<div class="referral-tier-box"><div class="menu-title" style="margin-bottom:6px">🏆 ระดับขั้นรายได้ (คิดจาก${text(basisLabel)}ของเพื่อน)</div>${ladder.map((t) => `<div class="referral-tier-row"><span class="referral-tier-rank">ชั้น ${text(t.rank)}</span><span class="referral-tier-pct">${text(t.percent)}%</span><span class="referral-tier-need">${t.unlockDeposit > 0 ? `ปลดล็อคเมื่อฝากถึง ${money(t.unlockDeposit)}` : "ปลดล็อคทันที"}</span></div>`).join("")}</div>`
    : "";

  // Free-credit campaign banner (Tab 3): only when the campaign is active.
  const fc = r && r.freeCredit;
  const fcBanner = (fc && fc.active)
    ? `<div class="referral-freecredit"><div class="referral-fc-tag">🎁 แคมเปญพิเศษ</div><div class="menu-title">${text(fc.bonusName)}</div><div class="referral-fc-grid"><div><span>รับทันที</span><strong>${money(fc.creditInstant)}</strong></div><div><span>รับเพิ่มเมื่อครบเงื่อนไข</span><strong>${money(fc.creditConditional)}</strong></div>${fc.turnover > 0 ? `<div><span>ทำเทิร์น</span><strong>x${text(fc.turnover)}</strong></div>` : ""}${fc.withdrawCap > 0 ? `<div><span>ถอนได้สูงสุด</span><strong>${money(fc.withdrawCap)}</strong></div>` : ""}</div>${fc.rules ? `<div class="helper-text" style="white-space:pre-line;margin-top:6px">${text(fc.rules)}</div>` : ""}</div>`
    : "";

  return modalShell("สร้างรายได้", `<div class="modal-block field-stack revenue-panel"><div class="menu-title">ลิงก์แนะนำเพื่อน</div>${bonusLabel ? `<div class="helper-text">${bonusLabel}</div>` : ""}<div class="referral-hero"><div class="qr-mock-box">QR</div><div class="field-stack"><div class="field-shell"><input class="field-input" value="${text(link)}" readonly></div><div class="inline-actions"><button class="secondary-btn" data-action="copy-link">คัดลอกลิงก์</button><button class="primary-btn" data-action="open-share-popup">แชร์</button></div>${codeRow}</div></div>${statRow}${refWalletCard}${fcBanner}${tierRows}<button class="menu-card" data-action="open-revenue-detail" data-target="members"><div class="menu-title">รายชื่อเพื่อนที่แนะนำ</div><div class="menu-desc">ดูสถานะ/โบนัสของแต่ละคน</div></button>${rulesRow}${state.sharePopupOpen ? revenueSharePopupHtml() : ""}</div>`);
}

function shopTabsHtml() {
  // Only real tabs: redeem catalog (แลกรางวัล) + real history (ประวัติการแลก).
  const tabs = [["rewards", "แลกรางวัล"], ["history", "ประวัติการแลก"]];
  return `<div class="auth-tabs shop-tabs" role="tablist">${tabs.map(([id, label]) => `<button class="auth-toggle ${state.modalTabs.shop === id ? "active" : ""}" data-action="shop-tab" data-tab="${text(id)}" role="tab">${text(label)}</button>`).join("")}</div>`;
}
function shopHeroHtml() {
  return `<div class="shop-hero"><div class="shop-hero-copy"><div class="banner-tag">Reward Shop</div><div class="shop-hero-title">ร้านแลกของรางวัล</div><div class="helper-text">ใช้แต้มสะสมแลกเครดิต เพชร และของรางวัลพิเศษ</div></div><div class="shop-hero-watermark">💎</div><div class="shop-points-card"><span>ยอดแต้มคงเหลือ</span><strong>${money(state.shopPointBalance)}</strong><button class="mini-btn shop-points-refresh" data-action="refresh-shop" aria-label="รีเฟรชยอดแต้ม">↻</button></div></div>`;
}
function shopSearchField(key, label) {
  return `<div class="search-row"><div class="search-shell"><input class="search-input" data-field="${text(key)}" value="${text(state.form[key])}" placeholder="${text(label)}"></div></div>`;
}
// Map a real shop item (from GET /member/shop/items) to the pretty reward-card
// shape used by the blueprint UI.
function shopItemIcon(rewardType) {
  return rewardType === "credit" ? "💰" : rewardType === "diamond" ? "💎" : "🎁";
}
function shopItemTone(i) {
  const tones = ["gold", "violet", "aqua", "pink", "mint", "sky"];
  return tones[i % tones.length];
}
function shopRewardsHtml() {
  const query = state.form.shopSearch.trim().toLowerCase();
  const items = Array.isArray(state.shopItems) ? state.shopItems : null;
  if (!items) return `<div class="field-stack shop-tab-panel">${shopSearchField("shopSearch", "ค้นหารางวัล")}<div class="empty-box">กำลังโหลดร้านค้า...</div></div>`;
  // Real catalog items rendered in the pretty card grid.
  const cards = items
    .map((it, i) => ({
      id: it.id,
      title: it.name,
      points: it.pricePoints,
      icon: shopItemIcon(it.rewardType),
      tone: shopItemTone(i),
      desc: it.description || (it.rewardType === "credit" ? `รับเครดิต ฿${money(it.rewardValue)}` : it.rewardType === "diamond" ? `รับเพชร ${money(it.rewardValue)}` : it.name),
    }))
    .filter((item) => !query || `${item.title} ${item.points}`.toLowerCase().includes(query));
  return `<div class="field-stack shop-tab-panel">${shopSearchField("shopSearch", "ค้นหารางวัล")}${validationText(state.errors.shopReward)}${cards.length ? `<div class="shop-reward-grid">${cards.map((item) => { const enough = state.shopPointBalance >= item.points; return `<div class="shop-reward-card"><div class="shop-reward-cover ${text(item.tone)}"><span>${text(item.icon)}</span></div><div class="shop-reward-body"><div class="menu-title">${text(item.title)}</div><div class="helper-text">${text(item.desc)}</div><div class="shop-reward-meta"><span>ใช้ ${money(item.points)} แต้ม</span><span class="status-pill ${enough ? "success" : "warning"}">${enough ? "พร้อมแลก" : "แต้มไม่พอ"}</span></div></div><button class="${enough ? "primary-btn" : "disabled-btn"}" data-action="redeem-shop-item" data-item="${text(item.id)}" ${enough ? "" : "disabled"}>แลกรางวัล</button></div>`; }).join("")}</div>` : '<div class="empty-box">ยังไม่มีสินค้าในร้านค้า</div>'}</div>`;
}
function shopExchangeHtml(type) {
  const isCredit = type === "credit";
  const pointKey = isCredit ? "shopCreditPoints" : "shopCashPoints";
  const amountKey = isCredit ? "shopCreditAmount" : "shopCashAmount";
  const points = Number(state.form[pointKey] || "0");
  const amount = Number.isFinite(points) && points > 0 ? (isCredit ? points / 10 : points / 10) : 0;
  const title = isCredit ? "เครดิต" : "เงินสด";
  const unit = isCredit ? "เครดิต" : "บาท";
  const rate = isCredit ? "100 แต้ม = 10 เครดิต" : "100 แต้ม = 10 บาท";
  const limitText = isCredit ? "คำนวณเครดิตจากแต้มที่กรอก" : "ขั้นต่ำ 100 แต้ม / สูงสุด 5,000 แต้ม";
  const error = isCredit ? state.errors.shopCredit : state.errors.shopCash;
  const canSubmit = state.form[pointKey].trim() && Number.isFinite(points) && points > 0;
  return `<div class="modal-block field-stack shop-exchange-card"><div class="shop-exchange-head"><div><div class="menu-title">แลก${text(title)} mock</div><div class="helper-text">${text(limitText)}</div></div><div class="shop-rate-badge">${text(rate)}</div></div><div class="shop-form-grid"><div><label class="field-label">แต้ม</label><div class="field-shell field-input-wrap"><input class="field-input" inputmode="numeric" data-field="${pointKey}" value="${text(state.form[pointKey])}" placeholder="กรอกแต้ม"><span class="input-suffix">แต้ม</span></div></div><div><label class="field-label">${text(title)}</label><div class="field-shell field-input-wrap"><input class="field-input" data-field="${amountKey}" value="${money(amount)}" readonly><span class="input-suffix">${text(unit)}</span></div></div></div>${error ? `<div class="validation">${text(error)}</div>` : ""}<button class="${canSubmit ? "auth-submit" : "disabled-btn shop-submit-disabled"}" data-action="${isCredit ? "submit-shop-credit" : "submit-shop-cash"}" ${canSubmit ? "" : "disabled"}>แลก${text(title)}</button></div>`;
}
function shopHistoryHtml() {
  const query = state.form.shopHistorySearch.trim().toLowerCase();
  // Real redemptions the member made this session (mock demo history removed).
  const histories = (state.shopHistories || []).filter((item) => !query || `${item.datetime} ${item.reward} ${item.status}`.toLowerCase().includes(query));
  return `<div class="field-stack shop-tab-panel">${shopSearchField("shopHistorySearch", "ค้นหาประวัติการแลก")}${histories.length ? `<div class="table-list shop-history-list">${histories.map((item) => `<div class="table-row shop-history-row"><div><div class="helper-text">${text(item.datetime)}</div><div class="menu-title">${text(item.reward)}</div></div><span class="status-pill success">${text(item.status)}</span></div>`).join("")}</div>` : '<div class="empty-box shop-empty-state">ยังไม่มีประวัติการแลก</div>'}</div>`;
}
function shopReceiptHtml() { const receipt = state.shopReceipt; return receipt ? resultCardHtml("แลกรางวัลสำเร็จ", [["ชื่อรางวัล", receipt.title], ["แต้มที่ใช้", money(receipt.points)], ["แต้มก่อนแลก", money(receipt.before)], ["แต้มหลังแลก", money(receipt.after)], ["วันที่แลก", receipt.datetime], ["สถานะ", receipt.status, true]]) : ""; }
// Real point shop (redeem items with points) rendered inside the shop modal.
function shopRealItemsHtml() {
  const items = state.shopItems;
  if (!items) return `<div class="shop-real-box"><div class="helper-text">กำลังโหลดร้านค้า...</div></div>`;
  if (!items.length) return "";
  const rows = items.map((it) => {
    const rewardLabel = it.rewardType === "credit" ? `เครดิต ฿${money(it.rewardValue)}` : it.rewardType === "diamond" ? `💎 ${money(it.rewardValue)}` : it.name;
    return `<div class="shop-real-item"><div class="shop-real-info"><div class="menu-title">${text(it.name)}</div><div class="helper-text">${text(it.description || rewardLabel)}</div></div><button class="primary-btn" data-action="redeem-shop-item" data-item="${it.id}"${state.loading.shop ? " disabled" : ""}>แลก ${it.pricePoints} แต้ม</button></div>`;
  }).join("");
  return `<div class="shop-real-box"><div class="menu-title shop-real-title">🛍️ แลกด้วยแต้ม (จริง)</div>${rows}</div>`;
}
function shopModalHtml() {
  // Coerce any stale credit/cash tab to a real tab.
  let tab = state.modalTabs.shop;
  if (tab === "credit" || tab === "cash") tab = "rewards";
  const body = tab === "history" ? shopHistoryHtml() : shopRewardsHtml();
  return modalShell("ร้านค้า", `<div class="shop-modal field-stack">${shopHeroHtml()}${shopReceiptHtml()}${shopTabsHtml()}${body}</div>`, { panelClass: "modal-panel-wide shop-modal-panel" });
}
async function loadShopItems() {
  if (!getAuthHeaders().Authorization) return;
  try {
    const data = await apiGet("/member/shop/items");
    if (data) { state.shopItems = data; render(); }
  } catch (_e) { /* ignore */ }
}
async function redeemShopItem(itemId) {
  if (!requireProfile("shop")) return;
  if (state.loading.shop) return;
  state.loading.shop = true; render();
  try {
    const data = await apiPost("/member/shop/redeem", { itemId });
    const reward = data.item.rewardType === "credit" ? `เครดิต ฿${money(data.item.rewardValue)}` : data.item.rewardType === "diamond" ? `เพชร ${money(data.item.rewardValue)}` : data.item.name;
    addToast(`แลก ${data.item.name} สำเร็จ! ได้ ${reward}`);
    if (data.walletBalance !== undefined && data.walletBalance !== null) { mock.user.balance = data.walletBalance; if (state.loggedIn) loadWallet().catch(() => {}); }
    await loadShopItems();
  } catch (error) {
    addToast(apiErrorMessage(error) || "แลกสินค้าไม่สำเร็จ");
  }
  state.loading.shop = false; render();
}
function bonusTrackerModalHtml() {
  return modalShell("ติดตามโบนัส", `<div class="modal-block field-stack bonus-tracker-card"><div class="wallet-grid"><div class="stat-card"><div class="menu-title">โปรโมชันปัจจุบัน</div><div class="menu-desc">${text(mock.user.promotion)}</div></div><div class="stat-card"><div class="menu-title">เทิร์น</div><div class="menu-desc">${money(mock.user.turnoverCurrent)} / ${money(mock.user.turnoverTarget)}</div></div><div class="stat-card"><div class="menu-title">ถอนสูงสุด</div><div class="menu-desc">${money(0)}</div></div><div class="stat-card"><div class="menu-title">สถานะ</div><div class="menu-desc">ยังไม่ผ่านเงื่อนไข</div></div></div></div>`);
}
function providerTabsHtml() {
  const tabs = ["ทั้งหมด", "สล็อต", "คาสิโน", "ยิงปลา", "กีฬา", "หวย", "เกมโต๊ะ", "กราฟ"];
  return `<div class="auth-tabs provider-tabs">${tabs.map((item) => `<button class="auth-toggle ${state.modalTabs.provider === item ? "active" : ""}" data-action="provider-tab" data-tab="${text(item)}">${text(item)}</button>`).join("")}</div>`;
}
function providerInitials(name) {
  return name.split(/[\s'-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}
function filteredProviders() {
  const query = state.form.providerSearch.trim().toLowerCase();
  return mock.providers.filter((item) => (state.modalTabs.provider === "ทั้งหมด" || item.category === state.modalTabs.provider) && (!query || `${item.name} ${item.category}`.toLowerCase().includes(query)));
}
function providerCardHtml(item) {
  return `<article class="provider-card ${state.selectedProviderId === item.id ? "active" : ""}" data-action="select-provider" data-provider="${text(item.id)}"><div class="provider-card-top"><div class="provider-logo-mock">${text(providerInitials(item.name))}</div><span class="provider-category-badge">${text(item.category)}</span></div><div class="provider-card-copy"><div class="menu-title">${text(item.name)}</div><div class="menu-desc">${text(item.category)} mock provider</div></div><div class="provider-actions"><button class="secondary-btn" data-action="select-provider" data-provider="${text(item.id)}">ดูเกม</button><button class="primary-btn" data-action="play-game" data-provider="${text(item.id)}">เข้าเล่น</button></div></article>`;
}
function providerGameRowHtml(game, provider) {
  return `<article class="provider-game-row"><div><div class="game-name">${text(game.name)}</div><div class="helper-text">${text(game.category)} / ${text(provider.name)} backend dev</div></div><div class="provider-game-actions"><button class="secondary-btn" data-action="demo-play-game" data-game="${text(game.code || game.name)}">ดูเกม</button><button class="primary-btn" data-action="play-game" data-provider="${text(provider.code || provider.id)}" data-game="${text(game.code || game.name)}">เข้าเล่น</button></div></article>`;
}
function providerGamesHtml(provider) {
  if (!provider) return "";
  const providerCode = provider.code || provider.id;
  const games = state.gamesByProvider[providerCode] || state.gamesByProvider[provider.id] || [];
  const rows = state.loading.providerGames ? '<div class="empty-box provider-empty">กำลังโหลด...</div>' : games.length ? `<div class="provider-game-list">${games.map((game) => providerGameRowHtml(game, provider)).join("")}</div>` : '<div class="empty-box provider-empty">ไม่พบข้อมูล</div>';
  return `<div class="provider-games-panel"><div class="section-head"><div><h4 class="section-title">เกมในค่าย ${text(provider.name)}</h4><div class="section-subtitle">รายการเกมจาก Backend dev</div></div><span class="provider-games-count">${games.length} เกม</span></div>${rows}</div>`;
}
function providerModalHtml() {
  const providers = filteredProviders();
  const selected = mock.providers.find((item) => item.id === state.selectedProviderId);
  const providerBody = state.loading.providers ? '<div class="empty-box provider-empty">กำลังโหลด...</div>' : providers.length ? `<div class="provider-grid">${providers.map(providerCardHtml).join("")}</div>` : '<div class="empty-box provider-empty">ไม่พบค่ายเกม</div>';
  return modalShell("เลือกค่ายเกม", `<div class="provider-modal field-stack"><div class="provider-control-card">${shopSearchField("providerSearch", "ค้นหาค่ายเกม")}${providerTabsHtml()}</div>${providerBody}${providerGamesHtml(selected)}</div>`, { panelClass: "modal-panel-wide provider-modal-panel" });
}

function walletQuickCard(item) {
  return `<button class="wallet-quick-card" data-action="wallet-item" data-item="${text(item.id)}"><span class="wallet-quick-icon">${text(item.icon)}</span>${item.badge ? `<span class="wallet-quick-badge">${text(item.badge)}</span>` : ""}<span class="wallet-quick-label">${text(item.label)}</span></button>`;
}
function walletModalHtml() {
  const wallet = mock.walletQuickMenu;
  return modalShell("กระเป๋า", `<div class="wallet-summary wallet-summary-hero"><div class="wallet-balance-card"><div class="wallet-balance-head"><span class="menu-title">เครดิตคงเหลือ</span><span class="wallet-coin">🪙</span></div><div class="wallet-balance-value">${money(wallet.balance)}</div><button class="${state.loading.walletRefresh ? "disabled-btn" : "secondary-btn"} wallet-refresh-btn" data-action="refresh-wallet" ${state.loading.walletRefresh ? "disabled" : ""}>${state.loading.walletRefresh ? "กำลังรีเฟรช..." : "Refresh Wallet"}</button></div><div class="wallet-status-card"><div class="helper-text">สถานะโปร</div><div class="menu-title">${text(wallet.promotionStatus)}</div><div class="helper-text">ติดเทิร์น</div><div class="menu-desc">${money(wallet.turnoverCurrent)}/${money(wallet.turnoverTarget)}</div></div></div><div class="wallet-breakdown-card"><div class="wallet-breakdown-title">กระเป๋าของฉัน</div><div class="wallet-breakdown-grid home-v2-wallet-grid">${walletBreakdownCells()}</div><div class="wallet-breakdown-note">💵 เงินสด ถอนได้อิสระ · 🎁 โบนัส ต้องทำเทิร์นให้ครบก่อนถึงถอนได้</div></div><div class="wallet-quick-grid">${wallet.menuItems.map(walletQuickCard).join("")}</div>`, { panelClass: "wallet-modal-panel" });
}
function rewardAmountFromTitle(title) { const match = String(title || "").match(/(\d+(?:\.\d+)?)/); return match ? Number(match[1]) : 0; }
function freebiesResultHtml() { const item = state.rewardClaimResult; return item ? resultCardHtml(item.type === "diamonds" ? "รับเพชรสำเร็จ" : "รับเครดิตฟรีสำเร็จ", [["จำนวน", money(item.amount)], ["วันที่รับ", item.datetime], ["สถานะ", "สำเร็จ", true]]) : ""; }
function freebiesTabsHtml(tab) {
  return `<div class="auth-tabs freebies-tabs"><button class="auth-toggle ${tab === "credits" ? "active" : ""}" data-action="freebies-credits">เครดิตฟรี</button><button class="auth-toggle ${tab === "diamonds" ? "active" : ""}" data-action="freebies-diamonds">รับเพชรฟรี</button></div>`;
}
function freebiesRewardCard(item, index, type) {
  const claimed = Boolean(state.claimedRewards[type][index]);
  const isDiamond = type === "diamonds";
  return `<article class="freebies-reward-card ${isDiamond ? "diamond" : "credit"}"><div class="freebies-reward-icon">${isDiamond ? "💎" : "🪙"}</div><div class="freebies-reward-body"><div class="menu-title">${text(item.title)}</div><div class="helper-text">${text(item.expires)}</div><span class="status-pill ${claimed ? "claimed" : "success"}">${claimed ? "รับแล้ว" : "พร้อมรับ"}</span></div><button class="${claimed ? "disabled-btn" : "primary-btn"} freebies-claim-btn" data-action="${isDiamond ? "claim-free-diamond" : "claim-free-credit"}" data-index="${index}" ${claimed ? "disabled" : ""}>${claimed ? "รับแล้ว" : isDiamond ? "รับเพชร" : "รับโบนัส"}</button></article>`;
}
// Daily free credit card wired to the real backend (admin-configured amount).
function dailyFreeCreditHtml() {
  const st = state.freeCreditStatus;
  if (!st) return `<div class="freebies-daily-card"><div class="menu-title">🎁 เครดิตฟรีรายวัน</div><div class="helper-text">กำลังโหลด...</div></div>`;
  const btn = st.claimedToday
    ? `<button class="disabled-btn" disabled>วันนี้รับแล้ว ✓</button>`
    : `<button class="primary-btn" data-action="claim-daily-free-credit"${state.loading.freeCredit ? " disabled" : ""}>${state.loading.freeCredit ? "กำลังรับ..." : `รับ ฿${money(st.amount)}`}</button>`;
  return `<div class="freebies-daily-card"><div class="freebies-daily-info"><div class="menu-title">🎁 เครดิตฟรีรายวัน</div><div class="helper-text">รับเครดิตฟรีได้วันละ 1 ครั้ง</div></div>${btn}</div>`;
}
// A real reward-wallet card (rewards the member already earned from coupon/box/promo).
function rewardWalletCardHtml(item) {
  const isDiamond = item.type === "diamond";
  const amt = money(item.amount);
  const label = item.label || (isDiamond ? `เพชร ${amt}` : `เครดิต ${amt}`);
  const statusMap = { pending: ["success", "พร้อมใช้"], granted: ["claimed", "รับแล้ว"], claimed: ["claimed", "รับแล้ว"], expired: ["warning", "หมดอายุ"], cancelled: ["warning", "ยกเลิก"] };
  const st = statusMap[item.status] || ["success", item.status || "พร้อมใช้"];
  const srcMap = { coupon: "จากคูปอง", box: "จากกล่องสุ่ม", mystery_box: "จากกล่องสุ่ม", wheel: "จากกงล้อ", promotion: "จากโปรโมชั่น", checkin: "จากเช็คอิน" };
  const src = srcMap[item.source] || "รางวัล";
  return `<article class="freebies-reward-card ${isDiamond ? "diamond" : "credit"}"><div class="freebies-reward-icon">${isDiamond ? "💎" : "🪙"}</div><div class="freebies-reward-body"><div class="menu-title">${text(label)}</div><div class="helper-text">${text(src)}</div><span class="status-pill ${st[0]}">${text(st[1])}</span></div></article>`;
}
function freebiesModalHtml() {
  const tab = state.modalTabs.freebies;
  const title = tab === "credits" ? "เครดิตฟรี" : "รับเพชรฟรี";
  const balance = tab === "diamonds" ? `<div class="diamond-pill freebies-balance">💎 เพชรคงเหลือ ${money(mock.user.diamonds)}</div>` : "";
  const dailyCard = tab === "credits" ? dailyFreeCreditHtml() + pointRewardsHtml() : "";
  // Real reward wallet filtered by tab type (credit vs diamond).
  const wallet = Array.isArray(state.rewardWallet) ? state.rewardWallet : null;
  let cards;
  if (wallet === null) {
    cards = `<div class="empty-box freebies-empty">กำลังโหลดรางวัล...</div>`;
  } else {
    const wantType = tab === "diamonds" ? "diamond" : "credit";
    const list = wallet.filter((r) => (wantType === "diamond" ? r.type === "diamond" : r.type !== "diamond"));
    const heading = list.length ? `<div class="menu-title freebies-wallet-title">🎁 รางวัลของฉัน</div>` : "";
    cards = list.length
      ? `${heading}<div class="freebies-reward-grid">${list.map(rewardWalletCardHtml).join("")}</div>`
      : `<div class="empty-box freebies-empty">ยังไม่มีรางวัลในกระเป๋า รับได้จากคูปอง/กล่องสุ่ม/โปรโมชั่น</div>`;
  }
  return modalShell(title, `<div class="freebies-modal field-stack"><div class="modal-block field-stack freebies-shell-card"><div class="reward-head freebies-head">${freebiesTabsHtml(tab)}${balance}</div>${dailyCard}${cards}</div></div>`, { panelClass: "modal-panel-wide freebies-modal-panel" });
}
async function loadFreeCreditStatus() {
  if (!getAuthHeaders().Authorization) return;
  try {
    const data = await apiGet("/member/free-credit/status");
    if (data) { state.freeCreditStatus = data; render(); }
  } catch (_e) { /* keep placeholder */ }
  // Also load interval-based point reward activities.
  try {
    const pr = await apiGet("/member/point-rewards/status");
    if (pr) { state.pointRewards = pr; render(); }
  } catch (_e) { /* ignore */ }
  // And the real reward wallet (rewards the member already earned).
  loadRewardWallet();
}

// Load the member's real reward wallet (coupons/box/promo rewards they hold).
async function loadRewardWallet() {
  if (!getAuthHeaders().Authorization) { state.rewardWallet = null; return; }
  try {
    const data = await apiGet("/member/rewards");
    const rows = (data && (data.rewards || data.items || data)) || [];
    state.rewardWallet = Array.isArray(rows) ? rows : [];
    render();
  } catch (_e) { /* keep null -> shows empty */ }
}

// Interval point reward cards (กิจกรรมแจกแต้ม) inside the freebies modal.
function pointRewardsHtml() {
  const pr = state.pointRewards;
  if (!pr || !pr.rows || !pr.rows.length) return "";
  const rows = pr.rows.map((r) => {
    const icon = r.rewardType === "diamond" ? "💎" : "🪙";
    const btn = r.canClaim
      ? `<button class="primary-btn" data-action="claim-point-reward" data-row="${r.id}"${state.loading.pointReward ? " disabled" : ""}>รับ ${r.amount} ${r.rewardType === "diamond" ? "เพชร" : "แต้ม"}</button>`
      : `<button class="disabled-btn" disabled>อีก ${Math.ceil(r.nextClaimInSeconds / 60)} นาที</button>`;
    return `<div class="freebies-daily-card"><div class="freebies-daily-info"><div class="menu-title">${icon} ${text(r.name)}</div><div class="helper-text">รับได้ทุก ${r.intervalMinutes} นาที</div></div>${btn}</div>`;
  }).join("");
  return `<div class="point-rewards-box">${rows}</div>`;
}
async function claimPointReward(rowId) {
  if (state.loading.pointReward) return;
  state.loading.pointReward = true; render();
  try {
    const data = await apiPost("/member/point-rewards/claim", { rowId });
    addToast(`รับ ${data.amount} ${data.rewardType === "diamond" ? "เพชร" : "แต้ม"} สำเร็จ!`);
    await loadFreeCreditStatus();
  } catch (error) {
    addToast(apiErrorMessage(error) || "รับไม่สำเร็จ");
  }
  state.loading.pointReward = false; render();
}
async function claimDailyFreeCredit() {
  if (!requireProfile("freeCredit")) return;
  if (state.loading.freeCredit) return;
  state.loading.freeCredit = true; render();
  try {
    const data = await apiPost("/member/free-credit/claim", {});
    addToast(`รับเครดิตฟรี ฿${money(data.amount)} สำเร็จ!`);
    if (data.walletBalance !== undefined) mock.user.balance = data.walletBalance;
    await loadFreeCreditStatus();
    if (state.loggedIn) loadWallet().catch(() => {});
  } catch (error) {
    addToast(apiErrorMessage(error) || "รับเครดิตฟรีไม่สำเร็จ");
  }
  state.loading.freeCredit = false; render();
}
function couponResultHtml() { const result = state.couponResult; if (!result) return ""; if (result.status === "error") return resultCardHtml("ไม่พบโค้ด หรือโค้ดหมดอายุ", [["สถานะ", "ไม่สำเร็จ"]], { tone: "error" }); return resultCardHtml(result.type === "diamond" ? "ได้รับเพชร 20.00" : "ได้รับเครดิตฟรี 100.00", [["จำนวน", money(result.amount)], ["สถานะ", "สำเร็จ", true]]); }
function couponModalHtml() { const success = state.couponResult && state.couponResult.status === "success"; return modalShell("กรอกโค้ด", `<div class="modal-block coupon-shell"><div class="coupon-icon">🎟️</div><div class="field-stack"><div><label class="field-label">กรอกโค้ด</label><div class="field-shell"><input class="field-input" data-field="couponCode" value="${text(state.form.couponCode)}" placeholder="กรุณากรอกโค้ด"></div>${validationText(state.errors.coupon)}</div>${couponResultHtml()}<button class="${success ? "disabled-btn" : "auth-submit"}" data-action="submit-coupon" ${success ? "disabled" : ""}>${success ? "รับแล้ว" : "ยืนยัน"}</button>${success ? '<button class="secondary-btn" data-action="close-modal">ปิด</button>' : ""}</div></div>`); }
function randomBoxHistoryRows() {
  const resultRow = state.boxResult ? [{ datetime: state.boxResult.datetime, reward: state.boxResult.reward, type: "เครดิตฟรี", status: state.boxResult.status }] : [];
  return [...resultRow, ...mock.randomBoxes.histories];
}
function randomBoxHistoryModalHtml() {
  const box = mock.randomBoxes.boxes.find((item) => item.id === state.activeBoxId) || mock.randomBoxes.boxes[0];
  const rows = randomBoxHistoryRows();
  const content = rows.length ? `<div class="table-shell random-box-history-table"><div class="table-header-row"><div class="table-header-cell">วันที่/เวลา</div><div class="table-header-cell">รางวัล</div><div class="table-header-cell">ประเภท</div><div class="table-header-cell">สถานะ</div></div>${rows.map((row) => `<div class="table-row random-box-history-row"><div class="helper-text">${text(row.datetime)}</div><div class="menu-title">${text(row.reward)}</div><div class="helper-text">${text(row.type)}</div><span class="status-pill success">${text(row.status)}</span></div>`).join("")}</div>` : '<div class="empty-box random-box-empty">ไม่พบข้อมูล</div>';
  return modalShell(`ประวัติการเปิด${box.title}`, `<div class="modal-block field-stack random-box-history-card">${content}</div>`, { backAction: "back-box-main", panelClass: "random-box-modal-panel random-box-history-panel" });
}
function randomBoxOpenModalHtml() {
  const title = state.openingBoxTitle || (mock.randomBoxes.boxes[0] && mock.randomBoxes.boxes[0].title) || "กล่องสุ่ม";
  return modalShell("เปิดกล่องสุ่ม", `<div class="modal-block box-open-shell"><div class="box-open-head">กำลังเปิด ${text(title)}</div><div class="random-box-opening-stage"><div class="random-box-opening-glow"></div><div class="random-box-opening-gift ${state.boxOpening ? "opening" : ""}">🎁</div></div><div class="helper-text">กำลังลุ้นรางวัล... 🎉</div></div>`, { backAction: "back-box-main", panelClass: "random-box-modal-panel random-box-open-panel" });
}
function randomBoxResultModalHtml() {
  const result = state.boxResult || { reward: "100.00 เครดิต", datetime: nowText(), status: "สำเร็จ" };
  return modalShell("ผลรางวัลกล่องสุ่ม", `<div class="modal-block field-stack random-box-result-card"><div class="random-box-result-icon">🎁</div><div class="menu-title">ยินดีด้วย</div><div class="random-box-result-prize">ได้รับ ${text(result.reward)}</div><div class="table-list"><div class="table-row"><span>วันที่/เวลา</span><strong>${text(result.datetime)}</strong></div><div class="table-row"><span>สถานะ</span><span class="status-pill success">${text(result.status)}</span></div></div><button class="primary-btn" data-action="confirm-box-reward">ตกลง</button></div>`, { backAction: "back-box-main", panelClass: "random-box-modal-panel random-box-result-panel" });
}
function randomBoxCardHtml(box) {
  return `<article class="random-box-card ${text(box.tone || "gold")}"><div class="random-box-thumb"><span>🎁</span></div><div class="random-box-card-body"><div><div class="menu-title">${text(box.title)}</div><div class="helper-text">${text(box.subtitle || "ลุ้นรางวัลสุดพิเศษ")}</div></div><span class="status-pill primary">แต้มเปิด ${money(box.points)}</span><div class="random-box-card-actions"><button class="primary-btn" data-action="${text(box.action || "open-box-board")}" data-box="${text(box.id)}"${box.busy ? " disabled" : ""}>${box.busy ? "กำลังเปิด..." : "เปิดกล่องสุ่ม"}</button><button class="secondary-btn" data-action="open-box-history" data-box="${text(box.id)}">ประวัติการเปิด</button></div></div></article>`;
}
// Map real mystery boxes (state.mysteryBoxes) to the pretty card shape so they
// render in the same beautiful blueprint layout but with real data + real open.
function realBoxCards() {
  const boxes = state.mysteryBoxes;
  if (!Array.isArray(boxes) || !boxes.length) return [];
  const tones = ["gold", "violet", "aqua", "pink"];
  return boxes.map((b, i) => ({
    id: b.id,
    title: b.name,
    subtitle: "ลุ้นรางวัลจริง เปิดแล้วรับทันที",
    points: b.pricePoints,
    tone: tones[i % tones.length],
    action: "open-real-box",
    busy: Boolean(state.loading.box),
  }));
}
// Real mystery boxes (open with points, server-side weighted prize).
function realBoxesHtml() {
  const boxes = state.mysteryBoxes;
  if (!boxes) return `<div class="real-box-wrap"><div class="helper-text">กำลังโหลดกล่องสุ่ม...</div></div>`;
  if (!boxes.length) return "";
  const rows = boxes.map((b) => {
    return `<div class="real-box-item"><div class="real-box-info"><div class="menu-title">🎁 ${text(b.name)}</div><div class="helper-text">เปิด 1 ครั้ง = ${b.pricePoints} แต้ม</div></div><button class="primary-btn" data-action="open-real-box" data-box="${b.id}"${state.loading.box ? " disabled" : ""}>${state.loading.box ? "กำลังเปิด..." : "เปิดกล่อง"}</button></div>`;
  }).join("");
  const result = state.boxOpenResult ? `<div class="real-box-result">🎉 คุณได้รับ: <strong>${text(state.boxOpenResult)}</strong></div>` : "";
  return `<div class="real-box-wrap"><div class="menu-title real-box-title">🎲 กล่องสุ่มจริง (ลุ้นรางวัล)</div>${result}${rows}</div>`;
}
// Return the box the member is currently looking at (defaults to the first).
function selectedMysteryBox() {
  const boxes = Array.isArray(state.mysteryBoxes) ? state.mysteryBoxes : [];
  if (!boxes.length) return null;
  let box = boxes.find((b) => b.id === state.selectedBoxId);
  if (!box) { box = boxes[0]; state.selectedBoxId = box.id; }
  return box;
}
// One 3D mystery box cell in the 3x3 gacha grid. Idle boxes face away (back
// turned); the chosen box turns to face us; opening spreads two doors like arms.
function mboxCellHtml(i) {
  const opening = state.boxOpening && i === state.selectedBoxCell;
  const selected = i === state.selectedBoxCell;
  const core = state.boxRevealIcon || "✨";
  return `<div class="mbox-cell${selected ? " selected" : ""}${opening ? " opening" : ""}" data-action="mbox-select-cell" data-cell="${i}">`
    + `<div class="mbox-glow"></div>`
    + `<div class="mbox-3d">`
    + `<div class="mbox-face side"></div>`
    + `<div class="mbox-face top"></div>`
    + `<div class="mbox-face back"></div>`
    + `<div class="mbox-face base"><span class="mbox-core">${core}</span></div>`
    + `<div class="mbox-door left"><div class="mbox-panel-f"></div></div>`
    + `<div class="mbox-door right"><div class="mbox-panel-f"></div></div>`
    + `<div class="mbox-ribbon-h"></div>`
    + `<div class="mbox-ribbon-v"></div>`
    + `<div class="mbox-knot"></div>`
    + `</div>`
    + `</div>`;
}
// 3D gacha mystery box: pick a box type, choose one of nine 3D boxes, open it to
// reveal a real server-picked prize. Uses the site's dark navy/gold/green theme
// and the custom SP KanEng / Torsilp MangThoe display fonts.
function randomBoxModalHtml() {
  const boxes = Array.isArray(state.mysteryBoxes) ? state.mysteryBoxes : null;
  const wrap = (inner) => modalShell("กล่องสุ่ม", `<div class="mbox-wrap">${inner}</div>`, { panelClass: "modal-panel-wide random-box-modal-panel mbox-panel" });
  if (!boxes) return wrap('<div class="empty-box random-box-empty">กำลังโหลดกล่องสุ่ม...</div>');
  if (!boxes.length) return wrap('<div class="empty-box random-box-empty">ยังไม่มีกล่องสุ่มในขณะนี้</div>');
  const box = selectedMysteryBox();
  const points = Number(mock.user.diamonds) || 0;
  const price = Number(box.pricePoints) || 0;
  const notEnough = points < price;
  const busy = Boolean(state.loading.box);
  const typePills = boxes.length > 1
    ? `<div class="mbox-types">${boxes.map((b) => `<button class="mbox-type${b.id === box.id ? " on" : ""}" data-action="mbox-select-type" data-box="${text(b.id)}">${text(b.name)}<span>${Number(b.pricePoints) || 0} แต้ม</span></button>`).join("")}</div>`
    : "";
  const grid = `<div class="mbox-stage"><div class="mbox-grid">${Array.from({ length: 9 }, (_, i) => mboxCellHtml(i)).join("")}</div><div class="mbox-bigprize${state.boxRevealBig ? " show" : ""}">${state.boxRevealIcon || "💰"}</div></div>`;
  const btnLabel = busy ? "กำลังเปิด..." : (notEnough ? `แต้มไม่พอ (ใช้ ${price} แต้ม)` : `เปิดกล่อง · ${price} แต้ม`);
  const btn = `<button class="mbox-play" data-action="open-real-box" data-box="${text(box.id)}"${busy || notEnough ? " disabled" : ""}>${btnLabel}</button>`;
  const overlay = state.boxRevealOn
    ? `<div class="mbox-result on"><div class="mbox-rcard"><div class="mbox-rgift">${state.boxRevealTone === "lose" ? "🙏" : "🎉"}</div><div class="mbox-rwin">${state.boxRevealTone === "lose" ? "ครั้งหน้าเอาใหม่" : "YOU WON"}</div><div class="mbox-rprize">${text(state.boxRevealPrize)}</div><div class="mbox-rnote">${state.boxRevealTone === "lose" ? "ลองเปิดอีกครั้งเพื่อลุ้นรางวัล" : "รางวัลถูกโอนเข้ากระเป๋าแล้ว"}</div><button class="mbox-rok" data-action="mbox-close-result">${state.boxRevealTone === "lose" ? "ปิด" : "เยี่ยม! รับเลย"}</button></div></div>`
    : "";
  const inner = `<div class="mbox-topbar"><div class="mbox-name">${text(box.name)}</div><div class="mbox-pts">💎 ${money(points)}</div></div>`
    + `<div class="mbox-sub">เลือกกล่องที่ชอบ แล้วกดเปิดเพื่อลุ้นรางวัล — ผลสุ่มจากเซิร์ฟเวอร์ ยุติธรรม 100%</div>`
    + typePills + grid
    + `<div class="mbox-foot">${btn}<div class="mbox-hint">สะสมแต้มจากการเล่นเพื่อเปิดกล่องเพิ่ม</div></div>`
    + overlay;
  return wrap(inner);
}
async function loadMysteryBoxes() {
  if (!getAuthHeaders().Authorization) return;
  try {
    const data = await apiGet("/member/mystery-box/list");
    if (data) { state.mysteryBoxes = data; render(); }
  } catch (_e) { /* ignore */ }
}
// Pick the reveal emoji for a prize: diamond/point rewards -> 💎, a losing
// segment (no value) -> 🙏, everything else (credit/cash) -> 💰.
function boxPrizeIcon(prize) {
  if (!prize) return "💰";
  const type = String(prize.rewardType || "").toLowerCase();
  const value = Number(prize.rewardValue) || 0;
  if (value <= 0) return "🙏";
  if (type === "diamond" || type === "point") return "💎";
  return "💰";
}
async function openRealBox(boxId) {
  if (!requireProfile("box")) return;
  if (state.loading.box) return;
  state.loading.box = true;
  state.boxOpenResult = "";
  state.boxRevealOn = false;
  state.boxRevealBig = false;
  // Stay on the gacha modal and open the chosen box in place. The selected cell
  // turns to face us and its two doors spread open like arms.
  state.selectedBoxId = boxId;
  state.boxOpening = true;
  state.activeModal = "random-box";
  render();
  const startedAt = Date.now();
  try {
    const data = await apiPost("/member/mystery-box/open", { boxId });
    const prize = data.prize || {};
    const label = prize.label || (prize.rewardType === "credit" ? `เครดิต ฿${money(prize.rewardValue)}` : `${money(prize.rewardValue)} ${prize.rewardType}`);
    const tone = (Number(prize.rewardValue) || 0) <= 0 ? "lose" : "win";
    const icon = boxPrizeIcon(prize);
    if (data.walletBalance !== undefined && data.walletBalance !== null) { mock.user.balance = data.walletBalance; if (state.loggedIn) loadWallet().catch(() => {}); }
    if (data.pointsBalance !== undefined) { mock.user.points = data.pointsBalance; mock.user.diamonds = data.pointsBalance; }
    await loadMysteryBoxes();
    state.boxRevealPrize = label;
    state.boxRevealTone = tone;
    state.boxRevealIcon = icon;
    // Sequence: let the doors finish opening, fly the big prize to the centre,
    // then show the result card. Guarantee a minimum on-screen animation time.
    const elapsed = Date.now() - startedAt;
    const openWait = Math.max(0, 620 - elapsed);
    window.setTimeout(() => {
      state.boxOpening = true;
      state.boxRevealBig = true;
      render();
      window.setTimeout(() => {
        state.boxRevealOn = true;
        state.loading.box = false;
        state.boxResult = { reward: label, datetime: nowText(), status: "สำเร็จ" };
        render();
      }, 1180);
    }, openWait);
  } catch (error) {
    state.boxOpening = false;
    state.boxRevealBig = false;
    state.loading.box = false;
    state.activeModal = "random-box";
    addToast(apiErrorMessage(error) || "เปิดกล่องไม่สำเร็จ");
    render();
  }
}
function wheelPrizeIndex() { return Math.abs((state.form.wheelExchangeAmount || "").length + String(state.form.depositAmount || "").length + 1) % mock.wheel.prizes.length; }

// Build the spinning wheel disc from the real reward segments. Uses a
// conic-gradient for the coloured slices and absolutely-positioned labels, and
// rotates by state.wheelRotation (accumulated degrees) with a CSS transition so
// it visibly spins and lands on the winning slot.
// Chinese-New-Year themed 2D wheel: alternating red/cream slices with a gold rim
// of blinking bulbs and a red centre hub. The disc still rotates via
// state.wheelRotation and shows the real backend rewards.
const WHEEL_CNY_CREAM = "#fdf1d6";
const WHEEL_CNY_RED = "#d81f26";
// New 3D wheel palette: alternating dark-red / cream slices with gold dividers.
const WHEEL_SEG_A = "#a8161a";
const WHEEL_SEG_B = "#f7e6cf";
const WHEEL_DIVIDER = "#e0ab3e";
const WHEEL_DEFAULT_ICONS = ["💰", "🎁", "💎", "🧧", "⭐", "🍀", "💵", "👑", "🪙", "🎊", "🎈", "🏆"];
function wheelRewardList() {
  return Array.isArray(state.wheelRewards) && state.wheelRewards.length
    ? state.wheelRewards
    : mock.wheel.prizes.map((p) => ({ label: p, shortLabel: p }));
}
function wheelFrameHtml() {
  // Static red rim ring with a row of glowing gold bulbs around the disc.
  const bulbs = 20;
  let html = "";
  for (let b = 0; b < bulbs; b += 1) {
    const angle = (360 / bulbs) * b;
    const delay = (b * 0.07).toFixed(2);
    html += `<i class="wheel-bulb" style="transform:rotate(${angle}deg) translateY(var(--wheel-bulb-radius));animation-delay:${delay}s"></i>`;
  }
  return `<div class="wheel-frame"><div class="wheel-frame-inner"></div>${html}</div>`;
}
function wheelDiscHtml() {
  const rewards = wheelRewardList();
  const n = rewards.length;
  const seg = 360 / n;
  // Coloured slices: alternate dark-red / cream with thin gold divider lines.
  const stops = [];
  for (let i = 0; i < n; i += 1) {
    const c = i % 2 === 0 ? WHEEL_SEG_A : WHEEL_SEG_B;
    const a0 = seg * i;
    const a1 = seg * (i + 1);
    stops.push(`${WHEEL_DIVIDER} ${a0.toFixed(3)}deg ${(a0 + 1).toFixed(3)}deg`);
    stops.push(`${c} ${(a0 + 1).toFixed(3)}deg ${a1.toFixed(3)}deg`);
  }
  const spinningClass = state.wheelSpinning ? " is-spinning" : "";
  const style = `background:conic-gradient(from 0deg,${stops.join(",")});transform:rotate(${state.wheelRotation}deg);`;
  return `<div class="wheel-disc${spinningClass}" style="${style}"></div>`;
}
// Labels live in their OWN layer (not inside the spinning disc) so the icon +
// text always stay upright: each label travels with its slice (rotate(mid+rot))
// while its content counter-rotates by -(mid+rot) about its own centre.
function wheelLabelsHtml() {
  const rewards = wheelRewardList();
  const n = rewards.length;
  const seg = 360 / n;
  const rot = state.wheelRotation || 0;
  const spinningClass = state.wheelSpinning ? " is-spinning" : "";
  const items = rewards.map((r, i) => {
    const mid = seg * i + seg / 2;
    const a = mid + rot;
    const icon = r.icon || WHEEL_DEFAULT_ICONS[i % WHEEL_DEFAULT_ICONS.length];
    const short = String(r.shortLabel || r.label || "").slice(0, 12);
    return `<div class="wheel-seg-label" data-mid="${mid.toFixed(3)}" style="transform:rotate(${a}deg)">`
      + `<span style="transform:rotate(${(-a).toFixed(3)}deg)">`
      + `<span class="wheel-seg-ic" style="animation-delay:${(i * 0.16).toFixed(2)}s">${icon}</span>`
      + `<span class="wheel-seg-tx">${text(short)}</span></span></div>`;
  }).join("");
  return `<div class="wheel-labels${spinningClass}">${items}</div>`;
}
function wheelModalHtml() {
  const cost = money(mock.wheel.costPerSpin).replace(".00", "");
  const enoughPoints = mock.wheel.balance >= mock.wheel.costPerSpin;
  // remainingToday is null when the campaign has no daily limit (unlimited).
  const limited = typeof mock.wheel.remainingToday === "number";
  const outOfSpins = limited && mock.wheel.remainingToday <= 0;
  const canSpin = enoughPoints && !outOfSpins && !state.wheelSpinning;
  let btnText = "หมุนกงล้อ";
  if (state.wheelSpinning) btnText = "กำลังหมุน...";
  else if (outOfSpins) btnText = "วันนี้หมุนครบแล้ว";
  else if (!enoughPoints) btnText = "แต้มไม่พอ";
  const quotaLine = limited
    ? (outOfSpins
        ? `<div class="helper-text wheel-cost-note wheel-quota-note is-out">วันนี้หมุนครบโควต้าแล้ว • รีเซ็ตใหม่เวลา 07:00 น.</div>`
        : `<div class="helper-text wheel-cost-note wheel-quota-note">วันนี้หมุนได้อีก <strong>${mock.wheel.remainingToday}</strong>${typeof mock.wheel.dailyLimit === "number" && mock.wheel.dailyLimit > 0 ? ` / ${mock.wheel.dailyLimit}` : ""} ครั้ง</div>`)
    : "";
  const t = wheelTuneCurrent();
  const standStyle = `--stand-dx:${t.dx}px;--stand-dy:${t.dy}px`;
  const tunerBtn = `<button class="wheel-tuner-toggle" data-action="wheel-tune-toggle">⚙ ${state.wheelTunerOpen ? "ปิดโหมดปรับตำแหน่ง" : "ปรับตำแหน่งลูกศร/ฐาน"}</button>`;
  return modalShell("กงล้อ", `<div class="wheel-modal field-stack"><div class="modal-block field-stack wheel-shell-card wheel-shell-cny"><span class="cny-lantern l1">🏮</span><span class="cny-lantern l2">🏮</span><div class="cny-banner"><small>CHINESE NEW YEAR</small><strong>หมุนปั๊บ รับเฮง</strong></div><div class="wheel-stage wheel-stage-cny">${wheelFrameHtml()}${wheelDiscHtml()}${wheelLabelsHtml()}<div class="wheel-hub"><b>หมุน</b><small>SPIN</small></div><div class="wheel-stand" style="${standStyle}"><div class="wheel-pointer"></div></div></div>${wheelTunerHtml()}<div class="wheel-info-grid wheel-info-grid-2"><div class="wheel-info-card"><span>แต้มปัจจุบัน</span><strong>${money(mock.wheel.balance)}</strong></div><div class="wheel-info-card"><span>ค่าใช้จ่ายต่อครั้ง</span><strong>${cost} แต้ม</strong></div></div><div class="helper-text wheel-cost-note">ใช้ ${cost} แต้ม เพื่อหมุนกงล้อ 1 ครั้ง</div>${quotaLine}<button class="${canSpin ? "primary-btn" : "disabled-btn"} wheel-spin-btn" data-action="spin-wheel" ${canSpin ? "" : "disabled"}>${btnText}</button><div class="wheel-mini-actions"><button class="secondary-btn" data-action="open-wheel-history">ประวัติการหมุน</button><button class="link-btn" data-action="open-wheel-rules">อ่านกฎกติกา</button></div>${tunerBtn}</div></div>`, { panelClass: "modal-panel-wide wheel-modal-panel" });
}
// Which device slot the tuner edits/applies right now (mobile <=768px, else pc).
function wheelDevice() {
  const w = (typeof window !== "undefined" && window.innerWidth) || 1024;
  return w <= 768 ? "mobile" : "pc";
}
function wheelTuneCurrent() {
  const wt = state.wheelTune || (state.wheelTune = { pc: { dx: 0, dy: 0 }, mobile: { dx: 0, dy: 0 } });
  const dev = wheelDevice();
  if (!wt[dev]) wt[dev] = { dx: 0, dy: 0 };
  return wt[dev];
}
// On-screen alignment tool for the wheel pointer/stand. Opens via the ⚙ button on
// the wheel (or #tune in the URL). Edits the CURRENT device's offset (PC or mobile
// are stored separately), saves live to localStorage, and shows the values to read
// off and bake into the CSS defaults.
function wheelTunerHtml() {
  const hashOn = typeof window !== "undefined" && window.location && String(window.location.hash || "").indexOf("tune") !== -1;
  if (!state.wheelTunerOpen && !hashOn) return "";
  const t = wheelTuneCurrent();
  const dev = wheelDevice() === "mobile" ? "มือถือ" : "คอมพิวเตอร์ (PC)";
  return `<div class="wheel-tuner"><div class="wheel-tuner-title">ปรับตำแหน่งลูกศร/ฐาน — โหมด: ${dev}</div><div class="wheel-tuner-read">dx: <strong>${t.dx}px</strong> · dy: <strong>${t.dy}px</strong></div><div class="wheel-tuner-pad"><button data-action="wheel-tune-up">▲</button><div class="wheel-tuner-row"><button data-action="wheel-tune-left">◀</button><button data-action="wheel-tune-reset">รีเซ็ต</button><button data-action="wheel-tune-right">▶</button></div><button data-action="wheel-tune-down">▼</button></div><div class="wheel-tuner-row wheel-tuner-step"><span>ก้าวละ</span><button data-action="wheel-tune-step-1" class="${state.wheelTuneStep === 1 ? "is-on" : ""}">1px</button><button data-action="wheel-tune-step-5" class="${(state.wheelTuneStep || 2) === 5 ? "is-on" : ""}">5px</button><button data-action="wheel-tune-step-10" class="${state.wheelTuneStep === 10 ? "is-on" : ""}">10px</button></div><div class="wheel-tuner-hint">เลื่อนจนฐาน+ลูกศรอยู่กึ่งกลางใต้กงล้อ ระบบจำค่าให้อัตโนมัติ แล้วบอกเลข dx/dy (ทั้ง PC และมือถือ) ให้ผมครับ</div></div>`;
}
function wheelResultModalHtml() {
  const result = state.wheelResult || { reward: mock.wheel.prizes[0], datetime: nowText(), status: "สำเร็จ" };
  return modalShell("ผลรางวัลกงล้อ", `<div class="modal-block field-stack wheel-result-card"><div class="wheel-result-icon">🎉</div><div class="menu-title">ยินดีด้วย</div><div class="wheel-result-prize">${text(result.reward)}</div><div class="table-list"><div class="table-row"><span>วันที่/เวลา</span><strong>${text(result.datetime)}</strong></div><div class="table-row"><span>สถานะ</span><span class="status-pill success">${text(result.status)}</span></div></div><button class="primary-btn" data-action="back-wheel">กลับไปกงล้อ</button></div>`, { backAction: "back-wheel", panelClass: "wheel-modal-panel wheel-result-panel" });
}
function wheelHistoryModalHtml() {
  const rows = state.wheelResult ? [{ datetime: state.wheelResult.datetime, reward: state.wheelResult.reward, status: state.wheelResult.status }, ...mock.wheel.histories] : mock.wheel.histories;
  return modalShell("ประวัติการหมุน", `<div class="modal-block field-stack wheel-history-card"><div class="table-shell wheel-history-table"><div class="table-header-row"><div class="table-header-cell">วันที่/เวลา</div><div class="table-header-cell">รางวัล</div><div class="table-header-cell">สถานะ</div></div>${rows.map((row) => `<div class="table-row wheel-history-row"><div class="helper-text">${text(row.datetime)}</div><div class="menu-title">${text(row.reward)}</div><span class="status-pill success">${text(row.status)}</span></div>`).join("")}</div></div>`, { backAction: "back-wheel", panelClass: "wheel-modal-panel wheel-history-panel" });
}
function wheelRulesModalHtml() {
  const cost = money(mock.wheel.costPerSpin).replace(".00", "");
  const rules = [`ใช้ ${cost} แต้มต่อการหมุน 1 ครั้ง`, "รางวัลสุ่มจากระบบ กำหนดโดยแอดมิน", "รางวัลที่ได้จะเข้าบัญชีอัตโนมัติ"];
  return modalShell("กฎกติกากงล้อ", `<div class="modal-block field-stack wheel-rules-card">${rules.map((item, index) => `<div class="table-row wheel-rule-row"><span class="wheel-rule-index">${index + 1}</span><div class="menu-title">${text(item)}</div></div>`).join("")}<button class="primary-btn" data-action="back-wheel">กลับไปกงล้อ</button></div>`, { backAction: "back-wheel", panelClass: "wheel-modal-panel wheel-rules-panel" });
}
function checkinTodayDay() {
  // Real current position in the streak cycle when status is loaded.
  const st = state.checkinStatus;
  if (st && st.currentDay) return st.currentDay;
  const day = new Date().getDate();
  return Math.min(mock.checkin.totalDays, Math.max(1, Number.isFinite(day) ? day : 1));
}
function checkinCellState(day) {
  const st = state.checkinStatus;
  // Real streak states from GET /member/checkin/status.
  if (st && st.everyDays) {
    const cur = st.currentDay || 1;
    const checkedToday = Boolean(st.checkedToday);
    const canToday = Boolean(st.canCheckInToday);
    // Days before the current one were already completed this streak.
    if (day < cur) return { status: "claimed", icon: "🎁", label: "รับแล้ว", action: "checkin-claimed" };
    if (day === cur) {
      if (checkedToday) return { status: "claimed", icon: "✓", label: "เช็คอินแล้ว", action: "checkin-claimed" };
      if (canToday) return { status: "ready", icon: "🪙", label: "รับวันนี้", action: "checkin-do-real" };
      return { status: "denied", icon: "!", label: "ต้องฝากก่อน", action: "checkin-denied" };
    }
    if (day === st.everyDays) return { status: "next", icon: "🏆", label: "รับเครดิต", action: "checkin-future" };
    return { status: "future", icon: "•", label: "ยังไม่ถึง", action: "checkin-future" };
  }
  const today = checkinTodayDay();
  if (day === 1) return { status: "claimed", icon: "🎁", label: "รับแล้ว", action: "checkin-claimed" };
  if (day === 29) return { status: "ready", icon: "🪙", label: "พร้อมรับ", action: "checkin-reward" };
  if (day === 30) return { status: "next", icon: "•", label: "กิจกรรมถัดไป", action: "checkin-next" };
  if (day <= today) return { status: "denied", icon: "✕", label: day === today ? "วันนี้" : "ไม่ผ่าน", action: "checkin-denied" };
  return { status: "future", icon: "•", label: "ยังไม่ถึงวัน", action: "checkin-future" };
}
function checkinCell(day) {
  const cell = checkinCellState(day);
  const current = day === checkinTodayDay() ? " current" : "";
  return `<button class="calendar-card checkin-day-card checkin-status-${text(cell.status)}${current}" data-action="${text(cell.action)}" data-day="${day}"><span class="checkin-day-number">${day}</span><span class="calendar-icon">${text(cell.icon)}</span><span class="calendar-label">${text(cell.label)}</span></button>`;
}
function checkinSummaryHtml() {
  const st = state.checkinStatus;
  if (st && st.everyDays) {
    const cur = st.currentDay || 1;
    const reward = st.credit ? `฿${money(st.credit).replace(".00", "")} เมื่อครบ ${st.everyDays} วัน` : `ครบ ${st.everyDays} วันรับเครดิต`;
    const progress = `${st.checkedToday ? cur : cur - 1}/${st.everyDays} วัน`;
    return `<div class="checkin-summary-grid"><div class="checkin-summary-card"><span>สตรีคปัจจุบัน</span><strong>${progress}</strong></div><div class="checkin-summary-card"><span>รางวัลรอบนี้</span><strong>${text(reward)}</strong></div></div>`;
  }
  return `<div class="checkin-summary-grid"><div class="checkin-summary-card"><span>เช็คอินเดือนนี้</span><strong>${money(mock.checkin.checkedInCount).replace(".00", "")}/${money(mock.checkin.totalDays).replace(".00", "")} วัน</strong></div><div class="checkin-summary-card"><span>รางวัลวันนี้</span><strong>${text(mock.checkin.todayReward)}</strong></div></div>`;
}
// Deposit-gated check-in button wired to the backend (matches backoffice config).
function checkinRealButtonHtml() {
  const st = state.checkinStatus;
  if (!st) {
    return `<button class="disabled-btn" disabled>กำลังโหลด...</button>`;
  }
  const progress = `<div class="checkin-progress-note">เช็คอินแล้ว ${st.currentDay - (st.checkedInToday ? 0 : 1)}/${st.everyDays} วัน · ครบรับ ฿${money(st.credit)}</div>`;
  if (st.checkedInToday) {
    return `${progress}<button class="disabled-btn" disabled>วันนี้เช็คอินแล้ว ✓ (${st.currentDay}/${st.everyDays})</button>`;
  }
  if (!st.qualifiedToday) {
    return `${progress}<button class="disabled-btn" disabled>ฝากขั้นต่ำ ฿${money(st.minDeposit)} วันนี้ก่อนเช็คอิน</button>`;
  }
  if (st.monthCompletions >= st.monthlyLimit) {
    return `${progress}<button class="disabled-btn" disabled>ครบจำนวนครั้งต่อเดือนแล้ว</button>`;
  }
  const willComplete = st.currentDay >= st.everyDays;
  const label = willComplete
    ? `เช็คอินวันสุดท้าย รับ ฿${money(st.credit)} 🎉`
    : `เช็คอินวันที่ ${st.currentDay}/${st.everyDays}`;
  return `${progress}<button class="primary-btn" data-action="checkin-do-real"${state.loading.checkin ? " disabled" : ""}>${state.loading.checkin ? "กำลังเช็คอิน..." : label}</button>`;
}
async function loadCheckinStatus() {
  if (!getAuthHeaders().Authorization) return;
  try {
    const data = await apiGet("/member/checkin/status");
    if (data) { state.checkinStatus = data; render(); }
  } catch (_e) { /* keep mock */ }
}
async function loadReferral() {
  if (!getAuthHeaders().Authorization) return;
  try {
    const data = await apiGet("/member/referral");
    if (data) { state.referral = data; render(); }
  } catch (_e) { /* keep mock */ }
}
// Move the whole referral-pocket balance into the main cash wallet (subject to
// the admin Tab 2 withdraw rules enforced server-side).
async function redeemReferralWallet() {
  if (!getAuthHeaders().Authorization) { addToast("เข้าสู่ระบบก่อนถอนกระเป๋าแนะนำเพื่อน"); return; }
  const r = state.referral;
  const bal = r ? Number(r.referralBalance || 0) : 0;
  if (bal <= 0) { addToast("ยังไม่มียอดในกระเป๋าแนะนำเพื่อน"); return; }
  if (state.loading.referralRedeem) return;
  state.loading.referralRedeem = true; render();
  try {
    const data = await apiPost("/member/referral/redeem", { amount: bal });
    if (data) {
      addToast(`โอน ${money(data.moved)} เข้ากระเป๋าหลักแล้ว`);
      await loadReferral();
      if (typeof loadWallet === "function") { try { await loadWallet(); } catch (_e) {} }
    }
  } catch (e) {
    addToast((e && e.message) || "ถอนกระเป๋าแนะนำเพื่อนไม่สำเร็จ");
  } finally {
    state.loading.referralRedeem = false; render();
  }
}
async function loadRebate() {
  if (!getAuthHeaders().Authorization) return;
  try {
    const data = await apiGet("/member/rebate/status");
    if (data) { state.rebate = data; render(); }
  } catch (_e) { /* keep mock */ }
}
async function claimRebate() {
  if (!getAuthHeaders().Authorization) { addToast("เข้าสู่ระบบก่อนรับคืนยอดเสีย"); return; }
  if (state.loading && state.loading.rebate) return;
  if (!state.loading) state.loading = {};
  state.loading.rebate = true; render();
  try {
    const data = await apiPost("/member/rebate/claim", {});
    addToast(`รับคืนยอดเสีย ${money(data.rebate)} ${data.bonusType === "point" ? "แต้ม" : "บาท"} สำเร็จ`);
    await Promise.all([loadRebate(), loadWallet().catch(() => {})]);
  } catch (e) {
    addToast(text((e && e.message) || "รับคืนยอดเสียไม่สำเร็จ"));
  } finally {
    if (state.loading) state.loading.rebate = false;
    render();
  }
}
async function loadCommission() {
  if (!getAuthHeaders().Authorization) return;
  try {
    const data = await apiGet("/member/commission/status");
    if (data) { state.commission = data; render(); }
  } catch (_e) { /* keep mock */ }
}
async function loadTournaments() {
  if (!getAuthHeaders().Authorization) return;
  try {
    const data = await apiGet("/member/tournaments");
    if (Array.isArray(data)) { state.tournaments = data; render(); }
  } catch (_e) { /* keep empty */ }
}
async function claimTournament(id) {
  if (!getAuthHeaders().Authorization) { addToast("เข้าสู่ระบบก่อนรับรางวัล"); return; }
  if (state.loading && state.loading.tournament) return;
  if (!state.loading) state.loading = {};
  state.loading.tournament = true; render();
  try {
    const data = await apiPost(`/member/tournaments/${id}/claim`, {});
    addToast(`รับรางวัลอันดับ ${data.rank} จำนวน ${money(data.amount)} ${data.rewardType === "point" ? "แต้ม" : "บาท"} สำเร็จ`);
    await Promise.all([loadTournaments(), loadWallet().catch(() => {})]);
  } catch (e) {
    addToast(text((e && e.message) || "รับรางวัลไม่สำเร็จ"));
  } finally {
    if (state.loading) state.loading.tournament = false;
    render();
  }
}
async function claimCommission() {
  if (!getAuthHeaders().Authorization) { addToast("เข้าสู่ระบบก่อนรับคอมมิชชั่น"); return; }
  if (state.loading && state.loading.commission) return;
  if (!state.loading) state.loading = {};
  state.loading.commission = true; render();
  try {
    const data = await apiPost("/member/commission/claim", {});
    addToast(`รับคอมมิชชั่น ${money(data.commission)} ${data.bonusType === "point" ? "แต้ม" : "บาท"} สำเร็จ`);
    await Promise.all([loadCommission(), loadWallet().catch(() => {})]);
  } catch (e) {
    addToast(text((e && e.message) || "รับคอมมิชชั่นไม่สำเร็จ"));
  } finally {
    if (state.loading) state.loading.commission = false;
    render();
  }
}
// Read a referral code from the URL (?ref=REFXXXX). Persist it so it survives
// navigation until the member registers, then it links them to the referrer.
function referralCodeFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search || "");
    const fromUrl = params.get("ref") || "";
    if (fromUrl) { try { localStorage.setItem("pg77_ref_code", fromUrl); } catch (_e) {} return fromUrl; }
    return localStorage.getItem("pg77_ref_code") || "";
  } catch (_e) { return ""; }
}
async function doCheckinReal() {
  if (!getAuthHeaders().Authorization) { addToast("เข้าสู่ระบบก่อนเช็คอิน"); return; }
  if (!requireProfile("checkin")) return;
  if (state.loading.checkin) return;
  state.loading.checkin = true; render();
  try {
    const data = await apiPost("/member/checkin", {});
    if (data.completed) {
      const channelLabel = data.rewardChannel === "cash" ? "เงินสด" : "เครดิต";
      addToast(`เช็คอินครบ ${data.everyDays} วัน! รับ${channelLabel} ฿${money(data.rewardCredit)} 🎉`);
      if (data.walletBalance !== undefined && data.walletBalance !== null) mock.user.balance = data.walletBalance;
      if (state.loggedIn) loadWallet().catch(() => {});
      state.checkinCelebration = { amount: data.rewardCredit, channel: data.rewardChannel || "credit" };
      state.activeModal = "checkin-celebrate";
    } else {
      addToast(`เช็คอินวันที่ ${data.day}/${data.everyDays} สำเร็จ!`);
    }
    await loadCheckinStatus();
  } catch (error) {
    addToast(apiErrorMessage(error) || "เช็คอินไม่สำเร็จ");
  }
  state.loading.checkin = false; render();
}
function checkinLegendHtml() {
  return `<div class="checkin-legend-grid">${mock.checkin.legends.map((item, index) => `<div class="legend-row-demo checkin-legend-card"><span class="legend-dot legend-dot-${index + 1}"></span><span>${text(item)}</span></div>`).join("")}</div>`;
}
// --- Redesigned check-in (orange/gold theme, single-row, no-scroll) ---
// UI only: still driven by the deposit-gated streak backend (everyDays cycle,
// single `credit` reward on the final day). No backend/logic changes.
function checkinDayTile(day, everyDays) {
  const st = state.checkinStatus;
  const cell = checkinCellState(day);
  const isFinal = day === everyDays;
  const credit = st && st.credit ? Number(st.credit) : 60;
  const rewardText = isFinal ? `฿${money(credit).replace(/\.00$/, "")}` : "เช็คอิน";
  let ico = "🪙";
  if (isFinal) ico = "🏆";
  else if (cell.status === "claimed") ico = "✓";
  else if (cell.status === "denied") ico = "🔒";
  const colorClass = `ck-c${((day - 1) % 7) + 1}`;
  const current = day === checkinTodayDay() ? " is-current" : "";
  return `<button class="ck-day ${colorClass} ck-${text(cell.status)}${current}" data-action="${text(cell.action)}" data-day="${day}"><span class="ck-day-ico">${ico}</span><span class="ck-day-amt">${text(rewardText)}</span><span class="ck-day-no">วันที่${day}</span></button>`;
}
function checkinProgressText() {
  const st = state.checkinStatus;
  if (st && st.everyDays) {
    const cur = st.currentDay || 1;
    const done = st.checkedInToday ? cur : Math.max(0, cur - 1);
    return `เช็คอินแล้ว ${done}/${st.everyDays} วัน`;
  }
  return "เช็คอินทุกวันรับเครดิต";
}
function checkinFootText() {
  const st = state.checkinStatus;
  if (st && st.everyDays) {
    const cur = st.currentDay || 1;
    const done = st.checkedInToday ? cur : Math.max(0, cur - 1);
    const left = Math.max(0, st.everyDays - done);
    return left > 0 ? `อีก ${left} วันรับเครดิต` : "รับเครดิตรอบนี้แล้ว";
  }
  return "เช็คอินให้ครบรอบรับเครดิต";
}
function checkinHeroButtonHtml() {
  const st = state.checkinStatus;
  if (!st) return `<button class="ck-hero-btn" disabled>กำลังโหลด...</button>`;
  if (st.checkedInToday) return `<button class="ck-hero-btn is-done" disabled>เช็คอินแล้ว ✓</button>`;
  if (!st.qualifiedToday) return `<button class="ck-hero-btn is-lock" data-action="checkin-open-deposit">ฝากก่อนเช็คอิน</button>`;
  if (st.monthCompletions >= st.monthlyLimit) return `<button class="ck-hero-btn is-lock" disabled>ครบโควตาเดือนนี้</button>`;
  return `<button class="ck-hero-btn" data-action="checkin-do-real"${state.loading.checkin ? " disabled" : ""}>${state.loading.checkin ? "กำลังเช็คอิน..." : "เช็คอิน"}</button>`;
}
function checkinHeroNoteHtml() {
  const st = state.checkinStatus;
  if (!st || st.checkedInToday) return "";
  if (!st.qualifiedToday) return `<div class="ck-note">ฝากขั้นต่ำ ฿${money(st.minDeposit).replace(/\.00$/, "")} วันนี้ก่อนเช็คอิน</div>`;
  if (st.monthCompletions >= st.monthlyLimit) return `<div class="ck-note">รับครบจำนวนครั้งต่อเดือนแล้ว</div>`;
  if ((st.currentDay || 1) >= st.everyDays) return `<div class="ck-note ck-note-hot">เช็คอินวันนี้ครบรอบ รับ ฿${money(st.credit).replace(/\.00$/, "")} 🎉</div>`;
  return "";
}
function checkinModalHtml() {
  const st = state.checkinStatus;
  const everyDays = st && st.everyDays ? st.everyDays : 7;
  // Full cycle can span a month; only ever show a 7-day window at a time.
  const WINDOW = 7;
  const cur = checkinTodayDay();
  const weekIndex = Math.floor((Math.max(1, cur) - 1) / WINDOW);
  const start = weekIndex * WINDOW + 1;
  const end = Math.min(start + WINDOW - 1, everyDays);
  const days = [];
  for (let d = start; d <= end; d++) days.push(d);
  const count = days.length;
  const cells = days.map((d) => checkinDayTile(d, everyDays)).join("");
  const totalWeeks = Math.ceil(everyDays / WINDOW);
  const weekBadge = totalWeeks > 1 ? `<span class="ck-week-badge">สัปดาห์ ${weekIndex + 1}/${totalWeeks}</span>` : "";
  return modalShell("เช็คอินทุกวัน", `<div class="checkin-modal-v2-body">
    <div class="ck-hero">
      <div class="ck-hero-gift">🎁</div>
      <div class="ck-hero-text"><div class="ck-hero-title">เช็คอินทุกวัน</div><div class="ck-hero-sub">${text(checkinProgressText())}</div></div>
      ${checkinHeroButtonHtml()}
    </div>
    ${checkinHeroNoteHtml()}
    <div class="ck-days" data-count="${count}">${cells}</div>
    <div class="ck-foot"><span>${text(checkinFootText())}${weekBadge}</span><button class="ck-rule-link" data-action="open-checkin-rules">กติกา ⓘ</button></div>
  </div>`, { panelClass: "modal-panel-wide checkin-modal-panel checkin-modal-v2" });
}
// Orange-gold celebration popup shown after a full streak reward is credited.
function checkinConfettiHtml() {
  const colors = ["#A4D739", "#96CB2E", "#FCC749", "#F8B944", "#ffffff", "#CFE8A0"];
  let pieces = "";
  for (let i = 0; i < 24; i++) {
    const left = Math.round(Math.random() * 100);
    const dur = (2 + Math.random() * 2).toFixed(2);
    const delay = (-Math.random() * 2).toFixed(2);
    const h = Math.round(8 + Math.random() * 8);
    pieces += `<i style="left:${left}%;background:${colors[i % colors.length]};height:${h}px;animation-duration:${dur}s;animation-delay:${delay}s"></i>`;
  }
  return `<div class="ck-confetti">${pieces}</div>`;
}
function checkinCelebrateModalHtml() {
  const cel = state.checkinCelebration || {};
  const amount = cel.amount != null ? `฿${money(cel.amount).replace(/\.00$/, "")}` : "รางวัล";
  const channelSub = cel.channel === "cash" ? "รับเป็นเงินสด ถอนได้เลย 💸" : "รับเป็นเครดิต ทำเทิร์นแล้วถอนได้";
  return `<div class="modal-wrap"><div class="modal-panel checkin-celebrate-panel">${checkinConfettiHtml()}<button class="ck-cel-close" data-action="checkin-celebrate-claim">✕</button><div class="ck-cel-body"><div class="ck-cel-badge">💣</div><div class="ck-cel-title">เช็คอินครบรอบ!</div><div class="ck-cel-amt">${text(amount)}</div><div class="ck-cel-sub">${text(channelSub)}</div><button class="ck-cel-btn" data-action="checkin-celebrate-claim">รับรางวัล</button></div></div></div>`;
}
function checkinRulesModalHtml() {
  const rules = ["ฝากขั้นต่ำตามที่กำหนดในแต่ละวัน", "เช็คอินต่อเนื่องให้ครบรอบ", "ครบรอบรับเครดิต + เทิร์นโอเวอร์ตามเงื่อนไข", "เว้นวันจะเริ่มนับสตรีคใหม่"];
  return modalShell("กฎกติกาเช็คอิน", `<div class="modal-block field-stack checkin-rules-card">${rules.map((item, index) => `<div class="table-row checkin-rule-row"><span class="checkin-rule-index">${index + 1}</span><div class="menu-title">${text(item)}</div></div>`).join("")}<button class="primary-btn" data-action="back-checkin">กลับไปเช็คอิน</button></div>`, { panelClass: "checkin-modal-panel checkin-rules-panel" });
}
function progressRow(item) { const percent = item.target > 0 ? Math.min(100, Math.round((item.current / item.target) * 100)) : 0; return `<div class="progress-row"><div class="progress-meta"><span>${text(item.label)}</span><strong>${money(item.current)} / ${money(item.target)}</strong></div><div class="progress-bar"><div class="progress-fill" style="width:${percent}%"></div></div></div>`; }
// Real VIP tier display (from GET /member/ranking).
// Gaming ranking palette: index 0 = lowest tier, last = highest tier.
// Same mascot image recolored per rank via CSS filters.
const RANK_MASCOT_SRC = "/member/rank-mascot.png?v=1.32.0-portal";
const RANK_STYLES = [
  { a: "#9fb2c9", b: "#5c6f88", f: "saturate(.25) brightness(1.12)" },                    // steel
  { a: "#d79a5b", b: "#9c6224", f: "hue-rotate(270deg) saturate(1.3) brightness(.92)" },  // bronze
  { a: "#cdd6e4", b: "#8b9bb5", f: "saturate(.12) brightness(1.25)" },                    // silver
  { a: "#ffd76b", b: "#e0a626", f: "hue-rotate(290deg) saturate(1.6) brightness(1.12)" }, // gold
  { a: "#54d1ff", b: "#2b7bd6", f: "hue-rotate(80deg) saturate(1.3)" },                   // diamond
  { a: "#b06bff", b: "#7a34d6", f: "hue-rotate(160deg) saturate(1.5)" },                  // master
  { a: "#ff6b8b", b: "#d61f4d", f: "hue-rotate(240deg) saturate(1.7) brightness(1.05)" }, // legend
];
function rankStyleFor(index, total) {
  const n = Math.max(1, total);
  const si = n <= 1 ? RANK_STYLES.length - 1 : Math.round((index / (n - 1)) * (RANK_STYLES.length - 1));
  return RANK_STYLES[Math.min(RANK_STYLES.length - 1, Math.max(0, si))];
}
function rankMascotImg(style) {
  return `<img src="${RANK_MASCOT_SRC}" alt="rank" loading="lazy" decoding="async" style="filter:${style.f}">`;
}
function rkgShort(n) {
  const v = Number(n) || 0;
  if (v >= 1000000) return (v / 1000000).toFixed(v % 1000000 ? 1 : 0).replace(/\.0$/, "") + "M";
  if (v >= 1000) return (v / 1000).toFixed(v % 1000 ? 1 : 0).replace(/\.0$/, "") + "K";
  return String(Math.round(v));
}
function rankingGamingHtml(rb) {
  const isPower = rb.mode === "power";
  // In power mode, order the ladder by tier power (server already sends tiers
  // highest-first); we rebuild ascending by power for the progress index.
  const asc = isPower
    ? [...(rb.tiers || [])].sort((a, b) => (Number(a.power) || 0) - (Number(b.power) || 0))
    : [...(rb.tiers || [])].sort((a, b) => (Number(a.deposit) || 0) - (Number(b.deposit) || 0));
  const total = asc.length;
  const curId = rb.currentTier ? rb.currentTier.id : null;
  const curIdx = asc.findIndex((t) => t.id === curId);
  const curStyle = rankStyleFor(curIdx < 0 ? 0 : curIdx, total);
  // The hero XP bar reflects power in power mode, deposit otherwise. The server
  // maps progress.deposit to power in power mode, so this stays consistent.
  const dep = (rb.progress && rb.progress.deposit) || { current: 0, target: 0, percent: 0 };
  const totals = rb.totals || { deposit: 0, play: 0, activity: 0 };
  const curName = rb.currentTier ? rb.currentTier.name : "-";
  const next = rb.nextTier;
  const barUnit = isPower ? "⚡" : "฿";
  const nextNote = next
    ? `อีก <strong>${barUnit}${money(Math.max(0, dep.target - dep.current))}</strong> เพื่อขึ้น <strong>${text(next.name)}</strong> (${dep.percent}%)`
    : `คุณอยู่ระดับสูงสุดแล้ว 👑`;
  const hero = `<div class="rkg-hero" style="--rk-a:${curStyle.a};--rk-b:${curStyle.b};--rk-glow:${curStyle.a}66">
      <div class="rkg-badge" style="--rk-a:${curStyle.a};--rk-b:${curStyle.b};--rk-glow:${curStyle.a}66">
        ${rankMascotImg(curStyle)}
        <span class="rkg-no">RANK ${curIdx < 0 ? 1 : curIdx + 1} / ${total}</span>
      </div>
      <div class="rkg-name">${text(curName)}</div>
      <div class="rkg-xp">
        <div class="rkg-xp-track"><div class="rkg-xp-fill" style="width:${dep.percent}%"></div></div>
        <div class="rkg-xp-label"><span>${isPower ? "⚡ พลัง " : "฿"}${money(dep.current)}</span><span>เป้า ${barUnit}${money(dep.target)}</span></div>
        <div class="rkg-xp-next">${nextNote}</div>
      </div>
      <div class="rkg-stats">
        <div class="rkg-cell"><b>฿${rkgShort(totals.deposit)}</b><span>ฝากสะสม</span></div>
        <div class="rkg-cell"><b>฿${rkgShort(totals.play)}</b><span>ยอดเล่น</span></div>
        <div class="rkg-cell"><b>⚡${rkgShort(totals.activity || 0)}</b><span>แต้มกิจกรรม</span></div>
      </div>
    </div>`;
  const rows = asc.map((t, i) => {
    const st = rankStyleFor(i, total);
    const active = t.id === curId;
    const done = curIdx >= 0 && i < curIdx;
    const locked = curIdx >= 0 && i > curIdx;
    const tag = active ? '<span class="rkg-tag now">ระดับปัจจุบัน</span>'
      : done ? '<span class="rkg-tag done">✓ ผ่านแล้ว</span>'
        : '<span class="rkg-tag lock">🔒 ล็อก</span>';
    const cond = isPower
      ? `พลัง ⚡${rkgShort(t.power || 0)}`
      : `ฝาก ฿${rkgShort(t.deposit)}${Number(t.play) ? ` · เล่น ฿${rkgShort(t.play)}` : ""}`;
    return `<div class="rkg-row${active ? " active" : ""}${locked ? " locked" : ""}" style="--rk-a:${st.a};--rk-b:${st.b};--rk-glow:${st.a}66">
        <div class="rkg-ico">${rankMascotImg(st)}</div>
        <div class="rkg-mid"><div class="rkg-rn">${text(t.name)}</div><div class="rkg-cond">${cond}</div></div>
        ${tag}
      </div>`;
  }).reverse().join("");
  const subLine = isPower
    ? "ยิ่งฝาก ยิ่งเล่น ยิ่งทำกิจกรรม · สะสมพลังไต่แรงค์"
    : "ยิ่งเล่น ยิ่งฝาก ยิ่งไต่แรงค์ · ปลดล็อกทุกระดับ";
  return `<div class="rkg-wrap">
    <div class="rkg-banner"><small>${text(state.siteName || "")} RANKING SEASON</small><h3>เส้นทางนักล่าแรงค์ 🏆</h3><div class="rkg-sub">${text(subLine)}</div></div>
    ${hero}
    <div class="rkg-section-title">🏅 เส้นทางระดับทั้งหมด</div>
    <div class="rkg-ladder">${rows}</div>
  </div>`;
}
function rankingLeaderboardHtml() {
  const rb = state.rankingBoard;
  if (!rb) return `<div class="ranking-leaderboard-box"><div class="helper-text">กำลังโหลดระดับ VIP...</div></div>`;
  const cur = rb.currentTier ? rb.currentTier.name : "-";
  const next = rb.nextTier;
  const dep = rb.progress && rb.progress.deposit ? rb.progress.deposit : { current: 0, target: 0, percent: 0 };
  const progressBar = `<div class="ranking-vip-bar"><div class="ranking-vip-fill" style="width:${dep.percent}%"></div></div>`;
  const nextNote = next
    ? `<div class="ranking-vip-next">อีก ฿${money(Math.max(0, dep.target - dep.current))} เพื่อขึ้น <strong>${text(next.name)}</strong> (${dep.percent}%)</div>`
    : `<div class="ranking-vip-next">คุณอยู่ระดับสูงสุดแล้ว 👑</div>`;
  const tierRows = (rb.tiers || []).map((t) => {
    const active = rb.currentTier && t.id === rb.currentTier.id;
    return `<div class="ranking-tier-row${active ? " ranking-tier-active" : ""}"><span class="ranking-tier-name">${active ? "⭐ " : ""}${text(t.name)}</span><span class="menu-desc">ฝาก ฿${money(t.deposit)}</span></div>`;
  }).join("");
  return `<div class="ranking-leaderboard-box"><div class="section-head"><div class="menu-title">👑 ระดับ VIP ของคุณ: <strong>${text(cur)}</strong></div></div><div class="ranking-vip-summary"><div class="helper-text">ยอดฝากสะสม ฿${money(dep.current)}</div>${progressBar}${nextNote}</div><div class="ranking-tier-list">${tierRows}</div></div>`;
}
function rankingModalHtml() {
  const rb = state.rankingBoard;
  const inner = rb
    ? rankingGamingHtml(rb)
    : `<div class="rkg-wrap"><div style="color:#93a1c4;text-align:center;padding:34px 0;font-size:14px">กำลังโหลดระบบแร๊งกิ้ง...</div></div>`;
  return modalShell("Ranking", `<div class="modal-block field-stack ranking-modal-wide">${inner}</div>`, { panelClass: "modal-panel-wide" });
}
async function loadRankingBoard() {
  if (!getAuthHeaders().Authorization) return;
  try {
    const data = await apiGet("/member/ranking");
    if (data) { state.rankingBoard = data; render(); }
  } catch (_e) { /* keep placeholder */ }
}
function settingsModalHtml() { return modalShell("ตั้งค่า", `<div class="settings-block field-stack settings-panel"><div class="settings-row"><div class="settings-meta"><span class="settings-icon">🎵</span><span>เสียงเพลง</span></div><button class="switch-btn ${state.form.musicEnabled ? "on" : ""}" data-action="toggle-music"></button></div><div class="field-stack"><label class="field-label settings-inline-label"><span class="settings-meta"><span class="settings-icon">🔊</span><span>ระดับเสียง</span></span><strong>${text(state.form.volume)}%</strong></label><input class="settings-slider accent" type="range" min="0" max="100" data-field="volume" value="${text(state.form.volume)}"></div><div class="field-stack"><label class="field-label settings-meta"><span class="settings-icon">🎼</span><span>เพลง</span></label><div class="field-shell select-shell"><select class="field-input select-input" data-field="musicType"><option value="chill" ${state.form.musicType === "chill" ? "selected" : ""}>chill</option><option value="fun" ${state.form.musicType === "fun" ? "selected" : ""}>fun</option><option value="casino" ${state.form.musicType === "casino" ? "selected" : ""}>casino</option><option value="relax" ${state.form.musicType === "relax" ? "selected" : ""}>relax</option></select></div></div><div class="settings-row"><div class="settings-meta"><span class="settings-icon">💬</span><span>แชทเด้ง</span></div><button class="switch-btn ${state.form.chatPopupEnabled ? "on" : ""}" data-action="toggle-chat-popup"></button></div><button class="settings-submit-btn" data-action="save-settings">ยืนยัน</button></div>`, { panelClass: "settings-modal-panel" }); }
function contactModalHtml() { return modalShell("ติดต่อเรา", `<div class="modal-block field-stack"><button class="secondary-btn" data-action="line-toast">LINE</button><button class="secondary-btn" data-action="tg-toast">Telegram</button></div>`); }
function languageModalHtml() { return modalShell("เปลี่ยนภาษา", `<div class="modal-block field-stack"><button class="secondary-btn" data-action="language-toast" data-label="ภาษาไทย">ภาษาไทย</button><button class="secondary-btn" data-action="language-toast" data-label="English">English</button></div>`); }
function guideModalHtml(titleText, bodyText) { return modalShell(titleText, `<div class="modal-block"><div class="helper-text">${text(bodyText)}</div></div>`); }
function notificationTabsHtml() {
  const tabs = [
    ["all", "ทั้งหมด"],
    ["unread", "ยังไม่อ่าน"],
    ["promotion", "โปรโมชั่น"],
    ["system", "ระบบ"]
  ];
  return `<div class="notification-tabs">${tabs.map(([id, label]) => `<button class="notification-tab ${state.notificationFilter === id ? "active" : ""}" data-action="notification-filter" data-filter="${id}">${text(label)}</button>`).join("")}</div>`;
}
function filteredNotifications() {
  const filter = state.notificationFilter;
  return mock.notifications.filter((item) => {
    if (filter === "unread") return !notificationIsRead(item);
    if (filter === "promotion") return item.tag === "โปรโมชั่น" || item.tag === "VIP" || item.type === "promotion";
    if (filter === "system") return item.tag === "ระบบ" || item.type === "system";
    return true;
  });
}
function notificationCardHtml(item) {
  const read = notificationIsRead(item);
  // Small thumbnail: use the uploaded/promotion image when present, else the
  // text/emoji cover (was always a brown gradient before).
  const thumbSrc = item.coverImage ? (/^(https?:|\/)/.test(item.coverImage) ? item.coverImage : (API_BASE_URL || "") + item.coverImage) : "";
  const cover = thumbSrc
    ? `<div class="notification-cover notification-cover-img"><img src="${text(thumbSrc)}" alt="${text(item.title || "")}" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover" onerror="this.parentElement.classList.remove('notification-cover-img');this.parentElement.textContent='${text(item.cover)}'"></div>`
    : `<div class="notification-cover">${text(item.cover)}</div>`;
  return `<article class="notification-card ${read ? "read" : "unread"}"><button class="notification-card-main" data-action="open-notification-detail" data-id="${text(item.id)}">${cover}<div class="notification-copy"><div class="notification-card-head"><span class="status-pill ${read ? "primary" : "warning"}">${read ? "อ่านแล้ว" : "ใหม่"}</span><span class="notification-tag">${text(item.tag)}</span></div><h4>${text(item.title)}</h4><p>${text(item.summary)}</p><div class="helper-text">${text(item.date)}</div></div></button><button class="link-btn notification-more" data-action="open-notification-detail" data-id="${text(item.id)}">ดูเพิ่มเติม</button></article>`;
}
// ---- Web Push (แจ้งเตือนทะลุเว็บถึงมือถือ) ----
function pushIsSupported() {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator
    && typeof window !== "undefined" && "PushManager" in window && typeof Notification !== "undefined";
}
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}
async function pushGetPublicKey() {
  try {
    const res = await fetch(`${API_BASE_URL}/push/public-key`, { headers: { Accept: "application/json", "X-Site-Code": "PG77" } });
    const payload = await res.json().catch(() => ({}));
    return (payload && payload.data && payload.data.publicKey) || "";
  } catch (_e) { return ""; }
}
async function pushSendSubscription(sub) {
  try {
    await fetch(`${API_BASE_URL}/push/subscribe`, {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json", "X-Site-Code": "PG77" }, getAuthHeaders ? getAuthHeaders() : {}),
      body: JSON.stringify({ subscription: sub }),
    });
    state.pushSubscribed = true;
  } catch (_e) { /* ignore */ }
}
// Member taps "เปิดแจ้งเตือน": ask permission, subscribe, POST to server.
async function enablePush() {
  if (!pushIsSupported()) { showToast("อุปกรณ์นี้ไม่รองรับการแจ้งเตือน", "warning"); return; }
  state.loading.push = true; render();
  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { showToast(perm === "denied" ? "คุณปิดการแจ้งเตือนไว้" : "ยังไม่ได้เปิดแจ้งเตือน", "warning"); state.loading.push = false; render(); return; }
    const reg = await navigator.serviceWorker.ready;
    const key = await pushGetPublicKey();
    if (!key) { showToast("ระบบแจ้งเตือนยังไม่พร้อม", "warning"); state.loading.push = false; render(); return; }
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
    await pushSendSubscription(sub.toJSON ? sub.toJSON() : sub);
    showToast("เปิดแจ้งเตือนแล้ว 🔔", "success");
  } catch (e) {
    showToast("เปิดแจ้งเตือนไม่สำเร็จ", "warning");
  }
  state.loading.push = false; render();
}
// On load: if the member already granted permission, silently refresh the
// subscription (keeps the server endpoint fresh, re-links userId after login).
async function pushAutoResubscribe() {
  if (!pushIsSupported() || Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const key = await pushGetPublicKey();
      if (!key) return;
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
    }
    await pushSendSubscription(sub.toJSON ? sub.toJSON() : sub);
  } catch (_e) { /* ignore */ }
}
function pushEnableBannerHtml() {
  // Only show when push is supported AND the member hasn't granted it yet.
  if (!pushIsSupported()) return "";
  const perm = (typeof Notification !== "undefined") ? Notification.permission : "default";
  if (perm === "granted" && state.pushSubscribed) return "";
  if (perm === "denied") return `<div class="push-enable-banner denied">🔕 การแจ้งเตือนถูกปิดในเบราว์เซอร์ — เปิดได้ที่ตั้งค่าเว็บไซต์</div>`;
  return `<div class="push-enable-banner"><div><strong>🔔 รับแจ้งเตือนทะลุเว็บถึงมือถือ</strong><div class="helper-text">มีโปรใหม่/ข่าวสาร เด้งเตือนแม้ปิดเว็บ</div></div><button class="primary-btn" data-action="enable-push" ${state.loading.push ? "disabled" : ""}>${state.loading.push ? "กำลังเปิด..." : "เปิดแจ้งเตือน"}</button></div>`;
}
function notificationsModalHtml() {
  const list = filteredNotifications();
  const count = unreadCount();
  const body = `<div class="notification-center"><div class="notification-summary"><div><div class="menu-title">ข่าวสาร</div><div class="helper-text">แจ้งเตือนจากระบบและโปรโมชัน</div></div><button class="${count > 0 ? "primary-btn" : "disabled-btn"}" data-action="read-all-notifications" ${count > 0 ? "" : "disabled"}>อ่านทั้งหมด</button></div>${pushEnableBannerHtml()}${notificationTabsHtml()}${list.length ? `<div class="notification-list">${list.map(notificationCardHtml).join("")}</div>` : `<div class="empty-box notification-empty"><div class="empty-icon">🔔</div><div class="menu-title">ไม่มีข่าวในหมวดนี้</div><div class="helper-text">ลองเปลี่ยน filter หรือกลับมาดูใหม่ภายหลัง</div></div>`}</div>`;
  return modalShell("ศูนย์ข่าวสาร", body, { panelClass: "notification-panel" });
}
function notificationCtaButtonHtml(item) {
  const type = item.ctaType || "none";
  if (type === "external" && item.ctaUrl && /^https?:\/\//i.test(item.ctaUrl)) {
    const label = item.ctaLabel || "เปิดลิงก์";
    return `<button class="primary-btn" data-action="notification-cta-external" data-url="${text(item.ctaUrl)}">${text(label)} ↗</button>`;
  }
  if (type === "internal" && item.ctaTarget && NOTIF_CTA_ACTION[item.ctaTarget]) {
    const label = item.ctaLabel || "ดูรายละเอียด";
    return `<button class="primary-btn" data-action="notification-cta-internal" data-target="${text(item.ctaTarget)}">${text(label)}</button>`;
  }
  // Legacy fallback: promotion articles jump to the promotions page.
  if (item.cta === "ไปยังโปรโมชั่น") return `<button class="primary-btn" data-action="open-promotions">ไปยังโปรโมชั่น</button>`;
  return "";
}
function webAlertToNotification(id) {
  const wa = (Array.isArray(state.webAlerts) ? state.webAlerts : []).find((a) => ("webalert-" + a.id) === id);
  if (!wa) return null;
  const hasUrl = wa.url && /^https?:\/\//i.test(wa.url);
  return {
    id,
    title: wa.title || "ประกาศ",
    tag: "ประกาศ",
    date: "",
    cover: "📢",
    coverImage: /^(https?:\/\/|\/[^/])/.test(String(wa.image || "")) ? wa.image : "",
    body: [wa.detail || ""],
    ctaType: hasUrl ? "external" : "none",
    ctaUrl: hasUrl ? wa.url : "",
    ctaLabel: "ดูรายละเอียด",
  };
}
function notificationDetailModalHtml() {
  const item = (String(state.selectedNotificationId).indexOf("webalert-") === 0 && webAlertToNotification(state.selectedNotificationId))
    || mock.notifications.find((news) => news.id === state.selectedNotificationId) || mock.notifications[0];
  if (!item) return modalShell("รายละเอียดข่าวสาร", `<div class="notification-detail"><div class="empty-box"><div class="empty-icon">🔔</div><div class="menu-title">ไม่พบข่าวนี้</div></div></div>`, { backAction: "back-notifications", panelClass: "notification-detail-panel" });
  // Use a real <img> (with alt = the announcement title) so the image is
  // SEO-indexable, not a background-image. Fall back to the emoji cover.
  const heroSrc = item.coverImage ? (/^(https?:|\/)/.test(item.coverImage) ? item.coverImage : (API_BASE_URL || "") + item.coverImage) : "";
  const hero = heroSrc
    ? `<div class="notification-hero notification-hero-img"><img src="${text(heroSrc)}" alt="${text(item.title || "ประกาศ")}" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover" onerror="this.parentElement.textContent='📢'"></div>`
    : `<div class="notification-hero">${text(item.cover)}</div>`;
  // Rich text when available (CMS content), else fall back to plain body lines.
  const bodyHtml = item.content
    ? `<div class="notification-richtext">${renderRichText(item.content)}</div>`
    : item.body.map((line) => `<p>${text(line)}</p>`).join("");
  const ctaBtn = notificationCtaButtonHtml(item);
  const detailBody = `<div class="notification-detail">${hero}<div class="notification-detail-meta"><span class="notification-tag">${text(item.tag)}</span><span>${text(item.date)}</span></div><h3>${text(item.title)}</h3>${bodyHtml}<div class="inline-actions"><button class="secondary-btn" data-action="back-notifications">ปิด</button>${ctaBtn}</div></div>`;
  return modalShell("รายละเอียดข่าวสาร", detailBody, { backAction: "back-notifications", panelClass: "notification-detail-panel" });
}
function newsModalHtml() { return notificationsModalHtml(); }

// Telegram deep-link OTP modal. Step 1: open bot + press START. Step 2: enter
// the OTP the bot sent. Polling auto-advances from step 1 to step 2.
function telegramOtpModalHtml() {
  const s = state.telegramOtp || {};
  const busy = state.loading.telegramLogin;
  const verifyBusy = state.loading.telegramVerify;
  let body;
  if (s.phase === "expired") {
    body = `<div class="tg-otp-step"><p class="helper-text">เซสชันหมดอายุ กรุณาเริ่มใหม่</p><button class="auth-submit" data-action="telegram-login">เริ่มใหม่</button></div>`;
  } else if (s.phase === "code") {
    body = `<div class="tg-otp-step"><div class="tg-otp-ok">✅ ส่งรหัสไปที่ Telegram แล้ว</div><p class="helper-text">💡 แตะลิงก์ <strong>"เข้าสู่ระบบอัตโนมัติ"</strong> ในข้อความบอทได้เลย — เข้าสู่ระบบทันทีไม่ต้องพิมพ์รหัส<br/>หรือกรอกรหัส 6 หลักที่นี่ก็ได้</p><div class="field-shell"><input class="field-input" inputmode="numeric" maxlength="6" data-field="telegramOtpCode" value="${text(state.form.telegramOtpCode || "")}" placeholder="กรอกรหัส 6 หลัก"></div><button class="auth-submit" data-action="telegram-otp-verify" ${verifyBusy ? "disabled" : ""} style="margin-top:10px">${verifyBusy ? "กำลังยืนยัน..." : "ยืนยันรหัส"}</button></div>`;
  } else {
    body = `<div class="tg-otp-step"><p class="helper-text">1) กดปุ่มด้านล่างเพื่อเปิด Telegram<br/>2) กด <strong>START</strong> ในบอท<br/>3) แตะลิงก์ <strong>"เข้าสู่ระบบอัตโนมัติ"</strong> ในข้อความบอท (หรือนำรหัสมากรอกที่นี่)</p><a class="auth-submit tg-open-btn" href="${text(s.botUrl || "#")}" target="_blank" rel="noopener">เปิด Telegram แล้วกด START</a><div class="tg-otp-waiting">⏳ รอคุณกด START ในบอท...</div></div>`;
  }
  return `<div class="modal-wrap" data-action="overlay-close"><div class="modal-card telegram-otp-modal">
    <div class="modal-head"><h3>เข้าสู่ระบบด้วย Telegram</h3><button class="modal-close" data-action="close-modal">✕</button></div>
    <div class="modal-body">${body}</div>
  </div></div>`;
}

// Complete-profile modal for a fresh social (Telegram) account: real phone +
// bank account so the member can deposit through the auto system.
function completeProfileModalHtml() {
  const e = (state.completeProfile && state.completeProfile.errors) || {};
  const busy = state.loading.completeProfile;
  const banks = ["KBANK", "SCB", "BBL", "KTB", "BAY", "TTB", "GSB", "KKP", "CIMB", "UOB", "TISCO", "BAAC"];
  return `<div class="modal-wrap" data-action="overlay-close"><div class="modal-card complete-profile-modal">
    <div class="modal-head"><h3>กรอกข้อมูลบัญชี</h3><button class="modal-close" data-action="close-modal">✕</button></div>
    <div class="modal-body">
      <p class="helper-text">เพื่อฝาก-ถอนอัตโนมัติ กรุณากรอกเบอร์และบัญชีธนาคารของคุณ (ปิดหน้านี้เพื่อเดินดูก่อนได้)</p>
      <div><label class="field-label">เบอร์โทรศัพท์ *</label><div class="field-shell${e.cpPhone ? " field-invalid" : ""}"><input class="field-input" inputmode="numeric" data-field="cpPhone" value="${text(state.form.cpPhone || "")}" placeholder="เบอร์โทรศัพท์"></div>${e.cpPhone ? `<div class="validation">${text(e.cpPhone)}</div>` : ""}</div>
      <div style="margin-top:8px"><label class="field-label">ธนาคาร *</label><div class="select-shell${e.cpBank ? " field-invalid" : ""}"><select class="select-input" data-field="cpBank"><option value="">เลือกธนาคาร</option>${banks.map((b) => `<option value="${b}" ${state.form.cpBank === b ? "selected" : ""}>${b}</option>`).join("")}</select></div>${e.cpBank ? `<div class="validation">${text(e.cpBank)}</div>` : ""}</div>
      <div style="margin-top:8px"><label class="field-label">เลขบัญชีธนาคาร *</label><div class="field-shell${e.cpAccount ? " field-invalid" : ""}"><input class="field-input" inputmode="numeric" data-field="cpAccount" value="${text(state.form.cpAccount || "")}" placeholder="เลขบัญชี"></div>${e.cpAccount ? `<div class="validation">${text(e.cpAccount)}</div>` : ""}</div>
      <div style="margin-top:8px"><label class="field-label">ชื่อ - นามสกุล (ตามบัญชี) *</label><div class="field-shell${e.cpName ? " field-invalid" : ""}"><input class="field-input" data-field="cpName" value="${text(state.form.cpName || "")}" placeholder="ชื่อ - นามสกุล"></div>${e.cpName ? `<div class="validation">${text(e.cpName)}</div>` : ""}</div>
      <button class="auth-submit" data-action="complete-profile-submit" ${busy ? "disabled" : ""} style="margin-top:14px">${busy ? "กำลังบันทึก..." : "บันทึกข้อมูล"}</button>
    </div>
  </div></div>`;
}

// Password recovery modal (Telegram OTP). 3 phases:
//  start: enter phone/username -> open bot
//  code:  bot sent OTP -> enter OTP + new password
//  done:  reset complete
function recoveryModalHtml() {
  const r = state.recovery || {};
  const busy = state.loading.recovery;
  let body;
  if (r.done) {
    body = `<div class="recovery-sent"><div class="recovery-icon">✅</div><div class="menu-title">ตั้งรหัสผ่านใหม่สำเร็จ</div><p class="helper-text">เข้าสู่ระบบด้วยรหัสผ่านใหม่ได้เลย</p><button class="auth-submit" data-action="close-modal" style="margin-top:12px">เข้าสู่ระบบ</button></div>`;
  } else if (r.phase === "expired") {
    body = `<p class="helper-text">เซสชันหมดอายุ กรุณาเริ่มใหม่</p><button class="auth-submit" data-action="recovery-send" style="margin-top:12px">เริ่มใหม่</button>`;
  } else if (r.phase === "code") {
    body = `<div class="tg-otp-ok">✅ ส่งรหัสไปที่ Telegram แล้ว</div><p class="helper-text">กรอกรหัส OTP + ตั้งรหัสผ่านใหม่</p>
      <div class="field-shell"><input class="field-input" inputmode="numeric" maxlength="6" data-field="recoveryCode" value="${text(state.form.recoveryCode || "")}" placeholder="รหัส OTP 6 หลัก"></div>
      <div class="field-shell" style="margin-top:8px"><input class="field-input" type="password" data-field="recoveryNewPass1" value="${text(state.form.recoveryNewPass1 || "")}" placeholder="รหัสผ่านใหม่ (6+ ตัว)"></div>
      <div class="field-shell" style="margin-top:8px"><input class="field-input" type="password" data-field="recoveryNewPass2" value="${text(state.form.recoveryNewPass2 || "")}" placeholder="ยืนยันรหัสผ่านใหม่"></div>
      <button class="auth-submit" data-action="recovery-reset" ${busy ? "disabled" : ""} style="margin-top:12px">${busy ? "กำลังบันทึก..." : "ตั้งรหัสผ่านใหม่"}</button>`;
  } else if (r.phase === "start") {
    body = `<p class="helper-text">1) กด START ในบอทที่เปิดขึ้น<br/>2) บอทจะส่ง OTP มาให้<br/>3) นำมากรอกที่นี่</p><div class="tg-otp-waiting">⏳ รอคุณกด START ในบอท...</div><a class="auth-submit tg-open-btn" href="${text(r.botUrl || "#")}" target="_blank" rel="noopener">เปิด Telegram อีกครั้ง</a>`;
  } else {
    body = `<p class="helper-text">กรอกเบอร์โทรศัพท์หรือชื่อผู้ใช้ ระบบจะส่ง OTP กู้รหัสผ่านทาง Telegram (บัญชีต้องผูก Telegram ไว้)</p>
      <div class="field-shell"><input class="field-input" data-field="recoveryIdentifier" value="${text(state.form.recoveryIdentifier || "")}" placeholder="เบอร์โทรศัพท์ / ชื่อผู้ใช้"></div>
      <button class="auth-submit" data-action="recovery-send" ${busy ? "disabled" : ""} style="margin-top:12px">${busy ? "กำลังเริ่ม..." : "กู้รหัสผ่านผ่าน Telegram"}</button>`;
  }
  return `<div class="modal-wrap" data-action="overlay-close"><div class="modal-card recovery-modal">
    <div class="modal-head"><h3>ลืมรหัสผ่าน</h3><button class="modal-close" data-action="close-modal">✕</button></div>
    <div class="modal-body">${body}</div>
  </div></div>`;
}

// Reset-password page (opened from the Telegram recovery link:
// #/reset-password?token=...&uid=...). Renders full-screen over the app.
function resetPasswordPageHtml() {
  const rp = state.resetPassword || {};
  if (rp.done) {
    return `<div class="reset-page"><div class="reset-card"><div class="recovery-icon">✅</div><h2>ตั้งรหัสผ่านใหม่สำเร็จ</h2><p class="helper-text">คุณสามารถเข้าสู่ระบบด้วยรหัสผ่านใหม่ได้แล้ว</p><button class="auth-submit" data-action="reset-done">ไปหน้าเข้าสู่ระบบ</button></div></div>`;
  }
  const busy = state.loading.resetPassword;
  return `<div class="reset-page"><div class="reset-card"><h2>ตั้งรหัสผ่านใหม่</h2>${rp.error ? `<div class="validation">${text(rp.error)}</div>` : ""}
    <div class="field-shell"><input class="field-input" type="password" data-field="resetPassword1" value="${text(state.form.resetPassword1 || "")}" placeholder="รหัสผ่านใหม่ (อย่างน้อย 6 ตัว)"></div>
    <div class="field-shell" style="margin-top:8px"><input class="field-input" type="password" data-field="resetPassword2" value="${text(state.form.resetPassword2 || "")}" placeholder="ยืนยันรหัสผ่านใหม่"></div>
    <button class="auth-submit" data-action="reset-submit" ${busy ? "disabled" : ""} style="margin-top:12px">${busy ? "กำลังบันทึก..." : "บันทึกรหัสผ่านใหม่"}</button></div></div>`;
}

// "กำลังเล่นเกม" modal — shown after a real OroPlay game is opened in a new tab.
// The member's credit was transferred INTO the game; this modal lets them pull
// it back (settle) when they return, and keeps the running credit visible.
function playingLiveModalHtml() {
  const g = state.liveGame || {};
  const busy = state.liveSettling;
  return `<div class="modal-wrap" data-action="overlay-close"><div class="modal-card playing-live-modal">
    <div class="modal-head"><h3>🎮 กำลังเล่นเกม</h3></div>
    <div class="modal-body">
      <div class="pl-game-name">${text(g.name || "เกม")}</div>
      <div class="pl-game-prov">${text(g.provider || "")}</div>
      <div class="pl-transfer">เครดิตในเกม: <strong>฿${text(g.transferred || "0.00")}</strong></div>
      <p class="pl-note">เกมเปิดในแท็บใหม่แล้ว เล่นได้เลย 🎉<br/>เมื่อเล่นเสร็จ ให้กด <strong>"ดึงเครดิตกลับ"</strong> เพื่อโอนยอดคงเหลือกลับเข้ากระเป๋า<br/><span style="color:#f4c85d">⚠️ อย่าปิดหน้านี้ระหว่างเล่น</span></p>
      <div class="pl-actions">
        <button class="pl-reopen" data-action="live-reopen">เปิดเกมอีกครั้ง</button>
        <button class="pl-settle" data-action="live-settle" ${busy ? "disabled" : ""}>${busy ? "กำลังดึงเครดิต..." : "✅ เล่นเสร็จแล้ว · ดึงเครดิตกลับ"}</button>
      </div>
    </div>
  </div></div>`;
}

// Settle the current live game: pull the member's balance out of OroPlay back
// into the wallet, refresh the wallet, and close the modal.
async function settleLiveGameNow() {
  if (state.liveSettling) return;
  state.liveSettling = true;
  render();
  try {
    const data = await apiPost("/games/settle", {});
    const returned = data && (data.returned != null ? data.returned : "0.00");
    // Clear the live-game flag BEFORE refreshing the wallet so the wallet
    // reload reflects the settled balance (and the auto-settle guard, which
    // skips while state.liveGame is set, no longer blocks the reconcile).
    state.liveGame = null;
    await loadWallet().catch(() => {});
    state.liveSettling = false;
    closeModal();
    addToast(`ดึงเครดิตกลับเข้ากระเป๋าแล้ว ฿${returned}`);
  } catch (error) {
    state.liveSettling = false;
    render();
    addToast(apiErrorMessage(error));
  }
}

function activeModalHtml() {
  if (state.newsOpen && !state.activeModal) return newsModalHtml();
  if (!state.activeModal) return "";
  if (state.activeModal === "notifications") return notificationsModalHtml();
  if (state.activeModal === "notification-detail") return notificationDetailModalHtml();
  if (state.activeModal === "auth") return authModalHtml();
  if (state.activeModal === "telegram-otp") return telegramOtpModalHtml();
  if (state.activeModal === "complete-profile") return completeProfileModalHtml();
  if (state.activeModal === "recovery") return recoveryModalHtml();
  if (state.activeModal === "deposit") return depositModalHtml();
  if (state.activeModal === "deposit-success") return depositSuccessModalHtml();
  if (state.activeModal === "deposit-ticket") return depositTicketModalHtml();
  if (state.activeModal === "gift-success") return giftSuccessModalHtml();
  if (state.activeModal === "qr-payment") return qrPaymentModalHtml();
  if (state.activeModal === "withdraw-success") return withdrawSuccessModalHtml();
  if (state.activeModal === "playing-live") return playingLiveModalHtml();
  if (state.activeModal === "profile") return profileModalHtml();
  if (state.activeModal === "avatar-picker") return avatarPickerModalHtml();
  if (state.activeModal === "add-bank") return addBankModalHtml();
  if (state.activeModal === "history") return historyModalHtml();
  if (state.activeModal === "promotions") return promotionsModalHtml();
  if (state.activeModal === "promotion-detail") return promotionDetailModalHtml();
  if (state.activeModal === "rebates") return rebatesModalHtml();
  if (state.activeModal === "tournaments") return tournamentsModalHtml();
  if (state.activeModal === "commission-detail") return commissionDetailModalHtml();
  if (state.activeModal === "revenue") return revenueModalHtml();
  if (state.activeModal === "revenue-detail") { if (state.revenueView === "members") return revenueMembersModalHtml(); if (state.revenueView === "freebies") return revenueFreebiesModalHtml(); return revenueMetricModalHtml(); }
  if (state.activeModal === "wallet") return walletModalHtml();
  if (state.activeModal === "help-link") return helpLinkModalHtml();
  if (state.activeModal === "shop") return shopModalHtml();
  if (state.activeModal === "provider") return providerModalHtml();
  if (state.activeModal === "bonus-tracker") return bonusTrackerModalHtml();
  if (state.activeModal === "freebies") return freebiesModalHtml();
  if (state.activeModal === "coupon") return couponModalHtml();
  if (state.activeModal === "random-box") return randomBoxModalHtml();
  if (state.activeModal === "random-box-open") return randomBoxOpenModalHtml();
  if (state.activeModal === "random-box-result") return randomBoxResultModalHtml();
  if (state.activeModal === "random-box-history") return randomBoxHistoryModalHtml();
  if (state.activeModal === "wheel") return wheelModalHtml();
  if (state.activeModal === "wheel-result") return wheelResultModalHtml();
  if (state.activeModal === "wheel-history") return wheelHistoryModalHtml();
  if (state.activeModal === "wheel-rules") return wheelRulesModalHtml();
  if (state.activeModal === "checkin") return checkinModalHtml();
  if (state.activeModal === "checkin-celebrate") return checkinCelebrateModalHtml();
  if (state.activeModal === "checkin-rules") return checkinRulesModalHtml();
  if (state.activeModal === "ranking") return rankingModalHtml();
  if (state.activeModal === "settings") return settingsModalHtml();
  if (state.activeModal === "contact") return contactModalHtml();
  if (state.activeModal === "language") return languageModalHtml();
  if (state.activeModal === "guide") return guideModalHtml("คู่มือ", "คู่มือการใช้งานใน PG77 เป็น mock ทั้งหมด");
  if (state.activeModal === "download") return guideModalHtml("คู่มือการดาวน์โหลด", "คู่มือการดาวน์โหลดใน PG77 เป็น mock ทั้งหมด");
  return guideModalHtml("PG77", "เมนูนี้เป็น mock");
}

function playPageHtml() {
  const success = Boolean(state.playMessage);
  return `<div class="play-page"><div class="play-wrap"><div class="topbar-card"><div class="top-row"><button class="icon-btn" data-action="back-home">←</button><div class="logo-pill">${brandLogoHtml("site-logo")}<span class="logo-wordmark">${text(state.siteName || "")}</span></div><button class="icon-btn" data-action="open-contact">?</button></div></div><div class="play-panel"><div class="play-card">${brandLogoHtml("error-logo")}<div class="play-icon">${success ? "✓" : "!"}</div><h2>${success ? "Launch mock สำเร็จ" : "มีบางอย่างผิดพลาด ไม่สามารถเชื่อมต่อได้"}</h2><p>${text(state.playMessage || "เกมทั้งหมดในระบบนี้เป็น mock data และไม่มีการเชื่อมต่อออกเว็บจริง")}</p>${state.playUrl ? `<div class="helper-text">${text(state.playUrl)}</div>` : ""}<button class="auth-submit" data-action="back-home">กลับหน้าแรก</button></div></div></div></div>`;
}
// --- Render scheduler -------------------------------------------------------
// The app re-renders by replacing innerHTML. render() is called from ~250 call
// sites (and background loaders), so calling it synchronously each time causes
// visible stutter, image flicker and scroll jumps. Instead we BATCH all render()
// requests into a single paint per animation frame, and SKIP the DOM write when
// the produced HTML is identical to what's already on screen (no-op renders are
// the main cause of the "ติ๊กๆ" flicker). This keeps the same public render() API.
let _renderScheduled = false;
let _lastAppHtml = "";
let _lastOverlayHtml = "";
function render() {
  if (_renderScheduled) return;
  _renderScheduled = true;
  const raf = (typeof requestAnimationFrame === "function") ? requestAnimationFrame : ((cb) => setTimeout(cb, 16));
  raf(() => { _renderScheduled = false; renderNow(); });
}

// Force a synchronous render (used where the DOM must exist immediately after).
function renderNow() {
  const app = document.getElementById("app");
  const overlayRoot = document.getElementById("overlay-root");
  if (!app || !overlayRoot) return;
  // Full-screen reset-password page (from the Telegram recovery link).
  if (state.resetPassword) {
    document.body.classList.remove("home-v2-active");
    const rpHtml = resetPasswordPageHtml();
    if (rpHtml !== _lastAppHtml) { app.innerHTML = rpHtml; _lastAppHtml = rpHtml; }
    const rpOverlay = `<div class="toast-stack">${state.toasts.map((item) => `<div class="toast">${text(item.message)}</div>`).join("")}</div>`;
    if (rpOverlay !== _lastOverlayHtml) { overlayRoot.innerHTML = rpOverlay; _lastOverlayHtml = rpOverlay; }
    return;
  }
  const inPlay = location.hash === "#/playgame";
  document.body.classList.toggle("home-v2-active", isHomeV2() && !inPlay);
  const appHtml = inPlay ? playPageHtml() : (isHomeV2() ? homeV2PageHtml() : homePageHtml());
  // Only touch the DOM when the markup actually changed — this eliminates the
  // constant repaint from background timers/loaders that produce the same HTML.
  if (appHtml !== _lastAppHtml) { app.innerHTML = appHtml; _lastAppHtml = appHtml; }
  const overlayHtml = `<div class="overlay ${overlayVisible() ? "show" : ""}" data-action="overlay-close"></div>${inPlay ? "" : activeModalHtml()}${inPlay ? "" : promoPopupHtml()}${inPlay ? "" : comingSoonPopupHtml()}${quickTakeoverHtml()}<div class="toast-stack">${state.toasts.map((item) => `<div class="toast">${text(item.message)}</div>`).join("")}</div>`;
  // While the wheel is spinning, the disc animates via a CSS transition on a live
  // node. Rebuilding overlay-root's innerHTML here (e.g. from a background loader
  // or toast timer) would destroy that node and recreate it already at the final
  // angle, killing the transition (wheel appears to "not spin" then jumps to the
  // result). So we SKIP the overlay DOM write once the spinning disc is live; the
  // reveal callback sets wheelSpinning=false and re-renders, which writes normally.
  // NOTE: we key the guard on `.wheel-disc.is-spinning` (not just `.wheel-disc`)
  // so the FIRST render after a spin starts still goes through — that render is
  // what paints the disc with `is-spinning` at the start angle and flips the spin
  // button to its "spinning" state. Only subsequent background renders are skipped.
  if (state.wheelSpinning && document.querySelector(".wheel-disc.is-spinning")) return;
  if (overlayHtml !== _lastOverlayHtml) { overlayRoot.innerHTML = overlayHtml; _lastOverlayHtml = overlayHtml; }
}
function openRevenueDetail(target) { state.activeModal = "revenue-detail"; if (target === "members") state.revenueView = "members"; else if (target === "freebies") state.revenueView = "freebies"; else { state.revenueView = "metric"; state.revenueMetricType = target; state.modalTabs.revenueMetric = "overview"; } render(); }
function handleDrawerItem(item) {
  state.drawerOpen = false;
  if (item === "ฝาก - ถอน") { openDeposit("drawer"); return; }
  if (item === "ข้อมูลโปรไฟล์") { requireLoginModal("profile", () => loadMemberData(true)); return; }
  if (item === "ประวัติการใช้งาน") { requireLoginModal("history", () => { loadDeposits(); loadWithdrawals(); loadGameHistory(); }); return; }
  if (item === "โปรโมชั่น") { requireLoginModal("promotions", () => loadPromotions()); return; }
  if (item === "รับยอดเสีย") { requireLogin(() => { state.modalTabs.rebate = "lossback"; setModal("rebates"); loadRebate(); }); return; }
  if (item === "สร้างรายได้") { requireLogin(() => { state.revenueView = "main"; setModal("revenue"); loadReferral(); }); return; }
  if (item === "รับเครดิตฟรี") { requireLoginModal("freebies", () => loadFreeCreditStatus()); return; }
  if (item === "กรอกโค้ด") { requireLoginModal("coupon"); return; }
  if (item === "กล่องสุ่ม") { requireLoginModal("random-box", () => loadMysteryBoxes()); return; }
  if (item === "กงล้อ") { requireLoginModal("wheel", () => loadWheelConfig()); return; }
  if (item === "เช็คอิน") { requireLoginModal("checkin"); return; }
  if (item === "Ranking") { requireLoginModal("ranking", () => loadRankingBoard()); return; }
  if (item === "ร้านค้า") { requireLoginModal("shop", () => loadShopItems()); return; }
  if (item === "ติดต่อเรา") { setModal("contact"); return; }
  if (item === "ดาวน์โหลดแอป") { state.drawerOpen = false; window.open("/app", "_blank"); render(); return; }
  if (item === "เปลี่ยนภาษา") { setModal("language"); return; }
  if (item === "คู่มือ") { setModal("guide"); return; }
  if (item === "คู่มือการดาวน์โหลด") { setModal("download"); return; }
  if (item === "ออกจากระบบ") { logoutMember(); return; }
  addToast("เมนูนี้เป็น mock");
}

function openWalletTarget(item) {
  state.activeModal = "";
  if (item === "freeCredit") { state.modalTabs.freebies = "credits"; state.activeModal = "freebies"; render(); return; }
  if (item === "promotion") { state.activeModal = "promotions"; render(); return; }
  if (item === "freeDiamond") { state.modalTabs.freebies = "diamonds"; state.activeModal = "freebies"; render(); return; }
  if (item === "couponCode") { state.activeModal = "coupon"; render(); return; }
  if (item === "randomBox") { state.activeModal = "random-box"; render(); return; }
  if (item === "wheel") { state.activeModal = "wheel"; render(); return; }
  if (item === "ranking") { state.activeModal = "ranking"; render(); loadRankingBoard(); return; }
  if (item === "income") { state.revenueView = "main"; state.activeModal = "revenue"; render(); loadReferral(); return; }
  if (item === "cashback") { state.modalTabs.rebate = "lossback"; state.activeModal = "rebates"; render(); loadRebate(); return; }
  if (item === "checkin") { state.activeModal = "checkin"; render(); loadCheckinStatus(); return; }
  if (item === "bonusTracker") { state.activeModal = "bonus-tracker"; render(); return; }
  if (item === "shop") { state.activeModal = "shop"; render(); return; }
  addToast("เมนูนี้เป็น mock");
  render();
}

async function launchGameMock(element) {
  requireLogin(async () => {
    if (!getAuthHeaders().Authorization) {
      window.location.assign("/member/games");
      return;
    }
    const providerAttr = element.getAttribute("data-provider") || state.selectedProviderId || "";
    const gameAttr = element.getAttribute("data-game") || "";
    if (!providerAttr && !gameAttr) {
      setModal("provider");
      await loadProviders();
      addToast("เลือกค่ายและเกมที่ต้องการเล่น");
      return;
    }
    const provider = mock.providers.find((item) => item.id === providerAttr || item.code === providerAttr);
    if (!provider) {
      setModal("provider");
      await loadProviders();
      addToast("ไม่พบค่ายเกม กรุณาเลือกใหม่");
      return;
    }
    const providerCode = provider.code || provider.id || "PG";
    const games = state.gamesByProvider[providerCode] || state.gamesByProvider[provider.id] || [];
    const game = games.find((item) => item.code === gameAttr || item.name === gameAttr);
    if (!game) {
      state.selectedProviderId = provider.id;
      setModal("provider");
      await loadProviderGames(providerCode);
      addToast("เลือกเกมที่ต้องการเล่น");
      return;
    }
    state.loading.launchGame = true;
    render();
    try {
      const data = await apiPost("/games/launch", {
        vendorCode: providerCode,
        gameCode: game.code || game.name,
        language: "th"
      });
      const launchUrl = String((data && (data.launchUrl || data.launch_url)) || "").trim();
      if (!launchUrl) throw new Error("API ไม่ได้ส่ง launch URL กลับมา");
      window.location.assign(launchUrl);
      return;
    } catch (error) {
      state.playUrl = "";
      state.playMessage = apiErrorMessage(error);
      addToast(state.playMessage);
      state.activeModal = "";
      location.hash = "#/playgame";
    }
    state.loading.launchGame = false;
    render();
  });
}

// Launch a real catalog game directly by vendor + game code.
async function launchCatalogGame(vendorCode, gameCode, element = null) {
  if (!getAuthHeaders().Authorization) {
    // Not logged in: open the login modal in-place instead of bouncing to the
    // old dev lobby page. After login the member can tap the game again.
    addToast("กรุณาเข้าสู่ระบบก่อนเข้าเล่นเกม");
    setModal("auth");
    return;
  }
  // Per site owner: click a game and go STRAIGHT into it — no profile gate, no
  // loading screen, no intermediate modal. We fetch the (server-generated)
  // launch URL and immediately navigate the whole page to it.
  try {
    const data = await apiPost("/games/launch", { vendorCode, gameCode, language: "th" });
    const launchUrl = String((data && (data.launchUrl || data.launch_url)) || "").trim();
    if (!launchUrl) throw new Error("API ไม่ได้ส่ง launch URL กลับมา");
    // Leave the site and enter the game in the SAME tab (dodges popup blockers).
    window.location.href = launchUrl;
    return;
  } catch (error) {
    state.playMessage = apiErrorMessage(error);
    addToast(state.playMessage);
    render();
  }
}

async function submitDepositSuccess(channel, amountValue, status = "pending") {
  if (state.loading.depositSubmit) return;
  const amount = Number(amountValue || "0");
  const lim = depositLimits();
  const limitErr = checkAmountLimit(amount, lim.min, lim.max, "ฝาก");
  if (limitErr) { state.errors.depositAmount = limitErr; addToast(limitErr); render(); return; }
  state.loading.depositSubmit = true;
  render();
  try {
    const note = `member-demo: ${channel}; promotion=${state.form.depositPromo || "ไม่รับโปรโมชั่น"}`;
    const item = await createDepositRequest(channel, amount, note);
    state.lastDeposit = { ...item, channel, amount, promo: state.form.depositPromo || "ไม่รับโปรโมชั่น", status: item.status || "pending" };
    state.depositHistory.unshift(state.lastDeposit);
    state.errors.depositAmount = "";
    state.errors.walletAmount = "";
    state.errors.qr = "";
    state.activeModal = "deposit-success";
    await loadDeposits(true);
    addToast("รายการฝากรอแอดมินอนุมัติ");
  } catch (error) {
    state.errors.depositAmount = apiErrorMessage(error);
    if (!isAuthExpiredError(error)) addToast(state.errors.depositAmount);
  }
  state.loading.depositSubmit = false;
  render();
}

function submitWalletDeposit() {
  const wallet = depositData().walletAccount;
  const amount = Number(state.form.walletAmount || "0");
  state.errors.walletAmount = !state.form.walletAmount.trim() || !Number.isFinite(amount) || amount <= 0 ? "กรุณากรอกจำนวนเงิน" : amount < wallet.min ? `ฝากขั้นต่ำ ${money(wallet.min)}` : amount > wallet.max ? `ฝากสูงสุด ${money(wallet.max)}` : "";
  if (state.errors.walletAmount) { render(); return; }
  const item = { id: transactionRef("WALLET"), datetime: nowText(), channel: "TrueMoney Wallet", amount, promo: state.form.depositPromo || "ไม่รับโปรโมชั่น", status: "สำเร็จ mock" };
  state.lastDeposit = item;
  state.depositHistory.unshift(item);
  state.activeModal = "deposit-success";
  addToast("TrueMoney Wallet ยังเป็น mock");
  render();
}

function submitQrPayment() {
  const amount = Number(state.form.qrAmount || "0");
  state.errors.qr = !state.form.qrPayment ? "กรุณาเลือก Payment" : !state.form.qrAccount ? "กรุณาเลือกบัญชี" : !state.form.qrAmount.trim() || !Number.isFinite(amount) || amount <= 0 ? "กรุณากรอกจำนวนเงิน" : "";
  if (state.errors.qr) { render(); return; }
  state.qrPaymentRef = transactionRef("QR");
  state.activeModal = "qr-payment";
  render();
}

function simulateQrPaid() {
  if (state.loading.depositSubmit) return;
  const amount = Number(state.form.qrAmount || "0");
  if (!Number.isFinite(amount) || amount <= 0) { state.errors.qr = "กรุณากรอกจำนวนเงิน"; render(); return; }
  state.loading.depositSubmit = true;
  render();
  createDepositRequest("QR PAY", amount, `member-demo: QR PAY mock; ref=${state.qrPaymentRef || "-"}`)
    .then(async (item) => {
      state.lastDeposit = { ...item, channel: "QR PAY", amount, promo: state.form.depositPromo || "ไม่รับโปรโมชั่น", status: item.status || "pending" };
      state.depositHistory.unshift(state.lastDeposit);
      state.activeModal = "deposit-success";
      await loadDeposits(true);
      addToast("รายการฝากรอแอดมินอนุมัติ");
    })
    .catch((error) => {
      state.errors.qr = apiErrorMessage(error);
      if (!isAuthExpiredError(error)) addToast(state.errors.qr);
    })
    .finally(() => {
      state.loading.depositSubmit = false;
      render();
    });
}

// Open a REAL file picker, read the chosen image as a base64 data URL so we can
// (a) prove a file was actually selected and (b) show a preview to the member.
function pickSlipImage() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.onchange = () => {
    const file = input.files && input.files[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) { // 6MB guard
      state.errors.slip.file = "ไฟล์ใหญ่เกินไป (สูงสุด 6MB)";
      render();
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      state.form.slipImageData = String(reader.result || "");
      state.form.slipUploaded = true;
      state.errors.slip.file = "";
      render();
    };
    reader.onerror = () => { state.errors.slip.file = "อ่านไฟล์ไม่สำเร็จ ลองใหม่"; render(); };
    reader.readAsDataURL(file);
  };
  input.click();
}

async function submitSlipDeposit() {
  if (state.loading.depositSubmit) return;
  // Guard: block a new slip while a previous one is still awaiting review.
  if (state.hasPendingSlip) {
    addToast("มีสลิปรอตรวจสอบอยู่ กรุณารอแอดมินยืนยันก่อน");
    render();
    return;
  }
  // รวมช่อง บาท : สตางค์ -> slipAmount (เช่น baht=12, satang=50 -> "12.50")
  const baht = String(state.form.slipBaht || "").replace(/[^0-9]/g, "");
  let satang = String(state.form.slipSatang || "").replace(/[^0-9]/g, "");
  if (satang.length === 1) satang = satang + "0"; // "5" -> "50"
  satang = satang.slice(0, 2);
  const combinedAmount = baht ? (satang ? baht + "." + satang : baht) : "";
  state.form.slipAmount = combinedAmount;
  const amount = Number(combinedAmount || "0");
  state.errors.slip = {
    ownBank: state.form.slipOwnBank ? "" : "กรุณาเลือกบัญชีลูกค้า",
    targetBank: state.form.slipTargetBank ? "" : "กรุณาเลือกบัญชีที่ฝากเข้า",
    amount: !baht || !Number.isFinite(amount) || amount <= 0 ? "กรุณากรอกจำนวนเงิน" : "",
    date: !String(state.form.slipDate || "").trim() ? "กรุณาเลือกวันที่ตามสลิป" : "",
    time: !String(state.form.slipTime || "").trim() ? "กรุณากรอกเวลาตามสลิป" : "",
    file: state.form.slipUploaded ? "" : "กรุณาแนบสลิป"
  };
  if (Object.values(state.errors.slip).some(Boolean)) { render(); return; }
  state.loading.depositSubmit = true;
  render();
  try {
    // When slip auto-verify (EasySlip) is active, submit the slip to the
    // auto-deposit endpoint: it verifies and credits instantly if valid, or
    // holds for review (no credit) if any guard fails. Otherwise fall back to
    // the manual "wait for admin" flow.
    if (state.slipAutoEnabled) {
      const slip = buildSlipPayload();
      const data = await apiPost("/deposits/slip", { amount, slip });
      const credited = data && data.credited;
      const statusText = credited ? "เข้าเครดิตอัตโนมัติแล้ว" : "รอตรวจสอบ (ระบบพักไว้)";
      const item = { ref: (data.deposit && data.deposit.transactionId) || transactionRef("SLIP"), title: credited ? "ฝากสำเร็จ เข้าเครดิตอัตโนมัติ" : "ส่งสลิปแล้ว กำลังตรวจสอบ", datetime: nowText(), channel: "ฝากแนบสลิป", customerAccount: state.form.slipOwnBank, targetAccount: state.form.slipTargetBank, amount, status: (data.deposit && data.deposit.status) || (credited ? "auto_approved" : "checking"), message: statusText };
      state.lastDepositTicket = item;
      state.depositHistory.unshift({ datetime: item.datetime, channel: item.channel, amount: item.amount, status: item.status });
      state.activeModal = "deposit-ticket";
      if (credited && data.wallet && data.wallet.balance !== undefined) { mock.user.balance = data.wallet.balance; if (state.loggedIn) loadWallet().catch(() => {}); }
      // Not auto-credited -> it's now pending admin review: lock further slips.
      if (!credited) state.hasPendingSlip = true;
      await loadDeposits(true);
      addToast(credited ? `ฝาก ฿${money(amount)} เข้าเครดิตอัตโนมัติ 🎉` : "ส่งสลิปแล้ว ระบบกำลังตรวจสอบ");
    } else {
      // Manual (no-API) flow: send the slip image + the customer's own bank,
      // the target bank and the printed time so the admin can verify quickly.
      const slipUrl = await compressSlipDataUrl(state.form.slipImageData || "");
      const slipWhen = `${state.form.slipDate || "-"} ${state.form.slipTime || "-"} ${state.form.slipAmPm || ""}`.trim();
      const created = await createDepositRequest("ฝากแนบสลิป", amount, `ฝากแนบสลิป; วันเวลาตามสลิป=${slipWhen}; ยอด=${amount}; จาก=${state.form.slipOwnBank}; เข้า=${state.form.slipTargetBank}`, slipUrl);
      const item = { ref: created.id || transactionRef("SLIP"), title: "ส่งรายการฝากแนบสลิปสำเร็จ", datetime: created.datetime || nowText(), channel: "ฝากแนบสลิป", customerAccount: state.form.slipOwnBank, targetAccount: state.form.slipTargetBank, amount, status: created.status || "pending", message: "รอแอดมินอนุมัติ" };
      state.lastDepositTicket = item;
      state.depositHistory.unshift({ datetime: item.datetime, channel: item.channel, amount: item.amount, status: item.status });
      state.activeModal = "deposit-ticket";
      // Manual slip is now pending admin review: lock further slips.
      state.hasPendingSlip = true;
      await loadDeposits(true);
      addToast("รายการฝากรอแอดมินอนุมัติ");
    }
  } catch (error) {
    // 409 = a previous slip is still pending -> lock the form.
    if (error && error.status === 409) { state.hasPendingSlip = true; }
    state.errors.slip.amount = apiErrorMessage(error);
    if (!isAuthExpiredError(error)) addToast(state.errors.slip.amount);
  }
  state.loading.depositSubmit = false;
  render();
}

// Build the slip payload sent to the auto-deposit endpoint. When a real slip
// file/QR is captured we send { image } or { payload }; for the current mock
// upload we derive a stable payload from the form so the same "slip" is
// consistent (mock returns a stable ref -> duplicate guard testable).
function buildSlipPayload() {
  if (state.form.slipImageBase64) return { image: state.form.slipImageBase64 };
  if (state.form.slipQrPayload) return { payload: state.form.slipQrPayload };
  // Fallback for the mock upload button: a stable synthetic payload per form.
  return { payload: `SLIPFORM-${state.form.slipOwnBank || "own"}-${state.form.slipTargetBank || "to"}-${state.form.slipAmount || "0"}` };
}

function checkGiftLink() {
  const link = state.form.giftCode.trim();
  state.giftCheckResult = null;
  state.errors.gift = !link ? "กรุณากรอกลิงก์ซองของขวัญ" : !link.startsWith("https://gift.truemoney.com/") ? "รูปแบบลิงก์ซองของขวัญไม่ถูกต้อง" : "";
  if (!state.errors.gift) state.giftCheckResult = { amount: 100, status: "พร้อมทำรายการ" };
  render();
}

async function submitGiftDeposit() {
  const link = state.form.giftCode.trim();
  state.errors.gift = link ? "" : "กรุณากรอกซองของขวัญ";
  if (state.errors.gift) { render(); return; }
  // Real redeem when TrueMoney gift is active: the voucher amount is decided by
  // the provider (we credit exactly what was redeemed), so no amount input.
  if (state.truemoneyGiftEnabled) {
    if (!requireProfile("deposit")) return;
    if (state.loading.giftRedeem) return;
    state.loading.giftRedeem = true; render();
    try {
      const data = await apiPost("/deposits/truemoney-gift", { voucher: link });
      const amount = Number(data.amount || 0);
      const item = { ref: (data.deposit && data.deposit.transactionId) || "GIFT", datetime: nowText(), channel: "True Wallet Gift", amount, status: "สำเร็จ" };
      state.lastGiftDeposit = item;
      state.depositHistory.unshift({ datetime: item.datetime, channel: item.channel, amount: item.amount, status: item.status });
      if (data.wallet && data.wallet.balance !== undefined) { mock.user.balance = data.wallet.balance; if (state.loggedIn) loadWallet().catch(() => {}); }
      state.form.giftCode = "";
      state.activeModal = "gift-success";
      addToast(`รับซองสำเร็จ ได้ ฿${money(amount)} 🎁`);
    } catch (error) {
      state.errors.gift = apiErrorMessage(error) || "รับซองไม่สำเร็จ";
      addToast(state.errors.gift);
    }
    state.loading.giftRedeem = false; render();
    return;
  }
  const amount = state.giftCheckResult ? state.giftCheckResult.amount : 100;
  const item = { ref: "GIFT-20260507-001", datetime: nowText(), channel: "True Wallet Gift", amount, status: "สำเร็จ mock" };
  state.lastGiftDeposit = item;
  state.depositHistory.unshift({ datetime: item.datetime, channel: item.channel, amount: item.amount, status: item.status });
  state.activeModal = "gift-success";
  render();
}

function submitConfirmDeposit() {
  const amount = Number(state.form.confirmAmount || "0");
  state.errors.confirm = {
    ownBank: state.form.confirmOwnBank ? "" : "กรุณาเลือกบัญชีลูกค้า",
    targetBank: state.form.confirmTargetBank ? "" : "กรุณาเลือกบัญชีที่ฝากเข้า",
    amount: !state.form.confirmAmount.trim() || !Number.isFinite(amount) || amount <= 0 ? "กรุณากรอกจำนวนเงินมากกว่า 0" : "",
    date: state.form.confirmDate ? "" : "กรุณาเลือกวันที่ทำรายการฝาก"
  };
  if (Object.values(state.errors.confirm).some(Boolean)) { render(); return; }
  const item = { ref: "CONFIRM-20260507-001", title: "ส่งคำขอยืนยันยอดฝากสำเร็จ mock", datetime: nowText(), channel: "ยืนยันยอดฝาก", customerAccount: state.form.confirmOwnBank, targetAccount: state.form.confirmTargetBank, amount, status: "รอตรวจสอบ", message: "ระบบรับคำขอยืนยันยอดฝากไว้แล้ว" };
  state.lastDepositTicket = item;
  state.depositHistory.unshift({ datetime: item.datetime, channel: item.channel, amount: item.amount, status: item.status });
  state.activeModal = "deposit-ticket";
  render();
}

async function submitWithdrawRequest() {
  if (state.loading.withdrawSubmit) return;
  const amount = Number(state.form.withdrawAmount || "0");
  const wlim = withdrawLimits();
  const account = depositData().withdrawAccounts.find((item) => item.id === state.selectedWithdrawAccount);
  const limitErr = checkAmountLimit(amount, wlim.min, wlim.max, "ถอน");
  state.errors.withdraw = !account
    ? "ยังไม่มีบัญชีธนาคารที่อนุมัติ กรุณาให้ Backoffice อนุมัติก่อน"
    : limitErr
      ? limitErr
      : amount > mock.user.balance
        ? "จำนวนเงินมากกว่าเครดิต"
        : "";
  if (state.errors.withdraw) { addToast(state.errors.withdraw); render(); return; }
  state.loading.withdrawSubmit = true;
  render();
  try {
    const data = await apiPost("/withdrawals", {
      user_bank_account_id: account.id,
      amount,
      note: state.form.withdrawNote || "member-demo withdrawal"
    });
    const item = normalizeWithdraw(data.withdrawal || data.transaction || data);
    state.lastWithdraw = {
      ...item,
      account: state.form.withdrawAccount || `${account.bank} / ${account.owner} / ${account.masked}`,
      amount,
      status: item.status || "pending"
    };
    state.withdrawHistory.unshift(state.lastWithdraw);
    state.activeModal = "withdraw-success";
    await Promise.allSettled([loadWithdrawals(true), loadWallet()]);
    addToast("รายการถอนอยู่ในสถานะ pending");
  } catch (error) {
    state.errors.withdraw = apiErrorMessage(error);
    if (!isAuthExpiredError(error)) addToast(state.errors.withdraw);
  }
  state.loading.withdrawSubmit = false;
  render();
}

function openAddBankModal() {
  if (activeBankAccountCount() >= 3) { addToast("เพิ่มบัญชีได้สูงสุด 3 บัญชี"); return; }
  state.form.addBank = "";
  state.form.addBankAccount = "";
  state.form.addBankName = "";
  state.errors.addBank = {};
  setModal("add-bank");
}
async function submitAddBankAccount() {
  if (state.loading.addBankSubmit) return;
  if (activeBankAccountCount() >= 3) { addToast("เพิ่มบัญชีได้สูงสุด 3 บัญชี"); return; }
  const bank = String(state.form.addBank || "").trim();
  const accountNumber = String(state.form.addBankAccount || "").replace(/\s+/g, "");
  const accountName = String(state.form.addBankName || "").trim();
  const errors = {};
  if (!bank) errors.bank = "กรุณาเลือกธนาคาร";
  if (!/^\d{6,20}$/.test(accountNumber)) errors.account = "กรอกเลขบัญชี 6-20 หลัก";
  if (!accountName) errors.name = "กรุณากรอกชื่อบัญชี";
  state.errors.addBank = errors;
  if (Object.keys(errors).length) { render(); return; }
  state.loading.addBankSubmit = true;
  render();
  try {
    await apiPost("/bank-accounts", {
      bank_code: bank.toUpperCase(),
      bank_account_number: accountNumber,
      bank_account_name: accountName
    });
    state.form.addBank = "";
    state.form.addBankAccount = "";
    state.form.addBankName = "";
    state.errors.addBank = {};
    state.loading.addBankSubmit = false;
    await loadBankAccounts(true);
    setModal("profile");
    addToast("ส่งบัญชีให้แอดมินตรวจสอบแล้ว รอการอนุมัติ");
    return;
  } catch (error) {
    const message = apiErrorMessage(error);
    state.errors.addBank = { form: message };
    if (!isAuthExpiredError(error)) addToast(message);
  }
  state.loading.addBankSubmit = false;
  render();
}

// Step 1: the member taps "รับโปรโมชั่น" on a card. Instead of claiming
// immediately we OPEN a confirmation popup (so an accidental tap doesn't lock
// their cash into a promo). If they already hold an active promo, a different
// card just shows a toast — no popup, no state change.
function claimPromotion(id) {
  if (!state.loggedIn) {
    requireLogin(() => {});
    return;
  }
  const promotion = mock.promotions.find((item) => item.id === id) || mock.promotions[0];
  if (!promotion) return;

  // Already have an active promo on a DIFFERENT card -> just warn, don't touch.
  if (state.hasActivePromotion && state.activePromotionId && state.activePromotionId !== promotion.id) {
    addToast("คุณมีโปรโมชั่นที่ยังทำเทิร์นไม่ครบอยู่ กรุณาทำเทิร์นให้ครบหรือถอนก่อนรับโปรใหม่");
    return;
  }
  // This card is the one they already claimed -> nothing to do.
  if (state.activePromotionId && state.activePromotionId === promotion.id) {
    addToast("คุณรับโปรโมชั่นนี้แล้ว");
    return;
  }
  // Open the confirmation popup.
  state.promotionConfirm = promotion;
  render();
}

function cancelClaimPromotion() {
  state.promotionConfirm = null;
  render();
}

// Step 2: the member pressed "ยืนยันรับโบนัส" in the popup -> real claim.
async function confirmClaimPromotion() {
  const promotion = state.promotionConfirm;
  if (!promotion) return;
  state.selectedPromotionId = promotion.id;
  state.form.depositPromo = promotion.title;
  state.form.promotionSelect = promotion.title;
  if (getAuthHeaders().Authorization && promotion.id) {
    if (state.loading.promotionClaim) return;
    state.loading.promotionClaim = true; render();
    try {
      const data = await apiPost(`/promotions/${encodeURIComponent(promotion.id)}/claim`, {});
      const bonus = data && (data.claim && data.claim.bonusAmount != null ? data.claim.bonusAmount : data.bonusAmount);
      state.promotionClaimResult = { title: promotion.title, min: promotion.min, detail: promotion.detail, status: "รับแล้ว" };
      if (data && data.wallet && data.wallet.balance !== undefined) { mock.user.balance = data.wallet.balance; }
      state.promotionConfirm = null;
      await loadWallet().catch(() => {});
      addToast(bonus && Number(bonus) > 0 ? `รับโปรโมชั่นสำเร็จ +${money(bonus)}` : "รับโปรโมชั่นสำเร็จ");
    } catch (error) {
      const msg = apiErrorMessage(error) || "รับโปรโมชั่นไม่สำเร็จ";
      // Show the backend reason (insufficient cash / already in promo / expired).
      state.promotionConfirm = null;
      state.promotionClaimResult = { title: promotion.title, min: promotion.min, detail: msg, status: "ไม่สำเร็จ" };
      addToast(msg);
    } finally {
      state.loading.promotionClaim = false; render();
    }
    return;
  }
  state.promotionConfirm = null;
  state.promotionClaimResult = { title: promotion.title, min: promotion.min, detail: promotion.detail, status: "เลือกแล้ว" };
  addToast("เลือกโปรโมชั่นแล้ว");
  render();
}

function selectPromotionMock(value, showToast = true) {
  const selected = value || "ไม่รับโปรโมชั่น";
  const promo = mock.promotions.find((item) => item.title === selected);
  const nextId = promo ? promo.id : "";
  const unchanged = state.form.promotionSelect === selected && state.form.depositPromo === selected && state.selectedPromotionId === nextId;
  state.form.promotionSelect = selected;
  state.form.depositPromo = selected;
  state.selectedPromotionId = nextId;
  state.promotionClaimResult = null;
  if (showToast && !unchanged) addToast("เลือกโปรโมชั่นแล้ว");
}

async function submitCouponCode() {
  if (!requireProfile("coupon")) return;
  const code = state.form.couponCode.trim().toUpperCase();
  state.couponSubmitted = true;
  state.couponResult = null;
  state.errors.coupon = !code ? "กรุณากรอกโค้ด" : "";
  if (state.errors.coupon) { render(); return; }
  // Real redeem against the Code Center backend. Falls back to mock demo codes
  // (CODE100 / DIAMOND20) if the member isn't logged in or the API is offline.
  if (getAuthHeaders().Authorization) {
    if (state.loading && state.loading.coupon) return;
    if (!state.loading) state.loading = {};
    state.loading.coupon = true; render();
    try {
      const data = await apiPost("/code-center/redeem", { code });
      // "credit" reward: backend credited the REAL wallet (data.credit) — no
      // reward-wallet entry. Show it as เครดิตฟรี that landed in the wallet.
      if (data && data.credit) {
        const cAmount = (data.redeem && data.redeem.rewardAmount) != null ? data.redeem.rewardAmount : 0;
        const req = data.credit.requiredAmount || 0;
        state.couponResult = { status: "success", type: "credit", amount: cAmount, credited: true, requiredAmount: req };
        state.bonusHistory.unshift({ title: `เครดิตฟรีจากโค้ด ${code}`, amount: cAmount, date: nowText(), status: "success" });
        const turnMsg = req > 0 ? ` (ทำเทิร์น ฿${money(req)} ก่อนถอน)` : "";
        addToast(`รับเครดิตฟรี ฿${money(cAmount)} เข้าเครดิตแล้ว 🎉${turnMsg}`);
        await Promise.all([loadWallet().catch(() => {}), (typeof loadCurrentUser === "function" ? loadCurrentUser() : Promise.resolve()).catch(() => {})]);
        if (state.loading) state.loading.coupon = false;
        render();
        return;
      }
      const reward = (data && (data.reward || (data.redeem && data.redeem))) || {};
      const type = reward.type || (data.redeem && data.redeem.rewardType) || "reward";
      const amount = reward.amount != null ? reward.amount : (data.redeem && data.redeem.rewardAmount) || 0;
      state.couponResult = { status: "success", type, amount };
      state.bonusHistory.unshift({ title: `กรอกโค้ด ${code}`, amount, date: nowText(), status: "success" });
      addToast(`ใช้โค้ดสำเร็จ รับ ${type} ${money(amount)} เข้ากระเป๋ารางวัล`);
      await Promise.all([loadWallet().catch(() => {}), (typeof loadCurrentUser === "function" ? loadCurrentUser() : Promise.resolve()).catch(() => {})]);
    } catch (e) {
      const msg = (e && e.message) || "โค้ดไม่ถูกต้องหรือใช้ไปแล้ว";
      state.couponResult = { status: "error", message: msg };
      addToast(text(msg));
    } finally {
      if (state.loading) state.loading.coupon = false;
      render();
    }
    return;
  }
  // Not logged in -> keep the mock demo behaviour.
  if (code === "CODE100") {
    state.couponResult = { status: "success", type: "credit", amount: 100 };
    state.bonusHistory.unshift({ title: "กรอกโค้ด CODE100", amount: 100, date: nowText(), status: "success" });
  } else if (code === "DIAMOND20") {
    state.couponResult = { status: "success", type: "diamond", amount: 20 };
    state.bonusHistory.unshift({ title: "กรอกโค้ด DIAMOND20", amount: 20, date: nowText(), status: "success" });
  } else {
    state.couponResult = { status: "error" };
  }
  render();
}

function claimMemberReward(type, indexValue) {
  const index = Number(indexValue || "0");
  const list = type === "diamonds" ? mock.memberRewards.diamonds : mock.memberRewards.credits;
  const item = list[index] || list[0];
  if (!item || state.claimedRewards[type][index]) return;
  const amount = rewardAmountFromTitle(item.title);
  state.claimedRewards[type][index] = true;
  state.rewardClaimResult = { type, amount, datetime: nowText() };
  state.bonusHistory.unshift({ title: type === "diamonds" ? "รับเพชรฟรี" : "รับเครดิตฟรี", amount, date: state.rewardClaimResult.datetime, status: "success" });
  addToast(type === "diamonds" ? "รับเพชรสำเร็จ" : "รับโบนัสสำเร็จ");
  render();
}

function setShopReceipt(title, points, before, after) {
  const receipt = { title, points, before, after, datetime: nowText(), status: "สำเร็จ" };
  state.shopReceipt = receipt;
  state.shopHistories.unshift({ datetime: receipt.datetime, reward: title, status: receipt.status });
}

function redeemShopReward(id) {
  const reward = mock.shop.rewards.find((item) => item.id === id);
  if (!reward) return;
  if (state.shopPointBalance < reward.points) {
    state.errors.shopReward = "แต้มไม่เพียงพอ";
    render();
    return;
  }
  const before = state.shopPointBalance;
  state.shopPointBalance = before - reward.points;
  state.errors.shopReward = "";
  setShopReceipt(reward.title, reward.points, before, state.shopPointBalance);
  render();
}

function submitShopExchange(type) {
  const isCredit = type === "credit";
  const pointKey = isCredit ? "shopCreditPoints" : "shopCashPoints";
  const errorKey = isCredit ? "shopCredit" : "shopCash";
  const points = Number(state.form[pointKey] || "0");
  state.errors[errorKey] = !state.form[pointKey].trim() || !Number.isFinite(points) || points <= 0 ? "กรุณากรอกแต้ม" : points > state.shopPointBalance ? "แต้มไม่เพียงพอ" : "";
  if (state.errors[errorKey]) { render(); return; }
  const before = state.shopPointBalance;
  state.shopPointBalance = before - points;
  const amount = points / 10;
  setShopReceipt(isCredit ? `แลกเครดิต ${money(amount)}` : `แลกเงินสด ${money(amount)}`, points, before, state.shopPointBalance);
  addToast(isCredit ? "แลกเครดิตสำเร็จ" : "ส่งคำขอแลกเงินสดแล้ว");
  render();
}

function spinWheelMock() {
  if (mock.wheel.balance < mock.wheel.costPerSpin) {
    addToast("แต้มไม่พอสำหรับหมุนกงล้อ");
    return;
  }
  if (state.wheelSpinning) return;
  state.wheelSpinning = true;
  state.wheelResult = null;
  render();
  const n = (state.wheelRewards && state.wheelRewards.length) || mock.wheel.prizes.length || 6;
  const idx = Math.floor(Math.random() * n);
  spinWheelToIndex(idx, n, () => {
    if (state.activeModal !== "wheel") { state.wheelSpinning = false; return; }
    const reward = (state.wheelRewards[idx] && state.wheelRewards[idx].label) || mock.wheel.prizes[idx] || "ได้รับเครดิตฟรี 20.00";
    state.wheelSpinning = false;
    state.wheelResult = { reward, datetime: nowText(), status: "สำเร็จ" };
    state.activeModal = "wheel-result";
    render();
  });
}

// Load real wheel config from the backend and reflect it in mock.wheel so the
// blueprint modal shows live cost/balance.
async function loadWheelConfig() {
  if (!getAuthHeaders().Authorization) return;
  try {
    const data = await apiGet("/member/wheel/config");
    if (!data) return;
    if (typeof data.costAmount === "number") mock.wheel.costPerSpin = data.costAmount;
    if (data.memberBalance && typeof data.memberBalance.points === "number") {
      mock.wheel.balance = data.memberBalance.points;
    }
    // Track the per-day spin quota so the modal can show remaining spins and
    // disable the button (with a clear Thai message) instead of letting the spin
    // fail with a confusing 400 once the daily limit is reached.
    if (typeof data.dailySpinLimit === "number") mock.wheel.dailyLimit = data.dailySpinLimit;
    if (typeof data.remainingSpinsToday === "number") mock.wheel.remainingToday = data.remainingSpinsToday;
    // Store real reward segments (ordered by sortOrder) so the wheel renders the
    // actual prizes with their configured colours, and spins to the winning slot.
    if (Array.isArray(data.rewards) && data.rewards.length) {
      state.wheelRewards = data.rewards.map((r, i) => ({
        id: r.id,
        label: r.displayValue || r.label || `รางวัล ${i + 1}`,
        shortLabel: r.label || r.displayValue || `รางวัล ${i + 1}`,
        icon: r.icon || r.emoji || WHEEL_DEFAULT_ICONS[i % WHEEL_DEFAULT_ICONS.length],
        color: r.segmentColor || WHEEL_FALLBACK_COLORS[i % WHEEL_FALLBACK_COLORS.length],
      }));
    }
  } catch (_e) { /* keep mock values on failure */ }
  render();
}

// Fallback palette when a reward has no configured segment colour.
const WHEEL_FALLBACK_COLORS = ["#f4d369", "#65d5ff", "#ff8fbf", "#9ee06a", "#f0a545", "#bba2ff", "#7ee7b4", "#ffb384"];

// Spin the wheel through the real backend. The backend decides the reward
// (member cannot influence the result).
async function spinWheelReal() {
  if (!requireProfile("wheel")) return;
  if (state.wheelSpinning) return;
  state.wheelSpinning = true;
  state.wheelResult = null;
  state.wheelPending = null;
  // This render paints the disc with `is-spinning` at the start angle and flips
  // the button to "กำลังหมุน..."; renderNow() only starts skipping once that
  // spinning disc is live (see the guard in renderNow).
  render();
  try {
    const data = await apiPost("/member/wheel/spin", {});
    const reward = data && data.reward ? data.reward : null;
    const label = reward ? (reward.displayValue || reward.label || "รับรางวัล") : "รับรางวัล";
    // Reflect updated balance from the backend right away.
    if (data && data.balanceAfter && typeof data.balanceAfter.points === "number") {
      mock.wheel.balance = data.balanceAfter.points;
    }
    if (data && typeof data.remainingSpinsToday === "number") {
      mock.wheel.remainingToday = data.remainingSpinsToday;
    }
    // Animate the wheel to the winning slot, THEN show the result.
    const n = (state.wheelRewards && state.wheelRewards.length) || mock.wheel.prizes.length || 6;
    const idx = (typeof data.prizeIndex === "number" && data.prizeIndex >= 0) ? (data.prizeIndex % n) : 0;
    spinWheelToIndex(idx, n, () => {
      state.wheelSpinning = false;
      state.wheelResult = { reward: "🎉 " + label, datetime: nowText(), status: "สำเร็จ" };
      state.activeModal = "wheel-result";
      render();
    });
  } catch (error) {
    state.wheelSpinning = false;
    addToast(apiErrorMessage(error) || "หมุนกงล้อไม่สำเร็จ");
    render();
  }
}

// Rotate the wheel forward several full turns and land with the pointer (top)
// centred on slot `idx`. Calls done() after the CSS transition completes.
function spinWheelToIndex(idx, n, done) {
  const seg = 360 / n;
  // The pointer sits at the BOTTOM (180deg). Slot i spans [seg*i, seg*(i+1)); its
  // centre is at seg*i + seg/2. After rotation R a slice at base angle `centre`
  // appears at centre + R, so to land it on the bottom pointer we need
  // centre + R ≡ 180 (mod 360) → R ≡ 180 - centre. Add full spins for effect.
  const centre = seg * idx + seg / 2;
  const base = state.wheelRotation || 0;
  const currentMod = ((base % 360) + 360) % 360;
  const targetMod = (((180 - centre) % 360) + 360) % 360;
  let delta = targetMod - currentMod;
  if (delta < 0) delta += 360;
  const TURNS = 8; // full spins before landing
  const target = base + TURNS * 360 + delta;
  // IMPORTANT: render() is rAF-batched (see render()), so the caller's render()
  // is still pending when we get here. It rebuilds the disc from
  // state.wheelRotation, so we must NOT bump wheelRotation to `target` yet — the
  // rebuilt disc would appear already at the final angle and the CSS transition
  // would never run (wheel hangs then jumps to the result).
  //
  // Instead: keep wheelRotation at `base` so the pending render draws the disc at
  // the START angle with .is-spinning, then wait two frames (one for that render
  // to commit the start transform, one to paint it) before setting the live
  // node's transform to `target` so the 5.6s CSS transition actually plays.
  const applyTarget = () => {
    // Arm the transition and COMMIT the start angle, force a reflow, THEN set the
    // target. Adding the .is-spinning class and changing the transform in the same
    // frame does not animate reliably across browsers (the wheel appears frozen and
    // jumps to the result); the explicit start + reflow guarantees the 5.6s
    // transition plays from base → target.
    const disc = document.querySelector(".wheel-disc");
    if (disc) {
      disc.classList.add("is-spinning");
      disc.style.transform = `rotate(${base}deg)`;
      void disc.offsetWidth; // force reflow so the start angle is committed
      disc.style.transform = `rotate(${target}deg)`;
    }
    // Animate the separate label layer in perfect sync with the disc so each
    // icon/text travels with its slice while staying upright.
    const labels = document.querySelector(".wheel-labels");
    if (labels) {
      labels.classList.add("is-spinning");
      const segs = labels.querySelectorAll(".wheel-seg-label");
      segs.forEach((el) => {
        const mid = parseFloat(el.getAttribute("data-mid")) || 0;
        el.style.transform = `rotate(${mid + base}deg)`;
        const span = el.firstElementChild;
        if (span) span.style.transform = `rotate(${(-(mid + base)).toFixed(3)}deg)`;
      });
      void labels.offsetWidth; // force reflow before setting the target
      segs.forEach((el) => {
        const mid = parseFloat(el.getAttribute("data-mid")) || 0;
        const a = mid + target;
        el.style.transform = `rotate(${a}deg)`;
        const span = el.firstElementChild;
        if (span) span.style.transform = `rotate(${(-a).toFixed(3)}deg)`;
      });
    }
    // Persist the final angle so the next spin continues smoothly from here.
    state.wheelRotation = target;
  };
  const raf = (typeof requestAnimationFrame === "function") ? requestAnimationFrame : ((cb) => setTimeout(cb, 16));
  raf(() => raf(applyTarget));
  // Match the CSS transition duration (see .wheel-disc.is-spinning).
  window.setTimeout(() => { if (typeof done === "function") done(); }, 5600);
}

// Choose real spin when logged in with a real token, otherwise the mock spin.
function spinWheel() {
  if (getAuthHeaders().Authorization) {
    return spinWheelReal();
  }
  return spinWheelMock();
}

function openRandomBoxMock(id) {
  const box = mock.randomBoxes.boxes.find((item) => item.id === id) || mock.randomBoxes.boxes[0];
  if (!box) return;
  if (mock.randomBoxes.pointBalance < box.points) {
    addToast("แต้มไม่พอสำหรับเปิดกล่องสุ่ม");
    return;
  }
  state.activeBoxId = box.id;
  state.selectedBoxReward = "";
  state.boxResult = null;
  state.boxOpening = true;
  state.activeModal = "random-box-open";
  render();
  window.setTimeout(() => {
    if (state.activeModal !== "random-box-open") return;
    const reward = box.id === "box-2" ? "500.00 เครดิต" : "100.00 เครดิต";
    state.boxOpening = false;
    state.boxResult = { reward, datetime: nowText(), status: "สำเร็จ" };
    state.activeModal = "random-box-result";
    render();
  }, 1200);
}

function toggleAuthPasswordReveal(formKey, fieldKeys, button) {
  state.form[formKey] = !state.form[formKey];
  const show = state.form[formKey];
  const scope = button.closest(".auth-modal-panel") || document;
  fieldKeys.forEach((key) => {
    const input = scope.querySelector(`[data-field="${key}"]`);
    if (input) input.type = show ? "text" : "password";
  });
  button.textContent = show ? "ซ่อน" : "แสดง";
}

function updateAuthRadioState(target) {
  const row = target.closest(".radio-row");
  if (!row) return;
  row.querySelectorAll(".radio-chip").forEach((chip) => {
    const input = chip.querySelector('input[type="radio"]');
    chip.classList.toggle("active", Boolean(input && input.checked));
  });
}

// Persist the open lobby category into the URL hash so a page reload keeps the
// member inside the same lobby instead of bouncing back to the home page.
function setLobbyHash(category) {
  const target = category ? `#/lobby/${encodeURIComponent(category)}` : "#/";
  if (location.hash !== target) {
    history.replaceState(null, "", target);
  }
}
// Read a lobby category from the URL hash on load (e.g. #/lobby/สล็อต).
function lobbyCategoryFromHash() {
  const m = /^#\/lobby\/(.+)$/.exec(location.hash || "");
  if (!m) return null;
  const cat = decodeURIComponent(m[1]);
  return lobbyCategoryIsFull(cat) ? cat : null;
}

function handleAction(action, element) {
  if (!action) return;
  if (action === "overlay-close") { overlayCloseAction(); return; }
  if (action === "wheel-tune-toggle") {
    state.wheelTunerOpen = !state.wheelTunerOpen;
    render();
    return;
  }
  if (action.startsWith("wheel-tune-step-")) {
    state.wheelTuneStep = parseInt(action.slice("wheel-tune-step-".length), 10) || 2;
    render();
    return;
  }
  if (action.startsWith("wheel-tune-")) {
    const t = wheelTuneCurrent();
    const step = state.wheelTuneStep || 2;
    if (action === "wheel-tune-left") t.dx -= step;
    else if (action === "wheel-tune-right") t.dx += step;
    else if (action === "wheel-tune-up") t.dy -= step;
    else if (action === "wheel-tune-down") t.dy += step;
    else if (action === "wheel-tune-reset") { t.dx = 0; t.dy = 0; }
    try { window.localStorage.setItem("pg77WheelTune3", JSON.stringify(state.wheelTune)); } catch (e) {}
    render();
    return;
  }
  if (action.startsWith("category-")) {
    const cat = action.slice(9);
    state.activeCategory = cat;
    if (isHomeV2()) state.search = "";
    // Real DB categories open the full lobby view; highlight tabs stay on home.
    if (isHomeV2() && lobbyCategoryIsFull(cat)) {
      state.lobbyCategory = cat;
      state.lobbyProvider = "";
      state.lobbyLimit = 60;
      setLobbyHash(cat);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      state.lobbyCategory = null;
    }
    render();
    return;
  }
  if (action === "lobby-next") {
    // "NEXT »" card: jump into the full lobby, filtered to this section's
    // category (raw -> Thai). Empty category = all games (สล็อต by default).
    const raw = element.getAttribute("data-category") || "";
    const thai = raw ? (lobbyRawToThai(raw) || "สล็อต") : "สล็อต";
    state.activeCategory = thai;
    state.lobbyCategory = thai;
    state.lobbyProvider = "";
    state.lobbyLimit = 60;
    state.search = "";
    setLobbyHash(thai);
    window.scrollTo({ top: 0, behavior: "smooth" });
    render();
    return;
  }
  if (action === "lobby-back") { state.lobbyCategory = null; state.lobbyProvider = ""; state.providerView = false; state.providerViewSearch = ""; state.search = ""; setLobbyHash(null); render(); return; }
  if (action === "lobby-provider") {
    const prov = element.getAttribute("data-provider") || "";
    const raw = element.getAttribute("data-raw") || "";
    state.lobbyProvider = prov;
    if (prov && prov !== "__fav__" && raw) { state.lobbyCategory = rawCategoryToThaiTab(raw); state.activeCategory = state.lobbyCategory; }
    state.search = "";
    state.lobbyLimit = 60;
    // Remember where the vendor rail was scrolled so re-render doesn't snap it
    // back to the start — the chip the member just tapped must stay in view.
    const railBefore = document.getElementById("lobby-vendor-rail");
    const keepScroll = railBefore ? railBefore.scrollLeft : 0;
    renderNow();
    restoreVendorRailScroll(keepScroll, prov);
    return;
  }
  if (action === "lobby-more") { state.lobbyLimit += 60; render(); return; }
  if (action === "lobby-rail-prev" || action === "lobby-rail-next") {
    const rail = document.getElementById("lobby-vendor-rail");
    if (rail) rail.scrollBy({ left: (action === "lobby-rail-next" ? 1 : -1) * Math.round(rail.clientWidth * 0.8), behavior: "smooth" });
    return;
  }
  // "🎰 ค่ายเกมทั้งหมด" now just opens the lobby (vendor rail is its header).
  if (action === "open-provider") {
    state.providerView = false;
    state.lobbyCategory = state.lobbyCategory || "สล็อต";
    state.activeCategory = state.lobbyCategory;
    state.lobbyProvider = "";
    state.lobbyLimit = 60;
    state.search = "";
    setLobbyHash(state.lobbyCategory);
    window.scrollTo({ top: 0, behavior: "smooth" });
    render();
    return;
  }
  if (action === "open-provider-lobby") {
    const prov = element.getAttribute("data-provider") || "";
    const raw = element.getAttribute("data-raw") || "";
    const thai = rawCategoryToThaiTab(raw);
    state.providerView = false;
    state.activeCategory = thai;
    state.lobbyCategory = thai;
    state.lobbyProvider = prov;
    state.lobbyLimit = 60;
    state.search = "";
    setLobbyHash(thai);
    window.scrollTo({ top: 0, behavior: "smooth" });
    render();
    return;
  }
  if (/^banner-\d+$/.test(action)) { setActiveBanner(action.split("-")[1]); return; }
  const actions = {
    "toggle-drawer": () => { state.drawerOpen = !state.drawerOpen; render(); },
    "toggle-quick-menu": () => { state.quickMenuOpen = !state.quickMenuOpen; render(); },
    "toggle-layout-switcher": () => { state.layoutSwitcherOpen = !state.layoutSwitcherOpen; render(); },
    "set-layout-skin": () => { const skin = element && element.getAttribute("data-skin"); if (skin && LAYOUT_SKINS.some((s) => s.id === skin)) { state.layoutSkin = skin; state.layoutSkinUserSet = true; saveLayoutSkin(skin); } state.layoutSwitcherOpen = false; render(); },
    "toggle-wallet-panel": () => { state.walletPanelOpen = !state.walletPanelOpen; render(); },
    "close-drawer": closeDrawer,
    "close-modal": closeModal,
    "open-login": () => openAuth("login"),
    "open-register": () => openAuth("register"),
    "open-banner-link": () => { const url = element && element.getAttribute("data-link"); if (url && /^https?:\/\//i.test(url)) window.open(url, "_blank", "noopener,noreferrer"); else if (url && url.charAt(0) === "#") location.hash = url; },
    "guest-deposit": () => openDeposit("page"),
    "service-toast": () => addToast("เปิดบริการ 24 ชั่วโมง mock"),
    "open-news": () => { state.activeModal = "notifications"; render(); },
    "open-notifications": () => { state.notificationFilter = "all"; state.activeModal = "notifications"; state.newsOpen = false; render(); },
    "notification-filter": () => { state.notificationFilter = element.getAttribute("data-filter") || "all"; render(); },
    "open-notification-detail": () => { const id = element.getAttribute("data-id") || ""; state.selectedNotificationId = id; if (id) { state.notificationRead[id] = true; saveNotificationRead(); } state.activeModal = "notification-detail"; state.newsOpen = false; render(); },
    "open-announcement-detail": () => { const id = element.getAttribute("data-id") || ""; state.selectedNotificationId = id; if (id) { state.notificationRead[id] = true; saveNotificationRead(); } state.activeModal = "notification-detail"; render(); },
    "back-notifications": () => { state.selectedNotificationId = ""; state.activeModal = "notifications"; render(); },
    "read-all-notifications": () => { mock.notifications.forEach((item) => { state.notificationRead[item.id] = true; }); saveNotificationRead(); render(); },
    "enable-push": () => { enablePush(); },
    "notification-cta-external": () => { const url = element && element.getAttribute("data-url"); if (state.promoPopup) dismissPromoPopup(); if (url && /^https?:\/\//i.test(url)) window.open(url, "_blank", "noopener,noreferrer"); },
    "notification-cta-internal": () => { const target = element && element.getAttribute("data-target"); const act = target && NOTIF_CTA_ACTION[target]; const inPopup = !!state.promoPopup; if (inPopup) dismissPromoPopup(); if (act && actions[act]) { if (!inPopup) closeModal(); actions[act](); } },
    "close-promo-popup": () => { state.promoPopup = null; render(); },
    "qtakeover-close": () => { dismissQuickTakeover(); },
    "qtakeover-backdrop": () => { dismissQuickTakeover(); },
    "qtakeover-cta": () => { const a = state.quickTakeover; dismissQuickTakeover(); if (a && a.url && /^https?:\/\//i.test(a.url)) window.open(a.url, "_blank", "noopener,noreferrer"); },
    "promo-popup-suppress": () => { dismissPromoPopup(); },
    "open-popup-detail": () => { const id = element.getAttribute("data-id") || ""; dismissPromoPopup(); state.selectedNotificationId = id; if (id) { state.notificationRead[id] = true; saveNotificationRead(); } state.activeModal = "notification-detail"; state.newsOpen = false; render(); },
    "confirm-news": () => { if (state.suppressNews) saveNewsPreference(); state.newsOpen = false; state.activeModal = ""; render(); },
    "toggle-suppress-news": () => { state.suppressNews = !state.suppressNews; render(); },
    "refresh-credit": refreshWallet,
    "refresh-wallet": refreshWallet,
    "refresh-profile-bank": refreshProfileBankAccounts,
    "refresh-history": refreshHistory,
    "banner-prev": () => setActiveBanner(state.activeBanner - 1),
    "banner-next": () => setActiveBanner(state.activeBanner + 1),
    "clear-search": () => { state.search = ""; render(); },
    "open-wallet": () => requireLoginModal("wallet", () => loadMemberData(true)),
    "open-settings": () => setModal("settings"),
    "open-profile": () => requireLoginModal("profile", () => loadMemberData(true)),
    "open-avatar-picker": () => { state.avatarPickerOpen = true; setModal("avatar-picker"); loadAvatars(); },
    "pick-avatar": () => submitSetAvatar(element.getAttribute("data-avatar-url") || ""),
    "remove-avatar": () => submitSetAvatar(""),
    "open-promotions": () => requireLoginModal("promotions", () => loadPromotions()),
    "open-rebates": () => requireLogin(() => { state.modalTabs.rebate = "lossback"; setModal("rebates"); loadRebate(); }),
    "open-tournaments": () => requireLogin(() => { setModal("tournaments"); loadTournaments(); }),
    "claim-tournament": () => claimTournament(element.getAttribute("data-id") || ""),
    "open-revenue": () => requireLogin(() => { state.revenueView = "main"; setModal("revenue"); loadReferral(); }),
    "open-deposit-page": () => openDeposit("page"),
    "open-deposit-bottom": () => openDeposit("page"),
    "line-toast": () => addToast("เปิด LINE mock"),
    "tg-toast": () => addToast("เปิด Telegram mock"),
    "bottom-home": () => { window.scrollTo({ top: 0, behavior: "smooth" }); addToast("อยู่หน้าหลักแล้ว"); },
    "game-center": () => { setModal("provider"); loadProviders(); },
    "open-provider": () => { setModal("provider"); loadProviders(); },
    "play-game": () => launchGameMock(element),
    "toggle-fav": () => {
      const g = { vendorCode: element.getAttribute("data-vendor"), gameCode: element.getAttribute("data-game"), name: element.getAttribute("data-name"), provider: element.getAttribute("data-provider-name") };
      const wasFav = isFavorite(g);
      toggleFavorite(g);
      addToast(wasFav ? "เอาออกจากเกมโปรดแล้ว" : "⭐ เพิ่มเป็นเกมโปรดแล้ว");
      render();
    },
    "home-v2-play-game": () => {
      const vendorCode = element.getAttribute("data-vendor");
      const gameCode = element.getAttribute("data-game");
      // Seeded placeholder rooms ("<vendor>-lobby": Evolution/Sexy/Sportsbook) have
      // no real launch URL yet -> show COMING SOON. A BARE "lobby" gameCode is the
      // real live-casino entry (SA/Dream/Micro/PlayAce/Poker) and DOES launch, so
      // it must NOT be gated here.
      const gc = String(gameCode || "");
      if (/-lobby$/.test(gc)) {
        state.comingSoon = {
          provider: element.getAttribute("data-provider-name") || "",
          title: element.getAttribute("data-name") || "",
        };
        render();
        return;
      }
      if (vendorCode && gameCode) {
        requireLogin(() => launchCatalogGame(vendorCode, gameCode, element));
      } else {
        requireLogin(() => launchGameMock(element));
      }
    },
    "coming-soon-dismiss": () => { state.comingSoon = null; render(); },
    "coming-soon-backdrop": () => { state.comingSoon = null; render(); },
    "live-settle": () => settleLiveGameNow(),
    "live-reopen": () => { const url = state.liveGame && state.liveGame.launchUrl; if (url) window.open(url, "_blank", "noopener"); },
    "home-v2-focus-games": () => { const target = document.getElementById("home-v2-games"); if (target) target.scrollIntoView({ behavior: "smooth", block: "start" }); },
    "home-v2-open-withdraw": () => requireLogin(() => { if (!requireProfile("withdraw")) return; state.drawerOpen = false; state.depositEntry = "page"; state.modalTabs.deposit = "withdraw"; state.modalTabs.depositView = "main"; setModal("deposit"); }),
    "home-v2-free-credit": () => requireLogin(() => { state.modalTabs.freebies = "credits"; setModal("freebies"); loadFreeCreditStatus(); }),
    "claim-daily-free-credit": claimDailyFreeCredit,
    "claim-point-reward": () => claimPointReward(element.getAttribute("data-row")),
    "redeem-shop-item": () => redeemShopItem(element.getAttribute("data-item")),
    "open-real-box": () => openRealBox(element.getAttribute("data-box")),
    "mbox-select-type": () => { if (state.boxOpening || state.loading.box) return; state.selectedBoxId = element.getAttribute("data-box") || ""; render(); },
    "mbox-select-cell": () => { if (state.boxOpening || state.loading.box) return; state.selectedBoxCell = Number(element.getAttribute("data-cell")) || 0; render(); },
    "mbox-close-result": () => { state.boxRevealOn = false; state.boxRevealBig = false; state.boxOpening = false; state.boxRevealPrize = ""; state.boxRevealIcon = "💰"; loadMysteryBoxes(); render(); },
    "open-help-link": () => openHelpLink(element.getAttribute("data-help-index")),
    "home-v2-random-box": () => requireLoginModal("random-box", () => loadMysteryBoxes()),
    "home-v2-wheel": () => requireLoginModal("wheel", () => loadWheelConfig()),
    "home-v2-checkin": () => requireLoginModal("checkin", () => loadCheckinStatus()),
    "checkin-do-real": doCheckinReal,
    "home-v2-shop": () => requireLoginModal("shop", () => loadShopItems()),
    "footer-guide-register": () => addToast("เปิดคู่มือสมัครสมาชิกแบบ mock"),
    "footer-guide-deposit": () => addToast("เปิดคู่มือฝากถอนแบบ mock"),
    "footer-faq": () => addToast("เปิด FAQ แบบ mock"),
    "footer-email": () => addToast("เปิด Email mock"),
    "auth-login": () => { state.modalTabs.auth = "login"; render(); },
    "auth-register": () => { state.modalTabs.auth = "register"; resetRegisterWizard(); render(); },
    "toggle-login-reveal": () => toggleAuthPasswordReveal("loginReveal", ["loginPassword"], element),
    "toggle-register-reveal": () => toggleAuthPasswordReveal("registerReveal", ["registerPassword", "registerConfirmPassword"], element),
    "toggle-login-remember": () => { state.form.loginRemember = !state.form.loginRemember; },
    "toggle-register-accepted": () => { state.form.registerAccepted = !state.form.registerAccepted; state.errors.register.accepted = ""; },
    "forgot-password": () => { state.recovery = {}; setModal("recovery"); },
    "telegram-login": () => startTelegramLogin(),
    "line-login": () => startLineLogin(),
    "google-login": () => startGoogleLogin(),
    "telegram-otp-verify": () => verifyTelegramOtp(),
    "complete-profile-submit": () => submitCompleteProfile(),
    "recovery-send": () => sendRecoveryLink(),
    "recovery-reset": () => submitRecoveryReset(),
    "reset-submit": () => submitResetPassword(),
    "reset-done": () => { state.resetPassword = null; location.hash = ""; setModal("auth"); },
    "demo-member-login": loginDemoMember,
    "submit-login": () => { state.errors.login = loginErrors(); if (Object.values(state.errors.login).some(Boolean)) { render(); return; } submitLogin(state.form.loginPhone.trim(), state.form.loginPassword); },
    "login-social": () => { const method = element.getAttribute("data-method") || "social"; completeDemoLogin(`เข้าสู่ระบบด้วย ${registerMethodLabel(method)} mock สำเร็จ`); },
    "register-method": () => {
      const method = element.getAttribute("data-method") || "";
      // Google (when active) is a one-tap sign-up/login: the Google account
      // creates the member on first return, profile (bank) completed later.
      if (method === "google" && state.authConfig && state.authConfig.providers && state.authConfig.providers.google) {
        startGoogleLogin();
        return;
      }
      // Telegram (when the real provider is active) is a one-tap login/sign-up —
      // no phone/password wizard. Launch the Telegram widget directly instead of
      // walking through the mock register form (which would demand a phone).
      if (method === "telegram" && state.authConfig && state.authConfig.providers && state.authConfig.providers.telegram) {
        startTelegramLogin();
        return;
      }
      // LINE (when the real provider is active) is a one-tap sign-up/login too:
      // the LINE OAuth redirect creates the account on first return, then the
      // member completes their profile (bank) later via progressive profiling.
      if (method === "line" && state.authConfig && state.authConfig.providers && state.authConfig.providers.line) {
        startLineLogin();
        return;
      }
      state.registerMethod = method; state.registerStep = 2; state.errors.register = {}; render();
    },
    "register-connect-line": () => {
      // Real LINE login when active; otherwise keep the mock connect for the demo.
      if (state.authConfig && state.authConfig.providers && state.authConfig.providers.line) { startLineLogin(); return; }
      state.registerLineConnected = true; state.errors.register.line = ""; addToast("เชื่อมต่อ LINE mock แล้ว"); render();
    },
    "register-connect-telegram": () => { state.registerTelegramConnected = true; state.errors.register.telegram = ""; addToast("เชื่อมต่อ Telegram mock แล้ว"); render(); },
    "register-back": () => { state.registerStep = Math.max(1, state.registerStep - 1); state.errors.register = {}; render(); },
    "register-next": () => { const errors = registerStepErrors(state.registerStep); state.errors.register = errors; if (Object.values(errors).some(Boolean)) { render(); return; } state.registerStep = Math.min(3, state.registerStep + 1); state.errors.register = {}; render(); },
    "bonus-yes": () => { state.form.registerBonus = "รับโบนัส"; },
    "bonus-no": () => { state.form.registerBonus = "ไม่รับโบนัส"; },
    "submit-register": () => { state.errors.register = registerErrors(); if (Object.values(state.errors.register).some(Boolean)) { state.registerStep = Object.values(registerStepErrors(1)).some(Boolean) ? 1 : Object.values(registerStepErrors(2)).some(Boolean) ? 2 : 3; render(); return; } submitRegisterMember(); },
    "otp-send": () => sendSignupOtp(),
    "otp-resend": () => sendSignupOtp(),
    "otp-verify": () => verifySignupOtp(),
    "deposit-tab": () => { state.modalTabs.deposit = "deposit"; state.modalTabs.depositView = "main"; render(); },
    "withdraw-tab": () => { state.modalTabs.deposit = "withdraw"; state.modalTabs.depositView = "main"; render(); },
    "deposit-method": () => selectDepositMethod(element),
    "deposit-method-select": () => selectDepositMethod(element),
    "select-deposit-method": () => selectDepositMethod(element),
    "deposit-collapse": () => {
      const key = element.getAttribute("data-collapse");
      if (!key) return;
      if (!state.depositCollapse) state.depositCollapse = {};
      state.depositCollapse[key] = !state.depositCollapse[key];
      updateDepositModalBody();
    },
    "select-deposit-account": () => {
      state.selectedDepositAccount = element.getAttribute("data-account") || "";
      // Fold the account picker after choosing, to keep the form compact.
      if (!state.depositCollapse) state.depositCollapse = {};
      state.depositCollapse.accounts = true;
      addToast("เลือกบัญชีแล้ว");
      updateDepositModalBody();
    },
    "copy-deposit-account": () => {
      const accountId = element.getAttribute("data-account") || state.selectedDepositAccount;
      const account = depositAccountPool().find((item) => item.id === accountId);
      const number = account ? String(account.number || "").replace(/[^0-9]/g, "") : "";
      if (!number) { addToast("ไม่มีบัญชีที่สามารถทำรายการได้ในตอนนี้"); return; }
      copyToClipboardRobust(number).then((ok) => {
        addToast(ok ? ("คัดลอกเลขบัญชีแล้ว: " + number) : "คัดลอกไม่สำเร็จ กรุณากดค้างที่เลขบัญชีเพื่อคัดลอก");
      });
    },
    "deposit-back-main": () => { state.modalTabs.depositView = "main"; render(); },
    "deposit-back-drawer": () => { closeModal(); state.drawerOpen = true; render(); },
    "amount-pick": () => { const key = element.getAttribute("data-field-key") || "depositAmount"; state.form[key] = element.getAttribute("data-value") || ""; state.errors.depositAmount = ""; state.errors.walletAmount = ""; state.errors.qr = ""; render(); },
    "submit-auto-deposit": () => submitDepositSuccess("ฝากเงินออโต้", state.form.depositAmount, "รอดำเนินการ"),
    "submit-decimal": () => submitDepositSuccess("ฝากทศนิยม", decimalTransferAmount(state.form.depositAmount), "รอดำเนินการ"),
    "submit-wallet-deposit": submitWalletDeposit,
    "submit-qr": submitQrPayment,
    "simulate-qr-paid": simulateQrPaid,
    "view-deposit-history": () => { state.modalTabs.history = "deposits"; state.activeModal = "history"; render(); loadDeposits(); },
    "view-withdraw-history": () => { state.modalTabs.history = "withdraws"; state.activeModal = "history"; render(); loadWithdrawals(); },
    "toggle-withdraw-demo-pass": () => { state.form.withdrawDemoPass = !state.form.withdrawDemoPass; state.errors.withdraw = ""; render(); },
    "select-withdraw-account": () => {
      state.selectedWithdrawAccount = element.getAttribute("data-account") || "bio";
      const account = depositData().withdrawAccounts.find((item) => item.id === state.selectedWithdrawAccount);
      state.form.withdrawAccount = account ? `${account.bank} / ${account.owner} / ${account.masked}` : "BIO";
      addToast("เลือกบัญชีแล้ว");
    },
    "submit-withdraw": submitWithdrawRequest,
    "check-gift": checkGiftLink,
    "submit-gift": submitGiftDeposit,
    "upload-slip": pickSlipImage,
    "submit-slip": submitSlipDeposit,
    "refresh-deposit-config": async () => { await loadDepositConfig(); if (!state.hasPendingSlip) addToast("แนบสลิปได้แล้ว"); render(); },
    "ppqr-amount": () => { const v = element.getAttribute("data-value"); state.promptpayAmount = v; render(); },
    "ppqr-create": createPromptpayQr,
    "ppqr-refresh": pollPromptpayStatus,
    "ppqr-download": downloadPromptpayQr,
    "ppqr-reset": () => cancelPromptpayQr(),
    "submit-truemoney-deposit": submitTrueMoneyDeposit,
    "omise-create-qr": submitOmisePromptPay,
    "omise-poll": () => pollOmiseCharge(element.getAttribute("data-deposit")),
    "submit-confirm": submitConfirmDeposit,
    "line-bot-toast": () => addToast("เปิดไลน์บอทแจ้งเตือนแบบ mock"),
    "rules-toast": () => addToast("เปิดกฎกติกาแบบ mock"),
    "history-games": () => { state.modalTabs.history = "games"; render(); loadGameHistory(); },
    "history-deposits": () => { state.modalTabs.history = "deposits"; render(); loadDeposits(); },
    "history-withdraws": () => { state.modalTabs.history = "withdraws"; render(); loadWithdrawals(); },
    "history-bonus": () => { state.modalTabs.history = "bonus"; render(); },
    "history-deposit-bank": () => { state.modalTabs.historyDeposit = "bank"; render(); },
    "history-deposit-peer": () => { state.modalTabs.historyDeposit = "peer"; render(); },
    "history-withdraw-bank": () => { state.modalTabs.historyWithdraw = "bank"; render(); },
    "history-withdraw-peer": () => { state.modalTabs.historyWithdraw = "peer"; render(); },
    "claim-promotion": () => claimPromotion(element.getAttribute("data-id") || state.promotionDetailId),
    "confirm-claim-promotion": () => confirmClaimPromotion(),
    "cancel-claim-promotion": () => cancelClaimPromotion(),
    "promo-confirm-dismiss": () => cancelClaimPromotion(),
    "freebies-credits": () => { state.modalTabs.freebies = "credits"; render(); },
    "freebies-diamonds": () => { state.modalTabs.freebies = "diamonds"; render(); },
    "claim-free-credit": () => claimMemberReward("credits", element.getAttribute("data-index") || "0"),
    "claim-free-diamond": () => claimMemberReward("diamonds", element.getAttribute("data-index") || "0"),
    "shop-tab": () => { state.modalTabs.shop = element.getAttribute("data-tab") || "rewards"; state.errors.shopCredit = ""; state.errors.shopCash = ""; render(); },
    "refresh-shop": () => addToast("รีเฟรชยอดแต้มแล้ว"),
    "redeem-shop-reward": () => redeemShopReward(element.getAttribute("data-id") || ""),
    "submit-shop-credit": () => submitShopExchange("credit"),
    "submit-shop-cash": () => submitShopExchange("cash"),
    "provider-tab": () => { state.modalTabs.provider = element.getAttribute("data-tab") || "ทั้งหมด"; state.selectedProviderId = ""; render(); },
    "select-provider": () => { const provider = element.getAttribute("data-provider") || ""; state.selectedProviderId = provider; render(); loadProviderGames(provider); },
    "demo-play-game": () => addToast("ดูเกม mock"),
    "submit-coupon": submitCouponCode,
    "open-promotion-detail": () => { state.promotionDetailId = element.getAttribute("data-id") || ""; setModal("promotion-detail"); },
    "back-promotions": () => setModal("promotions"),
    "rebate-lossback": () => { state.modalTabs.rebate = "lossback"; render(); loadRebate(); },
    "claim-rebate": () => claimRebate(),
    "rebate-commission": () => { state.modalTabs.rebate = "commission"; render(); loadCommission(); },
    "claim-commission": () => claimCommission(),
    "open-commission-detail": () => { state.commissionDetailId = element.getAttribute("data-id") || ""; setModal("commission-detail"); },
    "back-rebates": () => setModal("rebates"),
    "commission-credit": () => addToast("ถอนคอมมิชชั่นเข้าเครดิตแบบ mock แล้ว"),
    "commission-cash": () => addToast("ถอนคอมมิชชั่นเป็นเงินสดแบบ mock แล้ว"),
    "open-box-board": () => openRandomBoxMock(element.getAttribute("data-box") || "box-2"),
    "open-box-history": () => { state.activeBoxId = element.getAttribute("data-box") || "box-2"; state.selectedBoxReward = ""; setModal("random-box-history"); },
    "back-box-main": () => { state.selectedBoxReward = ""; state.boxOpening = false; setModal("random-box"); },
    "pick-box-reward": () => { const index = Number(element.getAttribute("data-index") || "0"); state.selectedBoxReward = text(mock.randomBoxes.rewards[index % mock.randomBoxes.rewards.length] || "500.00 เครดิต"); render(); },
    "confirm-box-reward": () => { state.selectedBoxReward = ""; state.boxOpening = false; setModal("random-box"); },
    "spin-wheel": spinWheel,
    "exchange-wheel-credit": () => { state.wheelSubmitted = true; const amount = Number(state.form.wheelExchangeAmount || "0"); if (!state.form.wheelExchangeAmount) { render(); return; } if (!Number.isFinite(amount) || amount < 1) { render(); addToast("ขั้นต่ำ 1.00"); return; } addToast("แลกเงินเข้าเครดิต mock สำเร็จ"); render(); },
    "open-wheel-history": () => setModal("wheel-history"),
    "open-wheel-rules": () => setModal("wheel-rules"),
    "back-wheel": () => setModal("wheel"),
    "checkin-open-deposit": () => openDeposit("page"),
    "open-checkin-rules": () => setModal("checkin-rules"),
    "back-checkin": () => setModal("checkin"),
    "checkin-celebrate-claim": () => { state.checkinCelebration = null; setModal("checkin"); },
    "checkin-reward": () => addToast("เช็คอินสำเร็จ"),
    "checkin-claimed": () => addToast("รับรางวัลเช็คอิน mock ไปแล้ว"),
    "checkin-next": () => addToast("กิจกรรมถัดไปเป็น mock"),
    "checkin-future": () => addToast("กิจกรรมยังไม่ถึงวันที่กำหนด"),
    "checkin-denied": () => addToast("ยังไม่ผ่านเงื่อนไขรับรางวัล"),
    "level-up": () => addToast("ยังไม่ผ่านเงื่อนไขอัพเลเวล"),
    "copy-link": () => {
      const link = (state.referral && state.referral.link) || (mock.revenue && mock.revenue.link) || "";
      if (!link) { addToast("ยังไม่มีลิงก์ให้คัดลอก"); return; }
      copyToClipboardRobust(link).then((ok) => addToast(ok ? "คัดลอกลิงก์แล้ว" : "คัดลอกไม่สำเร็จ"));
    },
    "open-share-popup": () => { state.sharePopupOpen = true; render(); },
    "close-share-popup": () => { state.sharePopupOpen = false; render(); },
    "redeem-referral-wallet": () => redeemReferralWallet(),
    "share-option": () => addToast(`แชร์ผ่าน ${element.getAttribute("data-label") || "SMS"} แบบ mock`),
    "revenue-bank": () => addToast("ส่งคำขอถอนเข้าบัญชีแบบ mock แล้ว"),
    "revenue-credit": () => addToast("ส่งคำขอถอนเข้าเครดิตแบบ mock แล้ว"),
    "open-revenue-detail": () => openRevenueDetail(element.getAttribute("data-target") || "deposit"),
    "back-revenue": () => { state.revenueView = "main"; state.revenueMetricType = "deposit"; state.modalTabs.revenueMetric = "overview"; setModal("revenue"); },
    "revenue-metric-overview": () => { state.modalTabs.revenueMetric = "overview"; render(); },
    "revenue-metric-income": () => { state.modalTabs.revenueMetric = "income"; render(); },
    "revenue-metric-withdraw": () => { state.modalTabs.revenueMetric = "withdraw"; render(); },
    "wallet-item": () => openWalletTarget(element.getAttribute("data-item") || ""),
    "toggle-music": () => { state.form.musicEnabled = !state.form.musicEnabled; addToast(state.form.musicEnabled ? "เปิดเสียงเพลงแล้ว" : "ปิดเสียงเพลงแล้ว"); applySiteMusic(); render(); },
    "toggle-chat-popup": () => { state.form.chatPopupEnabled = !state.form.chatPopupEnabled; addToast(state.form.chatPopupEnabled ? "เปิดแชทเด้งแล้ว" : "ปิดแชทเด้งแล้ว"); render(); },
    "save-settings": () => { closeModal(); addToast("บันทึกการตั้งค่าแล้ว"); },
    "language-toast": () => addToast(`เปลี่ยนภาษาเป็น ${element.getAttribute("data-label") || "ภาษาไทย"} แบบ mock แล้ว`),
    "open-add-bank": openAddBankModal,
    "pick-add-bank": () => { state.form.addBank = element.getAttribute("data-bank") || ""; if (state.errors.addBank) state.errors.addBank.bank = ""; render(); },
    "submit-add-bank": submitAddBankAccount,
    "copy-debug-phone": () => copyTextToClipboard(state.member.phone || mock.user.phone || "", "คัดลอก phone แล้ว"),
    "copy-debug-user-id": () => copyTextToClipboard(state.member.id || state.member.user_id || state.member.userId || "", "คัดลอก user id แล้ว"),
    "mock-toast": () => addToast("เมนูนี้เป็น mock"),
    "back-home": () => { location.hash = ""; },
    "open-contact": () => setModal("contact"),
    "open-app-download": () => { state.drawerOpen = false; window.open("/app", "_blank"); render(); },
    "drawer-item": () => handleDrawerItem(element.getAttribute("data-item") || "")
  };
  const fn = actions[action];
  if (fn) { fn(); return; }
  addToast("เมนูนี้เป็น mock");
}

let homeV2TouchStartX = 0;

setInterval(() => {
  if (!isHomeV2() || location.hash === "#/playgame" || document.hidden || skipNonEssentialAutoRefresh()) return;
  setActiveBanner(state.activeBanner + 1);
}, 5000);

document.addEventListener("pointerdown", (event) => {
  if (event.target.closest(".auth-modal-panel .field-toggle")) event.preventDefault();
});
document.addEventListener("submit", (event) => { event.preventDefault(); });
document.addEventListener("click", (event) => {
  const depositMethodButton = event.target.closest(".deposit-modal-panel [data-action='select-deposit-method']");
  if (depositMethodButton && !depositMethodButton.disabled) {
    selectDepositMethod(depositMethodButton);
    return;
  }
  const depositMethodCarousel = event.target.closest(".deposit-modal-panel .method-carousel");
  if (depositMethodCarousel) {
    const hitButton = depositMethodFromCarouselPoint(depositMethodCarousel, event.clientX);
    if (hitButton && !hitButton.disabled) {
      selectDepositMethod(hitButton);
      return;
    }
  }
  const siteMenuLink = event.target.closest("[data-site-menu-link]");
  if (siteMenuLink) {
    const url = siteMenuLink.getAttribute("data-site-menu-link") || "";
    if (/^https?:\/\//i.test(url)) { window.open(url, "_blank", "noopener,noreferrer"); }
    else if (url.charAt(0) === "#") { location.hash = url; }
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button || button.disabled) return;
  const action = button.getAttribute("data-action");
  if (action === "overlay-close" && event.target !== button) return;
  // The promo-confirm backdrop only dismisses when the backdrop itself is
  // clicked (not a click that bubbled up from the card inside it).
  if (action === "promo-confirm-dismiss" && event.target !== button) return;
  // Same for the COMING SOON popup backdrop (the × / OK buttons use a separate
  // "coming-soon-dismiss" action that always closes).
  if (action === "coming-soon-backdrop" && event.target !== button) return;
  if (action === "qtakeover-backdrop" && event.target !== button) return;
  handleAction(action, button);
});
document.addEventListener("touchstart", (event) => { if (event.target.closest("input, textarea, select, option, label, button")) return; if (!event.target.closest(".home-v2-hero-main")) return; homeV2TouchStartX = event.changedTouches[0]?.clientX || 0; }, { passive: true });
document.addEventListener("touchend", (event) => { if (event.target.closest("input, textarea, select, option, label, button")) return; if (!event.target.closest(".home-v2-hero-main")) return; const endX = event.changedTouches[0]?.clientX || 0; const delta = endX - homeV2TouchStartX; if (Math.abs(delta) < 44) return; setActiveBanner(state.activeBanner + (delta < 0 ? 1 : -1)); }, { passive: true });
const numericFieldKeys = new Set(["depositAmount", "walletAmount", "qrAmount", "slipAmount", "slipBaht", "slipSatang", "confirmAmount", "withdrawAmount", "shopCreditPoints", "shopCashPoints", "shopCreditAmount", "shopCashAmount", "revenueWithdrawAmount", "wheelExchangeAmount"]);
const authFieldKeys = new Set(["loginPhone", "loginPassword", "loginRemember", "registerPhone", "registerEmail", "registerPassword", "registerConfirmPassword", "registerBank", "registerAccount", "registerName", "registerSource", "registerBonus", "registerAccepted", "otpCode", "telegramOtpCode", "cpPhone", "cpBank", "cpAccount", "cpName", "recoveryIdentifier", "resetPassword1", "resetPassword2", "recoveryCode", "recoveryNewPass1", "recoveryNewPass2", "addBank", "addBankAccount", "addBankName"]);
// Fields that must keep the cursor / focus while typing (like a normal online
// form). Typing here updates state silently — NO full re-render — so the input
// is never rebuilt and the caret never jumps. Their preview/buttons don't need
// to react on every keystroke, so this is safe.
const noRerenderFieldKeys = new Set(["slipAmount", "slipBaht", "slipSatang", "slipTime", "promptpayAmount"]);
// Bank/date <select> + date fields whose new value is already shown natively by
// the control and that nothing else in the form reacts to. Changing them used to
// trigger a full overlay re-render, which rebuilt the whole modal and made it
// visibly jump/scroll to the top ("พิมพ์เด้ง"). We now skip the re-render for
// these and just drop their inline validation message in place.
const noRerenderChangeKeys = new Set(["slipOwnBank", "slipTargetBank", "confirmOwnBank", "confirmTargetBank", "confirmDate", "promptpaySourceBank"]);
// Remove the inline `<div class="validation">` tied to a <select>/date control
// without a full re-render. The node sits as a sibling a level or two above the
// control depending on the field markup, so walk a few ancestors to find it.
function removeFieldValidationNode(target) {
  let node = target.closest(".select-shell") || target.closest("div");
  for (let depth = 0; depth < 3 && node; depth++) {
    const sibling = node.nextElementSibling;
    if (sibling && sibling.classList && sibling.classList.contains("validation")) { sibling.remove(); return; }
    node = node.parentElement;
  }
}
function sanitizeAmountValue(value) { const clean = String(value || "").replace(/[^\d.]/g, ""); const parts = clean.split("."); return parts.length > 1 ? `${parts[0]}.${parts.slice(1).join("")}` : clean; }
function fieldValue(target, key) {
  if (target.type === "checkbox") return target.checked;
  if (target.type === "radio") return target.value;
  const value = numericFieldKeys.has(key) ? sanitizeAmountValue(target.value) : target.value;
  if (value !== target.value) target.value = value;
  return value;
}
function clearFieldValidation(target) {
  const fieldBlock = target.closest(".auth-form-grid > div, .auth-panel > div, .auth-accept-row");
  if (fieldBlock) fieldBlock.querySelectorAll(".validation").forEach((item) => item.remove());
  const panel = target.closest(".auth-modal-panel");
  if (panel) panel.querySelectorAll(".auth-error-summary").forEach((item) => item.remove());
  // Slip fields render their <div class="validation"> as a SIBLING right after
  // the input's wrapper div, so also drop the sibling error node (if any) while
  // typing — without this the caret-preserving path can't clear the message.
  const wrap = target.closest("div");
  const sibling = wrap && wrap.nextElementSibling;
  if (sibling && sibling.classList && sibling.classList.contains("validation")) sibling.remove();
}
function clearFieldError(key) {
  const registerMap = { registerPhone: "phone", registerEmail: "email", registerPassword: "password", registerConfirmPassword: "confirmPassword", registerBank: "bank", registerAccount: "account", registerName: "name", registerSource: "source", registerAccepted: "accepted" };
  const loginMap = { loginPhone: "phone", loginPassword: "password" };
  if (registerMap[key]) state.errors.register[registerMap[key]] = "";
  if (loginMap[key]) { state.errors.login[loginMap[key]] = ""; state.errors.login.api = ""; }
  if (key === "depositAmount") state.errors.depositAmount = "";
  if (key === "walletAmount") state.errors.walletAmount = "";
  if (key === "qrPayment" || key === "qrAccount" || key === "qrAmount") state.errors.qr = "";
  if (key === "slipAmount" || key === "slipBaht" || key === "slipSatang") state.errors.slip.amount = "";
  if (key === "slipTime") state.errors.slip.time = "";
  if (key === "giftCode") { state.errors.gift = ""; state.giftCheckResult = null; }
  if (key === "confirmAmount") state.errors.confirm.amount = "";
  if (key === "couponCode") { state.errors.coupon = ""; state.couponResult = null; }
  if (key === "withdrawAmount" || key === "withdrawNote") state.errors.withdraw = "";
  if (key === "shopCreditPoints") state.errors.shopCredit = "";
  if (key === "shopCashPoints") state.errors.shopCash = "";
}
function updateFieldFromEvent(target, key) {
  const value = fieldValue(target, key);
  if (key === "search") state.search = value;
  else if (key === "providerViewSearch") state.providerViewSearch = value;
  else if (key === "promptpayAmount") state.promptpayAmount = value;
  else if (key === "promptpaySourceBank") state.promptpaySourceBank = value;
  else state.form[key] = value;
  if (key === "registerBonus") updateAuthRadioState(target);
  if (key === "promotionSelect") selectPromotionMock(value);
  if (key === "withdrawAccount") {
    const account = depositData().withdrawAccounts.find((item) => `${item.bank} / ${item.owner} / ${item.masked}` === value);
    if (account) state.selectedWithdrawAccount = account.id;
  }
  clearFieldError(key);
  if (authFieldKeys.has(key) || noRerenderFieldKeys.has(key)) clearFieldValidation(target);
  return value;
}
// Enable/disable the PromptPay "create" button live as the member types the
// amount — WITHOUT a full re-render (which would jump the caret). So the button
// turns green from the first digit instead of only after blurring the field.
function syncPromptpayCreateButton() {
  const btn = document.querySelector('[data-action="ppqr-create"]');
  if (!btn) return;
  const ok = Number(state.promptpayAmount || "0") > 0 && !state.promptpayCreating;
  btn.disabled = !ok;
  btn.classList.toggle("auth-submit", ok);
  btn.classList.toggle("disabled-btn", !ok);
  // reflect the active quick-chip too
  document.querySelectorAll('[data-action="ppqr-amount"]').forEach((chip) => {
    chip.classList.toggle("active", chip.getAttribute("data-value") === String(state.promptpayAmount || ""));
  });
}
document.addEventListener("input", (event) => {
  const target = event.target;
  const key = target.getAttribute("data-field");
  if (!key) return;
  const value = updateFieldFromEvent(target, key);
  if (key === "promptpayAmount") syncPromptpayCreateButton();
  if (key === "musicType") addToast(`เปลี่ยนเพลงเป็น ${value}`);
  // Skip the full re-render for auth fields AND for the slip amount/time fields
  // so the caret stays put while the member types (normal online-form feel).
  // <select>/date controls fire `input` too — skip them here so they don't
  // bounce the modal (their `change` handler does the in-place cleanup instead).
  if (!authFieldKeys.has(key) && !noRerenderFieldKeys.has(key) && !noRerenderChangeKeys.has(key)) render();
});

// When an input/select gains focus (mobile keyboard opens), scroll it into
// view so the on-screen keyboard doesn't cover it. Runs a moment later so the
// keyboard has started to open first.
document.addEventListener("focusin", (event) => {
  const target = event.target;
  if (!target || !(target.matches && target.matches("input, select, textarea"))) return;
  setTimeout(() => {
    try {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (_e) {
      /* older browsers */
    }
  }, 250);
});
document.addEventListener("change", (event) => {
  const target = event.target;
  const key = target.getAttribute("data-field");
  if (!key) return;
  updateFieldFromEvent(target, key);
  if (key === "slipOwnBank") state.errors.slip.ownBank = "";
  if (key === "slipTargetBank") state.errors.slip.targetBank = "";
  if (key === "confirmOwnBank") state.errors.confirm.ownBank = "";
  if (key === "confirmTargetBank") state.errors.confirm.targetBank = "";
  if (key === "confirmDate") state.errors.confirm.date = "";
  if (authFieldKeys.has(key)) return;
  // Bank/date selects already show their chosen value and nothing else in the
  // form depends on it — skip the full overlay rebuild (which makes the modal
  // jump) and just remove the inline validation message in place. Invalidate the
  // overlay cache so any later render stays consistent with the mutated DOM.
  if (noRerenderChangeKeys.has(key)) { removeFieldValidationNode(target); _lastOverlayHtml = ""; return; }
  render();
});
document.addEventListener("keydown", (event) => { if (event.key !== "Escape") return; if (state.sharePopupOpen) { state.sharePopupOpen = false; render(); return; } if (state.drawerOpen) { closeDrawer(); return; } if (state.activeModal) { if (hasModalParent()) return; closeModal(); return; } if (state.newsOpen) { state.newsOpen = false; render(); } });
window.addEventListener("hashchange", () => {
  // Keep the lobby view in sync with the URL hash (browser back/forward).
  const cat = lobbyCategoryFromHash();
  if (cat && state.lobbyCategory !== cat) {
    state.activeCategory = cat;
    state.lobbyCategory = cat;
    state.lobbyLimit = 60;
  } else if (!cat && state.lobbyCategory && location.hash !== "#/playgame") {
    state.lobbyCategory = null;
  }
  render();
});
window.addEventListener("resize", () => { if (isHomeV2() && !skipNonEssentialAutoRefresh()) render(); });
// Parse a reset-password deep link: #/reset-password?token=...&uid=...
function resetPasswordFromHash() {
  const hash = String(location.hash || "");
  if (!hash.startsWith("#/reset-password")) return null;
  const q = hash.split("?")[1] || "";
  const params = new URLSearchParams(q);
  const token = params.get("token");
  const uid = params.get("uid");
  if (!token || !uid) return null;
  return { token, uid };
}

// Parse a Telegram one-tap login link: #/tg-login?sid=...&code=...
// Sent by the bot to the user who pressed START, so it can auto-verify the OTP
// without the member typing the code by hand.
function tgLoginFromHash() {
  const hash = String(location.hash || "");
  if (!hash.startsWith("#/tg-login")) return null;
  const q = hash.split("?")[1] || "";
  const params = new URLSearchParams(q);
  const sid = params.get("sid");
  const code = params.get("code");
  if (!sid || !code) return null;
  return { sid, code };
}

// Auto-login from a Telegram tap-back link. Verifies the OTP the bot embedded,
// then logs the member in. Falls through (returns false) on any failure so
// normal init can continue.
async function handleTelegramTapLogin() {
  const tap = tgLoginFromHash();
  if (!tap || state.loggedIn) return false;
  // Clear the deep-link out of the URL so a reload doesn't re-verify a spent code.
  try { window.history.replaceState({}, document.title, location.origin + location.pathname); } catch (_e) {}
  if (telegramOtpPollTimer) clearInterval(telegramOtpPollTimer);
  state.telegramOtp = null;
  try { localStorage.removeItem("pg77_tg_otp"); } catch (_e) {}
  addToast("⏳ กำลังเข้าสู่ระบบด้วย Telegram...");
  try {
    const data = await apiRequest("POST", "/auth/telegram/otp/verify", { sessionId: tap.sid, code: tap.code }, { auth: false });
    await handleTelegramLoginSuccess(data);
    return true;
  } catch (error) {
    addToast("❌ " + (apiErrorMessage(error) || "ลิงก์เข้าสู่ระบบหมดอายุ กรุณาลองใหม่"));
    return false;
  }
}

// Admin "เข้าสู่ระบบแทนสมาชิก": the admin opens /member/#imp_token=<token> in a
// new tab. We consume the token from the hash, store it as the member session,
// and clean the URL so the token isn't left visible / re-usable on reload.
function consumeImpersonateToken() {
  try {
    const hash = String(window.location.hash || "");
    const m = /(?:^#|&)imp_token=([^&]+)/.exec(hash);
    if (!m || !m[1]) return false;
    const token = decodeURIComponent(m[1]);
    if (!token) return false;
    saveAuth(token);
    // Mark THIS tab as an admin-impersonation session (used to show a banner so
    // the operator knows they're viewing as the customer). sessionStorage keeps
    // it per-tab, so a normal member tab is unaffected.
    try { sessionStorage.setItem("pg77_impersonation", "1"); } catch (_e) {}
    // Strip the token from the hash but keep the rest of the app working.
    try {
      const cleaned = hash.replace(/(?:^#|&)imp_token=[^&]*/, "").replace(/^#&/, "#");
      const newHash = cleaned === "#" ? "" : cleaned;
      window.history.replaceState(null, "", location.pathname + location.search + newHash);
    } catch (_e) { /* ignore */ }
    return true;
  } catch (_e) { return false; }
}

// True when the current tab is an admin viewing-as-member (impersonation) tab.
function isImpersonationTab() {
  try { return sessionStorage.getItem("pg77_impersonation") === "1"; } catch (_e) { return false; }
}

// Fixed banner shown ONLY in an impersonation tab, so the operator never
// mistakes it for a real customer session. Injected once, on init.
function applyImpersonationBanner() {
  try {
    if (!isImpersonationTab()) return;
    if (document.getElementById("pg77-impersonation-bar")) return;
    var bar = document.createElement("div");
    bar.id = "pg77-impersonation-bar";
    bar.textContent = "👁️ โหมดแอดมินดูแทนสมาชิก (อ่านข้อมูลลูกค้า) · เซสชันหมดอายุอัตโนมัติใน 30 นาที";
    bar.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:99999;background:#b45309;color:#fff;font-size:13px;font-weight:700;text-align:center;padding:6px 10px;font-family:inherit;box-shadow:0 2px 8px rgba(0,0,0,.3)";
    document.body.appendChild(bar);
  } catch (_e) { /* ignore */ }
}

async function initApp() {
  // Admin impersonation deep link -> log in as that member (troubleshooting).
  consumeImpersonateToken();
  applyImpersonationBanner();
  // Telegram recovery deep link -> show the reset-password page.
  const resetFromHash = resetPasswordFromHash();
  if (resetFromHash) {
    state.resetPassword = resetFromHash;
    render();
    return;
  }
  // Telegram one-tap login link -> auto-verify + log in. On success we stop init
  // early (already logged into the lobby); on failure we continue normally.
  if (tgLoginFromHash()) {
    const ok = await handleTelegramTapLogin();
    if (ok) return;
  }
  // LINE OAuth redirect back to our page (?code&state) -> finish the login.
  // If handled, it logs the member in; we still continue init to load the lobby.
  if (!state.loggedIn) {
    try { await handleLineCallback(); } catch (_e) { /* ignore */ }
  }
  // One-tap LINE login deep link (?login=line or ?line=1). Distribute this URL
  // via the LINE Official Account (rich menu / broadcast) so a member who taps
  // it from inside the LINE app is logged in instantly — LINE already holds
  // their session, so there is no email/password prompt. We auto-start the LINE
  // login unless this same load is already a LINE OAuth callback.
  if (!state.loggedIn) {
    try {
      const q = new URLSearchParams(location.search || "");
      const wantLine = q.get("login") === "line" || q.get("line") === "1";
      const isCallback = Boolean(q.get("code") && q.get("state"));
      if (wantLine && !isCallback) {
        await startLineLogin();
        if (state.loading.lineLogin) return; // redirect to LINE in progress
      }
    } catch (_e) { /* fall through to normal init */ }
  }
  // Restore an in-progress Telegram OTP session (member came back from the
  // Telegram app and our tab reloaded). Only if not already logged in.
  if (!state.loggedIn) {
    try {
      const saved = JSON.parse(localStorage.getItem("pg77_tg_otp") || "null");
      if (saved && saved.sessionId) {
        state.telegramOtp = { ...saved, phase: saved.phase === "expired" ? "start" : (saved.phase || "start") };
        state.activeModal = "telegram-otp";
        setTimeout(() => pollTelegramOtpStatus(), 300);
      }
    } catch (_e) {}
  }
  // Restore an open lobby from the URL hash so a reload stays in the lobby.
  const lobbyFromHash = lobbyCategoryFromHash();
  if (lobbyFromHash) {
    state.activeCategory = lobbyFromHash;
    state.lobbyCategory = lobbyFromHash;
    state.lobbyLimit = 60;
  }
  renderNow();
  // Idle auto-logout (30 min): bind activity listeners once, and start the
  // countdown now if the member is already logged in from a restored session.
  try { bindIdleActivityListeners(); if (state.loggedIn) resetIdleTimer(); } catch (_e) {}
  await checkApiHealth(true);
  loadAuthConfig();
  if (state.loggedIn) loadMemberData(true);
  loadPromotions(true);
  loadCatalog(true);
  loadHelpLinks();
  loadWebAlerts();
  loadSiteConfig();
  loadProfileGates();
  loadAvatars();
  loadRegisterSources();
  loadDepositConfig();
  loadArticles();
  pushAutoResubscribe();
  // Not silent: re-render the home once the admin-picked featured sections load
  // so the home highlight rows reflect the admin's selection.
  loadFeaturedSections();
}

// When the member returns to this tab, just refresh the wallet display. We do
// NOT auto-settle here anymore — pulling credit out of OroPlay on tab focus was
// unreliable and stole the member's in-game credit. Settle happens only via the
// explicit "ดึงเครดิตกลับ" button in the playing-live modal.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state.loggedIn) {
    refreshWalletBalanceOnly().catch(() => {});
  }
});
window.addEventListener("focus", () => {
  if (state.loggedIn) refreshWalletBalanceOnly().catch(() => {});
});

initApp();
