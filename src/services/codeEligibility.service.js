/**
 * codeEligibility.service.js
 * ---------------------------------------------------------------------------
 * Evaluates whether a member is ELIGIBLE to redeem a free-credit (or any)
 * code-center campaign, based on measurable, numeric/date conditions instead
 * of vague "new member / old member" labels.
 *
 * The conditions are stored on the campaign (campaign.conditions) and are all
 * OPTIONAL + independently toggleable. Only enabled conditions are checked.
 *
 * Supported conditions (all measured from real data, cannot be faked):
 *   - registeredWithinDays : member must have registered within the last N days
 *   - registeredAfter      : member must have registered on/after this datetime
 *   - registeredBefore     : member must have registered on/before this datetime
 *   - minDeposit           : sum of APPROVED deposits (real money in) >= amount
 *   - depositPeriod        : window the deposit sum is measured over
 *                            (today | 7d | 30d | thisMonth | lifetime)
 *   - minDepositCount      : number of APPROVED deposits in that window >= N
 *   - minTurnover          : sum of bet amounts (play) >= amount
 *   - turnoverPeriod       : window the turnover is measured over
 *
 * IMPORTANT: eligibility is checked ONCE at redeem time (per user confirmation).
 * If the member later withdraws/loses, the redeem already granted stands.
 *
 * All numeric checks use APPROVED deposits only (real money the site received).
 */

const APPROVED_DEPOSIT_STATUSES = ["approved"];

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Normalize the raw conditions object coming from the admin form / API body
 * into a clean, stored shape. Unknown/blank fields are dropped. Returns null
 * when there are no active conditions (so campaigns without conditions stay
 * lightweight and fully backward compatible).
 */
// Customer-group keys (dropdown มาตรฐานเหมือนเจ้าใหญ่). Each maps to a
// MEASURABLE rule evaluated at redeem time — no vague "new/old member" labels.
const VALID_CUSTOMER_GROUPS = new Set([
  "deposit_today",  // ฝากภายในวันนี้ (ยอดฝากอนุมัติวันนี้ > 0)
  "new_member",     // สมาชิกใหม่ (สมัครภายใน X วัน — ใช้ registeredWithinDays)
  "no_deposit",     // สมาชิกที่ยังไม่มียอดฝาก (ยอดฝากรวมตลอดชีพ = 0)
  "has_deposit",    // สมาชิกที่มียอดฝาก (ยอดฝากรวมตลอดชีพ > 0)
  "line_member",    // เฉพาะลูกค้าที่สมัคร LINEBOT (มี LINE identity)
  // "any" = ทุกคน (ไม่กรอง) -> ไม่เก็บลง conditions
]);

const CUSTOMER_GROUP_LABEL = {
  deposit_today: "ต้องฝากภายในวันนี้",
  new_member: "เฉพาะสมาชิกใหม่",
  no_deposit: "เฉพาะสมาชิกที่ยังไม่เคยฝาก",
  has_deposit: "เฉพาะสมาชิกที่เคยฝากแล้ว",
  line_member: "เฉพาะลูกค้าที่เชื่อม LINE",
};

function normalizeConditions(input = {}) {
  if (!input || typeof input !== "object") return null;
  const c = {};

  // --- customer group (dropdown -> measurable rule) ---
  const group = String(input.customerGroup || "").trim();
  if (group && group !== "any" && VALID_CUSTOMER_GROUPS.has(group)) {
    c.customerGroup = group;
  }

  // --- registration-date conditions ---
  const withinDays = toNumber(input.registeredWithinDays);
  if (withinDays > 0) c.registeredWithinDays = Math.floor(withinDays);

  if (input.registeredAfter) {
    const d = new Date(input.registeredAfter);
    if (!Number.isNaN(d.getTime())) c.registeredAfter = d.toISOString();
  }
  if (input.registeredBefore) {
    const d = new Date(input.registeredBefore);
    if (!Number.isNaN(d.getTime())) c.registeredBefore = d.toISOString();
  }

  // --- deposit conditions ---
  const minDeposit = toNumber(input.minDeposit);
  if (minDeposit > 0) c.minDeposit = Number(minDeposit.toFixed(2));

  const minDepositCount = toNumber(input.minDepositCount);
  if (minDepositCount > 0) c.minDepositCount = Math.floor(minDepositCount);

  if (c.minDeposit || c.minDepositCount) {
    c.depositPeriod = normalizePeriod(input.depositPeriod);
  }

  // --- turnover (play) conditions ---
  const minTurnover = toNumber(input.minTurnover);
  if (minTurnover > 0) {
    c.minTurnover = Number(minTurnover.toFixed(2));
    c.turnoverPeriod = normalizePeriod(input.turnoverPeriod);
  }

  return Object.keys(c).length ? c : null;
}

const VALID_PERIODS = new Set(["today", "7d", "30d", "thisMonth", "lifetime"]);
function normalizePeriod(value) {
  const v = String(value || "lifetime").trim();
  return VALID_PERIODS.has(v) ? v : "lifetime";
}

