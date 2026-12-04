// Finance ("Hisab") app API: a separate app with its own tables (fin_*).
// Nothing here reads or writes the Orders + Khata app's tables, and nothing
// is written to the activity log (that log can be shared with other people).
const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, pick, required, HttpError } = require("../lib/http");
const { summarize, orderMoney, monthRange, num, round2 } = require("../lib/calc");
const { withSaleAndFees, statements: statementsOf, applyCharges, withCharges, STATEMENT_FIELDS } = require("../lib/charges");
const { marketRate, applyCut } = require("./settings");

const router = express.Router();
const T = { settings: "fin_settings", accounts: "fin_accounts", orders: "fin_orders", statements: "fin_statements", settlements: "fin_settlements" };
const statements = (userId, opts = {}) => statementsOf(userId, { ...opts, table: T.statements });

// ---- Settings: $→₹ rate, optional automatic rate ------------------------------
const DEFAULT_RATE = 85;
const REFRESH_MS = 12 * 3600e3;

async function getSettings(userId) {
  const { data, error } = await db.from(T.settings).select("*").eq("user_id", userId).maybeSingle();
  check(error);
  let row = data;
  if (row?.auto_rate) {
    const fetchedAt = row.rate_fetched_at ? new Date(row.rate_fetched_at).getTime() : 0;
    if (Date.now() - fetchedAt > REFRESH_MS) row = await refreshRate(userId, row);
  }
  return {
    usd_inr_rate: Number(row?.usd_inr_rate ?? DEFAULT_RATE),
    auto_rate: Boolean(row?.auto_rate),
    rate_cut_pct: Number(row?.rate_cut_pct ?? 0),
    rate_fetched_at: row?.rate_fetched_at || null,
    rate_error: Boolean(row?.rate_error),
    // New orders take only the order earnings ($), not eBay's full breakdown.
    simple_entry: Boolean(row?.simple_entry)
  };
}

async function refreshRate(userId, row) {
  try {
    const update = { usd_inr_rate: applyCut(await marketRate(), row.rate_cut_pct), rate_fetched_at: new Date().toISOString() };
    const { error } = await db.from(T.settings).update(update).eq("user_id", userId);
    if (error) throw error;
    return { ...row, ...update };
  } catch (err) {
    console.error("Finance rate refresh failed:", err.message);
    return { ...row, rate_error: true };
  }
}

router.get("/settings", asyncRoute(async (req, res) => {
  res.json(await getSettings(req.user.id));
}));

router.put("/settings", asyncRoute(async (req, res) => {
  const before = await getSettings(req.user.id);
  const next = { ...before };
  if ("usd_inr_rate" in req.body) {
    const rate = Number(req.body.usd_inr_rate);
    if (!Number.isFinite(rate) || rate <= 0) throw new HttpError(400, "Rate must be a number above 0.");
    next.usd_inr_rate = rate;
  }
  if ("rate_cut_pct" in req.body) {
    const cut = Number(req.body.rate_cut_pct || 0);
    if (!Number.isFinite(cut) || cut < 0 || cut > 20) throw new HttpError(400, "Rate cut must be from 0 to 20%.");
    next.rate_cut_pct = round2(cut);
  }
  if ("auto_rate" in req.body) next.auto_rate = req.body.auto_rate === true;
  if ("simple_entry" in req.body) next.simple_entry = req.body.simple_entry === true;
  const row = {
    user_id: req.user.id, usd_inr_rate: next.usd_inr_rate, auto_rate: next.auto_rate,
    rate_cut_pct: next.rate_cut_pct, simple_entry: next.simple_entry, updated_at: new Date().toISOString()
  };
  const { error } = await db.from(T.settings).upsert(row);
  check(error);
  if (next.auto_rate && (!before.auto_rate || next.rate_cut_pct !== before.rate_cut_pct)) {
    await refreshRate(req.user.id, row);
  }
  res.json(await getSettings(req.user.id));
}));

// ---- eBay accounts ---------------------------------------------------------------
const ACCOUNT_FIELDS = { text: ["name", "holder_name", "holder_phone"] };

async function ownedAccount(userId, id) {
  const { data, error } = await db.from(T.accounts).select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Account not found.");
  return data;
}

