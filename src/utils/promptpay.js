// PromptPay QR (EMVCo standard) — generated locally, NO payment gateway / API.
// Ported from the user's ShopHub project (web/src/lib/promptpay.js). Produces a
// PromptPay payload string that Thai banking apps can scan. Amount is embedded
// so the payer transfers the EXACT amount (used for auto-reconcile by amount).

// Keep only digits (mobile numbers may be entered as 08X-XXX-XXXX etc).
function sanitizeId(id) {
  return String(id || "").replace(/[^0-9]/g, "");
}

// Formats a single TLV field: 2-digit id + 2-digit length + value.
function tlv(id, value) {
  const len = String(value.length).padStart(2, "0");
  return `${id}${len}${value}`;
}

// Normalizes a PromptPay target into the EMVCo account value.
// - 13-digit national/tax ID -> used as-is.
// - Mobile number -> 0066 + number without leading 0 (13 chars total).
// - e-Wallet (15 digits) -> used as-is.
function formatTarget(id) {
  const digits = sanitizeId(id);
  if (digits.length >= 15) return digits;
  if (digits.length === 13) return digits;
  const local = digits.replace(/^0/, "");
  return ("0066" + local).padStart(13, "0");
}

// Mobile uses sub-tag 01; 13/15-digit values (national ID / e-wallet) use 02.
function targetTag(id) {
  const digits = sanitizeId(id);
  if (digits.length === 13 || digits.length === 15) return "02";
  return "01";
}

// CRC-16/CCITT-FALSE checksum (poly 0x1021, init 0xFFFF), uppercase hex.
function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

// Builds a PromptPay EMVCo payload string for the given id and amount.
// amount = 0/undefined -> static (no-amount) QR.
function promptPayPayload(id, amount) {
  const cleanAmount = Number(amount);
  const hasAmount = Number.isFinite(cleanAmount) && cleanAmount > 0;

  const aid = tlv("00", "A000000677010111");
  const account = tlv(targetTag(id), formatTarget(id));
  const merchantAccount = tlv("29", aid + account);

  const parts = [
    tlv("00", "01"), // payload format indicator
    tlv("01", hasAmount ? "12" : "11"), // 11 = static, 12 = dynamic (with amount)
    merchantAccount,
    tlv("58", "TH"), // country
    tlv("53", "764"), // currency = THB
  ];
  if (hasAmount) parts.push(tlv("54", cleanAmount.toFixed(2)));

  const withoutCrc = parts.join("") + "6304";
  return withoutCrc + crc16(withoutCrc);
}

module.exports = { promptPayPayload, crc16, sanitizeId };
