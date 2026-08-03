const { fail } = require("../utils/response");
const adminTwoFactor = require("../services/adminTwoFactor.service");

// Require a fresh 2FA step-up for a sensitive admin action. The operator sends
// their current 2FA code in the `X-2FA-Code` header (or body.stepUpCode). When
// the admin has 2FA enabled this must pass before the handler runs; when they
// don't, it is a no-op (does not block anyone until 2FA is turned on).
function requireStepUp() {
  return async function stepUpGuard(req, res, next) {
    try {
      const code = req.get("x-2fa-code") || (req.body && req.body.stepUpCode) || "";
      const result = await adminTwoFactor.verifyStepUp(req.admin, code);
      if (result && result.ok) return next();
      if (result && result.reason === "code_required") {
        return fail(res, "ต้องยืนยันด้วยรหัส 2FA ก่อนทำรายการนี้", 401, { code: "STEP_UP_REQUIRED" });
      }
      return fail(res, "รหัส 2FA ไม่ถูกต้อง", 401, { code: "STEP_UP_INVALID" });
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = { requireStepUp };
