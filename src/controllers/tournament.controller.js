"use strict";

const { success } = require("../utils/response");
const tournamentService = require("../services/tournament.service");

async function listMine(req, res) {
  return success(res, await tournamentService.listForMember({ siteId: req.siteId, userId: req.user.id, query: req.query }));
}

async function claim(req, res) {
  return success(res, await tournamentService.claim({ siteId: req.siteId, userId: req.user.id, tournamentId: req.params.id }));
}

module.exports = { listMine, claim };
