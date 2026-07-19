"use strict";

const { OROPLAY_KILL_SWITCH_STATES } = require("../game-provider-oroplay/oroplayTransferPersistence.constants");
const {
  lockAdvisoryKey,
  lockTransferControls,
  resolveSqlTag,
} = require("./oroplayPersistenceTransaction");

function scopeKeys(siteId, operation) {
  return ["global", `site:${siteId}`, `operation:${siteId}:${operation}`];
}

function createOroplayKillSwitchService(prisma, options = {}) {
  if (!prisma) throw new Error("prisma is required.");
  const sql = resolveSqlTag(options.sql);
  return {
    async assertTransferAllowed({ tx, siteId, operation }) {
      if (!tx || typeof tx.$queryRaw !== "function") {
        throw new Error("transaction context is required for transfer authorization.");
      }
      return lockTransferControls(tx, sql, siteId, operation);
    },

    async transition({ scopeKey, siteId = null, scope, operation = null, toState, reasonCode, actor }) {
      if (!OROPLAY_KILL_SWITCH_STATES.includes(toState)) throw new Error("invalid kill-switch state.");
      return prisma.$transaction(async (tx) => {
        await lockAdvisoryKey(tx, sql, `control:${scopeKey}`);
        const rows = await tx.$queryRaw(
          sql`SELECT * FROM "oroplay_kill_switches" WHERE "scopeKey" = ${scopeKey} FOR UPDATE`
        );
        if (!Array.isArray(rows) || rows.length > 1) throw new Error("kill-switch projection is unreadable.");
        const current = rows[0] || null;
        if (!current) {
          const created = await tx.oroplayKillSwitch.create({
            data: { scopeKey, siteId, scope, operation, state: toState, reasonCode, changedBy: actor, transitionSeq: 1 },
          });
          await tx.oroplayKillSwitchTransition.create({
            data: { killSwitchId: created.id, sequence: 1, fromState: null, toState, reasonCode, actor },
          });
          return created;
        }
        const sequence = current.transitionSeq + 1;
        const updated = await tx.oroplayKillSwitch.update({
          where: { id_transitionSeq: { id: current.id, transitionSeq: current.transitionSeq } },
          data: { state: toState, reasonCode, changedBy: actor, transitionSeq: sequence },
        });
        await tx.oroplayKillSwitchTransition.create({
          data: { killSwitchId: current.id, sequence, fromState: current.state, toState, reasonCode, actor },
        });
        return updated;
      });
    },
  };
}

module.exports = { createOroplayKillSwitchService, scopeKeys };
