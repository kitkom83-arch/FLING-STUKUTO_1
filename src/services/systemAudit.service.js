const prisma = require("../config/prisma");
const { cleanSearch, pagination } = require("../utils/query");

/**
 * Record a system/security audit event that is NOT tied to an admin action.
 * Used for auto-deposit credits, rate-limit blocks, webhook ingests, etc.
 * Fail-safe: never throws — audit logging must not break the primary flow.
 *
 * @param {object} entry
 * @param {import('@prisma/client').Prisma.TransactionClient} [entry.tx]
 * @param {string} entry.siteId
 * @param {string} [entry.userId]
 * @param {string} entry.category   deposit | withdraw | security | webhook | promotion
 * @param {string} entry.action     auto_credit | rate_limited | reconcile | bonus_granted
 * @param {string} [entry.status]   info | success | blocked | fail
 * @param {string} [entry.channel]
 * @param {string} [entry.referenceType]
 * @param {string} [entry.referenceId]
 * @param {string|number} [entry.amount]
 * @param {string} [entry.ip]
 * @param {object} [entry.metadata]
 */
async function logSystemEvent(entry = {}) {
  const client = entry.tx || prisma;
  try {
    if (!entry.siteId || !entry.category || !entry.action) return null;
    return await client.systemAuditLog.create({
      data: {
        siteId: entry.siteId,
        userId: entry.userId || null,
        category: entry.category,
        action: entry.action,
        status: entry.status || "info",
        channel: entry.channel || null,
        referenceType: entry.referenceType || null,
        referenceId: entry.referenceId || null,
        amount: entry.amount != null ? String(entry.amount) : null,
        ip: entry.ip || null,
        metadata: entry.metadata && typeof entry.metadata === "object" ? entry.metadata : null,
      },
    });
  } catch (_e) {
    return null;
  }
}

async function listSystemAuditLogs(query = {}, siteId = null) {
  const { skip, take } = pagination(query, { limit: 100, maxLimit: 200 });
  const search = cleanSearch(query.search);
  const where = { ...(siteId ? { siteId } : {}) };
  if (query.category) where.category = String(query.category);
  if (query.action) where.action = String(query.action);
  if (query.status) where.status = String(query.status);
  if (query.userId || query.user_id) where.userId = query.userId || query.user_id;
  if (search) {
    where.OR = [
      { action: { contains: search, mode: "insensitive" } },
      { category: { contains: search, mode: "insensitive" } },
      { referenceId: { contains: search, mode: "insensitive" } },
      { channel: { contains: search, mode: "insensitive" } },
      { userId: { contains: search, mode: "insensitive" } },
    ];
  }
  return prisma.systemAuditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip,
    take,
  });
}

module.exports = { logSystemEvent, listSystemAuditLogs };
