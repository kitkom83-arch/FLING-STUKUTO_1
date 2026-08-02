const { z } = require("zod");
const prisma = require("../config/prisma");
const { success } = require("../utils/response");
const { adminCanAccessSite } = require("../middleware/siteAccess");
const { logAdminAction } = require("../services/adminLog.service");
const secretStore = require("../security/secretStore.service");

const settingSchema = z.object({
  lineUrl: z.string().optional().nullable(),
  telegramUrl: z.string().optional().nullable(),
  customerServiceUrl: z.string().optional().nullable(),
  announcement: z.string().optional().nullable(),
  maintenanceMode: z.boolean().optional(),
  metadata: z.any().optional().nullable(),
  // Set true to ALLOW clearing protected keys (banners/menus/music) on purpose.
  clearProtected: z.boolean().optional(),
});

const themeSchema = z.object({
  logoUrl: z.string().optional().nullable(),
  faviconUrl: z.string().optional().nullable(),
  primaryColor: z.string().optional(),
  secondaryColor: z.string().optional(),
  backgroundColor: z.string().optional(),
  layoutMode: z.string().optional(),
  customCss: z.any().optional().nullable(),
});

const siteBankAccountSchema = z.object({
  type: z.string().min(1),
  bankCode: z.string().min(1),
  bankName: z.string().min(1),
  accountName: z.string().min(1),
  accountNumber: z.string().min(1),
  phone: z.string().optional().nullable(),
  status: z.string().optional(),
  isDefault: z.boolean().optional(),
  metadata: z.any().optional().nullable(),
  showOnWebsite: z.boolean().optional(),
  mockBalance: z.union([z.string(), z.number()]).optional().nullable(),
  mockCapital: z.union([z.string(), z.number()]).optional().nullable(),
  // Deposit handling mode: "manual" (customer transfers, admin tops up by hand)
  // or "auto" (an automated verification exists). Optional instruction note.
  depositMode: z.enum(["manual", "auto"]).optional(),
  depositNote: z.string().max(300).optional().nullable(),
  // Uploaded bank logo (URL from /admin/uploads/image). Shown on the member
  // deposit card + admin table instead of the color+initials fallback.
  logoUrl: z.string().max(500).optional().nullable(),
});

const gameProviderSchema = z.object({
  providerCode: z.string().min(1),
  displayName: z.string().min(1),
  status: z.string().optional(),
  agentCode: z.string().optional().nullable(),
  apiBaseUrl: z.string().optional().nullable(),
  apiKeyEncrypted: z.string().optional().nullable(),
  secretEncrypted: z.string().optional().nullable(),
  callbackPath: z.string().optional().nullable(),
  walletMode: z.string().optional(),
  metadata: z.any().optional().nullable(),
});

const paymentConfigSchema = z.object({
  providerCode: z.string().min(1),
  displayName: z.string().min(1),
  status: z.string().optional(),
  merchantId: z.string().optional().nullable(),
  apiBaseUrl: z.string().optional().nullable(),
  apiKeyEncrypted: z.string().optional().nullable(),
  secretEncrypted: z.string().optional().nullable(),
  callbackPath: z.string().optional().nullable(),
  metadata: z.any().optional().nullable(),
});

function maskSecret(value) {
  return value ? "********" : null;
}

// Encrypt admin-submitted secret fields (apiKeyEncrypted/secretEncrypted) at
// rest via secretStore (AES-256-GCM). The mask "********" means "unchanged" —
// we drop it so the stored value is kept. Empty string clears the secret.
const SECRET_FIELDS = ["apiKeyEncrypted", "secretEncrypted"];
function encryptSecretFields(data) {
  const out = { ...data };
  for (const f of SECRET_FIELDS) {
    if (!(f in out)) continue;
    const v = out[f];
    if (v === "********") { delete out[f]; continue; } // unchanged
    if (v === null || v === "") { out[f] = null; continue; } // cleared
    out[f] = JSON.stringify(secretStore.encrypt(String(v)));
  }
  return out;
}

function maskConfig(config) {
  if (!config) return config;
  return {
    ...config,
    apiKeyEncrypted: maskSecret(config.apiKeyEncrypted),
    secretEncrypted: maskSecret(config.secretEncrypted),
  };
}

async function requireSite(req, siteId) {
  const site = await prisma.site.findUnique({ where: { id: siteId } });
  if (!site) {
    const error = new Error("Site not found");
    error.statusCode = 404;
    throw error;
  }
  if (!(await adminCanAccessSite(req.admin, siteId))) {
    const error = new Error("You do not have access to this site");
    error.statusCode = 403;
    throw error;
  }
  return site;
}

async function listSites(req, res) {
  if (req.admin.role === "super_admin") {
    return success(
      res,
      await prisma.site.findMany({
        include: { domains: true, theme: true, setting: true },
        orderBy: { code: "asc" },
      })
    );
  }

  const accesses = await prisma.adminSiteAccess.findMany({
    where: { adminId: req.admin.id },
    include: { site: { include: { domains: true, theme: true, setting: true } } },
    orderBy: { site: { code: "asc" } },
  });
  return success(res, accesses.map((access) => siteWithAccess(access.site, access)));
}

function siteWithAccess(site, access) {
  return {
    ...site,
    access: {
      role: access.role,
      permissions: access.permissions,
    },
  };
}

async function getSite(req, res) {
  await requireSite(req, req.params.id);
  const site = await prisma.site.findUnique({
    where: { id: req.params.id },
    include: {
      domains: true,
      setting: true,
      theme: true,
      bankAccounts: true,
      gameProviderConfigs: true,
      paymentConfigs: true,
    },
  });
  return success(res, {
    ...site,
    gameProviderConfigs: site.gameProviderConfigs.map(maskConfig),
    paymentConfigs: site.paymentConfigs.map(maskConfig),
  });
}

async function currentConfig(req, res) {
  req.params.id = req.siteId;
  return getSite(req, res);
}

