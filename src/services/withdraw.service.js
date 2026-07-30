const prisma = require("../config/prisma");
const { assertPositiveAmount, toDecimal } = require("../utils/money");
const { transactionId } = require("../utils/ids");
const {
  createWalletMovement,
  ensureWallet,
  forfeitBonus,
  unfreezeAllCash,
} = require("./wallet.service");
const { logAdminAction } = require("./adminLog.service");
const { cleanSearch, pagination } = require("../utils/query");
const turnoverService = require("./turnover.service");

// Read admin-configured withdraw limits from SiteSetting.metadata.system.
// { minWithdraw, maxWithdraw, withdrawPerDay } — 0/absent means "no limit".
async function getSystemLimits(siteId) {
  try {
    const setting = await prisma.siteSetting.findUnique({ where: { siteId } });
    const meta = (setting && setting.metadata && typeof setting.metadata === "object") ? setting.metadata : {};
    const sys = (meta.system && typeof meta.system === "object") ? meta.system : {};
    const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
    const aw = (sys.autoWithdraw && typeof sys.autoWithdraw === "object") ? sys.autoWithdraw : {};
    return {
      minWithdraw: num(sys.minWithdraw),
      maxWithdraw: num(sys.maxWithdraw),
      withdrawPerDay: num(sys.withdrawPerDay),
      // Withdrawals >= this amount require two DIFFERENT admins to approve
      // (maker-checker). 0 = disabled.
      dualApproveThreshold: num(sys.dualApproveThreshold),
      // Conditional auto-withdraw (ถอนอัตโนมัติแบบมีเงื่อนไข). All gates must
      // pass for a fresh withdrawal to be auto-approved (never auto if off).
      autoWithdraw: {
        enabled: aw.enabled === true,
        maxAmount: num(aw.maxAmount),            // 0 = no per-amount cap for auto
        maxPerDay: num(aw.maxPerDay),            // 0 = unlimited auto/day/member
        requireNoTurnover: aw.requireNoTurnover !== false, // default true (safe)
        requireVerifiedBank: aw.requireVerifiedBank !== false, // default true
        autoMarkPaid: aw.autoMarkPaid === true,  // also mark paid (default false)
      },
    };
  } catch (_e) {
    return {
      minWithdraw: 0, maxWithdraw: 0, withdrawPerDay: 0, dualApproveThreshold: 0,
      autoWithdraw: { enabled: false, maxAmount: 0, maxPerDay: 0, requireNoTurnover: true, requireVerifiedBank: true, autoMarkPaid: false },
    };
  }
}

// Parse the first-approver marker from a withdrawal note, if present.
function parseFirstApprover(note) {
  if (!note) return null;
  const m = String(note).match(/\[DUAL:([^\]]+)\]/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (_e) { return null; }
}

// Parse a Code Center "credit" reward marker from a turnover requirement's
// `note` field (written by codeCenter.applyCreditReward). Returns the marker
// object when it is a code_credit reward, else null.
function parseCodeCreditMarker(req) {
  if (!req || !req.note) return null;
  try {
    const meta = JSON.parse(req.note);
    if (meta && meta.kind === "code_credit") return meta;
  } catch (_e) { /* not JSON */ }
  return null;
}

