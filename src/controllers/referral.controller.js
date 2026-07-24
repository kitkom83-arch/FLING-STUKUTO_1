"use strict";

const { success } = require("../utils/response");
const referralService = require("../services/referral.service");

function baseUrlOf(req) {
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  return host ? `${proto}://${host}` : "";
}

async function myReferral(req, res) {
  return success(
    res,
    await referralService.getMyReferral({
      siteId: req.siteId,
      userId: req.user.id,
      baseUrl: baseUrlOf(req),
    })
  );
}

module.exports = { myReferral };
