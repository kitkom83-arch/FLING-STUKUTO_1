"use strict";

const jwt = require("jsonwebtoken");
const env = require("../config/env");
const { success, fail } = require("../utils/response");
const pushService = require("../services/push.service");

// Soft-decode the member token (subscribe works for guests too; userId links it
// to the member when logged in).
function softUserId(req) {
  let uid = req.userId || (req.user && req.user.id) || null;
  if (uid) return uid;
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    if (scheme === "Bearer" && token) {
      const payload = jwt.verify(token, env.jwtSecret);
      if (payload && payload.type === "member" && (!payload.siteId || payload.siteId === req.siteId)) return payload.sub;
    }
  } catch (_e) { /* anonymous */ }
  return null;
}

// GET /api/push/public-key -> the site VAPID public key for the client.
async function publicKey(req, res) {
  return success(res, { publicKey: pushService.publicKey() });
}

// POST /api/push/subscribe { subscription }
async function subscribe(req, res) {
  const subscription = req.body && req.body.subscription;
  if (!subscription) return fail(res, "subscription required", 400);
  try {
    await pushService.saveSubscription({
      siteId: req.siteId,
      userId: softUserId(req),
      subscription,
      userAgent: String(req.headers["user-agent"] || "").slice(0, 300),
    });
    return success(res, { ok: true });
  } catch (e) {
    return fail(res, e.message || "subscribe failed", e.statusCode || 400);
  }
}

// POST /api/push/unsubscribe { endpoint }
async function unsubscribe(req, res) {
  const endpoint = req.body && req.body.endpoint;
  await pushService.removeSubscription(endpoint);
  return success(res, { ok: true });
}

module.exports = { publicKey, subscribe, unsubscribe };