// Resolve the active code_credit withdraw rule for a member, if any. Returns
// { mode: "all_in"|"capped", cap } when the member currently holds an
// un-withdrawn code_credit reward, else null (normal withdrawal applies).
async function getCodeCreditWithdrawRule(userId, siteId) {
  const reqs = await prisma.turnoverRequirement.findMany({
    where: { userId, siteId, status: { in: ["active", "completed"] } },
    select: { note: true },
  });
  const markers = reqs.map(parseCodeCreditMarker).filter(Boolean);
  if (!markers.length) return null;

  // There must also be an un-withdrawn code_credit ledger entry to gate on.
  const creditLedger = await prisma.walletLedger.findFirst({
    where: { userId, siteId, referenceType: "code_credit" },
  });
  if (!creditLedger) return null;

  // Per-coupon "ต้องฝากก่อนถึงถอนได้": if ANY active free-credit marker requires
  // a prior deposit, the whole withdrawal is gated on it.
  const requireDeposit = markers.some((m) => m.requireDepositBeforeWithdraw === true);

  // If any marker requires all-in, all-in wins (most restrictive). Otherwise
  // use the smallest configured cap across capped markers.
  const anyAllIn = markers.some((m) => {
    const mode = String(m.withdrawMode || "").toLowerCase();
    if (mode === "all_in") return true;
    if (mode === "capped") return false;
    return m.withdrawAllIn === true; // legacy
  });
  if (anyAllIn) return { mode: "all_in", cap: 0, requireDeposit };

  let cap = 0;
  markers.forEach((m) => {
    const c = Number(m.withdrawCap || m.creditAmount || 0);
    if (c > 0) cap = cap === 0 ? c : Math.min(cap, c);
  });
  return { mode: "capped", cap, requireDeposit };
}

// Enforce the free-credit withdraw rule for a Code Center "credit" reward.
// - all_in : the withdrawal amount must equal the whole wallet balance.
// - capped : the withdrawal amount must not exceed the configured cap
//            (ยอดกำหนด). The excess above the cap is forfeited at approval.
// Stays silent (no-op) when no code_credit rule applies.
async function assertCodeCreditWithdraw(userId, siteId, amount) {
  const rule = await getCodeCreditWithdrawRule(userId, siteId);
  if (!rule) return;

  // Per-coupon rule: this free credit requires at least one APPROVED deposit
  // before the member may withdraw it (ต้องฝากก่อนถึงถอนได้).
  if (rule.requireDeposit) {
    const depositCount = await prisma.depositTransaction.count({
      where: { userId, siteId, status: "approved" },
    });
    if (depositCount < 1) {
      const error = new Error(
        "เครดิตฟรีนี้ต้องมีการฝากอย่างน้อย 1 ครั้งก่อน จึงจะถอนได้"
      );
      error.statusCode = 400;
      error.code = "CODE_CREDIT_REQUIRE_DEPOSIT";
      throw error;
    }
  }

  if (rule.mode === "all_in") {
    const wallet = await ensureWallet(userId, prisma, siteId);
    const balance = toDecimal(wallet.balance);
    if (!toDecimal(amount).eq(balance)) {
      const error = new Error(
        `เครดิตฟรีต้องถอนทั้งหมดในครั้งเดียว (ถอนบางส่วนไม่ได้) — ยอดคงเหลือ ${balance.toFixed(2)} บาท`
      );
      error.statusCode = 400;
      error.code = "CODE_CREDIT_WITHDRAW_ALL_IN";
      throw error;
    }
    return;
  }

  // capped: cannot withdraw more than the configured cap.
  if (rule.mode === "capped" && rule.cap > 0) {
    if (toDecimal(amount).gt(toDecimal(rule.cap))) {
      const error = new Error(
        `เครดิตฟรีถอนได้สูงสุด ${rule.cap.toFixed(2)} บาท (ส่วนที่เกินจะถูกตัดออก)`
      );
      error.statusCode = 400;
      error.code = "CODE_CREDIT_WITHDRAW_CAPPED";
      throw error;
    }
  }
}