// Balance each account holder still has to send you:
// payout in ₹ (non-cancelled orders, each at its rate) - statement charges - received - kept + paid.
async function holderBalances(userId) {
  const [ordersResult, entriesResult, allCharges] = await Promise.all([
    db.from(T.orders).select("account_id, sale_usd, fee_usd, refund_usd, usd_inr_rate, status").eq("user_id", userId).neq("status", "cancelled"),
    db.from(T.settlements).select("account_id, type, amount_inr").eq("user_id", userId),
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

router.get("/accounts", synced, asyncRoute(async (req, res) => {
  const [{ data, error }, balances] = await Promise.all([
    db.from(T.accounts).select("*").eq("user_id", req.user.id).order("name"),
    holderBalances(req.user.id)
  ]);
  check(error);
  res.json(data.map(a => ({ ...a, balance: balances[a.id] || EMPTY_BALANCE })));
}));

router.post("/accounts", asyncRoute(async (req, res) => {
  const row = pick(req.body, ACCOUNT_FIELDS);
  required(row.name, "Account name");
  const { data, error } = await db.from(T.accounts).insert({ ...row, user_id: req.user.id }).select("*").single();
  check(error);
  res.status(201).json(data);
}));

router.put("/accounts/:id", asyncRoute(async (req, res) => {
  const row = pick(req.body, ACCOUNT_FIELDS);
  if ("name" in row) required(row.name, "Account name");
  const { data, error } = await db.from(T.accounts).update(row)
    .eq("id", req.params.id).eq("user_id", req.user.id).select("*").maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Account not found.");
  res.json(data);
}));

router.delete("/accounts/:id", asyncRoute(async (req, res) => {
  const { error } = await db.from(T.accounts).delete().eq("id", req.params.id).eq("user_id", req.user.id);
  check(error);
  res.status(204).end();
}));

// Month report for one account.
router.get("/accounts/:id/report", asyncRoute(async (req, res) => {
  const range = monthRange(req.query.month);
  const account = await ownedAccount(req.user.id, req.params.id);
  const { data: orders, error } = await db.from(T.orders).select("*")
    .eq("user_id", req.user.id).eq("account_id", account.id)
    .gte("order_date", range.from).lt("order_date", range.to).order("order_date");
  check(error);
  const [statement] = await statements(req.user.id, { fromMonth: range.month, toMonth: range.month, accountId: account.id });
  res.json({
    account,
    month: range.month,
    statement: statement || null,
    totals: applyCharges(summarize(orders), statement ? [statement] : []),
    orders: orders.map(o => ({ ...o, ...orderMoney(o) }))
  });
}));

// ---- Monthly eBay statement charges -------------------------------------------------
router.put("/accounts/:id/statement", asyncRoute(async (req, res) => {
  const account = await ownedAccount(req.user.id, req.params.id);
  const month = String(req.body.month || "");
  if (!/^\d{4}-\d{2}$/.test(month)) throw new HttpError(400, "Pick a month.");
  const numbers = Object.fromEntries([...STATEMENT_FIELDS, "adjustment_usd"].map(key => [key, 0]));
  const row = pick(req.body, { numbers: { ...numbers, usd_inr_rate: null }, text: ["note"] });
  for (const key of STATEMENT_FIELDS) if (row[key] < 0) throw new HttpError(400, "Enter charges as positive amounts.");
  if (!(row.usd_inr_rate > 0)) throw new HttpError(400, "Rate must be above 0.");
  const { data, error } = await db.from(T.statements).upsert({
    ...row, user_id: req.user.id, account_id: account.id, month, updated_at: new Date().toISOString()
  }, { onConflict: "user_id,account_id,month" }).select("*").single();
  check(error);
  res.json(withCharges(data));
}));

router.delete("/accounts/:id/statement", asyncRoute(async (req, res) => {
  const account = await ownedAccount(req.user.id, req.params.id);
  const { error } = await db.from(T.statements).delete()
    .eq("user_id", req.user.id).eq("account_id", account.id).eq("month", String(req.query.month || ""));
  check(error);
  res.status(204).end();
}));

// ---- Payouts / holder settlement ---------------------------------------------------
const ENTRY_TYPES = ["received", "paid", "kept"];

async function settlement(userId, account) {
  const [balances, entries] = await Promise.all([
    holderBalances(userId),
    db.from(T.settlements).select("*").eq("user_id", userId).eq("account_id", account.id)
      .order("on_date", { ascending: false }).order("created_at", { ascending: false })
  ]);
  check(entries.error);
  return { account, totals: balances[account.id] || EMPTY_BALANCE, entries: entries.data };
}

router.get("/accounts/:id/settlement", asyncRoute(async (req, res) => {
  res.json(await settlement(req.user.id, await ownedAccount(req.user.id, req.params.id)));
}));

router.post("/accounts/:id/settlement", asyncRoute(async (req, res) => {
  const account = await ownedAccount(req.user.id, req.params.id);
  const type = req.body.type;
  if (!ENTRY_TYPES.includes(type)) throw new HttpError(400, "Choose what kind of entry this is.");
  const row = pick(req.body, {
    numbers: { amount_inr: null, amount_usd: null, usd_inr_rate: null }, dates: ["on_date"], text: ["note", "ref"]
  });
  if (row.amount_usd != null) {
    if (!(row.amount_usd > 0)) throw new HttpError(400, "Amount ($) must be above 0.");
    if (!(row.usd_inr_rate > 0)) throw new HttpError(400, "Enter the $ → ₹ rate.");
    row.amount_inr = round2(row.amount_usd * row.usd_inr_rate);
  } else {
    row.usd_inr_rate = null;
  }
  if (!(row.amount_inr > 0)) throw new HttpError(400, "Amount must be above 0.");
  if (row.ref && row.ref.length > 80) throw new HttpError(400, "Payout ID / ref can be at most 80 letters.");
  const { error } = await db.from(T.settlements).insert({ ...row, type, account_id: account.id, user_id: req.user.id });
  check(error);
  res.status(201).json(await settlement(req.user.id, account));
}));

router.delete("/accounts/:id/settlement/:entryId", asyncRoute(async (req, res) => {
  const account = await ownedAccount(req.user.id, req.params.id);
  const { data, error } = await db.from(T.settlements).delete()
    .eq("id", req.params.entryId).eq("account_id", account.id).eq("user_id", req.user.id).select("id").maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Entry not found.");
  res.json(await settlement(req.user.id, account));
}));

// ---- Pull from the Orders app ---------------------------------------------------------
// Orders and eBay accounts are made in the Orders app; Hisab copies them in (same id) so
// only the money has to be entered here. Order details and making cost follow the Orders app.
// An order deleted there stays in Hisab with its money.
const LINKED_FIELDS = ["account_id", "ebay_order_no", "product_name", "order_date", "status", "making_inr"];

async function syncFromOrders(userId) {
  const [srcAccounts, finAccounts, srcOrders, finOrders] = await Promise.all([
    db.from("ebay_accounts").select("id, name, holder_name, holder_phone, created_at").eq("user_id", userId),
    db.from(T.accounts).select("id").eq("user_id", userId),
    db.from("orders").select("id, account_id, ebay_order_no, product_name, order_date, status, making_inr, created_at").eq("user_id", userId),
    db.from(T.orders).select(`id, ${LINKED_FIELDS.join(", ")}`).eq("user_id", userId)
  ]);
  for (const r of [srcAccounts, finAccounts, srcOrders, finOrders]) check(r.error);

  const haveAccount = new Set(finAccounts.data.map(a => a.id));
  const newAccounts = srcAccounts.data.filter(a => !haveAccount.has(a.id)).map(a => ({ ...a, user_id: userId }));
  if (newAccounts.length) check((await db.from(T.accounts).upsert(newAccounts, { onConflict: "id", ignoreDuplicates: true })).error);

  const linked = srcOrders.data.map(o => ({
    id: o.id,
    account_id: o.account_id,
    ebay_order_no: o.ebay_order_no || null,
    product_name: o.product_name,
    order_date: o.order_date,
    status: o.status === "cancelled" ? "cancelled" : "active",
    making_inr: num(o.making_inr),
    created_at: o.created_at
  }));
  const before = new Map(finOrders.data.map(o => [o.id, o]));
  const fresh = linked.filter(o => !before.has(o.id));
  const changed = linked.filter(o => {
    const b = before.get(o.id);
    return b && LINKED_FIELDS.some(k => (k === "making_inr" ? num(b[k]) !== o[k] : (b[k] ?? null) !== (o[k] ?? null)));
  });
  if (fresh.length) {
    const rate = (await getSettings(userId)).usd_inr_rate;
    const rows = fresh.map(o => ({ ...o, user_id: userId, usd_inr_rate: rate }));
    check((await db.from(T.orders).upsert(rows, { onConflict: "id", ignoreDuplicates: true })).error);
  }
  for (const o of changed) {
    const update = Object.fromEntries(LINKED_FIELDS.map(k => [k, o[k]]));
    check((await db.from(T.orders).update({ ...update, updated_at: new Date().toISOString() }).eq("id", o.id).eq("user_id", userId)).error);
  }
  return new Set(linked.map(o => o.id));
}

async function isLinked(userId, id) {
  const { data, error } = await db.from("orders").select("id").eq("id", id).eq("user_id", userId).maybeSingle();
  check(error);
  return Boolean(data);
}

// Runs the pull before a page loads; a failure here never blocks Hisab.
function synced(req, _res, next) {
  syncFromOrders(req.user.id)
    .catch(err => {
      console.error("Hisab sync failed:", err.message);
      return new Set();
    })
    .then(ids => {
      req.linkedIds = ids;
      next();
    });
}

// ---- Orders (money) -----------------------------------------------------------------
const ORDER_FIELDS = {
  text: ["ebay_order_no", "product_name", "notes"],
  numbers: {
    order_total_usd: 0, tax_usd: 0, delivery_fee_usd: 0, transaction_fee_usd: 0, ad_fee_usd: 0, other_fee_usd: 0,
    refund_usd: 0, usd_inr_rate: null, making_inr: 0, shipping_inr: 0, packing_inr: 0, other_inr: 0, return_inr: 0
  },
  dates: ["order_date"],
  ids: ["account_id"]
};

function cleanOrder(body, before) {
  const row = withSaleAndFees(pick(body, ORDER_FIELDS), before);
  if ("status" in body) {
    if (!["active", "cancelled"].includes(body.status)) throw new HttpError(400, "Invalid status.");
    row.status = body.status;
  }
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === "number" && value < 0) throw new HttpError(400, "Amounts can't be negative.");
  }
  if ("usd_inr_rate" in row && !(row.usd_inr_rate > 0)) throw new HttpError(400, "Rate must be above 0.");
  return row;
}

router.get("/orders", synced, asyncRoute(async (req, res) => {
  let query = db.from(T.orders).select("*, fin_accounts(name)").eq("user_id", req.user.id)
    .order("order_date", { ascending: false }).order("created_at", { ascending: false }).limit(1000);
  if (/^\d{4}-\d{2}$/.test(req.query.month || "")) {
    const range = monthRange(req.query.month);
    query = query.gte("order_date", range.from).lt("order_date", range.to);
  }
  if (req.query.account_id) query = query.eq("account_id", req.query.account_id);
  const q = String(req.query.q || "").trim().replace(/[,()%*]/g, " ");
  if (q) query = query.or(`product_name.ilike.%${q}%,ebay_order_no.ilike.%${q}%`);
  const { data, error } = await query;
  check(error);
  res.json(data.map(o => ({ ...o, ...orderMoney(o), linked: req.linkedIds.has(o.id) })));
}));

router.post("/orders", asyncRoute(async (req, res) => {
  const row = cleanOrder(req.body, {});
  required(row.product_name, "Product");
  required(row.account_id, "eBay account");
  await ownedAccount(req.user.id, row.account_id);
  if (!row.usd_inr_rate) row.usd_inr_rate = (await getSettings(req.user.id)).usd_inr_rate;
  const { data, error } = await db.from(T.orders).insert({ ...row, user_id: req.user.id }).select("*, fin_accounts(name)").single();
  check(error);
  res.status(201).json({ ...data, ...orderMoney(data) });
}));

router.put("/orders/:id", asyncRoute(async (req, res) => {
  const { data: before, error: beforeError } = await db.from(T.orders).select("*")
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  check(beforeError);
  if (!before) throw new HttpError(404, "Order not found.");
  const row = cleanOrder(req.body, before);
  const linked = await isLinked(req.user.id, before.id);
  if (linked) for (const key of LINKED_FIELDS) delete row[key];
  if ("product_name" in row) required(row.product_name, "Product");
  if ("account_id" in row) {
    required(row.account_id, "eBay account");
    await ownedAccount(req.user.id, row.account_id);
  }
  const { data, error } = await db.from(T.orders).update({ ...row, updated_at: new Date().toISOString() })
    .eq("id", req.params.id).eq("user_id", req.user.id).select("*, fin_accounts(name)").single();
  check(error);
  res.json({ ...data, ...orderMoney(data), linked });
}));

router.delete("/orders/:id", asyncRoute(async (req, res) => {
  if (await isLinked(req.user.id, req.params.id)) throw new HttpError(400, "This order comes from the Orders app. Delete it there.");
  const { error } = await db.from(T.orders).delete().eq("id", req.params.id).eq("user_id", req.user.id);
  check(error);
  res.status(204).end();
}));

// ---- Dashboard: one month ------------------------------------------------------------
router.get("/dashboard", synced, asyncRoute(async (req, res) => {
  const userId = req.user.id;
  const range = monthRange(req.query.month);
  const [ordersResult, accountsResult, monthCharges, balances, settings] = await Promise.all([
    db.from(T.orders).select("*").eq("user_id", userId).gte("order_date", range.from).lt("order_date", range.to),
    db.from(T.accounts).select("id, name").eq("user_id", userId).order("name"),
    statements(userId, { fromMonth: range.month, toMonth: range.month }),
    holderBalances(userId),
    getSettings(userId)
  ]);
  check(ordersResult.error);
  check(accountsResult.error);
  const accounts = accountsResult.data
    .map(a => ({
      ...a,
      ...applyCharges(summarize(ordersResult.data.filter(o => o.account_id === a.id)), monthCharges.filter(s => s.account_id === a.id)),
      due_inr: balances[a.id]?.due_inr || 0
    }))
    .filter(a => a.orders > 0 || a.charges_usd || a.due_inr);
  res.json({
    month: range.month,
    totals: applyCharges(summarize(ordersResult.data), monthCharges),
    cancelled: ordersResult.data.filter(o => o.status === "cancelled").length,
    accounts,
    holderDue: round2(Object.values(balances).reduce((sum, b) => sum + b.due_inr, 0)),
    settings
  });
}));

// ---- Yearly report -----------------------------------------------------------------
router.get("/reports", synced, asyncRoute(async (req, res) => {
  const thisYear = new Date().getFullYear();
  const year = /^\d{4}$/.test(req.query.year || "") ? Number(req.query.year) : thisYear;
  const [ordersResult, firstResult, accountsResult, yearCharges] = await Promise.all([
    db.from(T.orders).select("*").eq("user_id", req.user.id).gte("order_date", `${year}-01-01`).lt("order_date", `${year + 1}-01-01`),
    db.from(T.orders).select("order_date").eq("user_id", req.user.id).order("order_date", { ascending: true }).limit(1),
    db.from(T.accounts).select("id, name").eq("user_id", req.user.id).order("name"),
    statements(req.user.id, { fromMonth: `${year}-01`, toMonth: `${year}-12` })
  ]);
  check(ordersResult.error);
  check(firstResult.error);
  check(accountsResult.error);
  const orders = ordersResult.data;
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { month, ...applyCharges(summarize(orders.filter(o => o.order_date.startsWith(month))), yearCharges.filter(s => s.month === month)) };
  });
  const accounts = accountsResult.data
    .map(a => ({ id: a.id, name: a.name, ...applyCharges(summarize(orders.filter(o => o.account_id === a.id)), yearCharges.filter(s => s.account_id === a.id)) }))
    .filter(a => a.orders > 0 || a.charges_usd);
  const firstYear = firstResult.data[0] ? Number(firstResult.data[0].order_date.slice(0, 4)) : thisYear;
  const years = [];
  for (let y = Math.max(thisYear, year); y >= Math.min(firstYear, year); y -= 1) years.push(y);
  res.json({
    year, years,
    totals: applyCharges(summarize(orders), yearCharges),
    cancelled: orders.filter(o => o.status === "cancelled").length,
    months, accounts,
    orders: orders.map(o => ({ ...o, ...orderMoney(o) }))
  });
}));

module.exports = router;