// Keys inside metadata that hold uploaded content (banners/logos/menus/music).
// We NEVER let a save overwrite an existing non-empty value with an empty one —
// this prevents the "banner disappeared" bug where the admin panel POSTs a
// metadata blob before these arrays finished loading.
const PROTECTED_METADATA_KEYS = ["banners", "menus", "music", "vendorLogos", "vendorCovers"];

function isEmptyValue(v) {
  if (v == null) return true;
  if (Array.isArray(v)) return v.length === 0 || v.every((x) => !x || (typeof x === "object" && Object.values(x).every((f) => f === "" || f == null)));
  if (typeof v === "object") return Object.keys(v).length === 0;
  return String(v).trim() === "";
}

// Merge the incoming metadata over the existing one, but keep the old value for
// any PROTECTED key that the caller left empty/blank (guard against clobbering).
// When allowClear is true the guard is bypassed (deliberate removal).
function mergeSettingsMetadata(existing, incoming, allowClear = false) {
  const base = existing && typeof existing === "object" && !Array.isArray(existing) ? { ...existing } : {};
  const next = incoming && typeof incoming === "object" && !Array.isArray(incoming) ? { ...incoming } : {};
  const merged = { ...base, ...next };
  if (allowClear) return merged;
  for (const key of PROTECTED_METADATA_KEYS) {
    // If the incoming save blanked a protected key that used to have content,
    // restore the previous value instead of wiping it.
    if (key in next && isEmptyValue(next[key]) && !isEmptyValue(base[key])) {
      merged[key] = base[key];
    }
  }
  return merged;
}

async function updateSettings(req, res) {
  const site = await requireSite(req, req.params.id);
  const data = settingSchema.parse(req.body);
  const allowClear = data.clearProtected === true;
  delete data.clearProtected; // not a DB column
  const before = await prisma.siteSetting.findUnique({ where: { siteId: site.id } });
  // Deep-merge metadata (protecting banners/logos/menus/music from being wiped).
  if (data.metadata !== undefined) {
    data.metadata = mergeSettingsMetadata(before && before.metadata, data.metadata, allowClear);
  }
  const after = await prisma.siteSetting.upsert({
    where: { siteId: site.id },
    update: data,
    create: { siteId: site.id, ...data },
  });
  await logAdminAction({
    admin: req.admin,
    action: "site.settings.update",
    targetType: "site_setting",
    targetId: after.id,
    before,
    after,
    req,
    siteId: site.id,
  });
  return success(res, after);
}

async function updateTheme(req, res) {
  const site = await requireSite(req, req.params.id);
  const data = themeSchema.parse(req.body);
  const before = await prisma.siteTheme.findUnique({ where: { siteId: site.id } });
  // Guard: don't wipe an existing logo when the caller sends an empty logoUrl.
  if ("logoUrl" in data && isEmptyValue(data.logoUrl) && before && !isEmptyValue(before.logoUrl)) {
    delete data.logoUrl;
  }
  const after = await prisma.siteTheme.upsert({
    where: { siteId: site.id },
    update: data,
    create: { siteId: site.id, ...data },
  });
  await logAdminAction({
    admin: req.admin,
    action: "site.theme.update",
    targetType: "site_theme",
    targetId: after.id,
    before,
    after,
    req,
    siteId: site.id,
  });
  return success(res, after);
}

async function listBankAccounts(req, res) {
  const site = await requireSite(req, req.params.id);
  return success(res, await prisma.siteBankAccount.findMany({ where: { siteId: site.id }, orderBy: { createdAt: "asc" } }));
}

function decimalString(value, fieldName) {
  if (value === undefined || value === null || value === "") return undefined;
  const normalized = String(value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized) || !Number.isFinite(Number(normalized))) {
    const error = new Error(`${fieldName} must be a non-negative decimal string`);
    error.statusCode = 400;
    throw error;
  }
  return Number(normalized).toFixed(2);
}

function normalizeMetadata(metadata) {
  return metadata && typeof metadata === "object" && !Array.isArray(metadata) ? { ...metadata } : {};
}

function buildBankAccountData(data, existingMetadata = {}) {
  const { showOnWebsite, mockBalance, mockCapital, depositMode, depositNote, logoUrl, metadata, ...modelData } = data;
  const nextMetadata = {
    ...normalizeMetadata(existingMetadata),
    ...normalizeMetadata(metadata),
  };

  if (showOnWebsite !== undefined) nextMetadata.showOnWebsite = showOnWebsite;
  if (depositMode !== undefined) nextMetadata.depositMode = depositMode === "auto" ? "auto" : "manual";
  if (depositNote !== undefined) nextMetadata.depositNote = depositNote == null ? "" : String(depositNote).slice(0, 300);
  if (logoUrl !== undefined) nextMetadata.logoUrl = logoUrl == null ? "" : String(logoUrl).slice(0, 500);
  const balance = decimalString(mockBalance, "mockBalance");
  const capital = decimalString(mockCapital, "mockCapital");
  if (balance !== undefined) nextMetadata.mockBalance = balance;
  if (capital !== undefined) nextMetadata.mockCapital = capital;

  if (Object.keys(nextMetadata).length > 0) modelData.metadata = nextMetadata;
  return modelData;
}

async function createBankAccount(req, res) {
  const site = await requireSite(req, req.params.id);
  const data = siteBankAccountSchema.parse(req.body);
  const after = await prisma.siteBankAccount.create({ data: { siteId: site.id, ...buildBankAccountData(data) } });
  await logAdminAction({ admin: req.admin, action: "site.bank_account.create", targetType: "site_bank_account", targetId: after.id, after, req, siteId: site.id });
  return success(res, after, 201);
}

