"use strict";

// Bank SMS deposit-notification parser (KBANK / SCB). Data-driven regex
// profiles so patterns can move to DB + admin editing later without code change.
// Ported from the standalone SMS ingestion design.

const PROFILES = {
  KBANK: {
    profileId: "kbk-std",
    bankCode: "KBANK",
    patterns: [
      // Thai: "01/08/58 08:00 บชX292955X เงินเข้า 500.00 คงเหลือ 5500.00บ"
      { id: "kbk-th-deposit", regex: /บช\s*X?(\d+)X?\s*เงินเข้า\s*([\d,]+\.\d{2})/u, fields: { accountLast4: 1, amount: 2 } },
      // Thai (spaced/dashed acct, optional decimals): "02/08/69 03:46 บช X-2073 เงินเข้า 5.00 คงเหลือ 5.06 บ."
      { id: "kbk-th-deposit-spaced", regex: /บช\s*[Xx]?[-\s]*(\d{4})\s*เงินเข้า\s*([\d,]+(?:\.\d{1,2})?)/u, fields: { accountLast4: 1, amount: 2 } },
      // English: "A/C X292955X Deposit 500.00 ..."
      { id: "kbk-en-deposit", regex: /A\/C\s*X?(\d+)X?\s*Deposit\s*([\d,]+\.\d{2})/iu, fields: { accountLast4: 1, amount: 2 } },
    ],
  },
  SCB: {
    profileId: "scb-std",
    bankCode: "SCB",
    patterns: [
      // Thai: "บัญชี x1234 รับเงิน 500.00 บาท ..."
      { id: "scb-th-credit", regex: /(?:บัญชี|เลขที่บัญชี)?\s*[xX]?(\d{4})\s*(?:รับเงิน|เงินเข้า|ได้รับเงิน)\s*([\d,]+\.\d{2})/u, fields: { accountLast4: 1, amount: 2 } },
      // English: "Acct x1234 received THB 500.00"
      { id: "scb-en-credit", regex: /(?:Acct|A\/C|Account)?\s*[xX]?(\d{4}).*?(?:received|credited)\s*(?:THB\s*)?([\d,]+\.\d{2})/iu, fields: { accountLast4: 1, amount: 2 } },
    ],
  },
};

// Default trusted senders per bank (spoof defence). Admin can override per account.
const DEFAULT_SENDERS = {
  KBANK: ["KBANK", "92219"],
  SCB: ["SCB", "027777777"],
};

function getProfile(bankCode) {
  return PROFILES[String(bankCode || "").toUpperCase()] || null;
}

// Strip personal data (names, long digit runs) per PDPA data-minimisation.
function redact(body) {
  return String(body)
    .replace(/\b\d{6,}\b/g, (m) => "*".repeat(m.length))
    .replace(/(จาก|from)\s+[^\d\n]{2,40}/giu, "$1 [redacted]")
    .trim();
}

// Parse a raw amount string ("1,500.00") -> integer cents.
function amountToCents(raw) {
  const clean = String(raw || "").replace(/,/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const cents = Math.round(Number(clean) * 100);
  return Number.isFinite(cents) && cents > 0 ? cents : null;
}

// parse(bankCode, body) -> { matched, accountLast4, amountCents, parseConfidence, patternId, redactedBody }
function parse(bankCode, body) {
  const profile = getProfile(bankCode);
  const redactedBody = redact(body);
  if (!profile) {
    return { matched: false, accountLast4: null, amountCents: null, parseConfidence: "LOW", patternId: null, redactedBody };
  }
  for (const pattern of profile.patterns) {
    const m = String(body).match(pattern.regex);
    if (!m) continue;
    const accountLast4 = m[pattern.fields.accountLast4] ? String(m[pattern.fields.accountLast4]).slice(-4) : null;
    const amountCents = amountToCents(m[pattern.fields.amount]);
    if (!amountCents || !accountLast4) {
      return { matched: false, accountLast4: accountLast4 || null, amountCents, parseConfidence: "LOW", patternId: pattern.id, redactedBody };
    }
    return { matched: true, accountLast4, amountCents, parseConfidence: "HIGH", patternId: pattern.id, redactedBody };
  }
  return { matched: false, accountLast4: null, amountCents: null, parseConfidence: "LOW", patternId: null, redactedBody };
}

// Is the SMS sender trusted for this bank/account? (spoof defence)
function senderAllowed(bankCode, sender, account) {
  const list = [...(DEFAULT_SENDERS[String(bankCode || "").toUpperCase()] || [])];
  if (account && account.allowedSender) list.push(account.allowedSender);
  if (list.length === 0) return true;
  const norm = String(sender || "").trim().toUpperCase();
  return list.some((s) => norm === String(s).trim().toUpperCase());
}

// Best-effort amount extraction for generic webhook text (Flow B). Any bank /
// LINE / forwarder. We look for a credit keyword followed by a Thai-baht amount,
// falling back to the largest plausible number. Result is ALWAYS confidence
// "MANUAL" — webhook events never auto-credit; an admin approves them.
const CREDIT_KEYWORDS = /(?:เงินเข้า|รับเงิน|ได้รับเงิน|โอนเข้า|ยอดเงินเข้า|credited|received|deposit)/iu;

function parseWebhookAmount(text) {
  const body = String(text || "");
  const last4Match = body.match(/[xX*]\s*[-\s]?(\d{4})\b/);
  const accountLast4 = last4Match ? last4Match[1] : null;

  // Prefer the amount that appears right after a credit keyword (allow a few
  // non-amount chars in between, e.g. "เงินเข้า" then a space).
  const kw = body.match(new RegExp(CREDIT_KEYWORDS.source + "[^\\d]{0,12}([\\d,]+(?:\\.\\d{1,2})?)", "iu"));
  let amountCents = kw ? amountToCents(kw[1]) : null;

  // Fallback: the largest currency-looking number (prefer 2-decimal amounts;
  // else any bare integer amount).
  if (!amountCents) {
    let candidates = (body.match(/[\d,]+\.\d{2}/g) || []).map(amountToCents).filter(Boolean);
    if (!candidates.length) candidates = (body.match(/\b[\d,]{1,12}\b/g) || []).map(amountToCents).filter(Boolean);
    if (candidates.length) amountCents = Math.max(...candidates);
  }
  return { amountCents: amountCents || null, accountLast4, redactedBody: redact(body), parseConfidence: "MANUAL" };
}

module.exports = { PROFILES, DEFAULT_SENDERS, getProfile, redact, amountToCents, parse, senderAllowed, parseWebhookAmount };