// Enforce a promotion's per-promo "ต้องฝากก่อนถึงถอนได้" rule. When a claimed
// promotion's turnover requirement note is a promotion marker with
// requireDepositBeforeWithdraw=true, the member must have made at least one
// APPROVED deposit before any withdrawal. Soft (no-op) when no such marker.
async function assertPromotionRequireDeposit(userId, siteId) {
  const reqs = await prisma.turnoverRequirement.findMany({
    where: { userId, siteId, status: { in: ["active", "completed"] } },
    select: { note: true },
  });
  const needsDeposit = reqs.some((r) => {
    if (!r.note) return false;
    try {
      const m = JSON.parse(r.note);
      return m && m.kind === "promotion" && m.requireDepositBeforeWithdraw === true;
    } catch (_e) { return false; }
  });
  if (!needsDeposit) return;
  const depositCount = await prisma.depositTransaction.count({
    where: { userId, siteId, status: "approved" },
  });
  if (depositCount < 1) {
    const error = new Error("โปรโมชั่นนี้ต้องมีการฝากอย่างน้อย 1 ครั้งก่อน จึงจะถอนได้");
    error.statusCode = 400;
    error.code = "PROMO_REQUIRE_DEPOSIT";
    throw error;
  }
}

// Statuses that must never be able to create a withdrawal.
const BLOCKED_WITHDRAW_STATUSES = ["deleted", "blocked", "banned", "suspended"];

