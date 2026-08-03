const crypto = require("crypto");
const memberRewardWallet = require("./memberRewardWallet.service");
const rankingActivity = require("./rankingActivity.service");
const codeEligibility = require("./codeEligibility.service");

const ACTIVE_STATUSES = new Set(["active"]);
const CAMPAIGN_STATUSES = new Set(["draft", "active", "inactive"]);

function nowIso() {
  return new Date().toISOString();
}

function createId(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}

function error(message, statusCode = 400, details = {}) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.details = details;
  return err;
}

function normalizeCode(value) {
  return String(value || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 48);
}

function normalizeDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw error("Invalid campaign date", 400);
  return date.toISOString();
}

function isExpired(campaign, now = new Date()) {
  return Boolean(campaign.expiresAt && new Date(campaign.expiresAt).getTime() < now.getTime());
}

function hasStarted(campaign, now = new Date()) {
  return !campaign.startsAt || new Date(campaign.startsAt).getTime() <= now.getTime();
}

function normalizeReward(input = {}) {
  const type = String(input.type || "").trim().toLowerCase();
  const metaInput = (input.metadata && typeof input.metadata === "object") ? input.metadata : {};

  // For the "credit" reward type (เครดิตฟรีที่เข้าเครดิตจริง) we accept a few
  // extra settings either nested under reward.metadata or passed on the body/root
  // directly. They control how the turnover requirement + all-in withdraw behaves.
  const readCreditSetting = (key) => {
    if (metaInput[key] !== undefined) return metaInput[key];
    if (input[key] !== undefined) return input[key];
    return undefined;
  };

  const metadata = memberRewardWallet.sanitize(metaInput);

  if (type === "credit") {
    const rawMultiplier = readCreditSetting("turnoverMultiplier");
    const multiplier = Math.max(Number(rawMultiplier || 0), 0);
    const rawMethod = String(readCreditSetting("turnoverMethod") || "turnover").trim().toLowerCase();
    const turnoverMethod = rawMethod === "credit" ? "credit" : "turnover";
    // withdrawMode controls how the free credit may be withdrawn:
    //   "all_in"  = ถอนทั้งหมดในครั้งเดียว (whole balance in one withdrawal).
    //   "capped"  = ถอนได้เฉพาะยอดที่กำหนด (withdrawCap); ส่วนที่เกินถูกตัดทิ้ง.
    // Back-compat: the old boolean withdrawAllIn maps to withdrawMode.
    const rawMode = String(readCreditSetting("withdrawMode") || "").trim().toLowerCase();
    const rawAllIn = readCreditSetting("withdrawAllIn");
    let withdrawMode;
    if (rawMode === "capped" || rawMode === "all_in") {
      withdrawMode = rawMode;
    } else if (rawAllIn !== undefined) {
      withdrawMode = Boolean(rawAllIn) ? "all_in" : "capped";
    } else {
      withdrawMode = "all_in"; // Default — free credit must be withdrawn all-in.
    }
    // withdrawCap = the fixed amount a member may withdraw in "capped" mode
    // (ยอดกำหนด). 0/absent falls back to the credit amount itself.
    const rawCap = Number(readCreditSetting("withdrawCap") || 0);
    const withdrawCap = Number.isFinite(rawCap) && rawCap > 0 ? Number(rawCap.toFixed(2)) : 0;
    metadata.turnoverMultiplier = Number.isFinite(multiplier) ? multiplier : 0;
    metadata.turnoverMethod = turnoverMethod;
    metadata.withdrawMode = withdrawMode;
    // Keep withdrawAllIn in sync for back-compat with older readers.
    metadata.withdrawAllIn = withdrawMode === "all_in";
    metadata.withdrawCap = withdrawCap;
    // Per-coupon rule: member must have made at least one approved deposit before
    // they can withdraw the credit granted by THIS code (ต้องฝากก่อนถึงถอนได้).
    // Distinct from the global all_in/capped withdraw mode.
    metadata.requireDepositBeforeWithdraw = Boolean(readCreditSetting("requireDepositBeforeWithdraw"));
  }

  return {
    type,
    amount: Number(input.amount || 0),
    label: String(input.label || input.type || "Reward").slice(0, 120),
    metadata,
  };
}

