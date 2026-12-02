const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, pick, required, HttpError } = require("../lib/http");
const { STATUSES, orderMoney } = require("../lib/calc");
const { getSettings } = require("./settings");
const { logActivity, diff, idNamers } = require("../lib/activity");
const { photoPaths, removeFiles } = require("./photos");
const { withSaleAndFees } = require("../lib/charges");

const STATUS_LABELS = {
  received: "Order received", with_manufacturer: "With manufacturer", ready: "Product ready",
  packed: "Packed", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled"
};

const router = express.Router();

const FIELDS = {
  text: [
    "ebay_order_no", "product_name", "customer_name", "customer_country", "courier", "tracking_no", "notes",
    "metal", "carat", "shape", "ring_size", "stone"
  ],
  numbers: {
    // eBay order page breakdown; sale_usd / fee_usd are worked out from it.
    order_total_usd: 0, tax_usd: 0, delivery_fee_usd: 0, transaction_fee_usd: 0, ad_fee_usd: 0, other_fee_usd: 0,
    usd_inr_rate: null,
    making_inr: 0, shipping_inr: 0, packing_inr: 0, other_inr: 0,
    refund_usd: 0, return_inr: 0
  },
  dates: ["order_date"],
  optionalDates: ["ship_by_date"],
  ids: ["account_id", "manufacturer_id"]
};
const SELECT = "*, ebay_accounts(name), manufacturers(name, phone)";

const withMoney = order => ({ ...order, ...orderMoney(order) });

// Make sure the account / manufacturer ids belong to this user.
async function assertOwned(userId, row) {
  const checks = [];
  if (row.account_id) checks.push(["ebay_accounts", row.account_id, "eBay account"]);
  if (row.manufacturer_id) checks.push(["manufacturers", row.manufacturer_id, "Manufacturer"]);
  for (const [table, id, label] of checks) {
    const { data, error } = await db.from(table).select("id").eq("id", id).eq("user_id", userId).maybeSingle();
    check(error);
    if (!data) throw new HttpError(400, `${label} not found.`);
  }
}

router.get("/", asyncRoute(async (req, res) => {
  let query = db.from("orders").select(SELECT).eq("user_id", req.user.id);
  const { status, account_id, manufacturer_id, from, to, q } = req.query;
  if (status === "active") query = query.not("status", "in", "(delivered,cancelled)");
  else if (STATUSES.includes(status)) query = query.eq("status", status);
  if (account_id) query = query.eq("account_id", account_id);
  if (manufacturer_id) query = query.eq("manufacturer_id", manufacturer_id);
  if (from) query = query.gte("order_date", from);
  if (to) query = query.lte("order_date", to);
  if (q) {
    const term = String(q).replace(/[%,()*]/g, " ").trim();
    if (term) query = query.or(
      `product_name.ilike.%${term}%,ebay_order_no.ilike.%${term}%,customer_name.ilike.%${term}%,tracking_no.ilike.%${term}%`
    );
  }
  const { data, error } = await query
    .order("order_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500);
  check(error);
  res.json(data.map(withMoney));
}));

router.get("/:id", asyncRoute(async (req, res) => {
  const { data, error } = await db.from("orders").select(SELECT)
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Order not found.");
  res.json(withMoney(data));
}));

router.post("/", asyncRoute(async (req, res) => {
  const row = withSaleAndFees(pick(req.body, FIELDS));
  required(row.account_id, "eBay account");
  required(row.product_name, "Product name");
  await assertOwned(req.user.id, row);
  if (row.usd_inr_rate == null) row.usd_inr_rate = (await getSettings(req.user.id)).usd_inr_rate;

  const status = STATUSES.includes(req.body.status) ? req.body.status : "received";
  const now = new Date().toISOString();
  const stamps = { received_at: now };
  if (status !== "received") stamps[`${status}_at`] = now;

  const { data, error } = await db.from("orders")
    .insert({ ...row, ...stamps, status, user_id: req.user.id }).select(SELECT).single();
  check(error);
  await logActivity(req, {
    action: "create", entity: "order", entityId: data.id,
    summary: `Added order "${data.product_name}"${data.ebay_order_no ? ` (#${data.ebay_order_no})` : ""} – ${data.ebay_accounts?.name || ""}`
  });
  res.status(201).json(withMoney(data));
}));

router.put("/:id", asyncRoute(async (req, res) => {
  let row = pick(req.body, FIELDS);
  if ("account_id" in row) required(row.account_id, "eBay account");
  if ("product_name" in row) required(row.product_name, "Product name");
  if ("usd_inr_rate" in row && !(row.usd_inr_rate > 0)) throw new HttpError(400, "Rate must be above 0.");
  await assertOwned(req.user.id, row);

  const { data: before } = await db.from("orders").select("*")
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  row = withSaleAndFees(row, before);
  const { data, error } = await db.from("orders")
    .update({ ...row, updated_at: new Date().toISOString() })
    .eq("id", req.params.id).eq("user_id", req.user.id).select(SELECT).maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Order not found.");
  const changes = diff(before, row, await idNamers(req.user.id));
  if (changes.length) {
    await logActivity(req, {
      action: "update", entity: "order", entityId: data.id, changes,
      summary: `Edited order "${data.product_name}" (${changes.map(c => c.label).join(", ")})`
    });
  }
  res.json(withMoney(data));
}));

// Move an order to a status and record when it happened.
// Body: { status, date? (YYYY-MM-DD, defaults to now), courier?, tracking_no? }
router.patch("/:id/status", asyncRoute(async (req, res) => {
  const { status, date } = req.body;
  if (!STATUSES.includes(status)) throw new HttpError(400, "Invalid status.");
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, "Invalid date.");

  const update = {
    status,
    updated_at: new Date().toISOString(),
    ...pick(req.body, { text: ["courier", "tracking_no"] })
  };
  // Re-opening a cancelled order keeps its original received date.
  if (status !== "received") {
    update[`${status}_at`] = date ? new Date(`${date}T12:00:00Z`).toISOString() : new Date().toISOString();
  }
  const { data: before } = await db.from("orders").select("status, courier, tracking_no")
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  const { data, error } = await db.from("orders").update(update)
    .eq("id", req.params.id).eq("user_id", req.user.id).select(SELECT).maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Order not found.");
  const changes = diff(before, { status, ...pick(req.body, { text: ["courier", "tracking_no"] }) })
    .map(c => c.field === "status" ? { ...c, from: STATUS_LABELS[c.from] || c.from, to: STATUS_LABELS[c.to] || c.to } : c);
  await logActivity(req, {
    action: "status", entity: "order", entityId: data.id, changes,
    summary: `Order "${data.product_name}" → ${STATUS_LABELS[status]}${date ? ` (date ${date})` : ""}`
  });
  res.json(withMoney(data));
}));

router.delete("/:id", asyncRoute(async (req, res) => {
  const { data: before } = await db.from("orders").select("product_name, ebay_order_no")
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  // Photo rows go with the order (cascade); read their files first, then remove them.
  const paths = before ? await photoPaths(req.user.id, req.params.id) : [];
  const { error } = await db.from("orders").delete()
    .eq("id", req.params.id).eq("user_id", req.user.id);
  check(error);
  await removeFiles(paths);
  if (before) {
    await logActivity(req, {
      action: "delete", entity: "order", entityId: req.params.id,
      summary: `Deleted order "${before.product_name}"${before.ebay_order_no ? ` (#${before.ebay_order_no})` : ""}`
    });
  }
  res.status(204).end();
}));

module.exports = router;