async function createWithdrawal(userId, siteId, data) {
  const amount = assertPositiveAmount(data.amount);

  // Block deleted/blocked/suspended members from withdrawing at the source.
  const member = await prisma.user.findFirst({
    where: { id: userId, siteId },
    select: { status: true },
  });
  if (!member) {
    const error = new Error("Member not found");
    error.statusCode = 404;
    throw error;
  }
  if (BLOCKED_WITHDRAW_STATUSES.includes(String(member.status || "").toLowerCase())) {
    const error = new Error("บัญชีสมาชิกถูกระงับ ไม่สามารถถอนได้");
    error.statusCode = 403;
    error.code = "MEMBER_NOT_WITHDRAWABLE";
    throw error;
  }

  const account = await prisma.userBankAccount.findFirst({
    where: { id: data.user_bank_account_id, userId, siteId, status: "approved" },
  });
  if (!account) {
    const error = new Error("Approved bank account not found");
    error.statusCode = 404;
    throw error;
  }

  // Duplicate-withdrawal guard: block an identical pending/processing request
  // (same member + bank account + amount) created within a short window, which
  // is almost always a double-submit or a replayed request rather than two
  // genuine withdrawals.
  const dupWindowMs = 2 * 60 * 1000;
  const dup = await prisma.withdrawTransaction.findFirst({
    where: {
      userId,
      siteId,
      userBankAccountId: account.id,
      amount,
      status: { in: ["pending", "processing", "approved"] },
      createdAt: { gte: new Date(Date.now() - dupWindowMs) },
    },
    select: { id: true, transactionId: true },
  });
  if (dup) {
    const error = new Error("มีคำขอถอนรายการเดียวกันอยู่แล้ว กรุณารอตรวจสอบ");
    error.statusCode = 409;
    error.code = "DUPLICATE_WITHDRAWAL";
    throw error;
  }

  // Block withdrawals while the member still has unmet turnover requirements.
  await turnoverService.assertWithdrawAllowed(userId, siteId);

  // Free-credit withdraw rule from the Code Center. A member granted a "credit"
  // reward must follow its withdraw mode:
  //   all_in : withdraw the WHOLE wallet balance in one go (ถอนตัดหมด).
  //   capped : withdraw no more than the configured cap (ยอดกำหนด); the excess
  //            above the cap is forfeited at approval.
  // Soft by design: no active/completed code_credit reward -> normal withdrawal.
  await assertCodeCreditWithdraw(userId, siteId, amount);

  // Per-promotion "ต้องฝากก่อนถึงถอนได้": a claimed promotion whose turnover
  // requirement note marks requireDepositBeforeWithdraw blocks withdrawal until
  // the member has at least one APPROVED deposit. Soft when no such marker.
  await assertPromotionRequireDeposit(userId, siteId);

  // Two-wallet payout resolution.
  // - In a promotion (turnover already met, since assertWithdrawAllowed passed):
  //   this is a bonus cash-out. Payout is fixed at min(bonusBalance, cap); any
  //   excess bonus is forfeited and frozen cash is released on approval.
  // - Otherwise it is a normal free-cash withdrawal from the cash wallet.
  const wallet = await ensureWallet(userId, prisma, siteId);
  const promoState = await turnoverService.getPromotionWithdrawState(userId, siteId);
  // Code Center free-credit rule (its cap lives in the requirement note, not the
  // maxWithdrawCap column, so resolve it separately and fold it into the cap).
  const codeCreditRule = await getCodeCreditWithdrawRule(userId, siteId);
  let effectiveAmount = amount;
  if (promoState.inPromo) {
    const bonus = toDecimal(wallet.bonusBalance);
    // Combine the promo column cap with the code_credit note cap (most
    // restrictive wins). For "capped" free credit this makes the payout the
    // configured amount (ยอดกำหนด) and forfeits the rest at approval.
    let cap = promoState.cap;
    if (codeCreditRule && codeCreditRule.mode === "capped" && codeCreditRule.cap > 0) {
      const ccCap = toDecimal(codeCreditRule.cap);
      cap = cap == null ? ccCap : (ccCap.lt(cap) ? ccCap : cap);
    }
    const payout = cap && cap.lt(bonus) ? cap : bonus;
    if (payout.lte(0)) {
      const error = new Error("ไม่มียอดโบนัสให้ถอน");
      error.statusCode = 400;
      throw error;
    }
    effectiveAmount = payout;
  } else if (toDecimal(wallet.cashBalance).lt(amount)) {
    const error = new Error("Insufficient wallet balance");
    error.statusCode = 400;
    throw error;
  }

  // Enforce admin-configured min/max amount + per-day count limits (server-side,
  // so the frontend hints can't be bypassed).
  const limits = await getSystemLimits(siteId);
  const amountNum = Number(effectiveAmount);
  if (limits.minWithdraw > 0 && amountNum < limits.minWithdraw) {
    const error = new Error(`ถอนขั้นต่ำ ${limits.minWithdraw.toFixed(2)} บาท`);
    error.statusCode = 400;
    throw error;
  }
  if (limits.maxWithdraw > 0 && amountNum > limits.maxWithdraw) {
    const error = new Error(`ถอนสูงสุด ${limits.maxWithdraw.toFixed(2)} บาท`);
    error.statusCode = 400;
    throw error;
  }
  if (limits.withdrawPerDay > 0) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    // Count today's withdrawals that are not rejected/cancelled (they still
    // consume a daily slot while pending or approved/paid).
    const todayCount = await prisma.withdrawTransaction.count({
      where: {
        userId,
        siteId,
        createdAt: { gte: startOfDay },
        status: { notIn: ["rejected", "cancelled", "canceled"] },
      },
    });
    if (todayCount >= limits.withdrawPerDay) {
      const error = new Error(`ถอนได้สูงสุด ${limits.withdrawPerDay} ครั้งต่อวัน (วันนี้ถอนครบแล้ว)`);
      error.statusCode = 400;
      throw error;
    }
  }

  const created = await prisma.withdrawTransaction.create({
    data: {
      siteId,
      transactionId: transactionId("PGW"),
      userId,
      userBankAccountId: account.id,
      amount: effectiveAmount,
      note: data.note || null,
      status: "pending",
    },
    include: { userBankAccount: true },
  });

  // Conditional auto-withdraw (ถอนอัตโนมัติแบบมีเงื่อนไข). Best-effort: if the
  // request qualifies AND auto-withdraw is enabled, approve it immediately with
  // a system actor. Any failure leaves it pending for a human — never blocks
  // the member's request.
  try {
    await maybeAutoApproveWithdrawal({
      withdrawal: created,
      siteId,
      userId,
      limits,
      account,
      inPromo: promoState.inPromo,
    });
  } catch (_e) {
    /* fall back to manual review */
  }

  return created;
}

