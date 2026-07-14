"use strict";

function resolveServerHost(value) {
  return String(value || "0.0.0.0").trim() || "0.0.0.0";
}

module.exports = { resolveServerHost };