async function updateBankAccount(req, res) {
  const site = await requireSite(req, req.params.id);
  const data = siteBankAccountSchema.partial().parse(req.body);
  const before = await prisma.siteBankAccount.findFirst({ where: { id: req.params.bankAccountId, siteId: site.id } });
  if (!before) throwNotFound("Site bank account not found");
  const after = await prisma.siteBankAccount.update({
    where: { id: before.id },
    data: buildBankAccountData(data, before.metadata),
  });
  await logAdminAction({ admin: req.admin, action: "site.bank_account.update", targetType: "site_bank_account", targetId: after.id, before, after, req, siteId: site.id });
  return success(res, after);
}

async function disableBankAccount(req, res) {
  const site = await requireSite(req, req.params.id);
  const before = await prisma.siteBankAccount.findFirst({ where: { id: req.params.bankAccountId, siteId: site.id } });
  if (!before) throwNotFound("Site bank account not found");
  const after = await prisma.siteBankAccount.update({
    where: { id: before.id },
    data: {
      status: "disabled",
      isDefault: false,
      metadata: {
        ...normalizeMetadata(before.metadata),
        showOnWebsite: false,
        disabledAt: new Date().toISOString(),
        safeDelete: true,
      },
    },
  });
  await logAdminAction({
    admin: req.admin,
    action: "site.bank_account.disable",
    targetType: "site_bank_account",
    targetId: after.id,
    before,
    after,
    req,
    siteId: site.id,
  });
  return success(res, after);
}

async function listGameProviders(req, res) {
  const site = await requireSite(req, req.params.id);
  const rows = await prisma.siteGameProviderConfig.findMany({ where: { siteId: site.id }, orderBy: { providerCode: "asc" } });
  return success(res, rows.map(maskConfig));
}

async function createGameProvider(req, res) {
  const site = await requireSite(req, req.params.id);
  const data = encryptSecretFields(gameProviderSchema.parse(req.body));
  const after = await prisma.siteGameProviderConfig.create({ data: { siteId: site.id, ...data } });
  await logAdminAction({ admin: req.admin, action: "site.game_provider.create", targetType: "site_game_provider_config", targetId: after.id, after: maskConfig(after), req, siteId: site.id });
  return success(res, maskConfig(after), 201);
}

async function updateGameProvider(req, res) {
  const site = await requireSite(req, req.params.id);
  const data = gameProviderSchema.partial().parse(req.body);
  const before = await prisma.siteGameProviderConfig.findFirst({ where: { id: req.params.configId, siteId: site.id } });
  if (!before) throwNotFound("Site game provider config not found");
  const after = await prisma.siteGameProviderConfig.update({ where: { id: before.id }, data: encryptSecretFields(data) });
  await logAdminAction({ admin: req.admin, action: "site.game_provider.update", targetType: "site_game_provider_config", targetId: after.id, before: maskConfig(before), after: maskConfig(after), req, siteId: site.id });
  return success(res, maskConfig(after));
}

async function listPaymentConfigs(req, res) {
  const site = await requireSite(req, req.params.id);
  const rows = await prisma.sitePaymentConfig.findMany({ where: { siteId: site.id }, orderBy: { providerCode: "asc" } });
  return success(res, rows.map(maskConfig));
}

async function createPaymentConfig(req, res) {
  const site = await requireSite(req, req.params.id);
  const data = paymentConfigSchema.parse(req.body);
  const after = await prisma.sitePaymentConfig.create({ data: { siteId: site.id, ...data } });
  await logAdminAction({ admin: req.admin, action: "site.payment_config.create", targetType: "site_payment_config", targetId: after.id, after: maskConfig(after), req, siteId: site.id });
  return success(res, maskConfig(after), 201);
}

async function updatePaymentConfig(req, res) {
  const site = await requireSite(req, req.params.id);
  const data = paymentConfigSchema.partial().parse(req.body);
  const before = await prisma.sitePaymentConfig.findFirst({ where: { id: req.params.configId, siteId: site.id } });
  if (!before) throwNotFound("Site payment config not found");
  const after = await prisma.sitePaymentConfig.update({ where: { id: before.id }, data });
  await logAdminAction({ admin: req.admin, action: "site.payment_config.update", targetType: "site_payment_config", targetId: after.id, before: maskConfig(before), after: maskConfig(after), req, siteId: site.id });
  return success(res, maskConfig(after));
}

function throwNotFound(message) {
  const error = new Error(message);
  error.statusCode = 404;
  throw error;
}

