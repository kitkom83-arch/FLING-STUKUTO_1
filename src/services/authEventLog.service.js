"use strict";

const prisma = require("../config/prisma");

// Fire-and-forget authentication audit/usage log. NEVER pass OTP codes,
// passwords, tokens or secrets in here — only the event, status and coarse
// metadata (masked phone, provider, ip).

function maskPhone(phone) {
  const s = String(phone || "");
  if (!s) return null;
  if (s.length <= 4) return "***";
  return `${s.slice(0, 3)}****${s.slice(-2)}`;
}

async function record({ siteId, phone, event, status, provider = "local", ip, detail }) {
  if (!siteId || !event || !status) return;
  try {
    await prisma.authEventLog.create({
      data: {
        siteId,
        phone: maskPhone(phone),
        event: String(event).slice(0, 60),
        status: String(status).slice(0, 30),
        provider: String(provider || "local").slice(0, 20),
        ip: ip ? String(ip).slice(0, 60) : null,
        detail: detail ? String(detail).slice(0, 200) : null,
      },
    });
  } catch (_error) {
    // Audit logging must never break the auth flow.
  }
}

module.exports = { record };
