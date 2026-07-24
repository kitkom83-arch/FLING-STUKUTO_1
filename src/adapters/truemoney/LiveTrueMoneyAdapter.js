"use strict";

const TrueMoneyAdapter = require("./TrueMoneyAdapter");

/**
 * LiveTrueMoneyAdapter
 * --------------------
 * Wraps the vendored TMNOne library (ESM, needs axios). It is loaded LAZILY via
 * dynamic import so the CommonJS app can start without axios installed when
 * TrueMoney is not in live use. The 6-digit PIN is provided per-call from the
 * encrypted secret store and never logged.
 *
 * Requires (from provider config): keyId, mobile, loginToken, tmnId, deviceId.
 * Secret: pin.
 *
 * NOTE: TMNOne performs a device-bound login; the login_token/tmn_id/device_id
 * come from TrueMoney's "add wallet" step done in the TMNOne dashboard.
 */
class LiveTrueMoneyAdapter extends TrueMoneyAdapter {
  constructor(config = {}) {
    super();
    this.keyId = config.keyId;
    this.mobile = config.mobile;
    this.loginToken = config.loginToken;
    this.tmnId = config.tmnId;
    this.deviceId = config.deviceId || "";
    this.pin = config.pin;
    this._client = null;
    this._loggedIn = false;
    if (!this.keyId || !this.mobile || !this.loginToken || !this.tmnId || !this.pin) {
      const e = new Error("TrueMoney live config incomplete (keyId/mobile/loginToken/tmnId/pin required)");
      e.statusCode = 400;
      throw e;
    }
  }

  async _ensureLogin() {
    if (this._loggedIn && this._client) return this._client;
    // Lazy ESM import of the vendored library.
    const mod = await import("../../vendor/tmnone/TMNOne.js");
    const TMNOne = mod.default || mod.TMNOne || mod;
    const client = new TMNOne();
    client.setData(this.keyId, this.mobile, this.loginToken, this.tmnId, this.deviceId);
    const token = await client.loginWithPin6(this.pin);
    if (!token || (token && token.error)) {
      const e = new Error("TrueMoney login failed" + (token && token.error ? `: ${token.error}` : ""));
      e.statusCode = 400;
      throw e;
    }
    this._client = client;
    this._loggedIn = true;
    return client;
  }

  async getBalance() {
    const client = await this._ensureLogin();
    const res = await client.getBalance();
    // TMNOne returns { data: { current_balance } } typically.
    const bal =
      (res && res.data && (res.data.current_balance != null ? res.data.current_balance : res.data.balance)) ??
      (res && res.current_balance) ??
      null;
    return { ok: bal != null, balance: bal != null ? String(bal) : null, source: "truemoney", raw: res };
  }

  // Fetch incoming transfers between two dates and normalize to our shape.
  async fetchIncoming(startDate, endDate, limit = 50) {
    const client = await this._ensureLogin();
    const res = await client.fetchTransactionHistory(startDate, endDate, Math.min(Number(limit) || 50, 50), 1);
    const list = (res && res.data && (res.data.transactions || res.data.items || res.data.list)) || (Array.isArray(res && res.data) ? res.data : []);
    const items = (Array.isArray(list) ? list : [])
      // keep only credits/incoming money (received). TMNOne marks direction via
      // amount sign or a type/action field; treat positive money-in as incoming.
      .filter((t) => {
        const amt = Number(t.amount || t.total_amount || 0);
        const dir = String(t.type || t.action || t.transaction_type || "").toLowerCase();
        const isOut = /transfer_out|payment|withdraw|debit|pay/.test(dir);
        return amt > 0 && !isOut;
      })
      .map((t) => ({
        reference: String(t.report_id || t.transaction_id || t.id || ""),
        amount: Number(t.amount || t.total_amount || 0),
        senderName: t.sender_name || t.counterparty_name || t.name || null,
        senderMobile: t.sender_mobile || t.counterparty_mobile || null,
        datetime: t.created_date || t.datetime || t.transaction_date || null,
        raw: t,
      }))
      .filter((t) => t.reference);
    return { ok: true, items, source: "truemoney", raw: res };
  }

  // Live credential check: log in (PIN) + read balance. Success => the wallet
  // credentials/PIN work. No money moves.
  async ping() {
    try {
      const bal = await this.getBalance();
      if (bal && bal.ok) return { ok: true, balance: bal.balance };
      return { ok: false, error: { code: "login_or_balance_failed", message: "เข้าสู่ระบบ Wallet ไม่สำเร็จ (ตรวจ PIN/token)" } };
    } catch (err) {
      return { ok: false, error: { code: "provider_error", message: err.message } };
    }
  }
}

module.exports = LiveTrueMoneyAdapter;
