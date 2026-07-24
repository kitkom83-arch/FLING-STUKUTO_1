"use strict";

const { success } = require("../utils/response");
const commissionService = require("../services/commission.service");

async function status(req, res) {
  return success(res, await commissionService.getStatus({ siteId: req.siteId, userId: req.user.id }));
}

async function claim(req, res) {
  return success(res, await commissionService.claim({ siteId: req.siteId, userId: req.user.id }));
}

module.exports = { status, claim };