/**
 * Resolve a period keyword into a "since" Date (inclusive lower bound). Returns
 * null for "lifetime" (no lower bound). "thisMonth" = 1st of the current
 * calendar month at 00:00 local time (per user: เดือนนี้ = ตั้งแต่วันที่ 1).
 */
function periodSince(period, now = new Date()) {
  switch (period) {
    case "today": {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      return d;
    }
    case "7d":
      return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    case "30d":
      return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    case "thisMonth":
      return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    case "lifetime":
    default:
      return null;
  }
}

const PERIOD_LABEL = {
  today: "วันนี้",
  "7d": "ภายใน 7 วัน",
  "30d": "ภายใน 30 วัน",
  thisMonth: "เดือนนี้",
  lifetime: "ตลอดชีพ",
};

function money(n) {
  return toNumber(n).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Sum approved deposits + count for a user within an optional period.
 * Returns { total, count }.
 */
async function depositStats(prisma, { siteId, userId, since }) {
  const where = { siteId, userId, status: { in: APPROVED_DEPOSIT_STATUSES } };
  if (since) where.createdAt = { gte: since };
  const agg = await prisma.depositTransaction.aggregate({
    where,
    _sum: { amount: true },
    _count: { _all: true },
  });
  return {
    total: toNumber(agg._sum.amount),
    count: toNumber(agg._count && agg._count._all),
  };
}

/**
 * Sum bet amount (play / turnover) for a user within an optional period from
 * the game bet history. Returns the total bet amount.
 */
async function turnoverStat(prisma, { siteId, userId, since }) {
  const where = { siteId, userId };
  if (since) where.playedAt = { gte: since };
  const agg = await prisma.gameBetHistoryMock.aggregate({
    where,
    _sum: { betAmount: true },
  });
  return toNumber(agg._sum.betAmount);
}

/**
 * Evaluate all active conditions on a campaign for a member.
 * Returns { eligible: true } when the member passes (or there are no
 * conditions), or { eligible: false, reason, code } with a Thai reason.
 *
 * Requires a prisma client. If prisma is unavailable (memory-only smoke with no
 * DB) and there ARE conditions, we cannot verify -> treat as eligible=false
 * safe-guard only when strictly required; but for backward-compat memory smoke
 * with NO conditions we always pass.
 */
async function evaluateEligibility({ prisma, siteId, userId, campaign, now = new Date() }) {
  const conditions =
    (campaign && campaign.conditions) ||
    (campaign && campaign.reward && campaign.reward.metadata && campaign.reward.metadata.conditions) ||
    null;

  // No conditions -> anyone may redeem (backward compatible).
  if (!conditions || typeof conditions !== "object" || !Object.keys(conditions).length) {
    return { eligible: true };
  }

  // Conditions exist but no DB to verify against -> deny (can't confirm).
  if (!prisma || !userId) {
    return {
      eligible: false,
      code: "eligibility_unverifiable",
      reason: "ไม่สามารถตรวจสอบเงื่อนไขการรับโค้ดได้ในขณะนี้",
    };
  }

  // --- customer group (dropdown มาตรฐาน) ---
  if (conditions.customerGroup) {
    const g = conditions.customerGroup;

    if (g === "deposit_today") {
      const since = periodSince("today", now);
      const stats = await depositStats(prisma, { siteId, userId, since });
      if (stats.total <= 0) {
        return {
          eligible: false,
          code: "no_deposit_today",
          reason: "โค้ดนี้สำหรับสมาชิกที่ฝากภายในวันนี้เท่านั้น",
        };
      }
    } else if (g === "no_deposit") {
      const stats = await depositStats(prisma, { siteId, userId, since: null });
      if (stats.total > 0) {
        return {
          eligible: false,
          code: "already_deposited",
          reason: "โค้ดนี้สำหรับสมาชิกที่ยังไม่เคยฝากเท่านั้น",
        };
      }
    } else if (g === "has_deposit") {
      const stats = await depositStats(prisma, { siteId, userId, since: null });
      if (stats.total <= 0) {
        return {
          eligible: false,
          code: "never_deposited",
          reason: "โค้ดนี้สำหรับสมาชิกที่เคยฝากแล้วเท่านั้น",
        };
      }
    } else if (g === "line_member") {
      const line = await prisma.authIdentity.findFirst({
        where: { siteId, userId, provider: "line" },
        select: { id: true },
      });
      if (!line) {
        return {
          eligible: false,
          code: "not_line_member",
          reason: "โค้ดนี้สำหรับลูกค้าที่เชื่อมบัญชี LINE เท่านั้น",
        };
      }
    }
    // g === "new_member" is enforced by registeredWithinDays below (the admin
    // form sets registeredWithinDays when this group is chosen).
  }

  // --- registration date ---
  if (conditions.registeredWithinDays || conditions.registeredAfter || conditions.registeredBefore) {
    const user = await prisma.user.findFirst({
      where: { id: userId, siteId },
      select: { createdAt: true },
    });
    if (!user) {
      return { eligible: false, code: "member_not_found", reason: "ไม่พบข้อมูลสมาชิก" };
    }
    const registeredAt = new Date(user.createdAt);

    if (conditions.registeredWithinDays) {
      const cutoff = new Date(now.getTime() - conditions.registeredWithinDays * 24 * 60 * 60 * 1000);
      if (registeredAt.getTime() < cutoff.getTime()) {
        return {
          eligible: false,
          code: "registered_too_long_ago",
          reason: `โค้ดนี้สำหรับสมาชิกที่สมัครภายใน ${conditions.registeredWithinDays} วันเท่านั้น`,
        };
      }
    }
    if (conditions.registeredAfter) {
      const after = new Date(conditions.registeredAfter);
      if (registeredAt.getTime() < after.getTime()) {
        return {
          eligible: false,
          code: "registered_before_window",
          reason: `โค้ดนี้สำหรับสมาชิกที่สมัครตั้งแต่ ${formatDate(after)} เป็นต้นไป`,
        };
      }
    }
    if (conditions.registeredBefore) {
      const before = new Date(conditions.registeredBefore);
      if (registeredAt.getTime() > before.getTime()) {
        return {
          eligible: false,
          code: "registered_after_window",
          reason: `โค้ดนี้สำหรับสมาชิกที่สมัครก่อน ${formatDate(before)} เท่านั้น`,
        };
      }
    }
  }

  // --- deposit amount / count ---
  if (conditions.minDeposit || conditions.minDepositCount) {
    const period = conditions.depositPeriod || "lifetime";
    const since = periodSince(period, now);
    const stats = await depositStats(prisma, { siteId, userId, since });
    const label = PERIOD_LABEL[period] || "";

    if (conditions.minDeposit && stats.total < conditions.minDeposit) {
      return {
        eligible: false,
        code: "insufficient_deposit",
        reason: `โค้ดนี้ต้องฝาก${label ? label : ""}ตั้งแต่ ${money(conditions.minDeposit)} บาทขึ้นไป (คุณฝากแล้ว ${money(stats.total)} บาท)`,
      };
    }
    if (conditions.minDepositCount && stats.count < conditions.minDepositCount) {
      return {
        eligible: false,
        code: "insufficient_deposit_count",
        reason: `โค้ดนี้ต้องฝาก${label ? label : ""}อย่างน้อย ${conditions.minDepositCount} ครั้ง (คุณฝากแล้ว ${stats.count} ครั้ง)`,
      };
    }
  }

  // --- turnover / play ---
  if (conditions.minTurnover) {
    const period = conditions.turnoverPeriod || "lifetime";
    const since = periodSince(period, now);
    const turnover = await turnoverStat(prisma, { siteId, userId, since });
    const label = PERIOD_LABEL[period] || "";
    if (turnover < conditions.minTurnover) {
      return {
        eligible: false,
        code: "insufficient_turnover",
        reason: `โค้ดนี้ต้องมียอดเล่น${label ? label : ""}ตั้งแต่ ${money(conditions.minTurnover)} บาทขึ้นไป (คุณเล่นแล้ว ${money(turnover)} บาท)`,
      };
    }
  }

  return { eligible: true };
}

function formatDate(d) {
  try {
    return new Date(d).toLocaleString("th-TH", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (_e) {
    return String(d);
  }
}

/**
 * Human-readable summary of the conditions (for admin UI / logs).
 */
function describeConditions(conditions) {
  if (!conditions || typeof conditions !== "object") return [];
  const lines = [];
  if (conditions.customerGroup && CUSTOMER_GROUP_LABEL[conditions.customerGroup]) {
    lines.push(CUSTOMER_GROUP_LABEL[conditions.customerGroup]);
  }
  if (conditions.registeredWithinDays) lines.push(`สมัครภายใน ${conditions.registeredWithinDays} วัน`);
  if (conditions.registeredAfter) lines.push(`สมัครตั้งแต่ ${formatDate(conditions.registeredAfter)}`);
  if (conditions.registeredBefore) lines.push(`สมัครก่อน ${formatDate(conditions.registeredBefore)}`);
  if (conditions.minDeposit) {
    const label = PERIOD_LABEL[conditions.depositPeriod] || "";
    lines.push(`ฝาก${label ? label + " " : ""}≥ ${money(conditions.minDeposit)} บาท`);
  }
  if (conditions.minDepositCount) {
    const label = PERIOD_LABEL[conditions.depositPeriod] || "";
    lines.push(`ฝาก${label ? label + " " : ""}≥ ${conditions.minDepositCount} ครั้ง`);
  }
  if (conditions.minTurnover) {
    const label = PERIOD_LABEL[conditions.turnoverPeriod] || "";
    lines.push(`ยอดเล่น${label ? label + " " : ""}≥ ${money(conditions.minTurnover)} บาท`);
  }
  return lines;
}

module.exports = {
  normalizeConditions,
  evaluateEligibility,
  describeConditions,
  periodSince,
  PERIOD_LABEL,
  CUSTOMER_GROUP_LABEL,
  VALID_CUSTOMER_GROUPS,
  // exported for tests
  depositStats,
  turnoverStat,
};
