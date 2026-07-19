"use strict";

const { OROPLAY_PROVIDER_ORDER_NO_PATTERN } = require("./oroplayTransferPersistence.constants");

const RUNTIME_DISPATCH_CAPABILITIES = Object.freeze({
  runtimeEnabled: true,
  externalNetworkAllowed: true,
  credentialAccessAllowed: true,
  providerTransportAllowed: true,
  walletMutationAllowed: true,
});

function createOroplayGovernedTransferDispatch({
  claimService,
  killSwitchService,
  client,
  authorizeRuntime,
}) {
  if (!claimService || typeof claimService.markDispatchStarted !== "function" ||
      typeof claimService.markUnknownOutcome !== "function") {
    throw new Error("governed OroPlay claim service is required.");
  }
  if (!killSwitchService || typeof killSwitchService.assertTransferAllowed !== "function") {
    throw new Error("governed OroPlay kill-switch service is required.");
  }
  if (!client || typeof client.deposit !== "function" || typeof client.withdraw !== "function") {
    throw new Error("production OroPlay transfer client is required.");
  }
  if (typeof authorizeRuntime !== "function") {
    throw new Error("OroPlay runtime safety-gate authorization is required.");
  }

  async function dispatch({ order, attempt, claimToken, actor, token }) {
    await authorizeRuntime(RUNTIME_DISPATCH_CAPABILITIES);
    if (!order || !attempt || !order.id || !attempt.id || attempt.orderId !== order.id) {
      throw new Error("claimed persisted OroPlay order and attempt are required.");
    }
    if (attempt.claimToken !== claimToken) throw new Error("claimed attempt token does not match.");
    if (!OROPLAY_PROVIDER_ORDER_NO_PATTERN.test(String(attempt.providerOrderNo || ""))) {
      throw new Error("claimed attempt lacks its canonical provider identity.");
    }

    const boundary = await claimService.markDispatchStarted({
      orderId: order.id,
      attemptId: attempt.id,
      claimToken,
      actor,
      authorize: (input) => killSwitchService.assertTransferAllowed(input),
    });
    const persistedOrder = boundary.order;
    const persistedAttempt = boundary.attempt;
    if (persistedAttempt.providerOrderNo !== attempt.providerOrderNo) {
      throw new Error("persisted provider identity changed at the dispatch boundary.");
    }

    let result;
    let providerError = null;
    try {
      const invoke = persistedOrder.operation === "deposit"
        ? client.deposit.bind(client)
        : persistedOrder.operation === "withdraw"
          ? client.withdraw.bind(client)
          : null;
      if (!invoke) throw new Error("persisted transfer operation is unsupported.");
      result = await invoke(
        token,
        persistedOrder.userId,
        persistedOrder.amount,
        persistedAttempt.providerOrderNo
      );
    } catch (error) {
      providerError = error;
    }

    const unknown = await claimService.markUnknownOutcome({
      orderId: persistedOrder.id,
      attemptId: persistedAttempt.id,
      claimToken,
      actor,
      classification: providerError && typeof providerError.classification === "string"
        ? providerError.classification
        : "unknown_outcome",
      sourceCode: providerError ? "provider_call_error" : "provider_acknowledgement",
      errorClass: providerError ? "OroplayProviderError" : null,
      httpStatus: providerError && Number.isSafeInteger(providerError.httpStatus)
        ? providerError.httpStatus
        : result && Number.isSafeInteger(result.httpStatus)
          ? result.httpStatus
          : null,
    });
    return Object.freeze({ ...unknown, providerAcknowledged: !providerError });
  }

  return Object.freeze({ dispatch });
}

module.exports = {
  RUNTIME_DISPATCH_CAPABILITIES,
  createOroplayGovernedTransferDispatch,
};
