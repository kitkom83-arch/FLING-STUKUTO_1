"use strict";

const SlipOcrAdapter = require("./SlipOcrAdapter");

/**
 * EasySlipAdapter
 * ---------------
 * Real EasySlip slip-verification integration. EasySlip verifies a Thai bank
 * transfer slip and returns the parsed transfer data (amount, sender, receiver,
 * transaction ref, timestamp) plus its own duplicate detection.
 *
 * The API key is a SECRET and is passed in per-request (fetched from the
 * encrypted provider secret store) — never hard-coded or logged.
 *
 * Docs: https://document.easyslip.com/ (POST /api/v1/verify)
 * Accepts one of: { payload } (QR string), { image } (base64), { url } (image URL).
 *
 * We return a NORMALIZED result shape shared with the mock adapter so the
 * deposit service does not care which provider produced it:
 *   { ok, source, mode, bank, account, amount, date, reference, raw }
 */

const DEFAULT_BASE_URL = "https://developer.easyslip.com";
const VERIFY_PATH = "/api/v1/verify";

class EasySlipAdapter extends SlipOcrAdapter {
  constructor(config = {}) {
    super(config);
    this.apiKey = config.apiKey || null;
    this.baseUrl = (config.apiBaseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
    if (!this.apiKey) {
      const err = new Error("EasySlip API key is not configured");
      err.statusCode = 400;
      throw err;
    }
  }

  // Verify a slip. `input` accepts { payload } | { image } | { url }.
  async verifySlip(input = {}) {
    const body = {};
    if (input.payload) body.payload = String(input.payload);
    else if (input.image) body.image = String(input.image);
    else if (input.url) body.url = String(input.url);
    else {
      return { ok: false, source: "easyslip", mode: "live", error: { code: "NO_SLIP_INPUT", message: "ต้องส่ง payload/image/url ของสลิป" } };
    }

    let res;
    let json;
    try {
      res = await fetch(this.baseUrl + VERIFY_PATH, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      json = await res.json().catch(() => ({}));
    } catch (err) {
      // Network / provider unreachable -> caller must fail-closed (hold, no credit).
      return { ok: false, source: "easyslip", mode: "live", error: { code: "PROVIDER_UNREACHABLE", message: err.message } };
    }

    // EasySlip returns { status, data } on success; non-2xx or a status !== 200
    // (e.g. duplicate_slip, image_not_found, invalid_payload) means "not verified".
    if (!res.ok || !json || !json.data) {
      const code = (json && (json.message || json.status)) || `easyslip_${res.status}`;
      return { ok: false, source: "easyslip", mode: "live", error: { code: String(code), message: String(code) }, raw: json };
    }

    const d = json.data;
    const receiver = d.receiver || {};
    const amount = d.amount && (d.amount.amount != null ? d.amount.amount : d.amount);
    // receiver.account.bank.account or receiver.bank.account depending on payload
    const receiverAccount =
      (receiver.account && (receiver.account.value || (receiver.account.bank && receiver.account.bank.account))) ||
      (receiver.bank && receiver.bank.account) ||
      null;
    const receiverBank = (receiver.bank && (receiver.bank.name || receiver.bank.short)) || null;

    return {
      ok: true,
      source: "easyslip",
      mode: "live",
      bank: receiverBank,
      account: receiverAccount,
      amount: amount != null ? String(amount) : null,
      date: d.date ? new Date(d.date).toISOString() : null,
      reference: d.transRef || d.ref || null,
      raw: d,
    };
  }

  // Already normalized in verifySlip; keep the interface for symmetry.
  async normalizeResult(result) {
    if (!result || !result.ok) {
      return {
        ok: false,
        source: "easyslip",
        mode: "live",
        error: (result && result.error) || { code: "EASYSLIP_ERROR", message: "Slip verification failed" },
      };
    }
    return {
      ok: true,
      source: "easyslip",
      mode: "live",
      bank: result.bank,
      account: result.account,
      amount: result.amount != null ? Number(result.amount).toFixed(2) : null,
      date: result.date,
      reference: result.reference,
      raw: result.raw,
    };
  }

  // Live credential check: send a dummy verify request. A 401 means the API key
  // is wrong; any other response (even "invalid payload") proves the key works.
  // No real slip is verified and nothing is credited.
  async ping() {
    let res;
    let json;
    try {
      res = await fetch(this.baseUrl + VERIFY_PATH, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ payload: "00000000000000000000000000000000" }),
      });
      json = await res.json().catch(() => ({}));
    } catch (err) {
      return { ok: false, error: { code: "provider_unreachable", message: err.message } };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, error: { code: "unauthorized", message: "EasySlip API Key ไม่ถูกต้อง" } };
    }
    // 200 or a 4xx business error (invalid payload/not found) => the key is valid.
    return { ok: true, status: res.status, hint: (json && (json.status || json.message)) || "key ใช้งานได้" };
  }
}

module.exports = EasySlipAdapter;
