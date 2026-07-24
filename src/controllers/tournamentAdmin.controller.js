"use strict";

const { success } = require("../utils/response");
const tournamentService = require("../services/tournament.service");
const { logAdminAction } = require("../services/adminLog.service");

async function list(req, res) {
  return success(res, await tournamentService.listAdmin({ siteId: req.siteId }));
}

async function create(req, res) {
  const t = await tournamentService.createTournament({ siteId: req.siteId, body: req.body });
  await logAdminAction({ admin: req.admin, action: "tournament.create", targetType: "tournament", targetId: t.id, after: t, req, siteId: req.siteId });
  return success(res, t, 201);
}

async function update(req, res) {
  const t = await tournamentService.updateTournament({ siteId: req.siteId, id: req.params.id, body: req.body });
  await logAdminAction({ admin: req.admin, action: "tournament.update", targetType: "tournament", targetId: t.id, after: t, req, siteId: req.siteId });
  return success(res, t);
}

async function remove(req, res) {
  const result = await tournamentService.removeTournament({ siteId: req.siteId, id: req.params.id });
  await logAdminAction({ admin: req.admin, action: "tournament.delete", targetType: "tournament", targetId: req.params.id, req, siteId: req.siteId });
  return success(res, result);
}

module.exports = { list, create, update, remove };