// Resolve a real admin to act as the auto-withdraw approver. approveWithdrawal
// writes an admin_log which requires a valid admin id + it sets approvedById
// (FK). We pick a super_admin with access to the site, else any admin with
// access. Returns null when no admin can be found (auto-withdraw then skips).
async function resolveAutoWithdrawAdmin(siteId) {
  const access = await prisma.adminSiteAccess.findMany({
    where: { siteId },
    include: { admin: { select: { id: true, username: true, role: true, status: true } } },
  });
  const admins = access
    .map((a) => a.admin)
    .filter((a) => a && a.status === "active");
  if (admins.length === 0) return null;
  const superAdmin = admins.find((a) => String(a.role).includes("super"))
    || access.map((a) => a.admin).find((a) => a && String(a.role).includes("super") && a.status === "active");
  const chosen = superAdmin || admins[0];
  return { id: chosen.id, username: chosen.username, role: chosen.role };
}

// Pure gate check (no DB): returns { ok, reason }. Extracted so it can be
// unit-tested without a database. The daily-cap gate (needs a count) is checked
// separately in maybeAutoApproveWithdrawal.
function autoWithdrawGates({ amount, limits, account, inPromo }) {
  const aw = (limits && limits.autoWithdraw) || {};
  if (!aw.enabled) return { ok: false, reason: "disabled" };
  const amountNum = Number(amount);
  if (aw.maxAmount > 0 && amountNum > aw.maxAmount) return { ok: false, reason: "over_max_amount" };
  if (limits.dualApproveThreshold > 0 && amountNum >= limits.dualApproveThreshold) return { ok: false, reason: "dual_approval_required" };
  if (aw.requireNoTurnover && inPromo) return { ok: false, reason: "in_promotion" };
  if (aw.requireVerifiedBank) {
    const status = String((account && account.status) || "").toLowerCase();
    if (status && !["approved", "active", "verified"].includes(status)) return { ok: false, reason: "bank_not_verified" };
  }
  return { ok: true, reason: null };
}

// Evaluate the auto-withdraw gates and, if ALL pass, auto-approve (and
// optionally mark paid) the freshly created withdrawal. Returns true when it
// auto-processed, false otherwise. Never throws to the caller path.
async function maybeAutoApproveWithdrawal({ withdrawal, siteId, userId, limits, account, inPromo }) {
  const aw = (limits && limits.autoWithdraw) || {};
  const gate = autoWithdrawGates({ amount: withdrawal.amount, limits, account, inPromo });
  if (!gate.ok) return false;

  // Gate 4: per-member daily auto cap. Count today's already auto-approved rows
  // (marked by the [AUTO] note tag) excluding this one.
  if (aw.maxPerDay > 0) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const autoToday = await prisma.withdrawTransaction.count({
      where: {
        userId,
        siteId,
        createdAt: { gte: startOfDay },
        note: { contains: "[AUTO]" },
        id: { not: withdrawal.id },
      },
    });
    if (autoToday >= aw.maxPerDay) return false;
  }

  // Need a real admin actor for the approval audit log + approvedById FK.
  const actor = await resolveAutoWithdrawAdmin(siteId);
  if (!actor) return false;

  // All gates passed — auto-approve. Tag the note so the count above and the
  // admin UI can tell auto from manual.
  const autoNote = `${withdrawal.note ? withdrawal.note + " " : ""}[AUTO] อนุมัติอัตโนมัติตามเงื่อนไข`;
  await prisma.withdrawTransaction.update({
    where: { id: withdrawal.id },
    data: { note: autoNote },
  });
  await approveWithdrawal({ id: withdrawal.id, admin: actor, note: autoNote, siteId });
  if (aw.autoMarkPaid) {
    await markWithdrawalPaid({ id: withdrawal.id, admin: actor, note: "[AUTO] จ่ายอัตโนมัติ", siteId });
  }
  return true;
}

async function listUserWithdrawals(userId, siteId) {
  return prisma.withdrawTransaction.findMany({
    where: { userId, siteId },
    include: { userBankAccount: true },
    orderBy: { createdAt: "desc" },
  });
}

