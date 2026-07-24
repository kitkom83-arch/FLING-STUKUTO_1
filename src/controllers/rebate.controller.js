"use strict";

const { success } = require("../utils/response");
const rebateService = require("../services/rebate.service");

async function status(req, res) {
  return success(res, await rebateService.getStatus({ siteId: req.siteId, userId: req.user.id }));
}

async function claim(req, res) {
  return success(res, await rebateService.claim({ siteId: req.siteId, userId: req.user.id, req }));
}

module.exports = { status, claim };
