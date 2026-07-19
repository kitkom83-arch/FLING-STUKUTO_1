const { fail } = require("../utils/response");
const { adminHasPermission } = require("../services/adminPermission.service");

function createPermissionGuard(permission, options = {}, permissionChecker = adminHasPermission) {
  return async function adminPermissionGuard(req, res, next) {
    try {
      const siteId = options.siteIdParam ? req.params[options.siteIdParam] : req.siteId;
      if (await permissionChecker(req.admin, siteId, permission)) return next();
      return fail(res, "Admin permission denied", 403, { permission });
    } catch (error) {
      return next(error);
    }
  };
}

function requirePermission(permission, options = {}) {
  return createPermissionGuard(permission, options);
}

module.exports = {
  createPermissionGuard,
  requirePermission,
};