async function listWithdrawals(query = {}, siteId = null) {
  const { skip, take } = pagination(query, { limit: 100, maxLimit: 200 });
  const search = cleanSearch(query.search);
  const where = { ...(siteId ? { siteId } : {}) };
  if (query.status) where.status = String(query.status);
  if (search) {
    where.OR = [
      { transactionId: { contains: search, mode: "insensitive" } },
      { userId: { contains: search, mode: "insensitive" } },
      { user: { is: { OR: [
        { username: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
      ] } } },
      { userBankAccount: { is: { OR: [
        { bankCode: { contains: search, mode: "insensitive" } },
        { accountNumber: { contains: search, mode: "insensitive" } },
        { accountName: { contains: search, mode: "insensitive" } },
      ] } } },
    ];
  }
  const rows = await prisma.withdrawTransaction.findMany({
    where,
    include: { user: true, userBankAccount: true },
    orderBy: { createdAt: "desc" },
    skip,
    take,
  });

  // Attach a lightweight turnover snapshot per member so the backoffice can
  // see whether the member has met their wagering requirement before an admin
  // approves the withdrawal. Cached per userId to avoid duplicate queries.
  const cache = new Map();
  for (const row of rows) {
    if (!row.userId) continue;
    if (!cache.has(row.userId)) {
      try {
        const summary = await turnoverService.turnoverSummary(row.userId, row.siteId);
        cache.set(row.userId, {
          turnoverMet: !summary.hasActive,
          turnoverRemaining: summary.remaining,
          turnoverRequired: summary.requiredTotal,
          turnoverCurrent: summary.currentTotal,
        });
      } catch (_e) {
        cache.set(row.userId, null);
      }
    }
    row.turnover = cache.get(row.userId);
  }

  return rows;
}

async function approveWithdrawal({ id, admin, req, note, siteId = null }) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.withdrawTransaction.findFirst({
      where: { id, ...(siteId ? { siteId } : {}) },
    });
    if (!before) {
      const error = new Error("Withdrawal not found");
      error.statusCode = 404;
      throw error;
    }
    if (before.status !== "pending") {
      const error = new Error("Withdrawal is not pending");
      error.statusCode = 400;
      throw error;
    }

    // Maker-checker: high-value withdrawals need TWO different admins. The first
    // approver is recorded in the note as a [DUAL:{...}] marker and the request
    // stays pending; a second, different admin then completes the approval.
    const limits = await getSystemLimits(before.siteId);
    if (limits.dualApproveThreshold > 0 && Number(before.amount) >= limits.dualApproveThreshold) {
      const first = parseFirstApprover(before.note);
      if (!first) {
        const marker = ` [DUAL:${JSON.stringify({ id: admin.id, at: new Date().toISOString() })}]`;
        await tx.withdrawTransaction.update({
          where: { id },
          data: { note: (note ? String(note) : (before.note || "")) + marker },
        });
        return { pendingSecondApproval: true, firstApproverId: admin.id, message: "บันทึกการอนุมัติที่ 1 แล้ว รออนุมัติที่ 2 จากแอดมินอีกคน" };
      }
      if (first.id === admin.id) {
        const error = new Error("รายการมูลค่าสูงต้องอนุมัติโดยแอดมิน 2 คนที่ต่างกัน");
        error.statusCode = 403;
        error.code = "DUAL_APPROVAL_SAME_ADMIN";
        throw error;
      }
    }

    // Route the debit to the correct wallet. If a promotion is in effect this is
    // a bonus cash-out: pay from the bonus wallet, then forfeit any remaining
    // bonus (excess above the cap), release the frozen cash, and end the promo.
    const inPromo = await turnoverService.hasActivePromotion(before.userId, before.siteId, tx);
    const walletKind = inPromo ? "bonus" : "cash";

    const movement = await createWalletMovement({
      tx,
      userId: before.userId,
      siteId: before.siteId,
      type: "withdraw",
      amount: before.amount,
      walletKind,
      referenceType: "withdraw",
      referenceId: before.id,
      createdByType: "admin",
      createdById: admin.id,
      note: note || `Withdrawal approved ${before.transactionId}`,
      transactionPrefix: "WLG",
    });

    let promoSettlement = null;
    if (inPromo) {
      const forfeit = await forfeitBonus({
        tx,
        userId: before.userId,
        siteId: before.siteId,
        referenceType: "withdraw",
        referenceId: before.id,
        note: "Forfeit bonus above withdraw cap",
      });
      const unfreeze = await unfreezeAllCash({
        tx,
        userId: before.userId,
        siteId: before.siteId,
        referenceType: "withdraw",
        referenceId: before.id,
        note: "Release frozen cash after promo cash-out",
      });
      const cleared = await turnoverService.clearPromotion(before.userId, before.siteId, tx, "paid");
      promoSettlement = {
        forfeited: forfeit.forfeited.toFixed(2),
        cashReleased: unfreeze.released.toFixed(2),
        requirementsCleared: cleared,
      };
    }

    const after = await tx.withdrawTransaction.update({
      where: { id },
      data: {
        status: "approved",
        approvedById: admin.id,
        approvedAt: new Date(),
      },
    });

    await logAdminAction({
      tx,
      admin,
      action: "withdraw.approve",
      targetType: "withdraw",
      targetId: id,
      before,
      after: { withdrawal: after, ledger: movement.ledger, promoSettlement },
      metadata: { reason: note || null },
      req,
      siteId: before.siteId,
    });

    return { withdrawal: after, wallet: movement.wallet, ledger: movement.ledger, promoSettlement };
  });
}