// SENIOR AGENT overview: every "system" (Site) the admin can access, each with a
// rolled-up summary (members / deposits / withdrawals / wallet / pending). This
// is the multi-system dashboard for running 2-5 brands from one place. Each Site
// is fully isolated (users/wallet/deposits keyed by siteId), so numbers never mix.
async function seniorOverview(req, res) {
  // Which sites can this admin see? super_admin = all, else its granted sites.
  let sites;
  if (req.admin.role === "super_admin") {
    sites = await prisma.site.findMany({ orderBy: { code: "asc" }, include: { setting: true } });
  } else {
    const accesses = await prisma.adminSiteAccess.findMany({
      where: { adminId: req.admin.id },
      include: { site: { include: { setting: true } } },
      orderBy: { site: { code: "asc" } },
    });
    sites = accesses.map((a) => a.site).filter(Boolean);
  }

  // Optional time window: ?days=N restricts deposit/withdraw/bonus/new-member
  // aggregates to the last N days. Omitted / 0 = all-time. walletBalance +
  // member totals are always the current snapshot.
  const days = Math.max(0, Math.min(365, Number.parseInt(req.query.days, 10) || 0));
  const since = days > 0 ? new Date(Date.now() - days * 24 * 60 * 60 * 1000) : null;
  const createdFilter = since ? { createdAt: { gte: since } } : {};

  const APPROVED_DEPOSIT = ["approved", "auto_approved", "success", "completed"];
  const PAID_WITHDRAW = ["approved", "paid"];

  const rows = await Promise.all(
    sites.map(async (site) => {
      const sid = site.id;
      const [
        memberTotal,
        memberActive,
        newMembers,
        depositAgg,
        withdrawAgg,
        bonusAgg,
        walletAgg,
        pendingDeposits,
        pendingWithdrawals,
      ] = await Promise.all([
        prisma.user.count({ where: { siteId: sid } }),
        prisma.user.count({ where: { siteId: sid, status: "active" } }),
        prisma.user.count({ where: { siteId: sid, ...createdFilter } }),
        prisma.depositTransaction.aggregate({ where: { siteId: sid, status: { in: APPROVED_DEPOSIT }, ...createdFilter }, _sum: { amount: true } }),
        prisma.withdrawTransaction.aggregate({ where: { siteId: sid, status: { in: PAID_WITHDRAW }, ...createdFilter }, _sum: { amount: true } }),
        prisma.walletLedger.aggregate({ where: { siteId: sid, type: "bonus", ...createdFilter }, _sum: { amount: true } }).catch(() => ({ _sum: { amount: null } })),
        prisma.walletAccount.aggregate({ where: { siteId: sid }, _sum: { balance: true } }),
        prisma.depositTransaction.count({ where: { siteId: sid, status: { in: ["pending", "checking"] } } }),
        prisma.withdrawTransaction.count({ where: { siteId: sid, status: "pending" } }),
      ]);
      const num = (v) => (v == null ? 0 : Number(v));
      const deposit = num(depositAgg._sum.amount);
      const withdraw = num(withdrawAgg._sum.amount);
      const bonus = num(bonusAgg && bonusAgg._sum && bonusAgg._sum.amount);
      const houseProfit = deposit - withdraw;
      const dec = (n) => n.toFixed(2);
      return {
        id: site.id,
        code: site.code,
        name: site.name,
        brandName: site.brandName,
        status: site.status,
        maintenanceMode: !!(site.setting && site.setting.maintenanceMode),
        memberTotal,
        memberActive,
        newMembers,
        totalDeposit: dec(deposit),
        totalWithdraw: dec(withdraw),
        totalBonus: dec(bonus),
        houseProfit: dec(houseProfit),
        walletBalance: dec(num(walletAgg._sum.balance)),
        pendingDeposits,
        pendingWithdrawals,
      };
    })
  );

  return success(res, { count: rows.length, days, systems: rows });
}

/* ==========================================================================
 * SENIOR CONTROL — a control layer OVER the child systems (Sites) for the
 * network owner ("ซีเนีย"). It never touches the member/child-admin surfaces.
 * A "สาย" (line) = one Site. Config lives in SiteSetting.metadata.seniorControl
 * (JSON) so NO migration is needed. Three concerns:
 *   1) win/lose per system (turnover / player-win / house-profit)
 *   2) billing: a % rate per line-type (game/sms/payment) -> a computed bill
 *   3) open/close: lock a system (e.g. overdue) via a metadata flag.
 * ========================================================================== */

async function resolveAdminSites(admin, { withSetting = true } = {}) {
  if (admin.role === "super_admin") {
    return prisma.site.findMany({ orderBy: { code: "asc" }, include: { setting: withSetting } });
  }
  const accesses = await prisma.adminSiteAccess.findMany({
    where: { adminId: admin.id },
    include: { site: { include: { setting: withSetting } } },
    orderBy: { site: { code: "asc" } },
  });
  return accesses.map((a) => a.site).filter(Boolean);
}

function readSeniorControl(setting) {
  const meta = (setting && setting.metadata && typeof setting.metadata === "object") ? setting.metadata : {};
  const sc = (meta.seniorControl && typeof meta.seniorControl === "object") ? meta.seniorControl : {};
  const billing = (sc.billing && typeof sc.billing === "object") ? sc.billing : {};
  return {
    lineType: typeof sc.lineType === "string" ? sc.lineType : "game", // game|sms|payment|mixed
    billing: {
      ratePercent: Number(billing.ratePercent) || 0,
      basis: typeof billing.basis === "string" ? billing.basis : "profit", // profit|turnover|deposit|withdraw
      note: typeof billing.note === "string" ? billing.note : "",
    },
    locked: !!sc.locked,
    lockReason: typeof sc.lockReason === "string" ? sc.lockReason : "",
  };
}

