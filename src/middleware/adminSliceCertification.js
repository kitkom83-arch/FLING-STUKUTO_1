const { fail } = require("../utils/response");

const CERTIFICATION_CODES = Object.freeze({
  financial: "ADMIN_SLICE_FINANCIAL_UNCERTIFIED",
  rewards: "ADMIN_SLICE_REWARDS_UNCERTIFIED",
  providers: "ADMIN_SLICE_PROVIDERS_UNCERTIFIED",
});

function requireCertifiedAdminSlice(slice) {
  const code = CERTIFICATION_CODES[slice];
  if (!code) throw new Error(`Unknown Admin certification slice: ${slice}`);

  return function certifiedAdminSlice(req, res, next) {
    if (process.env.NODE_ENV !== "production") return next();
    return fail(res, "This administrative operation is not certified for production", 503, {
      code,
      slice,
    });
  };
}

module.exports = {
  CERTIFICATION_CODES,
  requireCertifiedAdminSlice,
};