async function rejectWithdrawal({ id, rejectReason, admin, req, siteId = null }) {
  if (!rejectReason) {
    const error = new Error("reject_reason is required");
    error.statusCode = 400;
    throw error;
  }

  return prisma.$transaction(async (tx) => {
    const before = await tx.withdrawTransaction.findFirst({
      where: { id, ...(siteId ? { siteId } : {}) },
    });
    if (!before) {
      const error = new Error("Withdrawal not found");
      error.statusCode = 404;
      throw error;
    }
    if (before.status !== "pending") {
      const error = new Error("Only pending withdrawal can be rejected");
      error.statusCode = 400;
      throw error;
    }

    const after = await tx.withdrawTransaction.update({
      where: { id },
      data: { status: "rejected", rejectReason },
    });

    await logAdminAction({
      tx,
      admin,
      action: "withdraw.reject",
      targetType: "withdraw",
      targetId: id,
      before,
      after,
      req,
      siteId: before.siteId,
    });

    return after;
  });
}

async function markWithdrawalPaid({ id, admin, req, note, siteId = null }) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.withdrawTransaction.findFirst({
      where: { id, ...(siteId ? { siteId } : {}) },
    });
    if (!before) {
      const error = new Error("Withdrawal not found");
      error.statusCode = 404;
      throw error;
    }
    if (before.status !== "approved") {
      const error = new Error("Withdrawal must be approved before mark-paid");
      error.statusCode = 400;
      throw error;
    }

    const after = await tx.withdrawTransaction.update({
      where: { id },
      data: {
        status: "paid",
        paidById: admin.id,
        paidAt: new Date(),
      },
    });

    await logAdminAction({
      tx,
      admin,
      action: "withdraw.mark_paid",
      targetType: "withdraw",
      targetId: id,
      before,
      after,
      metadata: { reason: note || null },
      req,
      siteId: before.siteId,
    });

    return after;
  });
}

module.exports = {
  createWithdrawal,
  listUserWithdrawals,
  listWithdrawals,
  approveWithdrawal,
  rejectWithdrawal,
  markWithdrawalPaid,
  // Exposed for smoke tests of the free-credit withdraw rule.
  __testAssertCodeCreditWithdraw: assertCodeCreditWithdraw,
  __testGetCodeCreditWithdrawRule: getCodeCreditWithdrawRule,
  __testAutoWithdrawGates: autoWithdrawGates,
};
