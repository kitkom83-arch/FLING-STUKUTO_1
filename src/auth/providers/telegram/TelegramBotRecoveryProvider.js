"use strict";

/**
 * TelegramBotRecoveryProvider
 * ---------------------------
 * Sends a password-recovery message via the Telegram Bot API. Uses the same Bot
 * Token as Telegram Login (secret, from the encrypted store). The bot can only
 * message a chat that has previously started the bot, so `chatId` is the
 * member's Telegram id (their identity subject).
 *
 * Bot API: POST https://api.telegram.org/bot<token>/sendMessage { chat_id, text }
 */

const DEFAULT_API_BASE = "https://api.telegram.org";

async function sendMessage({ botToken, chatId, text, replyMarkup, apiBase = DEFAULT_API_BASE }) {
  if (!botToken) return { ok: false, reason: "missing_bot_token" };
  if (!chatId) return { ok: false, reason: "missing_chat_id" };

  const url = `${apiBase}/bot${botToken}/sendMessage`;
  try {
    const payload = { chat_id: chatId, text, disable_web_page_preview: true };
    if (replyMarkup) payload.reply_markup = replyMarkup;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, reason: "telegram_api_error", status: res.status };
    }
    return { ok: true, messageId: json.result && json.result.message_id };
  } catch (err) {
    return { ok: false, reason: "network_error", error: err.message };
  }
}

// Backwards-compatible alias used by the password recovery flow.
const sendRecoveryMessage = sendMessage;

module.exports = { sendMessage, sendRecoveryMessage };
