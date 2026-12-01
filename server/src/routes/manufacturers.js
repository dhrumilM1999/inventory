const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, pick, required, HttpError } = require("../lib/http");
const { num, round2 } = require("../lib/calc");
const { logActivity, diff } = require("../lib/activity");

const router = express.Router();
const FIELDS = { text: ["name", "phone"] };
const PAYMENT_MODES = ["cash", "upi", "bank", "other"];

// Khata totals per manufacturer: making charges of their (non-cancelled)
// orders, minus payments made to them.
async function balances(userId) {
  const [ordersResult, paymentsResult] = await Promise.all([
    db.from("orders").select("manufacturer_id, making_inr")
      .eq("user_id", userId).neq("status", "cancelled").not("manufacturer_id", "is", null),
    db.from("manufacturer_payments").select("manufacturer_id, amount_inr").eq("user_id", userId)
  ]);
  check(ordersResult.error);
  check(paymentsResult.error);

  const map = {};
  const entry = id => (map[id] ||= { orders: 0, total_inr: 0, paid_inr: 0, due_inr: 0 });
  for (const order of ordersResult.data) {
    const item = entry(order.manufacturer_id);
    item.orders += 1;
    item.total_inr += num(order.making_inr);
  }
  for (const payment of paymentsResult.data) entry(payment.manufacturer_id).paid_inr += num(payment.amount_inr);
  for (const item of Object.values(map)) {
    item.total_inr = round2(item.total_inr);
    item.paid_inr = round2(item.paid_inr);
    item.due_inr = round2(item.total_inr - item.paid_inr);
  }
  return map;
}

router.get("/", asyncRoute(async (req, res) => {
  const { data, error } = await db.from("manufacturers").select("*")
    .eq("user_id", req.user.id).order("name");
  check(error);
  const map = await balances(req.user.id);
  const empty = { orders: 0, total_inr: 0, paid_inr: 0, due_inr: 0 };
  res.json(data.map(m => ({ ...m, ...(map[m.id] || empty) })));
}));

router.post("/", asyncRoute(async (req, res) => {
  const row = pick(req.body, FIELDS);
  required(row.name, "Manufacturer name");
  const { data, error } = await db.from("manufacturers")
    .insert({ ...row, user_id: req.user.id }).select().single();
  check(error);
  await logActivity(req, { action: "create", entity: "manufacturer", entityId: data.id, summary: `Added manufacturer "${data.name}"` });
  res.status(201).json(data);
}));

router.put("/:id", asyncRoute(async (req, res) => {
  const row = pick(req.body, FIELDS);
  if ("name" in row) required(row.name, "Manufacturer name");
  const { data: before } = await db.from("manufacturers").select("*")
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  const { data, error } = await db.from("manufacturers").update(row)
    .eq("id", req.params.id).eq("user_id", req.user.id).select().maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Manufacturer not found.");
  const changes = diff(before, row);
  if (changes.length) {
    await logActivity(req, { action: "update", entity: "manufacturer", entityId: data.id, changes, summary: `Edited manufacturer "${data.name}"` });
  }
  res.json(data);
}));

router.delete("/:id", asyncRoute(async (req, res) => {
  const { data: before } = await db.from("manufacturers").select("name")
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  const { error } = await db.from("manufacturers").delete()
    .eq("id", req.params.id).eq("user_id", req.user.id);
  check(error);
  if (before) await logActivity(req, { action: "delete", entity: "manufacturer", entityId: req.params.id, summary: `Deleted manufacturer "${before.name}"` });
  res.status(204).end();
}));

// Full khata: every order (charge) and payment, newest first, with totals.
router.get("/:id/ledger", asyncRoute(async (req, res) => {
  const userId = req.user.id;
  const { data: manufacturer, error } = await db.from("manufacturers").select("*")
    .eq("id", req.params.id).eq("user_id", userId).maybeSingle();
  check(error);
  if (!manufacturer) throw new HttpError(404, "Manufacturer not found.");

  const [ordersResult, paymentsResult] = await Promise.all([
    db.from("orders")
      .select("id, order_date, product_name, ebay_order_no, making_inr, status, ebay_accounts(name)")
      .eq("user_id", userId).eq("manufacturer_id", manufacturer.id).neq("status", "cancelled")
      .order("order_date", { ascending: false }),
    db.from("manufacturer_payments").select("*")
      .eq("user_id", userId).eq("manufacturer_id", manufacturer.id)
      .order("paid_on", { ascending: false })
  ]);
  check(ordersResult.error);
  check(paymentsResult.error);

  const total = round2(ordersResult.data.reduce((sum, o) => sum + num(o.making_inr), 0));
  const paid = round2(paymentsResult.data.reduce((sum, p) => sum + num(p.amount_inr), 0));
  res.json({
    manufacturer,
    totals: { orders: ordersResult.data.length, total_inr: total, paid_inr: paid, due_inr: round2(total - paid) },
    orders: ordersResult.data,
    payments: paymentsResult.data
  });
}));

router.post("/:id/payments", asyncRoute(async (req, res) => {
  const row = pick(req.body, { text: ["mode", "note"], numbers: { amount_inr: null }, dates: ["paid_on"] });
  if (!(row.amount_inr > 0)) throw new HttpError(400, "Amount must be above 0.");
  if (row.mode && !PAYMENT_MODES.includes(row.mode)) throw new HttpError(400, "Invalid payment mode.");

  const { data: manufacturer, error: findError } = await db.from("manufacturers").select("id, name")
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  check(findError);
  if (!manufacturer) throw new HttpError(404, "Manufacturer not found.");

  const { data, error } = await db.from("manufacturer_payments")
    .insert({ ...row, manufacturer_id: manufacturer.id, user_id: req.user.id }).select().single();
  check(error);
  await logActivity(req, {
    action: "payment", entity: "payment", entityId: data.id,
    summary: `Payment ₹${Number(data.amount_inr).toLocaleString("en-IN")} to ${manufacturer.name} (${data.mode}, ${data.paid_on})${data.note ? ` – ${data.note}` : ""}`
  });
  res.status(201).json(data);
}));

router.delete("/:id/payments/:paymentId", asyncRoute(async (req, res) => {
  const { data: before } = await db.from("manufacturer_payments").select("amount_inr, paid_on, manufacturers(name)")
    .eq("id", req.params.paymentId).eq("manufacturer_id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  const { error } = await db.from("manufacturer_payments").delete()
    .eq("id", req.params.paymentId).eq("manufacturer_id", req.params.id).eq("user_id", req.user.id);
  check(error);
  if (before) {
    await logActivity(req, {
      action: "delete", entity: "payment", entityId: req.params.paymentId,
      summary: `Deleted payment ₹${Number(before.amount_inr).toLocaleString("en-IN")} to ${before.manufacturers?.name || "manufacturer"} (${before.paid_on})`
    });
  }
  res.status(204).end();
}));

module.exports = { router, balances };
