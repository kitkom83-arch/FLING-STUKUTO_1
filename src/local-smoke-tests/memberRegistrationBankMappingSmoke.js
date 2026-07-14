"use strict";

const fs = require("fs");
const path = require("path");

const memberPortalPath = path.resolve(__dirname, "..", "member-portal-ui", "app.js");
const source = fs.readFileSync(memberPortalPath, "utf8");
const requiredCodes = ["KBANK", "SCB", "KTB", "BBL", "BAY", "TTB", "GSB", "BAAC", "UOB", "CIMB", "KK", "LHBANK"];
const unsafeDerivedBankCodes = 'depositData().banks.map((item) => item.split(" ")[0])';
const expectedSelector = 'selectField("เลือกธนาคารของคุณ *", "registerBank", state.form.registerBank, REGISTRATION_BANK_CODES, errors.bank)';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

try {
  assert(source.includes("const REGISTRATION_BANK_CODES = Object.freeze(["), "Explicit registration bank-code list is missing.");
  for (const code of requiredCodes) {
    assert(source.includes(`"${code}"`), `Registration bank-code list is missing ${code}.`);
  }
  assert(!source.includes(unsafeDerivedBankCodes), "Registration must not derive a bank code from deposit-account display text.");
  assert(source.includes(expectedSelector), "Registration bank selector must use REGISTRATION_BANK_CODES.");
  console.log("Member registration bank mapping smoke: PASS");
} catch (error) {
  console.error("Member registration bank mapping smoke: FAIL");
  console.error(error.message);
  process.exitCode = 1;
}
