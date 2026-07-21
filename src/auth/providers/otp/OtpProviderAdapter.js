"use strict";

/**
 * OtpProviderAdapter
 * ------------------
 * Interface every OTP provider must implement. The rest of the system talks to
 * this shape only, so we can swap Local Mock / Twilio / Thai SMS / custom HTTP
 * without touching the auth flow.
 *
 * Contract:
 *   - sendCode({ siteId, phone, purpose, code, environment }): deliver the code.
 *       Providers that generate their own code (e.g. Twilio Verify) may ignore
 *       `code`; our local/self-managed providers use the code we pass in.
 *       Returns { delivered: boolean, providerRef?: string }.
 *   - Providers MUST NOT return the code to the caller in live environments.
 */
class OtpProviderAdapter {
  // eslint-disable-next-line no-unused-vars
  async sendCode(_params) {
    throw new Error("OtpProviderAdapter.sendCode not implemented");
  }
}

module.exports = { OtpProviderAdapter };
