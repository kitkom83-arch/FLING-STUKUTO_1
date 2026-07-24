"use strict";

/**
 * OmiseAdapter (Opn Payments) — PromptPay QR gateway.
 *
 * Flow for deposits: create a charge (source[type]=promptpay + amount) with the
 * SECRET key -> Omise returns a charge with a QR code (scannable_code.image.
 * download_uri) and status "pending" -> customer scans QR -> Omise sends a
 * "charge.complete" webhook -> we RETRIEVE the charge again and credit only when
 * status === "successful".
 *
 * The secret key is a SECRET (HTTP Basic auth username, empty password) and is
 * passed in per-call from the encrypted store; never logged.
 *
 * Docs: https://docs.omise.co/promptpay , https://docs.omise.co/charges-api
 */

const API_BASE = "https://api.omise.co";
const OMISE_API_VERSION = "2019-05-29";

// PromptPay limits (satang): 20.00 - 150,000.00 THB.
const MIN_SATANG = 2000;
const MAX_SATANG = 15000000;

function basicAuth(secretKey) {
  return "Basic " + Buffer.from(`${secretKey}:`).toString("base64");
}

class MockOmiseAdapter {
  constructor(config = {}) { this.config = config; this._store = MockOmiseAdapter._store; }
  static get _store() { if (!MockOmiseAdapter.__store) MockOmiseAdapter.__store = new Map(); return MockOmiseAdapter.__store; }

  async createPromptPayCharge({ amountSatang, metadata }) {
    const id = "chrg_mock_" + Date.now() + Math.floor(Math.random() * 1e4);
    const charge = {
      id, amount: amountSatang, currency: "THB", status: "pending",
      metadata: metadata || {},
      source: { type: "promptpay", scannable_code: { image: { download_uri: `mock://qr/${id}.svg` } } },
      qrImageUri: `mock://qr/${id}.svg`,
    };
    this._store.set(id, charge);
    return { ok: true, id, status: "pending", qrImageUri: charge.qrImageUri, amountSatang, raw: charge };
  }
  async retrieveCharge(chargeId) {
    const c = this._store.get(chargeId);
    if (!c) return { ok: false, error: { code: "not_found", message: "charge not found" } };
    return { ok: true, id: c.id, status: c.status, amountSatang: c.amount, failureCode: c.failure_code || null, raw: c };
  }
  // Test helper: mark a mock charge as successful/failed.
  _setStatus(chargeId, status, failureCode) {
    const c = this._store.get(chargeId);
    if (c) { c.status = status; if (failureCode) c.failure_code = failureCode; }
    return c;
  }
  async ping() { return { ok: true, account: "mock", livemode: false, source: "mock" }; }
}

class LiveOmiseAdapter {
  constructor(config = {}) {
    this.secretKey = config.secretKey;
    this.qrExpiryMinutes = Number(config.qrExpiryMinutes || 0);
    if (!this.secretKey) { const e = new Error("Omise secret key not configured"); e.statusCode = 400; throw e; }
  }
  _headers() {
    return { Authorization: basicAuth(this.secretKey), "Content-Type": "application/json", "Omise-Version": OMISE_API_VERSION };
  }

  // Create + charge a PromptPay source in one request (server-side, secret key).
  async createPromptPayCharge({ amountSatang, metadata }) {
    if (amountSatang < MIN_SATANG || amountSatang > MAX_SATANG) {
      return { ok: false, error: { code: "amount_out_of_range", message: `PromptPay ฿20 - ฿150,000` } };
    }
    const body = { amount: amountSatang, currency: "THB", "source[type]": "promptpay" };
    if (this.qrExpiryMinutes > 0) body.expires_at = new Date(Date.now() + this.qrExpiryMinutes * 60000).toISOString();
    if (metadata && typeof metadata === "object") {
      for (const [k, v] of Object.entries(metadata)) body[`metadata[${k}]`] = v;
    }
    let res; let json;
    try {
      res = await fetch(`${API_BASE}/charges`, {
        method: "POST",
        headers: { Authorization: basicAuth(this.secretKey), "Content-Type": "application/x-www-form-urlencoded", "Omise-Version": OMISE_API_VERSION },
        body: new URLSearchParams(body).toString(),
      });
      json = await res.json().catch(() => ({}));
    } catch (err) {
      return { ok: false, error: { code: "provider_unreachable", message: err.message } };
    }
    if (!res.ok || json.object === "error") {
      return { ok: false, error: { code: json.code || `omise_${res.status}`, message: json.message || "charge failed" }, raw: json };
    }
    const qr = json.source && json.source.scannable_code && json.source.scannable_code.image && json.source.scannable_code.image.download_uri;
    return { ok: true, id: json.id, status: json.status, qrImageUri: qr || null, amountSatang: json.amount, raw: json };
  }

  async retrieveCharge(chargeId) {
    let res; let json;
    try {
      res = await fetch(`${API_BASE}/charges/${encodeURIComponent(chargeId)}`, { headers: this._headers() });
      json = await res.json().catch(() => ({}));
    } catch (err) {
      return { ok: false, error: { code: "provider_unreachable", message: err.message } };
    }
    if (!res.ok || json.object === "error") {
      return { ok: false, error: { code: json.code || `omise_${res.status}`, message: json.message } };
    }
    return { ok: true, id: json.id, status: json.status, amountSatang: json.amount, failureCode: json.failure_code || null, raw: json };
  }

  // Live credential check: GET /account requires a valid SECRET key. 200 => key
  // works; 401 => bad key. No charge is created, no money moves.
  async ping() {
    let res; let json;
    try {
      res = await fetch(`${API_BASE}/account`, { headers: this._headers() });
      json = await res.json().catch(() => ({}));
    } catch (err) {
      return { ok: false, error: { code: "provider_unreachable", message: err.message } };
    }
    if (res.status === 401) return { ok: false, error: { code: "unauthorized", message: "Secret key ไม่ถูกต้อง" } };
    if (!res.ok || json.object === "error") {
      return { ok: false, error: { code: json.code || `omise_${res.status}`, message: json.message || "เชื่อมต่อ Omise ไม่สำเร็จ" } };
    }
    return { ok: true, account: json.email || json.id || "omise", livemode: Boolean(json.livemode) };
  }
}

function createOmiseAdapter({ mode = "mock", secretKey = null, qrExpiryMinutes = 0 } = {}) {
  if (String(mode).toLowerCase() === "live" && secretKey) return new LiveOmiseAdapter({ secretKey, qrExpiryMinutes });
  return new MockOmiseAdapter({ qrExpiryMinutes });
}

module.exports = { createOmiseAdapter, MockOmiseAdapter, LiveOmiseAdapter, MIN_SATANG, MAX_SATANG };
