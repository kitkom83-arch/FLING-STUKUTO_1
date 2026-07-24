"use strict";

const TrueMoneyAdapter = require("./TrueMoneyAdapter");

// In-memory queue of "incoming" transfers, injectable via a test/internal
// endpoint so the reconciliation flow can be exercised without a real wallet.
// Keyed per mobile so multiple mock wallets don't collide.
const MOCK_INBOX = new Map(); // mobile -> [ { reference, amount, senderName, senderMobile, datetime } ]

function inboxFor(mobile) {
  const key = String(mobile || "default");
  if (!MOCK_INBOX.has(key)) MOCK_INBOX.set(key, []);
  return MOCK_INBOX.get(key);
}

// Push a fake incoming transfer (used by the internal mock-ingest endpoint).
function pushMockIncoming(mobile, item) {
  const inbox = inboxFor(mobile);
  const reference = item.reference || `TMN-MOCK-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
  const row = {
    reference,
    amount: Number(item.amount || 0),
    senderName: item.senderName || "Mock Sender",
    senderMobile: item.senderMobile || "0800000000",
    datetime: item.datetime || new Date().toISOString(),
  };
  inbox.push(row);
  return row;
}

class MockTrueMoneyAdapter extends TrueMoneyAdapter {
  constructor(config = {}) {
    super();
    this.mobile = config.mobile || "default";
  }

  async getBalance() {
    return { ok: true, balance: "0.00", source: "mock" };
  }

  async ping() { return { ok: true, balance: "0.00", source: "mock" }; }

  async fetchIncoming(startDate, endDate, limit = 50) {
    const inbox = inboxFor(this.mobile);
    const start = startDate ? new Date(startDate).getTime() : 0;
    const end = endDate ? new Date(endDate).getTime() : Date.now() + 86400000;
    const items = inbox
      .filter((r) => {
        const t = new Date(r.datetime).getTime();
        return t >= start && t <= end;
      })
      .slice(0, limit)
      .map((r) => ({ ...r, raw: { mock: true } }));
    return { ok: true, items, source: "mock" };
  }
}

module.exports = MockTrueMoneyAdapter;
module.exports.pushMockIncoming = pushMockIncoming;
