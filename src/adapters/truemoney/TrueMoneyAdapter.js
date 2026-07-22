"use strict";

/**
 * TrueMoneyAdapter (interface)
 * ----------------------------
 * Normalized TrueMoney Wallet (TMNOne) interface used by the deposit
 * reconciliation service. Two implementations: Mock (default, safe for
 * local/dev) and Live (wraps the vendored TMNOne library, ESM + axios).
 *
 * The service only needs to READ incoming transfers (deposits) — it never
 * transfers money out. Methods:
 *   getBalance()                              -> { ok, balance }
 *   fetchIncoming(startDate, endDate, limit)  -> { ok, items:[{ reference,
 *       amount, senderName, senderMobile, datetime, raw }] }
 *
 * All amounts are strings/numbers in THB. `reference` must be a stable, unique
 * id for the transfer (TMNOne report_id) so the credit is idempotent.
 */
class TrueMoneyAdapter {
  // eslint-disable-next-line no-unused-vars
  async getBalance() { throw new Error("Not implemented"); }
  // eslint-disable-next-line no-unused-vars
  async fetchIncoming(startDate, endDate, limit) { throw new Error("Not implemented"); }
}

module.exports = TrueMoneyAdapter;