function normalizeCampaignInput({ siteId, siteCode = null, admin = null, body = {} }) {
  const name = String(body.name || "").trim();
  if (!name) throw error("campaign name is required", 400);
  const status = String(body.status || "draft").trim().toLowerCase();
  if (!CAMPAIGN_STATUSES.has(status)) throw error("Invalid campaign status", 400);
  const reward = normalizeReward(body.reward || body);
  // "credit" is a first-class reward type handled directly by applyCreditReward
  // (เครดิตฟรีที่เข้าเครดิตจริง + turnover requirement). It lives OUTSIDE the
  // reward-wallet SUPPORTED_REWARD_TYPES set, which stays coupon/box/diamond/
  // pending_reward. cash_credit is still blocked (422).
  if (reward.type !== "credit" && !memberRewardWallet.SUPPORTED_REWARD_TYPES.has(reward.type)) {
    if (reward.type === "cash_credit") {
      throw error("cash_credit reward requires an explicit guarded ledger implementation before use", 422);
    }
    throw error("Unsupported campaign reward type", 400, {
      supportedTypes: [...memberRewardWallet.SUPPORTED_REWARD_TYPES, "credit"],
    });
  }

  // Eligibility conditions (measurable: registration date, deposit amount/count,
  // turnover) that gate WHO may redeem this code. Read from body.conditions (or
  // reward.metadata.conditions as a fallback). Stored as campaign.conditions and
  // also mirrored into reward.metadata.conditions so it survives the prisma store
  // (which persists the reward payload but not a dedicated conditions column).
  const conditions = codeEligibility.normalizeConditions(
    body.conditions || (reward.metadata && reward.metadata.conditions) || {}
  );
  if (conditions) {
    reward.metadata = reward.metadata || {};
    reward.metadata.conditions = conditions;
  }

  return {
    id: createId("campaign"),
    siteId,
    siteCode,
    name,
    status,
    reward,
    conditions: conditions || null,
    startsAt: normalizeDate(body.startsAt || body.startAt),
    expiresAt: normalizeDate(body.expiresAt || body.endAt),
    maxRedemptions: Math.max(Number(body.maxRedemptions || body.max_redemptions || 0), 0),
    perMemberLimit: Math.max(Number(body.perMemberLimit || body.per_member_limit || 1), 1),
    createdBy: admin ? { id: admin.id, username: admin.username, role: admin.role } : null,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

function publicCampaign(row) {
  return memberRewardWallet.sanitize({
    id: row.id,
    siteId: row.siteId,
    name: row.name,
    status: row.status,
    reward: row.reward,
    conditions: row.conditions || (row.reward && row.reward.metadata && row.reward.metadata.conditions) || null,
    startsAt: row.startsAt,
    expiresAt: row.expiresAt,
    maxRedemptions: row.maxRedemptions,
    perMemberLimit: row.perMemberLimit,
    createdBy: row.createdBy,
    codeCount: row.codeCount || 0,
    redeemedCount: row.redeemedCount || 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

function publicCode(row) {
  return memberRewardWallet.sanitize({
    id: row.id,
    campaignId: row.campaignId,
    code: row.code,
    status: row.status,
    batch: (row.createdBy && row.createdBy.batch) || null,
    redeemedBy: row.redeemedBy,
    redeemedAt: row.redeemedAt,
    createdAt: row.createdAt,
  });
}

function publicRedeemLog(row) {
  return memberRewardWallet.sanitize(row);
}

function assertRedeemable({ campaign, codeRow, userId, campaignRedeems, memberRedeems }) {
  const now = new Date();
  if (!ACTIVE_STATUSES.has(campaign.status)) throw error("Campaign is not active", 409, { campaignStatus: campaign.status });
  if (!hasStarted(campaign, now)) throw error("Campaign has not started", 409);
  if (isExpired(campaign, now)) throw error("Campaign is expired", 409);
  if (codeRow.status !== "active") throw error("Code is not redeemable", 409, { codeStatus: codeRow.status });
  if (campaign.maxRedemptions > 0 && campaignRedeems >= campaign.maxRedemptions) {
    throw error("Campaign redemption limit reached", 409);
  }
  if (memberRedeems >= campaign.perMemberLimit) throw error("Member redemption limit reached", 409);
}

/**
 * Assert the member meets the campaign's measurable eligibility conditions
 * (registration date, deposit amount/count, turnover). Reads real data via the
 * shared prisma client. Throws 403 with a Thai reason when not eligible. Passes
 * silently when the campaign has no conditions.
 */
async function assertEligible({ siteId, userId, campaign, tx = null }) {
  const conditions =
    (campaign && campaign.conditions) ||
    (campaign && campaign.reward && campaign.reward.metadata && campaign.reward.metadata.conditions) ||
    null;
  if (!conditions || !Object.keys(conditions).length) return;
  const prisma = tx || getPrismaClient();
  const result = await codeEligibility.evaluateEligibility({ prisma, siteId, userId, campaign });
  if (!result.eligible) {
    throw error(result.reason || "ไม่ผ่านเงื่อนไขการรับโค้ด", 403, { code: result.code });
  }
}

// Lazy prisma require so the memory-only smoke path (no DB) can still load this
// module. Real credit redemption ALWAYS writes to the DB regardless of the
// active code-center store mode (memory vs prisma), because the credit must
// land in the member's real wallet.
function getPrismaClient() {
  try {
    // eslint-disable-next-line global-require
    return require("../config/prisma");
  } catch (_e) {
    return null;
  }
}

/**
 * Apply a "credit" reward: credit the member's real wallet (type "bonus", so it
 * lands in the bonus pocket) and, when turnoverMultiplier > 0, open a
 * TurnoverRequirement (promotionId null, marked as code_credit) so the member
 * must wager before withdrawing. Returns { walletBalance, turnoverRequirementId }.
 *
 * Runs inside prisma.$transaction so the credit + turnover are atomic. Requires
 * a real DB (prisma) — throws 503 if the DB layer is unavailable.
 */
async function applyCreditReward({ siteId, userId, campaign, log, tx = null }) {
  // eslint-disable-next-line global-require
  const { createWalletMovement } = require("./wallet.service");

  const reward = campaign.reward || {};
  const amount = Number(reward.amount || 0);
  if (!(amount > 0)) throw error("Credit reward amount must be greater than zero", 400);

  const meta = (reward.metadata && typeof reward.metadata === "object") ? reward.metadata : {};
  const multiplier = Math.max(Number(meta.turnoverMultiplier || 0), 0);
  const turnoverMethod = meta.turnoverMethod === "credit" ? "credit" : "turnover";
  // Resolve the withdraw mode. Prefer the explicit withdrawMode field; fall back
  // to the legacy withdrawAllIn boolean. "capped" => only withdrawCap is payable.
  let withdrawMode = String(meta.withdrawMode || "").trim().toLowerCase();
  if (withdrawMode !== "all_in" && withdrawMode !== "capped") {
    withdrawMode = meta.withdrawAllIn === false ? "capped" : "all_in";
  }
  const withdrawAllIn = withdrawMode === "all_in";
  const rawCap = Number(meta.withdrawCap || 0);
  // In capped mode, the payable amount is the configured cap (ยอดกำหนด); if not
  // set it defaults to the credit amount itself.
  const withdrawCap = withdrawMode === "capped"
    ? (Number.isFinite(rawCap) && rawCap > 0 ? Number(rawCap.toFixed(2)) : amount)
    : 0;
  const requiredAmount = multiplier > 0 ? Number((amount * multiplier).toFixed(2)) : 0;
  // Games this free credit may be played on (empty/absent = all games allowed).
  // Stored in the marker note so the game-launch guard can enforce it while the
  // turnover requirement is still active.
  const allowedGames =
    meta.allowedGames && typeof meta.allowedGames === "object"
      ? {
          categories: Array.isArray(meta.allowedGames.categories) ? meta.allowedGames.categories : [],
          providers: Array.isArray(meta.allowedGames.providers) ? meta.allowedGames.providers : [],
          gameIds: Array.isArray(meta.allowedGames.gameIds) ? meta.allowedGames.gameIds : [],
        }
      : null;

  // Core body runs against whatever transaction client it is given.
  const run = async (txClient) => {
    const movement = await createWalletMovement({
      tx: txClient,
      userId,
      siteId,
      type: "bonus",
      amount,
      referenceType: "code_credit",
      referenceId: log.id,
      createdByType: "system",
      createdById: null,
      note: `Code redeem credit: ${campaign.name}`,
      transactionPrefix: "CODE",
    });

    // Always create a code_credit marker requirement so the withdraw guard can
    // enforce the withdraw mode (all-in / capped) — even when there is no
    // turnover requirement (multiplier 0). With no turnover the requirement is
    // stored as "completed" so it never blocks play, only marks the withdraw rule.
    const created = await txClient.turnoverRequirement.create({
      data: {
        siteId,
        userId,
        promotionId: null,
        requiredAmount,
        currentAmount: 0,
        creditBase: amount,
        status: requiredAmount > 0 ? "active" : "completed",
        note: JSON.stringify({
          kind: "code_credit",
          withdrawAllIn,
          withdrawMode,
          withdrawCap,
          creditAmount: amount,
          turnoverMethod,
          turnoverMultiplier: multiplier,
          allowedGames,
          requireDepositBeforeWithdraw: Boolean(meta.requireDepositBeforeWithdraw),
          campaignId: campaign.id,
          campaignName: campaign.name,
          redeemLogId: log.id,
        }),
      },
    });
    const turnoverRequirementId = created.id;

    return {
      walletBalance: movement.wallet.balance,
      turnoverRequirementId,
      requiredAmount,
    };
  };

  // Reuse a caller-provided transaction (prisma store) so everything stays
  // atomic; otherwise (memory store) open our own transaction against the DB.
  if (tx) return run(tx);

  const prisma = getPrismaClient();
  if (!prisma || typeof prisma.$transaction !== "function") {
    throw error("Credit reward requires a database connection", 503);
  }
  return prisma.$transaction((txClient) => run(txClient));
}

function createMemoryStore() {
  const campaigns = [];
  const codes = [];
  const redeemLogs = [];

  function campaignWithCounts(row) {
    return {
      ...row,
      codeCount: codes.filter((code) => code.campaignId === row.id).length,
      redeemedCount: codes.filter((code) => code.campaignId === row.id && code.status === "redeemed").length,
    };
  }

  return {
    async createCampaign(input) {
      const campaign = normalizeCampaignInput(input);
      campaigns.push(campaign);
      return { campaign: publicCampaign(campaignWithCounts(campaign)) };
    },

    async listCampaigns({ siteId, query = {} }) {
      const status = query.status ? String(query.status).toLowerCase() : null;
      return {
        campaigns: campaigns
          .filter((row) => row.siteId === siteId && (!status || row.status === status))
          .map((row) => publicCampaign(campaignWithCounts(row))),
      };
    },

    async deleteCampaign({ siteId, campaignId }) {
      const idx = campaigns.findIndex((row) => row.siteId === siteId && row.id === campaignId);
      if (idx < 0) throw error("Campaign not found", 404);
      // Remove the campaign and its codes/redeem logs from memory.
      campaigns.splice(idx, 1);
      for (let i = codes.length - 1; i >= 0; i -= 1) { if (codes[i].campaignId === campaignId) codes.splice(i, 1); }
      for (let i = redeemLogs.length - 1; i >= 0; i -= 1) { if (redeemLogs[i].campaignId === campaignId) redeemLogs.splice(i, 1); }
      return { deleted: true };
    },

    async generateCodes({ siteId, campaignId, admin = null, body = {} }) {
      const campaign = campaigns.find((row) => row.siteId === siteId && row.id === campaignId);
      if (!campaign) throw error("Campaign not found", 404);
      const count = Math.min(Math.max(Number(body.count || 1), 1), 100);
      const prefix = normalizeCode(body.prefix || campaign.name.slice(0, 4) || "CODE").slice(0, 12) || "CODE";
      // Batch label groups codes generated together so an operator can hand out
      // different batches to different channels (e.g. "โพสหน้าเพจ" vs "ไลน์กลุ่ม").
      // Stored inside createdBy JSON so no schema migration is needed.
      const batch = String(body.batch || "").trim().slice(0, 60) || null;
      const created = [];
      for (let index = 0; index < count; index += 1) {
        let codeValue = "";
        do {
          codeValue = `${prefix}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
        } while (codes.some((row) => row.siteId === siteId && row.code === codeValue));
        const row = {
          id: createId("code"),
          siteId,
          campaignId,
          code: codeValue,
          status: "active",
          maxRedemptions: 1,
          redeemedCount: 0,
          createdBy: { id: admin ? admin.id : null, username: admin ? admin.username : null, batch: batch },
          redeemedBy: null,
          redeemedAt: null,
          createdAt: nowIso(),
          updatedAt: nowIso(),
        };
        codes.push(row);
        created.push(publicCode(row));
      }
      return { campaign: publicCampaign(campaignWithCounts(campaign)), codes: created };
    },

    async redeemCode({ siteId, userId, body = {} }) {
      const codeValue = normalizeCode(body.code);
      if (!codeValue) throw error("code is required", 400);
      const codeRow = codes.find((row) => row.siteId === siteId && row.code === codeValue);
      if (!codeRow) throw error("Code not found", 404);
      const campaign = campaigns.find((row) => row.siteId === siteId && row.id === codeRow.campaignId);
      if (!campaign) throw error("Campaign not found", 404);
      const campaignRedeems = redeemLogs.filter((row) => row.campaignId === campaign.id && row.status === "success").length;
      const memberRedeems = redeemLogs.filter(
        (row) => row.campaignId === campaign.id && row.memberId === userId && row.status === "success"
      ).length;
      assertRedeemable({ campaign, codeRow, userId, campaignRedeems, memberRedeems });
      await assertEligible({ siteId, userId, campaign });

      const isCredit = campaign.reward.type === "credit";
      const log = {
        id: createId("redeem"),
        siteId,
        campaignId: campaign.id,
        codeId: codeRow.id,
        code: codeRow.code,
        memberId: userId,
        rewardType: campaign.reward.type,
        rewardAmount: campaign.reward.amount,
        rewardPayload: memberRewardWallet.sanitize(campaign.reward),
        status: "success",
        result: isCredit ? "credit_wallet_credited" : "reward_wallet_created",
        createdAt: nowIso(),
      };

      // Mark the code redeemed FIRST (single-use) so a failed credit apply does
      // not leave a redeemable code with a partial ledger.
      codeRow.status = "redeemed";
      codeRow.redeemedBy = userId;
      codeRow.redeemedAt = nowIso();
      codeRow.redeemedCount = 1;
      codeRow.updatedAt = nowIso();

      if (isCredit) {
        const credit = await applyCreditReward({ siteId, userId, campaign, log });
        redeemLogs.push(log);
        return {
          redeem: publicRedeemLog(log),
          reward: null,
          credit,
          cashWalletMutation: true,
        };
      }

      const reward = await memberRewardWallet.addReward({
        siteId,
        memberId: userId,
        type: campaign.reward.type,
        amount: campaign.reward.amount,
        label: campaign.reward.label,
        source: "code_center",
        sourceId: log.id,
        reference: { campaignId: campaign.id, codeId: codeRow.id, code: codeRow.code },
        metadata: campaign.reward.metadata,
      });
      log.rewardId = reward.id;
      redeemLogs.push(log);
      return { redeem: publicRedeemLog(log), reward, cashWalletMutation: false };
    },

    async listRedeemLogs({ siteId, query = {} }) {
      const memberId = query.memberId || query.member_id || null;
      const campaignId = query.campaignId || query.campaign_id || null;
      const rows = redeemLogs.filter(
        (row) =>
          row.siteId === siteId &&
          (!memberId || row.memberId === memberId) &&
          (!campaignId || row.campaignId === campaignId)
      );
      return { redeemLogs: rows.map(publicRedeemLog) };
    },

    async listCodes({ siteId, campaignId }) {
      const rows = codes.filter((row) => row.siteId === siteId && row.campaignId === campaignId);
      return { codes: rows.map(publicCode) };
    },

    resetForSmoke() {
      campaigns.splice(0, campaigns.length);
      codes.splice(0, codes.length);
      redeemLogs.splice(0, redeemLogs.length);
    },
  };
}

let store = createMemoryStore();

async function createCampaign(input) {
  return store.createCampaign(input);
}

async function listCampaigns(input) {
  return store.listCampaigns(input);
}

async function deleteCampaign(input) {
  if (typeof store.deleteCampaign !== "function") {
    throw error("Delete not supported by current store", 400);
  }
  return store.deleteCampaign(input);
}

async function generateCodes(input) {
  return store.generateCodes(input);
}

async function redeemCode(input) {
  const result = await store.redeemCode(input);
  // Ranking activity power: award points for a successful code redeem
  // (best-effort; never affects the redeem outcome).
  try {
    const redeem = result && result.redeem;
    const ok = redeem && (redeem.status === "success" || redeem.status === "SUCCESS");
    if (ok && input && input.siteId && input.userId) {
      await rankingActivity.award(input.siteId, input.userId, "code", {
        refType: "code",
        refId: redeem.id || null,
        note: "แลกโค้ดเครดิตฟรี",
      });
    }
  } catch (_e) { /* ignore */ }
  return result;
}

async function listRedeemLogs(input) {
  return store.listRedeemLogs(input);
}

async function listCodes(input) {
  if (typeof store.listCodes !== "function") return { codes: [] };
  return store.listCodes(input);
}

/**
 * Resolve the "game lock" a member currently carries from an ACTIVE free-credit
 * code (allowedGames restriction). While a code_credit turnover requirement is
 * still ACTIVE (not yet completed/withdrawn) and its marker restricts games,
 * the member may only launch games matching that restriction.
 *
 * Returns { categories, providers, gameIds, campaignName } when a restriction
 * applies, else null (no restriction / no active free credit).
 *
 * Only ACTIVE requirements gate play. Once the turnover is met (status
 * "completed") the lock is lifted so the member may play freely.
 */
async function getActiveGameLock(userId, siteId) {
  const prisma = getPrismaClient();
  if (!prisma || !userId || !siteId) return null;
  const reqs = await prisma.turnoverRequirement.findMany({
    where: { userId, siteId, status: "active" },
    select: { note: true },
  });
  for (const req of reqs) {
    if (!req.note) continue;
    let meta;
    try {
      meta = JSON.parse(req.note);
    } catch (_e) {
      continue;
    }
    if (!meta || meta.kind !== "code_credit") continue;
    const ag = meta.allowedGames;
    if (!ag || typeof ag !== "object") continue;
    const categories = Array.isArray(ag.categories) ? ag.categories : [];
    const providers = Array.isArray(ag.providers) ? ag.providers : [];
    const gameIds = Array.isArray(ag.gameIds) ? ag.gameIds : [];
    // A restriction only applies when at least one filter is set.
    if (categories.length || providers.length || gameIds.length) {
      return { categories, providers, gameIds, campaignName: meta.campaignName || "" };
    }
  }
  return null;
}

/**
 * Given a game-lock (from getActiveGameLock) and a game descriptor, return true
 * if the game is allowed. A game matches when it is in ANY of the configured
 * filters (category OR provider OR explicit id). Case-insensitive on category
 * and provider codes.
 */
function gameMatchesLock(lock, game) {
  if (!lock) return true;
  if (!game) return false;
  const cat = String(game.category || "").toUpperCase();
  const provider = String(game.providerCode || game.vendorCode || "").toUpperCase();
  const id = String(game.id || "");
  const cats = (lock.categories || []).map((c) => String(c).toUpperCase());
  const provs = (lock.providers || []).map((p) => String(p).toUpperCase());
  const ids = (lock.gameIds || []).map((x) => String(x));
  if (cats.length && cats.indexOf(cat) >= 0) return true;
  if (provs.length && provs.indexOf(provider) >= 0) return true;
  if (ids.length && ids.indexOf(id) >= 0) return true;
  return false;
}

/**
 * Assert a member may launch a given game under any active free-credit game
 * lock. Throws 403 with a Thai reason when the game is not allowed. No-op when
 * there is no active lock.
 */
async function assertGameLaunchAllowed({ siteId, userId, game }) {
  const lock = await getActiveGameLock(userId, siteId);
  if (!lock) return;
  if (gameMatchesLock(lock, game)) return;
  const scope = [];
  if (lock.categories && lock.categories.length) scope.push(lock.categories.join(", "));
  if (lock.providers && lock.providers.length) scope.push(lock.providers.join(", "));
  const scopeText = scope.length ? ` (${scope.join(" / ")})` : "";
  throw error(`เครดิตฟรีนี้เล่นได้เฉพาะเกมที่กำหนด${scopeText} เท่านั้น`, 403, {
    code: "game_locked_by_free_credit",
  });
}

function configureStoreForSmoke(nextStore) {
  store = nextStore || createMemoryStore();
}

function resetForSmoke() {
  if (store && typeof store.resetForSmoke === "function") store.resetForSmoke();
  memberRewardWallet.resetForSmoke();
}

module.exports = {
  createCampaign,
  listCampaigns,
  deleteCampaign,
  generateCodes,
  redeemCode,
  listRedeemLogs,
  listCodes,
  resetForSmoke,
  configureStoreForSmoke,
  createMemoryStore,
  normalizeCampaignInput,
  normalizeCode,
  publicCampaign,
  publicCode,
  publicRedeemLog,
  assertRedeemable,
  assertEligible,
  getActiveGameLock,
  gameMatchesLock,
  assertGameLaunchAllowed,
  applyCreditReward,
  normalizeReward,
  error,
};
