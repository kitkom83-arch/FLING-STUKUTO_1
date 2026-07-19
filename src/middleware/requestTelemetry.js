const crypto = require("crypto");
const { writeTelemetry } = require("../utils/telemetry");

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

function requestTelemetry(req, res, next) {
  const suppliedRequestIds = [
    req.get("x-request-id"),
    req.get("x-correlation-id"),
  ];
  const requestId =
    suppliedRequestIds.find((value) => REQUEST_ID_PATTERN.test(value || "")) ||
    crypto.randomUUID();
  const startedAt = process.hrtime.bigint();

  req.requestId = requestId;
  req.correlationId = requestId;
  res.set("x-request-id", requestId);
  res.set("x-correlation-id", requestId);

  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    writeTelemetry("info", {
      event: "http_request",
      requestId,
      correlationId: requestId,
      method: req.method,
      statusCode: res.statusCode,
      durationMs: Math.round(durationMs),
    });
  });

  next();
}

module.exports = {
  requestTelemetry,
};