// GET /admin/senior/control?days=N — per-system win/lose + computed bill + lock state.
async function seniorControl(req, res) {
  const sites = await resolveAdminSites(req.admin);
  const days = Math.max(0, Math.min(365, Number.parseInt(req.query.days, 10) || 30));
  const since = days > 0 ? new Date(Date.now() - days * 24 * 60 * 60 * 1000) : null;
  const playedFilter = since ? { playedAt: { gte: since } } : {};
  const createdFilter = since ? { createdAt: { gte: since } } : {};
  const APPROVED_DEPOSIT = ["approved", "auto_approved", "success", "completed"];
  const PAID_WITHDRAW = ["approved", "paid"];

  const rows = await Promise.all(
    sites.map(async (site) => {
      const sid = site.id;
      const cfg = readSeniorControl(site.setting);
      const [betAgg, depositAgg, withdrawAgg] = await Promise.all([
        prisma.gameBetHistoryMock.aggregate({ where: { siteId: sid, ...playedFilter }, _sum: { betAmount: true, winAmount: true, profitAmount: true } }),
        prisma.depositTransaction.aggregate({ where: { siteId: sid, status: { in: APPROVED_DEPOSIT }, ...createdFilter }, _sum: { amount: true } }),
        prisma.withdrawTransaction.aggregate({ where: { siteId: sid, status: { in: PAID_WITHDRAW }, ...createdFilter }, _sum: { amount: true } }),
      ]);
      const n = (v) => (v == null ? 0 : Number(v));
      const turnover = n(betAgg._sum.betAmount);
      const playerWin = n(betAgg._sum.winAmount);
      const houseProfit = n(betAgg._sum.profitAmount);
      const deposit = n(depositAgg._sum.amount);
      const withdraw = n(withdrawAgg._sum.amount);
      const basisValue =
        cfg.billing.basis === "turnover" ? turnover
          : cfg.billing.basis === "deposit" ? deposit
            : cfg.billing.basis === "withdraw" ? withdraw
              : houseProfit;
      const billAmount = Math.max(0, basisValue) * (cfg.billing.ratePercent / 100);
      const dec = (x) => Number(x).toFixed(2);
      return {
        id: site.id,
        code: site.code,
        name: site.name,
        brandName: site.brandName,
        status: site.status,
        maintenanceMode: !!(site.setting && site.setting.maintenanceMode),
        lineType: cfg.lineType,
        locked: cfg.locked,
        lockReason: cfg.lockReason,
        turnover: dec(turnover),
        playerWin: dec(playerWin),
        houseProfit: dec(houseProfit),
        deposit: dec(deposit),
        withdraw: dec(withdraw),
        billBasis: cfg.billing.basis,
        billRatePercent: cfg.billing.ratePercent,
        billBasisValue: dec(basisValue),
        billAmount: dec(billAmount),
        billNote: cfg.billing.note,
      };
    })
  );

  const t = rows.reduce((a, r) => {
    a.turnover += Number(r.turnover); a.playerWin += Number(r.playerWin); a.houseProfit += Number(r.houseProfit);
    a.deposit += Number(r.deposit); a.withdraw += Number(r.withdraw); a.bill += Number(r.billAmount);
    if (r.locked) a.locked += 1;
    return a;
  }, { turnover: 0, playerWin: 0, houseProfit: 0, deposit: 0, withdraw: 0, bill: 0, locked: 0 });
  const dec = (x) => Number(x).toFixed(2);

  return success(res, {
    days,
    count: rows.length,
    systems: rows,
    totals: {
      turnover: dec(t.turnover), playerWin: dec(t.playerWin), houseProfit: dec(t.houseProfit),
      deposit: dec(t.deposit), withdraw: dec(t.withdraw), bill: dec(t.bill), lockedCount: t.locked,
    },
  });
}

const seniorBillingSchema = z.object({
  lineType: z.enum(["game", "sms", "payment", "mixed"]).optional(),
  ratePercent: z.coerce.number().min(0).max(100).optional(),
  basis: z.enum(["profit", "turnover", "deposit", "withdraw"]).optional(),
  note: z.string().max(500).optional().nullable(),
});

// POST /admin/senior/sites/:siteId/billing — set the senior billing config for a line.
async function setSeniorBilling(req, res) {
  const { siteId } = req.params;
  const body = seniorBillingSchema.parse(req.body || {});
  const site = await prisma.site.findUnique({ where: { id: siteId }, include: { setting: true } });
  if (!site) return res.status(404).json({ success: false, message: "ไม่พบระบบ (site)" });

  const meta = (site.setting && site.setting.metadata && typeof site.setting.metadata === "object")
    ? JSON.parse(JSON.stringify(site.setting.metadata)) : {};
  const cur = readSeniorControl(site.setting);
  meta.seniorControl = {
    lineType: body.lineType != null ? body.lineType : cur.lineType,
    locked: cur.locked,
    lockReason: cur.lockReason,
    billing: {
      ratePercent: body.ratePercent != null ? body.ratePercent : cur.billing.ratePercent,
      basis: body.basis != null ? body.basis : cur.billing.basis,
      note: body.note != null ? String(body.note) : cur.billing.note,
    },
  };
  await prisma.siteSetting.upsert({
    where: { siteId: site.id },
    update: { metadata: meta },
    create: { siteId: site.id, metadata: meta },
  });
  await logAdminAction({
    siteId: req.admin.siteId || site.id, adminId: req.admin.id,
    action: "senior.billing.update", targetType: "site", targetId: site.id,
    metadata: { lineType: meta.seniorControl.lineType, billing: meta.seniorControl.billing },
  }).catch(() => {});
  return success(res, { siteId: site.id, seniorControl: meta.seniorControl });
}

const seniorLockSchema = z.object({
  locked: z.boolean(),
  reason: z.string().max(500).optional().nullable(),
});

// POST /admin/senior/sites/:siteId/lock — lock/unlock a system (e.g. overdue).
async function setSeniorLock(req, res) {
  const { siteId } = req.params;
  const body = seniorLockSchema.parse(req.body || {});
  const site = await prisma.site.findUnique({ where: { id: siteId }, include: { setting: true } });
  if (!site) return res.status(404).json({ success: false, message: "ไม่พบระบบ (site)" });

  const meta = (site.setting && site.setting.metadata && typeof site.setting.metadata === "object")
    ? JSON.parse(JSON.stringify(site.setting.metadata)) : {};
  const cur = readSeniorControl(site.setting);
  meta.seniorControl = {
    lineType: cur.lineType,
    locked: body.locked,
    lockReason: body.locked ? String(body.reason || "") : "",
    billing: cur.billing,
  };
  await prisma.siteSetting.upsert({
    where: { siteId: site.id },
    update: { metadata: meta },
    create: { siteId: site.id, metadata: meta },
  });
  await logAdminAction({
    siteId: req.admin.siteId || site.id, adminId: req.admin.id,
    action: body.locked ? "senior.system.lock" : "senior.system.unlock",
    targetType: "site", targetId: site.id, metadata: { reason: meta.seniorControl.lockReason },
  }).catch(() => {});
  return success(res, { siteId: site.id, locked: meta.seniorControl.locked, lockReason: meta.seniorControl.lockReason });
}

/* ---- Central Wallet (ถังกลาง) — senior holds a pool + pays credit to child sites ----
 * Balance + ledger live in the SENIOR site's SiteSetting.metadata.seniorControl.
 * centralWallet {balance, ledger:[{at,type,amount,toSiteId,toSiteCode,note,by}]}.
 * type: topup (add to pool) | transfer (pay OUT to a child site). NO migration.
 * The senior site = the admin's own site (req.admin.siteId) — the instance where
 * SENIOR_ENABLED is on. */
