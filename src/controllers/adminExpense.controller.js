const { z } = require("zod");
const { success } = require("../utils/response");
const expenseService = require("../services/expense.service");
const { logAdminAction } = require("../services/adminLog.service");

const itemSchema = z.object({
  name: z.string().optional(),
  detail: z.string().optional(),
  price: z.union([z.string(), z.number()]).optional(),
});

const createSchema = z.object({
  title: z.string().min(1, "กรุณากรอกหัวข้อรายจ่าย"),
  category: z.string().optional(),
  note: z.string().optional(),
  amount: z.union([z.string(), z.number()]).optional(),
  items: z.array(itemSchema).optional(),
  expenseDate: z.string().optional(),
});

async function listExpenses(req, res) {
  return success(res, await expenseService.list({ siteId: req.siteId, query: req.query }));
}

async function createExpense(req, res) {
  const data = createSchema.parse(req.body);
  const created = await expenseService.create({ siteId: req.siteId, data, actor: req.admin });
  await logAdminAction({
    admin: req.admin,
    action: "expense.create",
    targetType: "expense",
    targetId: created.id,
    after: created,
    req,
    siteId: req.siteId,
  });
  return success(res, created);
}

async function deleteExpense(req, res) {
  const result = await expenseService.remove({ siteId: req.siteId, id: req.params.id });
  await logAdminAction({
    admin: req.admin,
    action: "expense.delete",
    targetType: "expense",
    targetId: req.params.id,
    req,
    siteId: req.siteId,
  });
  return success(res, result);
}

module.exports = {
  listExpenses,
  createExpense,
  deleteExpense,
};
