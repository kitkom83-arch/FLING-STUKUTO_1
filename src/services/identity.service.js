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

async function listIdentities(siteId, userId) {
  const rows = await prisma.authIdentity.findMany({
    where: { siteId, userId },
    select: { provider: true, displayName: true, providerEmail: true, verifiedAt: true },
  });
  return rows;
}

module.exports = { findUserByIdentity, linkIdentity, unlinkIdentity, listIdentities };
