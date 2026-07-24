const prisma = require("../config/prisma");
const { toDecimal, assertPositiveAmount } = require("../utils/money");

// Normalize optional line-items [{name, detail, price}] and compute their sum.
function normalizeItems(items) {
  if (!Array.isArray(items)) return { items: null, itemsTotal: toDecimal("0.00") };
  const cleaned = [];
  let total = toDecimal("0.00");
  for (const raw of items) {
    if (!raw) continue;
    const name = String(raw.name || raw.expense || "").trim();
    const detail = String(raw.detail || "").trim();
    const priceRaw = raw.price != null ? raw.price : 0;
    let price;
    try {
      price = toDecimal(priceRaw);
    } catch (_e) {
      price = toDecimal("0.00");
    }
    if (!name && price.lte(0)) continue;
    total = total.plus(price);
    cleaned.push({ name, detail, price: price.toFixed(2) });
  }
  return { items: cleaned.length ? cleaned : null, itemsTotal: total };
}

function mapRow(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    note: row.note || "",
    amount: row.amount != null ? row.amount.toString() : "0.00",
    items: row.items || [],
    expenseDate: row.expenseDate,
    status: row.status,
    createdBy: row.createdBy || null,
    createdAt: row.createdAt,
  };
}

async function create({ siteId, data, actor = null }) {
  if (!siteId) {
    const e = new Error("siteId is required");
    e.statusCode = 400;
    throw e;
  }
  const title = String((data && data.title) || "").trim();
  if (!title) {
    const e = new Error("กรุณากรอกหัวข้อรายจ่าย");
    e.statusCode = 400;
    throw e;
  }

  const { items, itemsTotal } = normalizeItems(data.items);
  // amount: explicit amount wins; otherwise fall back to the line-items total.
  let amount;
  if (data.amount != null && String(data.amount) !== "") {
    amount = assertPositiveAmount(data.amount);
  } else if (itemsTotal.gt(0)) {
    amount = itemsTotal;
  } else {
    const e = new Error("กรุณากรอกจำนวนเงิน (มากกว่า 0)");
    e.statusCode = 400;
    throw e;
  }

  let expenseDate = new Date();
  if (data.expenseDate) {
    const d = new Date(data.expenseDate);
    if (!isNaN(d.getTime())) expenseDate = d;
  }

  const row = await prisma.expense.create({
    data: {
      siteId,
      title,
      category: String((data && data.category) || "ทั่วไป").trim() || "ทั่วไป",
      note: data.note != null ? String(data.note) : null,
      amount: amount.toFixed(2),
      items: items || undefined,
      expenseDate,
      status: "recorded",
      createdBy: actor && (actor.username || actor.id) ? String(actor.username || actor.id) : null,
    },
  });
  return mapRow(row);
}

async function list({ siteId, query = {} }) {
  const where = { ...(siteId ? { siteId } : {}) };
  if (query.status) where.status = query.status;
  if (query.category) where.category = query.category;

  const rows = await prisma.expense.findMany({
    where,
    orderBy: { expenseDate: "desc" },
    take: Math.min(Number(query.limit || 100), 200),
  });

  // Aggregate the total of recorded (non-void) expenses for the summary.
  const recorded = rows.filter((r) => r.status === "recorded");
  let total = toDecimal("0.00");
  for (const r of recorded) total = total.plus(toDecimal(r.amount));

  return {
    summary: {
      count: recorded.length,
      total: total.toFixed(2),
    },
    rows: rows.map(mapRow),
  };
}

async function remove({ siteId, id }) {
  if (!id) {
    const e = new Error("id is required");
    e.statusCode = 400;
    throw e;
  }
  const existing = await prisma.expense.findFirst({ where: { id, ...(siteId ? { siteId } : {}) } });
  if (!existing) {
    const e = new Error("ไม่พบรายการรายจ่ายนี้");
    e.statusCode = 404;
    throw e;
  }
  await prisma.expense.delete({ where: { id: existing.id } });
  return { id: existing.id, deleted: true };
}

module.exports = {
  create,
  list,
  remove,
};
