const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, pick, required, HttpError } = require("../lib/http");
const { summarize, orderMoney, monthRange, num, round2 } = require("../lib/calc");
const { logActivity, diff } = require("../lib/activity");
const { statements, applyCharges, withCharges, STATEMENT_FIELDS } = require("../lib/charges");

const router = express.Router();
const FIELDS = { text: ["name", "holder_name", "holder_phone"] };
// Never send the encrypted eBay token to the browser.
const COLS = "id, name, holder_name, holder_phone, created_at, ebay_username, marketplace_id, connected_at, last_synced_at, refresh_token_expires_at";

router.get("/", asyncRoute(async (req, res) => {
  const { data, error } = await db.from("ebay_accounts").select(COLS)
    .eq("user_id", req.user.id).order("name");
  check(error);
  res.json(data);
}));

router.post("/", asyncRoute(async (req, res) => {
  const row = pick(req.body, FIELDS);
  required(row.name, "Account name");
  const { data, error } = await db.from("ebay_accounts")
    .insert({ ...row, user_id: req.user.id }).select(COLS).single();
  check(error);
  await logActivity(req, { action: "create", entity: "account", entityId: data.id, summary: `Added eBay account "${data.name}"` });
  res.status(201).json(data);
}));

router.put("/:id", asyncRoute(async (req, res) => {
  const row = pick(req.body, FIELDS);
  if ("name" in row) required(row.name, "Account name");
  const { data: before } = await db.from("ebay_accounts").select(COLS)
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  const { data, error } = await db.from("ebay_accounts").update(row)
    .eq("id", req.params.id).eq("user_id", req.user.id).select(COLS).maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Account not found.");
  const changes = diff(before, row);
  if (changes.length) {
    await logActivity(req, { action: "update", entity: "account", entityId: data.id, changes, summary: `Edited eBay account "${data.name}"` });
  }
  res.json(data);
}));

router.delete("/:id", asyncRoute(async (req, res) => {
  const { data: before } = await db.from("ebay_accounts").select("name")
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  const { error } = await db.from("ebay_accounts").delete()
    .eq("id", req.params.id).eq("user_id", req.user.id);
  check(error);
  if (before) await logActivity(req, { action: "delete", entity: "account", entityId: req.params.id, summary: `Deleted eBay account "${before.name}"` });
  res.status(204).end();
}));

// Month report for one account: orders, payout in USD and costs in INR.
router.get("/:id/report", asyncRoute(async (req, res) => {
  const range = monthRange(req.query.month);
  const { data: account, error: accountError } = await db.from("ebay_accounts").select(COLS)
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  check(accountError);
  if (!account) throw new HttpError(404, "Account not found.");

  const { data: orders, error } = await db.from("orders")
    .select("*, manufacturers(name)")
    .eq("user_id", req.user.id).eq("account_id", account.id)
    .gte("order_date", range.from).lt("order_date", range.to)
    .order("order_date");
  check(error);
  const [statement] = await statements(req.user.id, { fromMonth: range.month, toMonth: range.month, accountId: account.id });

  res.json({
    account,
    month: range.month,
    statement: statement || null,
    totals: applyCharges(summarize(orders), statement ? [statement] : []),
    orders: orders.map(order => ({ ...order, ...orderMoney(order) }))
  });
}));

// ---- Holder settlement (optional feature) -----------------------------------
// Payout lands in the holder's bank. Balance the holder still has to send you:
//   payout in ₹ (all non-cancelled orders, at each order's rate)
//   - money they sent you - money they kept (their share) + money you sent them
const ENTRY_TYPES = { received: "Money received", paid: "You paid holder", kept: "Holder kept" };

async function holderBalances(userId) {
  const [ordersResult, entriesResult, allCharges] = await Promise.all([
    db.from("orders").select("account_id, sale_usd, fee_usd, refund_usd, usd_inr_rate, status")
      .eq("user_id", userId).neq("status", "cancelled"),
    db.from("account_settlements").select("account_id, type, amount_inr").eq("user_id", userId),
    statements(userId)
  ]);
  check(ordersResult.error);
  check(entriesResult.error);
  const map = {};
  const entry = id => (map[id] ||= { orders: 0, payout_inr: 0, received_inr: 0, paid_inr: 0, kept_inr: 0, due_inr: 0 });
  for (const order of ordersResult.data) {
    const item = entry(order.account_id);
    item.orders += 1;
    item.payout_inr += orderMoney(order).net_inr;
  }
  for (const s of allCharges) entry(s.account_id).payout_inr -= s.charges_total_inr;
  for (const e of entriesResult.data) entry(e.account_id)[`${e.type}_inr`] += num(e.amount_inr);
  for (const item of Object.values(map)) {
    for (const key of ["payout_inr", "received_inr", "paid_inr", "kept_inr"]) item[key] = round2(item[key]);
    item.due_inr = round2(item.payout_inr - item.received_inr - item.kept_inr + item.paid_inr);
  }
  return map;
}
const EMPTY_BALANCE = { orders: 0, payout_inr: 0, received_inr: 0, paid_inr: 0, kept_inr: 0, due_inr: 0 };

async function ownedAccount(userId, id) {
  const { data, error } = await db.from("ebay_accounts").select(COLS).eq("id", id).eq("user_id", userId).maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Account not found.");
  return data;
}

