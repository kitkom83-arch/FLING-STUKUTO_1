// Move the Telegram webhook to a new BASE_URL, reusing the encrypted bot token
// in AuthProviderSecret + TELEGRAM_WEBHOOK_SECRET from env. No token typing.
// Usage (on VPS): BASE_URL=https://maha1.duckdns.org node scripts/move-telegram-webhook.js
require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const authProviderService = require("../src/services/authProvider.service.js");

const p = new PrismaClient();
const BASE_URL = process.env.BASE_URL || "https://maha1.duckdns.org";
const WEBHOOK_URL = `${BASE_URL}/api/auth/telegram/webhook`;

async function tg(botToken, method, body) {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  return res.json();
}

async function main() {
  const site = await p.site.findFirst({ where: { code: "PG77" } });
  if (!site) throw new Error("Site PG77 not found");

  const botToken = await authProviderService.getSecret(site.id, "telegram");
  if (!botToken) throw new Error("No Telegram bot token stored (provider not configured)");

  const SECRET = process.env.TELEGRAM_WEBHOOK_SECRET || "";
  if (!SECRET) throw new Error("TELEGRAM_WEBHOOK_SECRET not set in env");

  console.log("Setting webhook ->", WEBHOOK_URL);
  const set = await tg(botToken, "setWebhook", {
    url: WEBHOOK_URL,
    secret_token: SECRET,
    allowed_updates: ["message"],
    drop_pending_updates: true,
  });
  console.log("setWebhook ok:", set.ok, set.description || "");

  const info = await tg(botToken, "getWebhookInfo", {});
  const r = info.result || {};
  console.log("webhook url    :", r.url);
  console.log("pending updates:", r.pending_update_count);
  console.log("last error     :", r.last_error_message || "(none)");
  process.exit(set.ok ? 0 : 1);
}

main().catch((e) => { console.error("ERROR:", e.message); process.exit(1); });
