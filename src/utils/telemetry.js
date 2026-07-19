"use strict";

const env = require("../config/env");

const REDACTED = "[redacted]";
const SENSITIVE_KEY_PATTERN = /(?:authorization|cookie|password|passwd|secret|token|api[_-]?key|session|credential)/i;
const PII_KEY_PATTERN = /^(?:email|e-mail|phone|mobile|firstName|lastName|fullName|address|nationalId|idCard)$/i;

function isSensitiveKey(key) {
  return String(key).toLowerCase() === "auth" || SENSITIVE_KEY_PATTERN.test(key);
}

function redactString(value) {
  return String(value)
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, `$1 ${REDACTED}`)
    .replace(/\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g, REDACTED)
    .replace(/\b(?:\+?\d[\d\s().-]{7,}\d)\b/g, REDACTED)
    .replace(
      /\b(authorization|cookie|password|passwd|secret|token|api[_-]?key|session|credential)\s*[:=]\s*[^,\s;]+/gi,
      `$1=${REDACTED}`,
    );
}

function redactLogValue(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]";

  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => redactLogValue(item, seen));
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      isSensitiveKey(key) || PII_KEY_PATTERN.test(key)
        ? REDACTED
        : redactLogValue(item, seen),
    ]),
  );
}

function writeTelemetry(level, event) {
  const writer = level === "error" ? console.error : console.log;
  writer(
    JSON.stringify(
      redactLogValue({
        level,
        service: env.telemetry.serviceName,
        ...event,
      }),
    ),
  );
}

module.exports = {
  REDACTED,
  redactLogValue,
  writeTelemetry,
};
