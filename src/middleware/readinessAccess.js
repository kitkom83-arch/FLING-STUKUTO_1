const { createRateLimit } = require("./rateLimit");

const readinessRateLimit = createRateLimit({
  windowMs: 60_000,
  max: 30,
  keyPrefix: "readiness",
});

function isLoopbackAddress(value) {
  const address = String(value || "").trim().toLowerCase();
  return address === "127.0.0.1" ||
    address === "::1" ||
    address === "::ffff:127.0.0.1";
}

function requireLoopbackReadiness(req, res, next) {
  const remoteAddress = req.ip || req.socket?.remoteAddress;
  if (!isLoopbackAddress(remoteAddress)) {
    return res.status(404).json({ success: false, message: "Not found" });
  }
  return next();
}

module.exports = {
  isLoopbackAddress,
  readinessRateLimit,
  requireLoopbackReadiness,
};
