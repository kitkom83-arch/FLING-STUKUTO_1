"use strict";

const MockTrueMoneyAdapter = require("./MockTrueMoneyAdapter");
const LiveTrueMoneyAdapter = require("./LiveTrueMoneyAdapter");

// Build a TrueMoney adapter for a tenant. Live only when mode === "live" AND a
// PIN + core config are present; otherwise mock (safe default).
function createTrueMoneyAdapter({ mode = "mock", config = {}, pin = null } = {}) {
  const live = String(mode).toLowerCase() === "live" && pin && config.keyId && config.mobile && config.loginToken && config.tmnId;
  if (live) {
    return new LiveTrueMoneyAdapter({ ...config, pin });
  }
  return new MockTrueMoneyAdapter({ mobile: config.mobile });
}

module.exports = {
  createTrueMoneyAdapter,
  MockTrueMoneyAdapter,
  LiveTrueMoneyAdapter,
  pushMockIncoming: MockTrueMoneyAdapter.pushMockIncoming,
};