function readCentralWallet(setting) {
  const meta = (setting && setting.metadata && typeof setting.metadata === "object") ? setting.metadata : {};
  const sc = (meta.seniorControl && typeof meta.seniorControl === "object") ? meta.seniorControl : {};
  const cw = (sc.centralWallet && typeof sc.centralWallet === "object") ? sc.centralWallet : {};
  return {
    balance: Number(cw.balance) || 0,
    ledger: Array.isArray(cw.ledger) ? cw.ledger : [],
  };
}

async function seniorSiteId(req) {
  // The senior pool sits on the admin's own site; fall back to the first site.
  if (req.admin && req.admin.siteId) return req.admin.siteId;
  const first = await prisma.site.findFirst({ orderBy: { code: "asc" }, select: { id: true } });
  return first ? first.id : null;
}

async function writeCentralWallet(siteId, next) {
  const site = await prisma.site.findUnique({ where: { id: siteId }, include: { setting: true } });
  const meta = (site && site.setting && site.setting.metadata && typeof site.setting.metadata === "object")
    ? JSON.parse(JSON.stringify(site.setting.metadata)) : {};
  if (!meta.seniorControl || typeof meta.seniorControl !== "object") meta.seniorControl = {};
  meta.seniorControl.centralWallet = next;
  await prisma.siteSetting.upsert({
    where: { siteId },
    update: { metadata: meta },
    create: { siteId, metadata: meta },
  });
}

// A child site's CREDIT POOL — the balance it received FROM the senior central
// wallet. Stored in the CHILD site's metadata.seniorControl.creditPool
// {balance, ledger:[{at,type(receive),amount,fromSiteCode,note,by}]}. NO migration.
function readCreditPool(setting) {
  const meta = (setting && setting.metadata && typeof setting.metadata === "object") ? setting.metadata : {};
  const sc = (meta.seniorControl && typeof meta.seniorControl === "object") ? meta.seniorControl : {};
  const cp = (sc.creditPool && typeof sc.creditPool === "object") ? sc.creditPool : {};
  return { balance: Number(cp.balance) || 0, ledger: Array.isArray(cp.ledger) ? cp.ledger : [] };
}

async function creditChildPool(childSiteId, amount, fromSiteCode, note, by) {
  const child = await prisma.site.findUnique({ where: { id: childSiteId }, include: { setting: true } });
  const meta = (child && child.setting && child.setting.metadata && typeof child.setting.metadata === "object")
    ? JSON.parse(JSON.stringify(child.setting.metadata)) : {};
  if (!meta.seniorControl || typeof meta.seniorControl !== "object") meta.seniorControl = {};
  const pool = readCreditPool(child && child.setting);
  pool.balance = Number((pool.balance + amount).toFixed(2));
  pool.ledger.push({ at: new Date().toISOString(), type: "receive", amount, fromSiteCode: String(fromSiteCode || ""), note: String(note || ""), by: String(by || "") });
  meta.seniorControl.creditPool = pool;
  await prisma.siteSetting.upsert({
    where: { siteId: childSiteId },
    update: { metadata: meta },
    create: { siteId: childSiteId, metadata: meta },
  });
  return pool.balance;
}

// GET /admin/senior/wallet — central pool balance + ledger + child sites to pay.
async function seniorWallet(req, res) {
  const sid = await seniorSiteId(req);
  const site = await prisma.site.findUnique({ where: { id: sid }, include: { setting: true } });
  const cw = readCentralWallet(site && site.setting);
  const children = await resolveAdminSites(req.admin, { withSetting: true });
  const targets = children
    .filter((s) => s.id !== sid)
    .map((s) => ({ id: s.id, code: s.code, name: s.brandName || s.name || s.code, poolBalance: readCreditPool(s.setting).balance.toFixed(2) }));
  return success(res, {
    balance: cw.balance.toFixed(2),
    ledger: cw.ledger.slice(-100).reverse(),
    targets,
  });
}

const topupSchema = z.object({
  amount: z.coerce.number().positive(),
  note: z.string().max(300).optional().nullable(),
});

// POST /admin/senior/wallet/topup — add funds into the central pool.
async function seniorWalletTopup(req, res) {
  const body = topupSchema.parse(req.body || {});
  const sid = await seniorSiteId(req);
  if (!sid) return res.status(404).json({ success: false, message: "ไม่พบไซต์ซีเนีย" });
  const site = await prisma.site.findUnique({ where: { id: sid }, include: { setting: true } });
  const cw = readCentralWallet(site && site.setting);
  cw.balance = Number((cw.balance + body.amount).toFixed(2));
  cw.ledger.push({ at: new Date().toISOString(), type: "topup", amount: body.amount, toSiteId: "", toSiteCode: "", note: String(body.note || ""), by: req.admin.username || req.admin.id });
  await writeCentralWallet(sid, cw);
  await logAdminAction({ siteId: sid, adminId: req.admin.id, action: "senior.wallet.topup", targetType: "site", targetId: sid, metadata: { amount: body.amount, note: body.note || "" } }).catch(() => {});
  return success(res, { balance: cw.balance.toFixed(2) });
}

const transferSchema = z.object({
  toSiteId: z.string().min(1),
  amount: z.coerce.number().positive(),
  note: z.string().max(300).optional().nullable(),
});

