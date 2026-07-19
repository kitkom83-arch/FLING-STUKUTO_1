const { z } = require("zod");
const {
  listPendingGovernanceRequests,
  getGovernanceRequest,
  decideGovernanceRequest,
} = require("../services/adminGovernance.service");
const { success } = require("../utils/response");

const listSchema = z.object({
  take: z.coerce.number().int().min(1).max(100).optional(),
}).strict();
const decisionSchema = z.object({
  reason: z.string().trim().min(1).max(500),
}).strict();

async function listRequests(req, res) {
  const query = listSchema.parse(req.query);
  return success(
    res,
    await listPendingGovernanceRequests({
      req,
      take: query.take,
    })
  );
}

async function getRequest(req, res) {
  return success(res, await getGovernanceRequest({ req, requestId: req.params.requestId }));
}

async function decide(req, res, decision) {
  const data = decisionSchema.parse(req.body);
  return success(
    res,
    await decideGovernanceRequest({
      req,
      requestId: req.params.requestId,
      decision,
      decisionReason: data.reason,
    })
  );
}

async function approveRequest(req, res) {
  return decide(req, res, "approve");
}

async function rejectRequest(req, res) {
  return decide(req, res, "reject");
}

module.exports = {
  listRequests,
  getRequest,
  approveRequest,
  rejectRequest,
};
