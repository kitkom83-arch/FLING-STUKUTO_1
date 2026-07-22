"use strict";

const MockSlipOcrAdapter = require("./MockSlipOcrAdapter");
const EasySlipAdapter = require("./EasySlipAdapter");

// Build a slip-verification adapter for a tenant.
//   provider: "easyslip" | "slipok" | "mock"
//   mode: "mock" | "sandbox" | "live"
//   apiKey / apiBaseUrl: from the encrypted provider store (live only)
//
// When mode is not "live" (or no key is set) we always return the mock adapter
// so local/dev never hits a real provider or burns quota.
function createSlipAdapter({ provider = "mock", mode = "mock", apiKey = null, apiBaseUrl = null } = {}) {
  const live = String(mode).toLowerCase() === "live" && apiKey;
  if (!live) {
    return new MockSlipOcrAdapter({ mode: mode === "sandbox" ? "sandbox" : "mock" });
  }
  switch (String(provider).toLowerCase()) {
    case "easyslip":
      return new EasySlipAdapter({ apiKey, apiBaseUrl });
    // slipok adapter can be added here later with the same interface.
    default:
      return new MockSlipOcrAdapter({ mode: "mock" });
  }
}

module.exports = { createSlipAdapter, MockSlipOcrAdapter, EasySlipAdapter };