// POST /admin/senior/wallet/transfer — pay credit OUT from the central pool to a child site.
async function seniorWalletTransfer(req, res) {
  const body = transferSchema.parse(req.body || {});
  const sid = await seniorSiteId(req);
  if (!sid) return res.status(404).json({ success: false, message: "ไม่พบไซต์ซีเนีย" });
  if (body.toSiteId === sid) return res.status(400).json({ success: false, message: "โอนเข้าตัวเองไม่ได้" });
  const target = await prisma.site.findUnique({ where: { id: body.toSiteId }, select: { id: true, code: true, brandName: true, name: true } });
  if (!target) return res.status(404).json({ success: false, message: "ไม่พบระบบปลายทาง" });
  const site = await prisma.site.findUnique({ where: { id: sid }, include: { setting: true } });
  const cw = readCentralWallet(site && site.setting);
  if (cw.balance < body.amount) return res.status(400).json({ success: false, code: "INSUFFICIENT_CENTRAL_BALANCE", message: "ยอดถังกลางไม่พอ (มี " + cw.balance.toFixed(2) + ")" });
  cw.balance = Number((cw.balance - body.amount).toFixed(2));
  cw.ledger.push({ at: new Date().toISOString(), type: "transfer", amount: body.amount, toSiteId: target.id, toSiteCode: target.code, note: String(body.note || ""), by: req.admin.username || req.admin.id });
  await writeCentralWallet(sid, cw);
  // Credit the CHILD site's own credit pool (real receive on the other side).
  const senderCode = (site && site.code) || "SENIOR";
  const childPoolBalance = await creditChildPool(target.id, body.amount, senderCode, body.note, req.admin.username || req.admin.id);
  await logAdminAction({ siteId: sid, adminId: req.admin.id, action: "senior.wallet.transfer", targetType: "site", targetId: target.id, metadata: { amount: body.amount, toSiteCode: target.code, note: body.note || "" } }).catch(() => {});
  return success(res, { balance: cw.balance.toFixed(2), transferredTo: target.code, amount: body.amount.toFixed(2), childPoolBalance: childPoolBalance.toFixed(2) });
}

// GET /admin/senior/sites/:siteId/credit-pool — a child site's received credit pool.
async function seniorSiteCreditPool(req, res) {
  const { siteId } = req.params;
  const site = await prisma.site.findUnique({ where: { id: siteId }, include: { setting: true } });
  if (!site) return res.status(404).json({ success: false, message: "ไม่พบระบบ" });
  const pool = readCreditPool(site.setting);
  return success(res, { siteId, code: site.code, balance: pool.balance.toFixed(2), ledger: pool.ledger.slice(-100).reverse() });
}

// GET /admin/senior/sites/:siteId/holders — who holds (admins with access to) a system.
async function seniorSiteHolders(req, res) {
  const { siteId } = req.params;
  const accesses = await prisma.adminSiteAccess.findMany({
    where: { siteId },
    include: { admin: { select: { id: true, username: true, role: true, status: true } } },
    orderBy: { createdAt: "asc" },
  });
  const holders = accesses.map((a) => ({
    accessId: a.id,
    adminId: a.adminId,
    username: a.admin ? a.admin.username : "",
    name: a.admin ? a.admin.username : "",
    globalRole: a.admin ? a.admin.role : "",
    siteRole: a.role,
    status: a.admin ? a.admin.status : "",
  }));
  return success(res, { siteId, count: holders.length, holders });
}

/* ---- Bills (ประวัติบิล + mark-paid) — issued invoices per line, on the SENIOR site.
 * Stored in the senior site's metadata.seniorControl.bills[] {id,at,siteId,siteCode,
 * siteName,basis,ratePercent,basisValue,amount,note,status(unpaid|paid),paidAt,paidBy,
 * by}. NO migration. */
function readBills(setting) {
  const meta = (setting && setting.metadata && typeof setting.metadata === "object") ? setting.metadata : {};
  const sc = (meta.seniorControl && typeof meta.seniorControl === "object") ? meta.seniorControl : {};
  return Array.isArray(sc.bills) ? sc.bills : [];
}
async function writeBills(siteId, bills) {
  const site = await prisma.site.findUnique({ where: { id: siteId }, include: { setting: true } });
  const meta = (site && site.setting && site.setting.metadata && typeof site.setting.metadata === "object")
    ? JSON.parse(JSON.stringify(site.setting.metadata)) : {};
  if (!meta.seniorControl || typeof meta.seniorControl !== "object") meta.seniorControl = {};
  meta.seniorControl.bills = bills;
  await prisma.siteSetting.upsert({ where: { siteId }, update: { metadata: meta }, create: { siteId, metadata: meta } });
}

const issueBillSchema = z.object({
  amount: z.coerce.number().min(0),
  basis: z.string().max(30).optional(),
  ratePercent: z.coerce.number().min(0).max(100).optional(),
  basisValue: z.coerce.number().min(0).optional(),
  note: z.string().max(300).optional().nullable(),
  // Billing period (e.g. "2026-07"); defaults to the current month. One UNPAID
  // bill per site+period is allowed (prevents double-billing the same period).
  period: z.string().max(20).optional().nullable(),
  // Days until this bill is due; used for the overdue/auto-lock check.
  dueDays: z.coerce.number().int().min(0).max(365).optional(),
});

function currentPeriodKey() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

// POST /admin/senior/sites/:siteId/bill/issue — snapshot a bill for a child line.
async function seniorIssueBill(req, res) {
  const { siteId } = req.params;
  const body = issueBillSchema.parse(req.body || {});
  const child = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, code: true, brandName: true, name: true } });
  if (!child) return res.status(404).json({ success: false, message: "ไม่พบระบบ" });
  const seniorId = await seniorSiteId(req);
  const seniorSite = await prisma.site.findUnique({ where: { id: seniorId }, include: { setting: true } });
  const bills = readBills(seniorSite && seniorSite.setting);
  const period = String(body.period || currentPeriodKey());
  // Duplicate guard: block if an UNPAID bill for this site+period already exists.
  const dup = bills.filter((b) => b && b.siteId === child.id && b.period === period && b.status !== "paid")[0];
  if (dup) return res.status(409).json({ success: false, code: "BILL_ALREADY_ISSUED", message: "รอบ " + period + " ของ " + child.code + " มีบิลค้างชำระอยู่แล้ว" });
  const dueDays = body.dueDays != null ? Number(body.dueDays) : 7;
  const bill = {
    id: "bill_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    at: new Date().toISOString(),
    period,
    dueAt: new Date(Date.now() + dueDays * 24 * 60 * 60 * 1000).toISOString(),
    siteId: child.id, siteCode: child.code, siteName: child.brandName || child.name || child.code,
    basis: String(body.basis || ""), ratePercent: Number(body.ratePercent) || 0,
    basisValue: Number(body.basisValue) || 0, amount: Number(body.amount) || 0,
    note: String(body.note || ""), status: "unpaid", paidAt: "", paidBy: "",
    by: req.admin.username || req.admin.id,
  };
  bills.push(bill);
  await writeBills(seniorId, bills);
  await logAdminAction({ siteId: seniorId, adminId: req.admin.id, action: "senior.bill.issue", targetType: "site", targetId: child.id, metadata: { amount: bill.amount, siteCode: child.code, period } }).catch(() => {});
  return success(res, { bill });
}

