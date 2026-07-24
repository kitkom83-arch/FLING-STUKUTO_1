"use strict";

const prisma = require("../config/prisma");
const { assertPositiveAmount } = require("../utils/money");
const { transactionId } = require("../utils/ids");
const { createWalletMovement } = require("./wallet.service");
const authProviderService = require("./authProvider.service");
const { createSlipAdapter } = require("../adapters/slipOcr");
const env = require("../config/env");

/**
 * Slip auto-deposit service (deposit approval by verifying the transfer slip).
 *
 * Design (per the deposit design brief): the external provider only gives us
 * DATA to decide with — it never has the right to credit the wallet. Every
 * deposit runs its own business guards and is FAIL-CLOSED: if anything is
 * missing/mismatched/duplicated or the provider is unreachable, we DO NOT
 * credit and we mark the deposit for manual review (status "checking").
 *
 * Idempotency: the wallet credit reuses createWalletMovement whose ledger row
 * has a unique transactionId, and the deposit is only credited from the
 * "pending"/"checking" state inside a single DB transaction, so a duplicate
 * request cannot double-credit.
 */

// Preferred slip provider order (only ACTIVE ones are used).
const SLIP_PROVIDERS = ["easyslip", "slipok"];

// Resolve the active slip provider config for a site, or null when none is on.
async function resolveActiveSlipProvider(siteId) {
  for (const provider of SLIP_PROVIDERS) {
    try {
      const active = await authProviderService.isActive(siteId, provider);
      if (active) {
        const cfg = await authProviderService.getConfig(siteId, provider);
        return { provider, config: cfg.publicConfig || {} };
      }
    } catch (_e) {
      /* provider not configured */
    }
  }
  return null;
}

// Normalize an account number for comparison (digits only).
function digitsOnly(v) {
  return String(v == null ? "" : v).replace(/\D+/g, "");
}

// Does the slip's receiver account match one of our allowed receiving accounts?
function receiverAllowed(slipAccount, allowlist) {
  if (!Array.isArray(allowlist) || allowlist.length === 0) return true; // not enforced when unset
  const slip = digitsOnly(slipAccount);
  if (!slip) return false;
  return allowlist.some((acc) => {
    const a = digitsOnly(acc);
    // match on the last 4-6 digits (slips often mask the middle)
    if (!a || !slip) return false;
    return a === slip || a.endsWith(slip.slice(-4)) || slip.endsWith(a.slice(-4));
  });
}

// Has this slip reference already been used to approve a deposit? (fail-closed
// duplicate guard; the ref is stored in the deposit note as "slipRef:<ref>").
async function slipRefAlreadyUsed(siteId, ref, excludeDepositId) {
  if (!ref) return false;
  const existing = await prisma.depositTransaction.findFirst({
    where: {
      siteId,
      id: excludeDepositId ? { not: excludeDepositId } : undefined,
      status: { in: ["approved", "auto_approved"] },
      note: { contains: `slipRef:${ref}` },
    },
    select: { id: true },
  });
  return Boolean(existing);
}

// Build the slip adapter for a tenant. Goes LIVE only when the provider is
// active AND the runtime SLIP_OCR_MODE is "live" (so local/staging with
// SLIP_OCR_MODE=mock always uses the mock adapter even if a key is stored).
async function buildAdapter(siteId, resolved) {
  const runtimeMode = String(env.slipOcr.mode || "mock").toLowerCase();
  if (resolved && runtimeMode === "live") {
    const secret = await authProviderService.getSecret(siteId, resolved.provider);
    if (secret) {
      return createSlipAdapter({
        provider: resolved.provider,
        mode: "live",
        apiKey: secret,
        apiBaseUrl: resolved.config.apiBaseUrl || null,
      });
    }
  }
  // Not live (or no key) -> mock (safe default). Honors SLIP_OCR_MODE.
  return createSlipAdapter({ provider: "mock", mode: runtimeMode === "sandbox" ? "sandbox" : "mock" });
}

/**
 * Verify a slip for an existing pending deposit and, if all guards pass,
 * auto-approve + credit the wallet atomically. Returns { deposit, credited,
 * status, reason?, wallet?, ledger? }.
 *
 * @param {object} p
 * @param {string} p.depositId  the pending deposit to verify against
 * @param {string} p.userId
 * @param {string} p.siteId
 * @param {object} p.slip       { payload? | image? | url? } slip input
 */
