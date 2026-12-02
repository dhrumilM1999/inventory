const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, pick, required, HttpError } = require("../lib/http");
const { monthRange } = require("../lib/calc");
const { logActivity, diff } = require("../lib/activity");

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

// Month report for one account: its orders and where each one is. No money here
// (payouts and fees are in the separate Hisab app).
router.get("/:id/report", asyncRoute(async (req, res) => {
  const range = monthRange(req.query.month);
  const { data: account, error: accountError } = await db.from("ebay_accounts").select(COLS)
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  check(accountError);
  if (!account) throw new HttpError(404, "Account not found.");

  const { data: orders, error } = await db.from("orders")
    .select("id, order_date, product_name, ebay_order_no, quantity, status, ship_by_date, courier, tracking_no, manufacturers(name)")
    .eq("user_id", req.user.id).eq("account_id", account.id)
    .gte("order_date", range.from).lt("order_date", range.to)
    .order("order_date");
  check(error);
  const live = orders.filter(o => o.status !== "cancelled");
  res.json({
    account,
    month: range.month,
    totals: {
      orders: live.length,
      delivered: live.filter(o => o.status === "delivered").length,
      open: live.filter(o => o.status !== "delivered").length,
      cancelled: orders.length - live.length
    },
    orders
  });
}));

module.exports = { router };
