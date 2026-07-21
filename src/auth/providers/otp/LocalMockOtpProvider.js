"use strict";

const { OtpProviderAdapter } = require("./OtpProviderAdapter");

/**
 * LocalMockOtpProvider
 * --------------------
 * Development / staging OTP provider. It does NOT send a real SMS. Instead it
 * logs the code server-side so a tester can read it from the server logs.
 *
 * In the "test" environment a FIXED code (123456) is accepted (see otp.service),
 * so testers can proceed without reading logs. The code is NEVER returned to the
 * frontend.
 */

// The fixed code accepted in the "test" environment. Kept here so the service
// and provider agree on it.
const TEST_FIXED_CODE = "123456";

class LocalMockOtpProvider extends OtpProviderAdapter {
  async sendCode({ siteId, phone, purpose, code, environment }) {
    // Only log a hint; never log the real code in a way that could leak to
    // members. In test env the code is the fixed one anyway.
    const shown = environment === "test" ? TEST_FIXED_CODE : "(random, check secure log)";
    // Server-side visibility only.
    // eslint-disable-next-line no-console
    console.log(
      `[otp-mock] site=${siteId} phone=${maskPhone(phone)} purpose=${purpose} env=${environment} code=${shown}`
    );
    return { delivered: true, providerRef: `mock-${Date.now().toString(36)}` };
  }
}

function maskPhone(phone) {
  const s = String(phone || "");
  if (s.length <= 4) return "***";
  return `${s.slice(0, 3)}****${s.slice(-2)}`;
}

module.exports = { LocalMockOtpProvider, TEST_FIXED_CODE };
