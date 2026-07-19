"use strict";

function resolveServerHost(value, nodeEnv = process.env.NODE_ENV) {
  const host = String(value || "").trim();
  if (nodeEnv === "production") {
    if (host !== "127.0.0.1") {
      throw new Error("Production HOST must be 127.0.0.1");
    }
    return host;
  }
  return host || "0.0.0.0";
}

module.exports = { resolveServerHost };
