const { ZodError } = require("zod");
const { fail } = require("../utils/response");

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function notFound(req, res) {
  return fail(res, "Not found", 404);
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof ZodError) {
    // Surface the first meaningful field message (e.g. "จำนวนเงินไม่ถูกต้อง")
    // as the top-level message so members see a clear reason, not just the
    // generic "Validation error". The full per-field map is still returned.
    const first = Array.isArray(error.issues) ? error.issues.find((i) => i && i.message) : null;
    const message = (first && first.message && first.message !== "Required")
      ? first.message
      : "ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง";
    return fail(res, message, 400, error.flatten());
  }

  if (error.code === "P2002") {
    return fail(res, "Duplicate data", 400, { target: error.meta && error.meta.target });
  }

  const statusCode = error.statusCode || error.status || 500;
  const message = statusCode >= 500 ? "Internal server error" : error.message;

  if (statusCode >= 500) {
    console.error({
      message: error.message,
      stack: process.env.NODE_ENV === "development" ? error.stack : undefined,
    });
  }

  return fail(res, message, statusCode);
}

module.exports = {
  asyncHandler,
  notFound,
  errorHandler,
};
