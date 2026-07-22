const SlipOcrAdapter = require("./SlipOcrAdapter");

const SAFE_MODES = new Set(["mock", "sandbox"]);

function assertSafeMode(mode) {
  const normalized = String(mode || "mock").trim().toLowerCase();
  if (!SAFE_MODES.has(normalized)) {
    const error = new Error("Slip OCR mock is only available in mock or sandbox mode");
    error.statusCode = 400;
    throw error;
  }
}

class MockSlipOcrAdapter extends SlipOcrAdapter {
  constructor(config = {}) {
    super(config);
    assertSafeMode(config.mode);
  }

  async verifySlip(payload = {}) {
    // Fail triggers for testing: explicit flags, or a payload/image/url that
    // literally says "fail" (base64 or plain) so the fail-closed path is testable.
    const saysFail = (v) => {
      const s = String(v || "");
      if (/fail/i.test(s)) return true;
      try { return /fail/i.test(Buffer.from(s, "base64").toString("utf8")); } catch (_e) { return false; }
    };
    if (payload.invalid === true || payload.result === "fail" ||
        saysFail(payload.payload) || saysFail(payload.image) || saysFail(payload.url)) {
      return {
        ok: false,
        source: "mock",
        mode: "mock",
        error: {
          code: "MOCK_SLIP_REJECTED",
          message: "Mock slip verification failed",
        },
      };
    }

    // Echo the caller-provided fields so business guards (amount/receiver/ref
    // duplicate) can be exercised realistically in mock mode. When no reference
    // is supplied we DERIVE a STABLE ref from the slip content (payload/image/
    // url) so the SAME slip always yields the SAME ref -> the duplicate guard is
    // testable, mirroring how a real provider returns the slip's transRef.
    let reference = payload.reference;
    if (!reference) {
      const content = String(payload.payload || payload.image || payload.url || "");
      if (content) {
        const hash = require("crypto").createHash("sha256").update(content).digest("hex").slice(0, 16).toUpperCase();
        reference = `MOCK-SLIP-${hash}`;
      } else {
        reference = `MOCK-SLIP-${Date.now()}`;
      }
    }
    return {
      ok: true,
      source: "mock",
      mode: "mock",
      bank: payload.bank || "MOCK_BANK",
      account: payload.account || payload.expectedReceiver || "000-xxx-1001",
      amount: String(payload.amount || "100.00"),
      date: payload.date || new Date().toISOString(),
      reference,
    };
  }

  async normalizeResult(result) {
    if (!result.ok) {
      return {
        ok: false,
        source: "mock",
        mode: "mock",
        error: {
          code: result.error && result.error.code ? result.error.code : "MOCK_SLIP_ERROR",
          message: result.error && result.error.message ? result.error.message : "Mock slip verification failed",
        },
      };
    }

    return {
      ok: true,
      source: "mock",
      mode: "mock",
      bank: result.bank,
      account: result.account,
      amount: normalizeAmount(result.amount),
      date: new Date(result.date).toISOString(),
      reference: result.reference,
    };
  }
}

function normalizeAmount(value) {
  const amount = Number(String(value));
  if (!Number.isFinite(amount) || amount < 0) {
    const error = new Error("Mock slip amount is invalid");
    error.statusCode = 400;
    throw error;
  }
  return amount.toFixed(2);
}

module.exports = MockSlipOcrAdapter;
