const assert = require("assert");
const fs = require("fs");
const path = require("path");
const {
  createPrismaStore,
  executeGovernedWrite,
  listPendingGovernanceRequests,
  getGovernanceRequest,
  decideGovernanceRequest,
} = require("../services/adminGovernance.service");
const { requireCertifiedAdminSlice } = require("../middleware/adminSliceCertification");
const prisma = require("../config/prisma");
const {
  adminHasPermission,
  resolveAdminPermissions,
} = require("../services/adminPermission.service");
const adminRouter = require("../routes/admin.routes");

function createHarness() {
  const requests = [];
  const logs = [];
  const roleUpdates = [];
  let sequence = 0;

  const clone = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));
  const matches = (row, where = {}) =>
    Object.entries(where).every(([key, expected]) => {
      if (expected && typeof expected === "object" && Object.prototype.hasOwnProperty.call(expected, "not")) {
        return row[key] !== expected.not;
      }
      return row[key] === expected;
    });

  const governanceModel = {
    async findUnique({ where }) {
      const row = requests.find((entry) => entry.id === where.id
        || (where.siteId_idempotencyKey
          && entry.siteId === where.siteId_idempotencyKey.siteId
          && entry.idempotencyKey === where.siteId_idempotencyKey.idempotencyKey));
      return clone(row || null);
    },
    async findFirst({ where }) {
      return clone(requests.find((entry) => matches(entry, where)) || null);
    },
    async findMany({ where, take = 50 }) {
      return requests.filter((entry) => matches(entry, where)).slice(0, take).map(clone);
    },
    async create({ data }) {
      const row = {
        id: `request-${++sequence}`,
        status: "pending",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...clone(data),
      };
      requests.push(row);
      return clone(row);
    },
    async update({ where, data }) {
      const row = requests.find((entry) => entry.id === where.id);
      if (!row) throw new Error("missing request");
      Object.assign(row, clone(data), { updatedAt: new Date().toISOString() });
      return clone(row);
    },
    async updateMany({ where, data }) {
      const matching = requests.filter((entry) => matches(entry, where));
      for (const row of matching) Object.assign(row, clone(data), { updatedAt: new Date().toISOString() });
      return { count: matching.length };
    },
  };

  const tx = {
    adminGovernanceRequest: governanceModel,
    adminSiteAccess: {
      async findMany() {
        return [{
          adminId: "target-admin",
          permissions: ["members.view"],
          createdAt: new Date().toISOString(),
          admin: { id: "target-admin", username: "target", role: "viewer", status: "active" },
        }];
      },
      async update({ data }) {
        roleUpdates.push(clone(data.permissions));
        return {};
      },
    },
    adminLog: {
      async create({ data }) {
        logs.push(clone(data));
        return clone(data);
      },
    },
    async $transaction(callback) {
      return callback(tx);
    },
  };

  return { tx, store: createPrismaStore(tx), requests, logs, roleUpdates };
}

function actor(id, overrides = {}) {
  return {
    id,
    username: id,
    role: "owner",
    status: "active",
    mfaVerifiedAt: new Date().toISOString(),
    ...overrides,
  };
}

function request(admin, key, body = {}, site = { id: "site-a", code: "A" }) {
  return {
    admin,
    adminToken: {
      amr: ["pwd", "mfa"],
      mfaAt: Math.floor(new Date(admin.mfaVerifiedAt).getTime() / 1000),
    },
    body,
    siteId: site.id,
    siteCode: site.code,
    headers: key ? { "idempotency-key": key } : {},
    correlationId: `corr-${key || "missing"}`,
    ip: "127.0.0.1",
    get(name) {
      return this.headers[String(name).toLowerCase()];
    },
  };
}

function expectCode(code) {
  return (error) => error && error.code === code;
}