async function settlement(userId, account) {
  const [balances, entries] = await Promise.all([
    holderBalances(userId),
    db.from("account_settlements").select("id, type, amount_inr, amount_usd, usd_inr_rate, ref, on_date, note, created_at")
      .eq("user_id", userId).eq("account_id", account.id)
      .order("on_date", { ascending: false }).order("created_at", { ascending: false })
  ]);
  check(entries.error);
  return { account, totals: balances[account.id] || EMPTY_BALANCE, entries: entries.data };
}

router.get("/settlements/summary", asyncRoute(async (req, res) => {
  res.json(await holderBalances(req.user.id));
}));

router.get("/:id/settlement", asyncRoute(async (req, res) => {
  res.json(await settlement(req.user.id, await ownedAccount(req.user.id, req.params.id)));
}));

router.post("/:id/settlement", asyncRoute(async (req, res) => {
  const account = await ownedAccount(req.user.id, req.params.id);
  const type = req.body.type;
  if (!ENTRY_TYPES[type]) throw new HttpError(400, "Choose what kind of entry this is.");
  const row = pick(req.body, {
    numbers: { amount_inr: null, amount_usd: null, usd_inr_rate: null }, dates: ["on_date"], text: ["note", "ref"]
  });
  // Entered in $ (e.g. an eBay payout): ₹ = $ × rate.
  if (row.amount_usd != null) {
    if (!(row.amount_usd > 0)) throw new HttpError(400, "Amount ($) must be above 0.");
    if (!(row.usd_inr_rate > 0)) throw new HttpError(400, "Enter the $ → ₹ rate.");
    row.amount_inr = round2(row.amount_usd * row.usd_inr_rate);
  } else {
    row.usd_inr_rate = null;
  }
  if (!(row.amount_inr > 0)) throw new HttpError(400, "Amount must be above 0.");
  if (row.ref && row.ref.length > 80) throw new HttpError(400, "Payout ID / ref can be at most 80 letters.");
  const { error } = await db.from("account_settlements")
    .insert({ ...row, type, account_id: account.id, user_id: req.user.id });
  check(error);
  await logActivity(req, {
    action: "create", entity: "account", entityId: account.id,
    summary: `Settlement "${account.name}": ${ENTRY_TYPES[type]} ₹${row.amount_inr}${row.amount_usd ? ` ($${row.amount_usd} at ${row.usd_inr_rate})` : ""}${row.ref ? ` · ${row.ref}` : ""}${row.note ? ` (${row.note})` : ""}`
  });
  res.status(201).json(await settlement(req.user.id, account));
}));

router.delete("/:id/settlement/:entryId", asyncRoute(async (req, res) => {
  const account = await ownedAccount(req.user.id, req.params.id);
  const { data: entry, error } = await db.from("account_settlements").delete()
    .eq("id", req.params.entryId).eq("account_id", account.id).eq("user_id", req.user.id)
    .select("type, amount_inr").maybeSingle();
  check(error);
  if (!entry) throw new HttpError(404, "Entry not found.");
  await logActivity(req, {
    action: "delete", entity: "account", entityId: account.id,
    summary: `Settlement "${account.name}": removed ${ENTRY_TYPES[entry.type]} ₹${entry.amount_inr}`
  });
  res.json(await settlement(req.user.id, account));
}));

// ---- Monthly eBay statement charges (optional feature) ------------------------
// One row per account and month: charges from eBay's financial statement that
// are not tied to one order. They come off that month's payout and profit.
router.put("/:id/statement", asyncRoute(async (req, res) => {
  const account = await ownedAccount(req.user.id, req.params.id);
  const month = String(req.body.month || "");
  if (!/^\d{4}-\d{2}$/.test(month)) throw new HttpError(400, "Pick a month.");
  const numbers = Object.fromEntries([...STATEMENT_FIELDS, "adjustment_usd"].map(key => [key, 0]));
  const row = pick(req.body, { numbers: { ...numbers, usd_inr_rate: null }, text: ["note"] });
  for (const key of STATEMENT_FIELDS) if (row[key] < 0) throw new HttpError(400, "Enter charges as positive amounts.");
  if (!(row.usd_inr_rate > 0)) throw new HttpError(400, "Rate must be above 0.");

  const { data: before } = await db.from("ebay_statements").select("*")
    .eq("user_id", req.user.id).eq("account_id", account.id).eq("month", month).maybeSingle();
  const { data, error } = await db.from("ebay_statements").upsert({
    ...row, user_id: req.user.id, account_id: account.id, month, updated_at: new Date().toISOString()
  }, { onConflict: "user_id,account_id,month" }).select("*").single();
  check(error);
  const changes = diff(before || {}, row);
  if (changes.length) {
    await logActivity(req, {
      action: before ? "update" : "create", entity: "account", entityId: account.id, changes,
      summary: `eBay charges for ${month} – "${account.name}": $${withCharges(data).charges_total_usd}`
    });
  }
  res.json(withCharges(data));
}));

router.delete("/:id/statement", asyncRoute(async (req, res) => {
  const account = await ownedAccount(req.user.id, req.params.id);
  const month = String(req.query.month || "");
  const { data, error } = await db.from("ebay_statements").delete()
    .eq("user_id", req.user.id).eq("account_id", account.id).eq("month", month).select("id").maybeSingle();
  check(error);
  if (data) {
    await logActivity(req, { action: "delete", entity: "account", entityId: account.id, summary: `Removed eBay charges for ${month} – "${account.name}"` });
  }
  res.status(204).end();
}));

module.exports = { router, holderBalances };
