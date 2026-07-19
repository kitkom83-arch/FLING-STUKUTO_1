"use strict";

const {
  OROPLAY_KILL_SWITCH_STATES,
  OROPLAY_ORDER_TRANSITIONS,
  OROPLAY_TRANSFER_OPERATIONS,
  isAllowedTransition,
} = require("../game-provider-oroplay/oroplayTransferPersistence.constants");

function resolveSqlTag(injectedSql) {
  if (typeof injectedSql !== "function") {
    throw new Error("A compatible SQL tag must be injected; ORO-4 Gate 1 has no runtime Prisma wiring.");
  }
  return injectedSql;
}

function scopeKeys(siteId, operation) {
  if (!siteId) throw new Error("siteId is required.");
  if (!OROPLAY_TRANSFER_OPERATIONS.includes(operation)) throw new Error("unsupported ORO-4 transfer operation.");
  return Object.freeze(["global", `site:${siteId}`, `operation:${siteId}:${operation}`]);
}

async function lockAdvisoryKey(tx, sql, key) {
  await tx.$queryRaw(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

async function lockUserGuard(tx, sql, siteId, userId) {
  const scopeKey = `user:${siteId}:${userId}`;
  await lockAdvisoryKey(tx, sql, scopeKey);
  await tx.oroplayUserTransferGuard.upsert({
    where: { siteId_userId: { siteId, userId } },
    create: { siteId, userId, active: false, transitionSeq: 0 },
    update: {},
  });
  const rows = await tx.$queryRaw(
    sql`SELECT * FROM "oroplay_user_transfer_guards" WHERE "siteId" = ${siteId} AND "userId" = ${userId} FOR UPDATE`
  );
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error("durable user transfer guard is unreadable.");
  return rows[0];
}

async function lockApprovalEnvelope(tx, sql, digest) {
  const rows = await tx.$queryRaw(
    sql`SELECT * FROM "oroplay_approval_envelopes" WHERE "digest" = ${digest} FOR UPDATE`
  );
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error("ORO-4 approval envelope is missing or ambiguous.");
  }
  return rows[0];
}

async function lockTransferControls(tx, sql, siteId, operation) {
  const keys = scopeKeys(siteId, operation);
  const rows = [];
  for (const key of keys) {
    await lockAdvisoryKey(tx, sql, `control:${key}`);
    const result = await tx.$queryRaw(
      sql`SELECT * FROM "oroplay_kill_switches" WHERE "scopeKey" = ${key} FOR UPDATE`
    );
    if (!Array.isArray(result)) throw new Error(`OroPlay kill switch ${key} is unreadable; transfer denied.`);
    rows.push(...result);
  }
  const byKey = new Map();
  for (const row of rows) {
    if (!keys.includes(row.scopeKey) || byKey.has(row.scopeKey)) {
      throw new Error("OroPlay kill switches are malformed or ambiguous; transfer denied.");
    }
    byKey.set(row.scopeKey, row);
  }
  const global = byKey.get("global");
  if (!global || !OROPLAY_KILL_SWITCH_STATES.includes(global.state)) {
    throw new Error("OroPlay global kill switch is missing or malformed; transfer denied.");
  }
  for (const key of keys) {
    const row = byKey.get(key);
    if (row && !OROPLAY_KILL_SWITCH_STATES.includes(row.state)) {
      throw new Error(`OroPlay kill switch ${key} is malformed; transfer denied.`);
    }
    if (row && row.state === "blocked") throw new Error(`OroPlay transfer blocked by kill switch ${key}.`);
  }
  return Object.freeze({ allowed: true, evaluatedScopeKeys: keys });
}

async function lockOrder(tx, sql, orderId) {
  const rows = await tx.$queryRaw(
    sql`SELECT * FROM "oroplay_transfer_orders" WHERE "id" = ${orderId} FOR UPDATE`
  );
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error("transfer order not found or unreadable.");
  return rows[0];
}

async function lockAttempt(tx, sql, orderId, attemptId) {
  const rows = await tx.$queryRaw(
    sql`SELECT * FROM "oroplay_transfer_attempts" WHERE "orderId" = ${orderId} AND "id" = ${attemptId} FOR UPDATE`
  );
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error("transfer attempt not found or unreadable.");
  return rows[0];
}

async function lockReconciliationCase(tx, sql, caseId) {
  const rows = await tx.$queryRaw(
    sql`SELECT * FROM "oroplay_reconciliation_cases" WHERE "id" = ${caseId} FOR UPDATE`
  );
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error("reconciliation case not found or unreadable.");
  }
  return rows[0];
}

async function appendOrderTransition(tx, { order, attemptId = null, attemptSequence = null, toState, reasonCode, actor }) {
  if (!isAllowedTransition(OROPLAY_ORDER_TRANSITIONS, order.state, toState)) {
    throw new Error(`Invalid ORO-4 order transition: ${order.state} -> ${toState}.`);
  }
  const sequence = Number(order.transitionSeq) + 1;
  const updated = await tx.oroplayTransferOrder.update({
    where: { id_version: { id: order.id, version: order.version } },
    data: { state: toState, version: { increment: 1 }, transitionSeq: sequence },
  });
  await tx.oroplayTransferStateTransition.create({
    data: {
      siteId: order.siteId,
      userId: order.userId,
      orderId: order.id,
      attemptId,
      attemptSequence,
      sequence,
      fromState: order.state,
      toState,
      reasonCode,
      actor,
    },
  });
  return updated;
}

module.exports = {
  resolveSqlTag,
  scopeKeys,
  lockAdvisoryKey,
  lockUserGuard,
  lockApprovalEnvelope,
  lockTransferControls,
  lockOrder,
  lockAttempt,
  lockReconciliationCase,
  appendOrderTransition,
};