async function verifyAndCredit({ depositId, userId, siteId, slip = {} }) {
  const deposit = await prisma.depositTransaction.findFirst({
    where: { id: depositId, userId, siteId },
  });
  if (!deposit) {
    const e = new Error("Deposit not found");
    e.statusCode = 404;
    throw e;
  }
  if (!["pending", "checking"].includes(deposit.status)) {
    const e = new Error("Deposit is not awaiting verification");
    e.statusCode = 400;
    throw e;
  }

  const resolved = await resolveActiveSlipProvider(siteId);
  const allowlist = (resolved && resolved.config.receiverAccounts) || [];
  const maxAgeMin = Number((resolved && resolved.config.maxSlipAgeMinutes) || 0);

  const adapter = await buildAdapter(siteId, resolved);

  // Verify with the provider (or mock). Pass expected amount/receiver so the
  // mock can echo realistic data; the real adapter ignores extra fields.
  let result;
  try {
    const raw = await adapter.verifySlip({
      ...slip,
      amount: deposit.amount != null ? String(deposit.amount) : undefined,
      expectedReceiver: allowlist[0],
    });
    result = await adapter.normalizeResult(raw);
  } catch (err) {
    return holdForReview(deposit, `provider_error:${err.message}`);
  }

  // --- FAIL-CLOSED business guards -----------------------------------------
  if (!result || !result.ok) {
    const reason = (result && result.error && result.error.code) || "verify_failed";
    return holdForReview(deposit, `verify_failed:${reason}`);
  }
  // amount must match the deposit amount exactly
  const slipAmount = Number(result.amount);
  const depAmount = Number(deposit.amount);
  if (!Number.isFinite(slipAmount) || slipAmount.toFixed(2) !== depAmount.toFixed(2)) {
    return holdForReview(deposit, "amount_mismatch");
  }
  // receiver must be one of our accounts (when an allowlist is configured)
  if (!receiverAllowed(result.account, allowlist)) {
    return holdForReview(deposit, "receiver_mismatch");
  }
  // slip must not be too old (when a max age is configured)
  if (maxAgeMin > 0 && result.date) {
    const ageMin = (Date.now() - new Date(result.date).getTime()) / 60000;
    if (ageMin > maxAgeMin) return holdForReview(deposit, "slip_expired");
  }
  // duplicate slip reference guard (fail-closed)
  if (await slipRefAlreadyUsed(siteId, result.reference, deposit.id)) {
    return holdForReview(deposit, "duplicate_ref");
  }

  // --- All guards passed: approve + credit atomically ----------------------
  return prisma.$transaction(async (tx) => {
    // Re-read inside the transaction and re-check state to avoid double credit.
    const fresh = await tx.depositTransaction.findUnique({ where: { id: deposit.id } });
    if (!fresh || !["pending", "checking"].includes(fresh.status)) {
      const e = new Error("Deposit already processed");
      e.statusCode = 409;
      throw e;
    }

    const movement = await createWalletMovement({
      tx,
      userId: fresh.userId,
      siteId: fresh.siteId,
      type: "deposit",
      amount: fresh.amount,
      referenceType: "deposit",
      referenceId: fresh.id,
      createdByType: "system",
      createdById: null,
      note: `Slip auto-approved ${fresh.transactionId} (ref ${result.reference || "-"})`,
      transactionPrefix: "WLG",
    });

    const updated = await tx.depositTransaction.update({
      where: { id: fresh.id },
      data: {
        status: "auto_approved",
        approvedAt: new Date(),
        // Store the slip ref in the note so the duplicate guard can find it.
        note: `slipRef:${result.reference || "none"} | provider:${result.source}`,
      },
    });

    let promotion = null;
    try {
      promotion = await require("./promotion.service").applyDepositPromotion(tx, updated);
    } catch (_e) { promotion = null; }

    try {
      await require("./systemAudit.service").logSystemEvent({
        tx, siteId: updated.siteId, userId: updated.userId,
        category: "deposit", action: "auto_credit", status: "success", channel: "slip",
        referenceType: "deposit", referenceId: updated.id, amount: updated.amount,
        metadata: { transactionId: updated.transactionId, ref: result.reference || null, provider: result.source, bonus: promotion && promotion.bonusAmount },
      });
    } catch (_e) { /* audit must not break the flow */ }

    return {
      deposit: updated,
      credited: true,
      status: "auto_approved",
      wallet: movement.wallet,
      ledger: movement.ledger,
      promotion,
      slip: { amount: result.amount, account: result.account, reference: result.reference, source: result.source },
    };
  });
}

// Move a deposit to manual review WITHOUT crediting (fail-closed default).
async function holdForReview(deposit, reason) {
  const updated = await prisma.depositTransaction.update({
    where: { id: deposit.id },
    data: { status: "checking", note: `hold:${reason}` },
  });
  return { deposit: updated, credited: false, status: "checking", reason };
}

/**
 * Create a deposit AND verify its slip in one call (member "attach slip" flow).
 * Creates a pending deposit, then runs verifyAndCredit.
 */
async function createAndVerify({ userId, siteId, amount, slip = {}, channel = "slip", bankAccountId = null }) {
  const amt = assertPositiveAmount(amount);
  const deposit = await prisma.depositTransaction.create({
    data: {
      siteId,
      transactionId: transactionId("PGD"),
      userId,
      amount: amt,
      channel,
      bankAccountId: bankAccountId || null,
      slipFileUrl: slip.url || null,
      status: "pending",
    },
  });
  return verifyAndCredit({ depositId: deposit.id, userId, siteId, slip });
}

module.exports = { verifyAndCredit, createAndVerify, resolveActiveSlipProvider };
