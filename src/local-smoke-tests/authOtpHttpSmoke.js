"use strict";

// HTTP end-to-end smoke for the auth OTP policy.
// Requires the server running on BASE (default http://localhost:4000).
// Flow: admin login -> set REQUIRED -> register w/o OTP (fail) -> otp start ->
// otp verify -> register (success) -> reset policy to DISABLED.
//
// Run: node src/local-smoke-tests/authOtpHttpSmoke.js

require("dotenv").config();

const BASE = process.env.SMOKE_BASE_URL || "http://localhost:4000";
const SITE = String(process.env.LOCAL_SMOKE_SITE_CODE || "PG77").toUpperCase();
const ADMIN_USER = process.env.LOCAL_ADMIN_USERNAME || "admin";
const ADMIN_PASS = process.env.LOCAL_ADMIN_PASSWORD || "Admin1234!";

function headers(extra = {}) {
  return { "Content-Type": "application/json", "X-Site-Code": SITE, ...extra };
}

async function post(path, body, extra) {
  const res = await fetch(`${BASE}${path}`, { method: "POST", headers: headers(extra), body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, json };
}
async function put(path, body, extra) {
  const res = await fetch(`${BASE}${path}`, { method: "PUT", headers: headers(extra), body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, json };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  console.log(`  ok: ${msg}`);
}

async function main() {
  const phone = `09555${Math.floor(10000 + Math.random() * 89999)}`;
  console.log(`\n[authOtpHttpSmoke] base=${BASE} site=${SITE} phone=${phone}`);

  // Admin login.
  const al = await post("/api/admin/auth/login", { username: ADMIN_USER, password: ADMIN_PASS });
  assert(al.ok && al.json.data && al.json.data.token, "admin login");
  const adminAuth = { Authorization: `Bearer ${al.json.data.token}` };

  // Set REQUIRED.
  const sp = await put("/api/admin/auth/policy", { signupOtpMode: "REQUIRED", otpEnvironment: "test" }, adminAuth);
  assert(sp.ok && sp.json.data.signupOtpMode === "REQUIRED", "admin set signupOtpMode=REQUIRED");

  // Public config reflects REQUIRED.
  const pc = await fetch(`${BASE}/api/public/auth/config`, { headers: headers() }).then((r) => r.json());
  assert(pc.data.phoneSignup.otpMode === "REQUIRED", "public config shows REQUIRED");

  const regBody = {
    phone,
    password: "Test1234",
    bank_code: "BBL",
    bank_account_number: "1234567890",
    bank_account_name: "Smoke Test",
    accept_terms: true,
  };

  // Register WITHOUT OTP -> should fail.
  const noOtp = await post("/api/auth/register", regBody);
  assert(!noOtp.ok, "register without OTP is rejected");

  // OTP start.
  const st = await post("/api/auth/phone/register/start", { phone });
  assert(st.ok && st.json.data.sent, "otp start sent");

  // OTP verify with fixed test code.
  const vf = await post("/api/auth/phone/register/verify", { phone, code: "123456" });
  assert(vf.ok && vf.json.data.verified, "otp verify with 123456");

  // Register now succeeds.
  const reg = await post("/api/auth/register", regBody);
  assert(reg.ok && reg.json.data.token, "register succeeds after OTP verified");

  // Reset policy to DISABLED.
  const rp = await put("/api/admin/auth/policy", { signupOtpMode: "DISABLED" }, adminAuth);
  assert(rp.ok && rp.json.data.signupOtpMode === "DISABLED", "policy reset to DISABLED");

  console.log("\n[authOtpHttpSmoke] ALL PASSED\n");
}

main().catch((err) => {
  console.error("\n[authOtpHttpSmoke] FAILED:", err.message);
  process.exitCode = 1;
});
