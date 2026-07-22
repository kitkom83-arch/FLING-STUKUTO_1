"use strict";

/**
 * TrueMoney Gift Voucher redeem (angpao / ซองของขวัญ).
 *
 * A TrueMoney gift link looks like:
 *   https://gift.truemoney.com/campaign/?v=<VOUCHER_HASH>
 * Redeeming pushes the voucher amount into OUR wallet (identified by mobile).
 *
 * Public redeem endpoint (unofficial, widely used):
 *   POST https://gift.truemoney.com/campaign/vouchers/<hash>/redeem
 *   body: { mobile: "<our wallet mobile>", voucher_hash: "<hash>" }
 *   -> { status: { code, message }, data: { voucher: { amount_baht } } }
 *
 * Mock adapter is the default (safe); live is enabled per-tenant.
 */

const DEFAULT_BASE = "https://gift.truemoney.com";

// Extract the voucher hash from a full link or a raw hash.
function extractVoucherHash(input) {
  const s = String(input || "").trim();
  if (!s) return null;
  // ?v=<hash> or /campaign/?v=<hash>
  const m = s.match(/[?&]v=([A-Za-z0-9]+)/);
  if (m) return m[1];
  // bare hash (letters/digits, reasonably long)
  if (/^[A-Za-z0-9]{20,}$/.test(s)) return s;
  return null;
}

class MockVoucherRedeemAdapter {
  constructor(config = {}) { this.mobile = config.mobile; }
  // Deterministic mock: amount derived from the hash so tests are repeatable.
  // A hash containing "fail" simulates an already-used/invalid voucher.
  async redeem(voucherHash) {
    if (/fail/i.test(voucherHash)) {
      return { ok: false, source: "mock", error: { code: "VOUCHER_OUT_OF_STOCK", message: "ซองถูกใช้ไปแล้ว/ไม่ถูกต้อง" } };
    }
    // amount = last 2 hex-ish chars -> a small baht value for testing (>=1)
    const n = (parseInt(voucherHash.slice(-3), 36) % 500) + 1;
    return { ok: true, source: "mock", amount: n.toFixed(2), voucherHash, ownerProfile: "Mock Gift Sender" };
  }
}

class LiveVoucherRedeemAdapter {
  constructor(config = {}) {
    this.mobile = config.mobile;
    this.baseUrl = (config.giftBaseUrl || DEFAULT_BASE).replace(/\/+$/, "");
    if (!this.mobile) { const e = new Error("wallet mobile required for voucher redeem"); e.statusCode = 400; throw e; }
  }
  async redeem(voucherHash) {
    let res;
    let json;
    try {
      res = await fetch(`${this.baseUrl}/campaign/vouchers/${encodeURIComponent(voucherHash)}/redeem`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile: this.mobile, voucher_hash: voucherHash }),
      });
      json = await res.json().catch(() => ({}));
    } catch (err) {
      return { ok: false, source: "truemoney_gift", error: { code: "PROVIDER_UNREACHABLE", message: err.message } };
    }
    const code = json && json.status && json.status.code;
    if (!res.ok || code !== "SUCCESS") {
      const msg = (json && json.status && json.status.message) || `gift_${res.status}`;
      return { ok: false, source: "truemoney_gift", error: { code: String(code || res.status), message: String(msg) }, raw: json };
    }
    const voucher = (json.data && json.data.voucher) || {};
    const amount = voucher.amount_baht != null ? String(voucher.amount_baht) : (voucher.redeemed_amount_baht != null ? String(voucher.redeemed_amount_baht) : null);
    return { ok: amount != null, source: "truemoney_gift", amount, voucherHash, ownerProfile: (json.data && json.data.owner_profile && json.data.owner_profile.full_name) || null, raw: json };
  }
}

function createVoucherAdapter({ mode = "mock", config = {} } = {}) {
  if (String(mode).toLowerCase() === "live") return new LiveVoucherRedeemAdapter(config);
  return new MockVoucherRedeemAdapter(config);
}

module.exports = { createVoucherAdapter, extractVoucherHash, MockVoucherRedeemAdapter, LiveVoucherRedeemAdapter };
