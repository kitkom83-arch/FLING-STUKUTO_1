"use strict";

// Smoke test for the AES-256-GCM secret store.
// Verifies: encrypt/decrypt round-trip, tamper detection, masking.
//
// Run: node src/local-smoke-tests/secretStoreSmoke.js

require("dotenv").config();
const { encrypt, decrypt, maskSecret } = require("../security/secretStore.service");

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  console.log(`  ok: ${msg}`);
}

function main() {
  console.log("\n[secretStoreSmoke]");

  const secret = "7123456789:AAExampleBotTokenValue_do-not-use-real";
  const box = encrypt(secret);
  assert(box.ciphertext && box.iv && box.authTag, "encrypt returns ciphertext+iv+authTag");
  assert(box.ciphertext !== secret, "ciphertext differs from plaintext");

  const back = decrypt(box);
  assert(back === secret, "decrypt round-trips to original");

  // Encrypting the same value twice gives different ciphertext (random IV).
  const box2 = encrypt(secret);
  assert(box2.ciphertext !== box.ciphertext, "same input -> different ciphertext (random IV)");

  // Tampering with the ciphertext must fail the GCM auth check.
  let tamperCaught = false;
  try {
    const bad = Buffer.from(box.ciphertext, "base64");
    bad[0] = bad[0] ^ 0xff;
    decrypt({ ...box, ciphertext: bad.toString("base64") });
  } catch (_e) {
    tamperCaught = true;
  }
  assert(tamperCaught, "tampered ciphertext is rejected");

  // Masking keeps only the last 4 chars.
  const masked = maskSecret("1234567890");
  assert(masked.endsWith("7890") && masked.includes("•"), "maskSecret hides all but last 4");

  console.log("\n[secretStoreSmoke] ALL PASSED\n");
}

try {
  main();
} catch (err) {
  console.error("\n[secretStoreSmoke] FAILED:", err.message);
  process.exitCode = 1;
}
