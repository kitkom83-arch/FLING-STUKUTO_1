"use strict";

const prisma = require("../config/prisma");

// Links external login identities (Telegram / Google / LINE) to a member. One
// member may hold several identities; a provider subject maps to exactly one
// member per tenant.

// Find the member linked to a given provider subject, or null.
async function findUserByIdentity(siteId, provider, providerSubject) {
  const row = await prisma.authIdentity.findUnique({
    where: { siteId_provider_providerSubject: { siteId, provider, providerSubject: String(providerSubject) } },
    include: { user: { include: { site: true } } },
  });
  return row ? row.user : null;
}

// Create or update an identity link for a member.
async function linkIdentity(siteId, userId, provider, { providerSubject, providerEmail, displayName }) {
  const subject = String(providerSubject);
  return prisma.authIdentity.upsert({
    where: { siteId_provider_providerSubject: { siteId, provider, providerSubject: subject } },
    update: { userId, providerEmail: providerEmail || null, displayName: displayName || null, verifiedAt: new Date() },
    create: {
      siteId,
      userId,
      provider,
      providerSubject: subject,
      providerEmail: providerEmail || null,
      displayName: displayName || null,
      verifiedAt: new Date(),
    },
  });
}

async function unlinkIdentity(siteId, userId, provider) {
  return prisma.authIdentity.deleteMany({ where: { siteId, userId, provider } });
}

// Enforce "1 email = 1 user": returns the userId that already owns this email
// (any provider) on the tenant, or null. Used to block a new sign-up that would
// bind an email already tied to a different member.
async function findUserIdByEmail(siteId, email) {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean) return null;
  const row = await prisma.authIdentity.findFirst({
    where: { siteId, providerEmail: { equals: clean, mode: "insensitive" } },
    select: { userId: true },
  });
  return row ? row.userId : null;
}

async function listIdentities(siteId, userId) {
  const rows = await prisma.authIdentity.findMany({
    where: { siteId, userId },
    select: { provider: true, providerSubject: true, displayName: true, providerEmail: true, verifiedAt: true },
  });
  return rows;
}

// Flatten a member's linked identities into a display-friendly contact summary:
// email (from google/line), telegramId (telegram providerSubject = chatId).
async function getContactIdentities(siteId, userId) {
  const rows = await listIdentities(siteId, userId);
  const out = { email: "", telegramId: "", google: "", line: "" };
  for (const r of rows) {
    if (r.provider === "telegram") out.telegramId = String(r.providerSubject || "");
    if (r.provider === "google") out.google = String(r.providerEmail || "");
    if (r.provider === "line") out.line = String(r.providerEmail || "");
    if (!out.email && r.providerEmail) out.email = String(r.providerEmail);
  }
  return out;
}

module.exports = { findUserByIdentity, linkIdentity, unlinkIdentity, listIdentities, getContactIdentities, findUserIdByEmail };
