const { ZodError } = require("zod");
const { fail } = require("../utils/response");
const { writeTelemetry } = require("../utils/telemetry");

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function notFound(req, res) {
  return fail(res, "Not found", 404);
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof ZodError) {
    return fail(res, "Validation error", 400, error.flatten());
  }

  if (error.code === "P2002") {
    return fail(res, "Duplicate data", 400, { target: error.meta && error.meta.target });
  }

  const statusCode = error.statusCode || error.status || 500;
  const message = statusCode >= 500 ? "Internal server error" : error.message;

  if (statusCode >= 500) {
    writeTelemetry("error", {
      event: "request_error",
      requestId: req.requestId,
      correlationId: req.correlationId || req.requestId,
      errorType: error.name || "Error",
    });
  }

  return fail(res, message, statusCode, {
    ...(error.code ? { code: error.code } : {}),
    ...(error.details ? { details: error.details } : {}),
  });
}

module.exports = {
  asyncHandler,
  notFound,
  errorHandler,
};
