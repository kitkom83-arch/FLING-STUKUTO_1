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

// POST /member/referral/redeem — move referral-pocket earnings into the main
// cash wallet (subject to the Tab 2 withdraw rules), from where the member can
// withdraw them normally.
async function redeem(req, res) {
  const amount = (req.body && req.body.amount);
  return success(
    res,
    await referralService.redeemReferralWallet({
      siteId: req.siteId,
      userId: req.user.id,
      amount,
    })
  );
}

module.exports = { myReferral, redeem };