// GET /admin/senior/bills — all issued bills (newest first) + overdue flags.
async function seniorBills(req, res) {
  const seniorId = await seniorSiteId(req);
  const seniorSite = await prisma.site.findUnique({ where: { id: seniorId }, include: { setting: true } });
  const now = Date.now();
  const raw = readBills(seniorSite && seniorSite.setting).slice().reverse();
  let overdueCount = 0;
  const bills = raw.map((b) => {
    const overdue = b.status !== "paid" && b.dueAt && new Date(b.dueAt).getTime() < now;
    if (overdue) overdueCount += 1;
    return Object.assign({}, b, { overdue });
  });
  const totals = bills.reduce((a, b) => {
    a.total += Number(b.amount) || 0;
    if (b.status === "paid") a.paid += Number(b.amount) || 0; else a.unpaid += Number(b.amount) || 0;
    return a;
  }, { total: 0, paid: 0, unpaid: 0 });
  return success(res, { count: bills.length, bills, overdueCount, totals: { total: totals.total.toFixed(2), paid: totals.paid.toFixed(2), unpaid: totals.unpaid.toFixed(2) } });
}

// POST /admin/senior/bills/auto-lock — lock every child site that has an OVERDUE
// unpaid bill (dueAt < now). Returns which sites were locked. On-demand (owner
// clicks the button); could later be a cron. Idempotent (skips already-locked).
async function seniorAutoLockOverdue(req, res) {
  const seniorId = await seniorSiteId(req);
  const seniorSite = await prisma.site.findUnique({ where: { id: seniorId }, include: { setting: true } });
  const now = Date.now();
  const bills = readBills(seniorSite && seniorSite.setting);
  // Distinct child sites with an overdue unpaid bill.
  const overdueSiteIds = {};
  bills.forEach((b) => {
    if (b && b.status !== "paid" && b.dueAt && new Date(b.dueAt).getTime() < now) overdueSiteIds[b.siteId] = b.siteCode || b.siteId;
  });
  const locked = [];
  for (const sid of Object.keys(overdueSiteIds)) {
    const site = await prisma.site.findUnique({ where: { id: sid }, include: { setting: true } });
    if (!site) continue;
    const cur = readSeniorControl(site.setting);
    if (cur.locked) continue; // already locked
    const meta = (site.setting && site.setting.metadata && typeof site.setting.metadata === "object")
      ? JSON.parse(JSON.stringify(site.setting.metadata)) : {};
    if (!meta.seniorControl || typeof meta.seniorControl !== "object") meta.seniorControl = {};
    meta.seniorControl.locked = true;
    meta.seniorControl.lockReason = "ค้างชำระบิลเกินกำหนด (auto-lock)";
    await prisma.siteSetting.upsert({ where: { siteId: sid }, update: { metadata: meta }, create: { siteId: sid, metadata: meta } });
    await logAdminAction({ siteId: seniorId, adminId: req.admin.id, action: "senior.system.autolock", targetType: "site", targetId: sid, metadata: { reason: "overdue bill" } }).catch(() => {});
    locked.push(overdueSiteIds[sid]);
  }
  return success(res, { lockedCount: locked.length, locked });
}

// POST /admin/senior/bills/:billId/mark-paid — mark an issued bill paid.
async function seniorBillMarkPaid(req, res) {
  const { billId } = req.params;
  const seniorId = await seniorSiteId(req);
  const seniorSite = await prisma.site.findUnique({ where: { id: seniorId }, include: { setting: true } });
  const bills = readBills(seniorSite && seniorSite.setting);
  const bill = bills.filter((b) => b && b.id === billId)[0];
  if (!bill) return res.status(404).json({ success: false, message: "ไม่พบบิล" });
  if (bill.status === "paid") return res.status(400).json({ success: false, message: "บิลนี้ชำระแล้ว" });
  bill.status = "paid"; bill.paidAt = new Date().toISOString(); bill.paidBy = req.admin.username || req.admin.id;
  await writeBills(seniorId, bills);
  await logAdminAction({ siteId: seniorId, adminId: req.admin.id, action: "senior.bill.mark_paid", targetType: "site", targetId: bill.siteId, metadata: { billId, amount: bill.amount } }).catch(() => {});
  return success(res, { bill });
}

module.exports = {
  listSites,
  seniorOverview,
  seniorControl,
  setSeniorBilling,
  setSeniorLock,
  seniorSiteHolders,
  seniorWallet,
  seniorWalletTopup,
  seniorWalletTransfer,
  seniorSiteCreditPool,
  seniorIssueBill,
  seniorBills,
  seniorBillMarkPaid,
  seniorAutoLockOverdue,
  getSite,
  currentConfig,
  updateSettings,
  updateTheme,
  listBankAccounts,
  createBankAccount,
  updateBankAccount,
  disableBankAccount,
  listGameProviders,
  createGameProvider,
  updateGameProvider,
  listPaymentConfigs,
  createPaymentConfig,
  updatePaymentConfig,
};
