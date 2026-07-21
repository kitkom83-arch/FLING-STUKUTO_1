"use strict";

// Smoke test for the multi-tenant auth OTP policy (P0).
// Verifies: policy get/set, public config shape, OTP start/verify (wrong +
// correct fixed test code 123456), and hasRecentVerifiedOtp. Resets policy after.
//
// Run: node src/local-smoke-tests/authOtpPolicySmoke.js

require("dotenv").config();
const authPolicy = require("../services/authPolicy.service");
const otp = require("../services/otp.service");
const prisma = require("../config/prisma");

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  console.log(`  ok: ${msg}`);
}

async function main() {
  const siteCode = String(process.env.LOCAL_SMOKE_SITE_CODE || "PG77").toUpperCase();
  const site = await prisma.site.findUnique({ where: { code: siteCode } });
  if (!site) throw new Error(`site ${siteCode} not found`);
  const siteId = site.id;
  const phone = "0955550001";

  console.log(`\n[authOtpPolicySmoke] site=${siteCode}`);

  // Clean any prior challenge for this test phone so reruns are deterministic.
  await prisma.otpChallenge.deleteMany({ where: { siteId, phone } });

  // 1. Default / DISABLED path.
  await authPolicy.setPolicy(siteId, { signupOtpMode: "DISABLED", phoneLoginMode: "PASSWORD", otpEnvironment: "test" });
  let pub = await authPolicy.getPublicConfig(siteId);
  assert(pub.phoneSignup.otpMode === "DISABLED", "public config reports DISABLED signup OTP");
  assert(pub.phoneLogin.mode === "PASSWORD", "public config reports PASSWORD login");

  // 2. REQUIRED path.
  await authPolicy.setPolicy(siteId, { signupOtpMode: "REQUIRED", otpEnvironment: "test" });
  pub = await authPolicy.getPublicConfig(siteId);
  assert(pub.phoneSignup.otpMode === "REQUIRED", "public config reports REQUIRED after set");

  // 3. start OTP.
  const st = await otp.startOtp({ siteId, phone, purpose: "signup" });
  assert(st.expiresAt instanceof Date, "startOtp returned expiresAt");

  // 4. wrong code rejected.
  let wrongRejected = false;
  try {
    await otp.verifyOtp({ siteId, phone, purpose: "signup", code: "000000" });
  } catch (e) {
    wrongRejected = e.code === "invalid_code";
  }
  assert(wrongRejected, "wrong OTP code is rejected (invalid_code)");

  // 5. correct fixed test code accepted.
  const ok = await otp.verifyOtp({ siteId, phone, purpose: "signup", code: "123456" });
  assert(ok === true, "fixed test code 123456 verifies in test env");

  // 6. recently verified reflected.
  const has = await otp.hasRecentVerifiedOtp({ siteId, phone, purpose: "signup" });
  assert(has === true, "hasRecentVerifiedOtp true right after verify");

  // 7. single-use: a second verify of the same (consumed) challenge fails.
  let reuseRejected = false;
  try {
    await otp.verifyOtp({ siteId, phone, purpose: "signup", code: "123456" });
  } catch (e) {
    reuseRejected = e.code === "no_challenge";
  }
  assert(reuseRejected, "consumed OTP cannot be reused (no_challenge)");

  // Reset policy so we don't leave the tenant in REQUIRED mode.
  await authPolicy.setPolicy(siteId, { signupOtpMode: "DISABLED", phoneLoginMode: "PASSWORD" });
  await prisma.otpChallenge.deleteMany({ where: { siteId, phone } });

  console.log("\n[authOtpPolicySmoke] ALL PASSED\n");
}

main()
  .catch((err) => {
    console.error("\n[authOtpPolicySmoke] FAILED:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
