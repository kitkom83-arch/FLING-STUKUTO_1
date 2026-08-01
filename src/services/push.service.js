"use strict";

// Web Push (VAPID) — sends browser/phone push notifications that reach the
// member even when the web app is closed. Fail-soft everywhere: a missing key
// or a send error must never break the broadcast/deposit flow that calls it.

const webpush = require("web-push");
const prisma = require("../config/prisma");
const env = require("../config/env");

let configured = false;
function ensureConfigured() {
  if (configured) return env.webPush.privateKey ? true : false;
  const { publicKey, privateKey, subject } = env.webPush || {};
  if (!publicKey || !privateKey) return false;
  try {
    webpush.setVapidDetails(subject || "mailto:admin@example.com", publicKey, privateKey);
    configured = true;
    return true;
  } catch (_e) {
    return false;
  }
}

function publicKey() {
  return (env.webPush && env.webPush.publicKey) || "";
}

// Upsert a subscription for a member/device (endpoint is the unique key).
async function saveSubscription({ siteId, userId, subscription, userAgent }) {
  if (!subscription || !subscription.endpoint || !subscription.keys) {
    const e = new Error("invalid subscription"); e.statusCode = 400; throw e;
  }
  const { endpoint } = subscription;
  const p256dh = subscription.keys.p256dh || "";
  const auth = subscription.keys.auth || "";
  if (!p256dh || !auth) { const e = new Error("missing keys"); e.statusCode = 400; throw e; }
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { siteId, userId: userId || null, endpoint, p256dh, auth, userAgent: userAgent || null },
    update: { siteId, userId: userId || null, p256dh, auth, userAgent: userAgent || null },
  });
  return { ok: true };
}

async function removeSubscription(endpoint) {
  if (!endpoint) return { ok: false };
  try { await prisma.pushSubscription.deleteMany({ where: { endpoint } }); } catch (_e) { /* ignore */ }
  return { ok: true };
}

// Send a push payload to every subscriber of a site. Prunes expired endpoints
// (404/410). Returns a small summary; never throws.
async function sendToSite(siteId, payload) {
  if (!ensureConfigured()) return { enabled: false, sent: 0 };
  let subs = [];
  try { subs = await prisma.pushSubscription.findMany({ where: { siteId } }); } catch (_e) { return { enabled: true, sent: 0 }; }
  if (!subs.length) return { enabled: true, sent: 0 };
  const body = JSON.stringify(payload || {});
  let sent = 0;
  const expired = [];
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 60 * 60 * 24 });
      sent += 1;
    } catch (err) {
      const code = err && err.statusCode;
      if (code === 404 || code === 410) expired.push(s.endpoint);
    }
  }));
  if (expired.length) { try { await prisma.pushSubscription.deleteMany({ where: { endpoint: { in: expired } } }); } catch (_e) { /* ignore */ } }
  return { enabled: true, sent, pruned: expired.length };
}

module.exports = { publicKey, saveSubscription, removeSubscription, sendToSite };