async function main() {
  const siteA = { id: "site-a", code: "A" };
  const siteB = { id: "site-b", code: "B" };
  const maker = actor("maker");
  const approver = actor("approver");
  const originalFindSiteAccess = prisma.adminSiteAccess.findUnique;
  let siteAccessLookup = async () => null;
  prisma.adminSiteAccess.findUnique = (query) => siteAccessLookup(query);
  try {
    const financeAdmin = { id: "finance-1", username: "finance", role: "finance", status: "active" };
    const denied = await resolveAdminPermissions(financeAdmin, siteB.id);
    assert.deepStrictEqual(denied.permissions, []);
    assert.strictEqual(denied.source, "no_site_access");
    assert.strictEqual(await adminHasPermission(financeAdmin, siteB.id, "deposits.view"), false);

    siteAccessLookup = async ({ where }) => {
      assert.deepStrictEqual(where, {
        adminId_siteId: { adminId: financeAdmin.id, siteId: siteA.id },
      });
      return { role: "support", permissions: ["members.view"] };
    };
    const scoped = await resolveAdminPermissions(financeAdmin, siteA.id);
    assert.deepStrictEqual(scoped.permissions, ["members.view"]);
    assert.strictEqual(scoped.source, "site_override");
    assert.strictEqual(await adminHasPermission(financeAdmin, siteA.id, "members.view"), true);
    assert.strictEqual(await adminHasPermission(financeAdmin, siteA.id, "deposits.view"), false);

    siteAccessLookup = async () => {
      throw new Error("owner permission resolution must not require site membership");
    };
    assert.strictEqual(
      await adminHasPermission(
        { id: "owner-1", username: "owner", role: "owner", status: "active" },
        siteB.id,
        "admin.manage"
      ),
      true
    );
  } finally {
    prisma.adminSiteAccess.findUnique = originalFindSiteAccess;
  }
  const harness = createHarness();
  const payload = { permissions: ["members.view"], reason: "least privilege" };
  const approveGovernanceRequest = ({ req, requestId, store }) =>
    decideGovernanceRequest({
      req,
      requestId,
      decision: "approve",
      decisionReason: req.body && req.body.reason,
      store,
    });
  const rejectGovernanceRequest = ({ req, requestId, store }) =>
    decideGovernanceRequest({
      req,
      requestId,
      decision: "reject",
      decisionReason: req.body && req.body.reason,
      store,
    });

  await assert.rejects(
    executeGovernedWrite({
      req: request(
        actor("stale", { mfaVerifiedAt: new Date(Date.now() - 16 * 60 * 1000).toISOString() }),
        "stale-mfa",
        payload
      ),
      operation: "admin.role.permissions.update",
      targetId: "viewer",
      body: payload,
      store: harness.store,
    }),
    expectCode("ADMIN_MFA_REQUIRED")
  );
  await assert.rejects(
    executeGovernedWrite({
      req: request(maker, null, payload),
      operation: "admin.role.permissions.update",
      targetId: "viewer",
      body: payload,
      store: harness.store,
    }),
    expectCode("ADMIN_IDEMPOTENCY_KEY_REQUIRED")
  );
  await assert.rejects(
    executeGovernedWrite({
      req: request(maker, "missing-reason", { permissions: ["members.view"], reason: " " }),
      operation: "admin.role.permissions.update",
      targetId: "viewer",
      body: { permissions: ["members.view"], reason: " " },
      store: harness.store,
    }),
    (error) => error && error.status === 400
  );

  const submitted = await executeGovernedWrite({
    req: request(maker, "maker-request-1", payload),
    operation: "admin.role.permissions.update",
    targetId: "viewer",
    body: payload,
    store: harness.store,
  });
  assert.strictEqual(submitted.status, "pending_approval");
  const requestId = submitted.requestId;

  const replay = await executeGovernedWrite({
    req: request(maker, "maker-request-1", payload),
    operation: "admin.role.permissions.update",
    targetId: "viewer",
    body: payload,
    store: harness.store,
  });
  assert.strictEqual(replay.requestId, requestId);
  assert.strictEqual(harness.requests.length, 1);

  const pending = await listPendingGovernanceRequests({
    req: request(approver, "list-key-1"),
    store: harness.store,
  });
  assert.deepStrictEqual(pending.map((entry) => entry.requestId), [requestId]);
  assert.strictEqual((await listPendingGovernanceRequests({
    req: request(approver, "list-key-2", {}, siteB),
    store: harness.store,
  })).length, 0);
  await assert.rejects(
    getGovernanceRequest({
      req: request(approver, "get-key-1", {}, siteB),
      requestId,
      store: harness.store,
    }),
    expectCode("ADMIN_GOVERNANCE_REQUEST_NOT_FOUND")
  );
  await assert.rejects(
    approveGovernanceRequest({
      req: request(maker, "maker-approve", { reason: "self approve" }),
      requestId,
      store: harness.store,
    }),
    expectCode("ADMIN_SELF_APPROVAL_DENIED")
  );

  const approved = await approveGovernanceRequest({
    req: request(approver, "approval-key-1", {
      reason: "independently reviewed",
      operation: "admin.member.block",
      payload: { memberId: "injected" },
    }),
    requestId,
    store: harness.store,
  });
  assert.strictEqual(approved.status, "completed");
  assert.deepStrictEqual(harness.roleUpdates, [["members.view"]]);
  assert.strictEqual(approved.result.permissions[0], "members.view");

  const stableApproval = await approveGovernanceRequest({
    req: request(actor("second-approver"), "approval-key-2", { reason: "replay" }),
    requestId,
    store: harness.store,
  });
  assert.strictEqual(stableApproval.status, "completed");
  assert.strictEqual(harness.roleUpdates.length, 1);

  const concurrent = await executeGovernedWrite({
    req: request(maker, "maker-request-2", payload),
    operation: "admin.role.permissions.update",
    targetId: "viewer",
    body: payload,
    store: harness.store,
  });
  const concurrentResults = await Promise.allSettled([
    approveGovernanceRequest({
      req: request(approver, "approval-key-3", { reason: "approve one" }),
      requestId: concurrent.requestId,
      store: harness.store,
    }),
    approveGovernanceRequest({
      req: request(actor("approver-2"), "approval-key-4", { reason: "approve two" }),
      requestId: concurrent.requestId,
      store: harness.store,
    }),
  ]);
  assert.strictEqual(concurrentResults.filter((result) => result.status === "fulfilled").length >= 1, true);
  assert.strictEqual(harness.roleUpdates.length, 2);

  const rejectedSubmission = await executeGovernedWrite({
    req: request(maker, "maker-request-3", payload),
    operation: "admin.role.permissions.update",
    targetId: "viewer",
    body: payload,
    store: harness.store,
  });
  await assert.rejects(
    rejectGovernanceRequest({
      req: request(maker, "maker-reject", { reason: "self reject" }),
      requestId: rejectedSubmission.requestId,
      store: harness.store,
    }),
    expectCode("ADMIN_SELF_APPROVAL_DENIED")
  );
  const rejected = await rejectGovernanceRequest({
    req: request(approver, "reject-key-1", { reason: "risk not accepted" }),
    requestId: rejectedSubmission.requestId,
    store: harness.store,
  });
  assert.strictEqual(rejected.status, "rejected");
  const stableRejection = await rejectGovernanceRequest({
    req: request(actor("approver-2"), "reject-key-2", { reason: "replay" }),
    requestId: rejectedSubmission.requestId,
    store: harness.store,
  });
  assert.strictEqual(stableRejection.status, "rejected");
  const rejectedApprovalReplay = await approveGovernanceRequest({
    req: request(approver, "approval-key-5", { reason: "too late" }),
    requestId: rejectedSubmission.requestId,
    store: harness.store,
  });
  assert.strictEqual(rejectedApprovalReplay.status, "rejected");

  assert(harness.logs.some((entry) => entry.action === "admin.governance.pending"));
  assert(harness.logs.some((entry) => entry.action === "admin.governance.approved"));
  assert(harness.logs.some((entry) => entry.action === "admin.governance.rejected"));

  const originalEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  for (const [slice, code] of [
    ["financial", "ADMIN_SLICE_FINANCIAL_UNCERTIFIED"],
    ["rewards", "ADMIN_SLICE_REWARDS_UNCERTIFIED"],
    ["providers", "ADMIN_SLICE_PROVIDERS_UNCERTIFIED"],
  ]) {
    const gate = requireCertifiedAdminSlice(slice);
    const captured = {};
    const response = {
      status(statusCode) {
        captured.statusCode = statusCode;
        return this;
      },
      json(body) {
        captured.body = body;
        return body;
      },
    };
    gate({}, response, () => {
      throw new Error("production certification gate must not call next");
    });
    assert.strictEqual(captured.statusCode, 503);
    assert.strictEqual(captured.body.errors.code, code);
  }
  process.env.NODE_ENV = "development";
  let developmentPassed = false;
  requireCertifiedAdminSlice("financial")({}, {}, () => { developmentPassed = true; });
  assert.strictEqual(developmentPassed, true);
  process.env.NODE_ENV = originalEnv;

  const routeSource = fs.readFileSync(path.join(__dirname, "../routes/admin.routes.js"), "utf8");
  for (const [description, pattern] of [
    ["pending governance list", /router\.get\(\s*"\/governance\/requests",\s*protectedSite,\s*asyncHandler\(adminGovernanceController\.listRequests\)/s],
    ["governance detail", /router\.get\(\s*"\/governance\/requests\/:requestId",\s*protectedSite,\s*asyncHandler\(adminGovernanceController\.getRequest\)/s],
    ["governance approval", /router\.post\(\s*"\/governance\/requests\/:requestId\/approve",\s*protectedSite,\s*asyncHandler\(adminGovernanceController\.approveRequest\)/s],
    ["governance rejection", /router\.post\(\s*"\/governance\/requests\/:requestId\/reject",\s*protectedSite,\s*asyncHandler\(adminGovernanceController\.rejectRequest\)/s],
    ["member block", /router\.post\(\s*"\/members\/:id\/block",\s*protectedSite,\s*can\("members\.update"\)/s],
    ["member unblock", /router\.post\(\s*"\/members\/:id\/unblock",\s*protectedSite,\s*can\("members\.update"\)/s],
  ]) {
    assert(pattern.test(routeSource), `missing canonical route composition: ${description}`);
  }

  const routes = new Map();
  for (const layer of adminRouter.stack) {
    if (!layer.route) continue;
    for (const method of Object.keys(layer.route.methods)) {
      routes.set(`${method.toUpperCase()} ${layer.route.path}`, layer.route.stack.map((entry) => entry.handle.name));
    }
  }
  const siteDetailLayer = adminRouter.stack.find(
    (layer) => layer.route && layer.route.path === "/sites/:id" && layer.route.methods.get
  );
  const sitePermissionGuard = siteDetailLayer.route.stack[1].handle;
  prisma.adminSiteAccess.findUnique = async () => null;
  try {
    const captured = {};
    let permissionPassed = false;
    await sitePermissionGuard(
      { admin: { id: "finance-2", role: "finance" }, params: { id: siteB.id } },
      {
        status(statusCode) {
          captured.statusCode = statusCode;
          return this;
        },
        json(body) {
          captured.body = body;
          return body;
        },
      },
      (error) => {
        assert.ifError(error);
        permissionPassed = true;
      }
    );
    assert.strictEqual(permissionPassed, false);
    assert.strictEqual(captured.statusCode, 403);
    assert.strictEqual(captured.body.errors.permission, "settings.website.view");
  } finally {
    prisma.adminSiteAccess.findUnique = originalFindSiteAccess;
  }
  const lifecycleRoutes = [
    "GET /governance/requests",
    "GET /governance/requests/:requestId",
    "POST /governance/requests/:requestId/approve",
    "POST /governance/requests/:requestId/reject",
  ];
  for (const route of lifecycleRoutes) {
    assert.deepStrictEqual(routes.get(route).slice(0, 2), ["adminAuth", "siteAccess"], `${route} must compose auth and site access`);
  }

  const governedWrites = [
    "PATCH /roles/:role/permissions",
    "PATCH /admins/:id/role",
    "PATCH /work-schedules/:adminId",
    "POST /work-schedules/:adminId/override",
    "DELETE /work-schedules/:adminId/override",
    "PATCH /admins/:id/work-schedule",
    "POST /admins/:id/work-schedule/override",
    "DELETE /admins/:id/work-schedule/override",
    "POST /sites/:id/settings",
    "POST /sites/:id/theme",
    "POST /members/:id/block",
    "POST /members/:id/unblock",
  ];
  const deferredWrites = [
    "PATCH /wheel/campaign",
    "POST /wheel/rewards",
    "PATCH /wheel/rewards/:id",
    "PATCH /wheel/member-rewards/:id/status",
    "POST /sites/:id/bank-accounts",
    "PUT /sites/:id/bank-accounts/:bankAccountId",
    "DELETE /sites/:id/bank-accounts/:bankAccountId",
    "POST /sites/:id/game-providers",
    "PUT /sites/:id/game-providers/:configId",
    "POST /sites/:id/payment-configs",
    "PUT /sites/:id/payment-configs/:configId",
    "POST /members/:id/credit/add",
    "POST /members/:id/credit/remove",
    "POST /members/:id/points/add",
    "POST /members/:id/points/remove",
    "POST /bank-accounts/:id/approve",
    "POST /bank-accounts/:id/reject",
    "POST /slip-ocr/mock/verify",
    "POST /deposits/:id/approve",
    "POST /deposits/:id/reject",
    "POST /withdrawals/:id/approve",
    "POST /withdrawals/:id/reject",
    "POST /withdrawals/:id/mark-paid",
    "POST /promotions/:id/dry-run",
    "POST /code-center/campaigns",
    "POST /code-center/campaigns/:id/codes",
  ];
  const lifecycleWrites = new Set(lifecycleRoutes.filter((route) => route.startsWith("POST ")));
  const classifiedWrites = new Set([...governedWrites, ...deferredWrites, ...lifecycleWrites]);
  const actualWrites = [...routes.keys()].filter((route) => /^(POST|PUT|PATCH|DELETE) /.test(route));
  assert.deepStrictEqual(
    actualWrites.filter((route) => !classifiedWrites.has(route)),
    [],
    "every admin write route must be governed, lifecycle-only, or deferred behind a production certification gate"
  );
  assert.deepStrictEqual(
    [...classifiedWrites].filter((route) => !routes.has(route)),
    [],
    "the explicit admin write classification must not contain stale routes"
  );
  for (const route of governedWrites) {
    const handlers = routes.get(route);
    assert.strictEqual(handlers[0], "adminAuth", `${route} must require admin authentication`);
    assert(
      handlers.includes("siteAccess") || handlers.includes("adminPermissionGuard"),
      `${route} must enforce site-scoped access`
    );
    assert(!handlers.includes("certifiedAdminSlice"), `${route} belongs to the governed Backoffice slice`);
  }
  for (const route of deferredWrites) {
    const handlers = routes.get(route);
    assert.strictEqual(handlers[0], "adminAuth", `${route} must require admin authentication`);
    assert(handlers.includes("certifiedAdminSlice"), `${route} must fail closed in production until its slice is certified`);
  }

  console.log("admin governance safety checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
