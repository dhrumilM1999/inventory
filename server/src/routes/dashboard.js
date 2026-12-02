// Orders + Khata dashboard: order counts and pipeline, manufacturer dues. No eBay money
// (that lives in the separate Hisab app).
const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check } = require("../lib/http");
const { STATUSES, monthRange, round2 } = require("../lib/calc");
const { balances } = require("./manufacturers");
const { getSettings } = require("./settings");

const router = express.Router();

router.get("/", asyncRoute(async (req, res) => {
  const userId = req.user.id;
  const range = monthRange(req.query.month);

  const [monthResult, pipelineResult, accountsResult, recentResult, dues, settings] = await Promise.all([
    db.from("orders").select("id, account_id, status, making_inr").eq("user_id", userId)
      .gte("order_date", range.from).lt("order_date", range.to),
    // Open orders: counted for the pipeline, and checked for late ones in the app.
    db.from("orders")
      .select("id, product_name, ebay_order_no, status, ship_by_date, received_at, with_manufacturer_at, ready_at, packed_at, ebay_accounts(name)")
      .eq("user_id", userId).not("status", "in", "(delivered,cancelled)"),
    db.from("ebay_accounts").select("id, name").eq("user_id", userId).order("name"),
    db.from("orders").select("id, product_name, ebay_order_no, status, order_date, ebay_accounts(name)")
      .eq("user_id", userId).order("updated_at", { ascending: false }).limit(6),
    balances(userId),
    getSettings(userId)
  ]);
  check(monthResult.error);
  check(pipelineResult.error);
  check(accountsResult.error);
  check(recentResult.error);

  const pipeline = Object.fromEntries(STATUSES.map(s => [s, 0]));
  for (const order of pipelineResult.data) pipeline[order.status] += 1;

  const live = monthResult.data.filter(o => o.status !== "cancelled");
  const accounts = accountsResult.data
    .map(account => {
      const mine = monthResult.data.filter(o => o.account_id === account.id);
      return {
        ...account,
        orders: mine.filter(o => o.status !== "cancelled").length,
        delivered: mine.filter(o => o.status === "delivered").length,
        cancelled: mine.filter(o => o.status === "cancelled").length
      };
    })
    .filter(account => account.orders > 0 || account.cancelled > 0);

  res.json({
    month: range.month,
    totals: {
      orders: live.length,
      delivered: live.filter(o => o.status === "delivered").length,
      cancelled: monthResult.data.length - live.length,
      making_inr: round2(live.reduce((sum, o) => sum + Number(o.making_inr || 0), 0))
    },
    pipeline,
    activeOrders: pipelineResult.data.length,
    accounts,
    manufacturerDue: round2(Object.values(dues).reduce((sum, d) => sum + d.due_inr, 0)),
    recent: recentResult.data,
    open: settings.features.late_alerts ? pipelineResult.data : [],
    settings
  });
}));

module.exports = router;
