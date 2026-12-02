const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check } = require("../lib/http");
const { STATUSES, summarize, monthRange, round2 } = require("../lib/calc");
const { balances } = require("./manufacturers");
const { getSettings } = require("./settings");
const { holderBalances } = require("./accounts");
const { statements, applyCharges } = require("../lib/charges");

const router = express.Router();

// Month summary + current pipeline + per-account totals + manufacturer dues.
router.get("/", asyncRoute(async (req, res) => {
  const userId = req.user.id;
  const range = monthRange(req.query.month);

  const [monthResult, pipelineResult, accountsResult, recentResult, dues, settings, monthCharges] = await Promise.all([
    db.from("orders").select("*").eq("user_id", userId)
      .gte("order_date", range.from).lt("order_date", range.to),
    // Open orders: counted for the pipeline, and checked for late ones in the app.
    db.from("orders")
      .select("id, product_name, ebay_order_no, status, ship_by_date, received_at, with_manufacturer_at, ready_at, packed_at, ebay_accounts(name)")
      .eq("user_id", userId).not("status", "in", "(delivered,cancelled)"),
    db.from("ebay_accounts").select("id, name").eq("user_id", userId).order("name"),
    db.from("orders").select("id, product_name, ebay_order_no, status, order_date, ebay_accounts(name)")
      .eq("user_id", userId).order("updated_at", { ascending: false }).limit(6),
    balances(userId),
    getSettings(userId),
    statements(userId, { fromMonth: range.month, toMonth: range.month })
  ]);
  check(monthResult.error);
  check(pipelineResult.error);
  check(accountsResult.error);
  check(recentResult.error);

  const pipeline = Object.fromEntries(STATUSES.map(s => [s, 0]));
  for (const order of pipelineResult.data) pipeline[order.status] += 1;

  const accounts = accountsResult.data
    .map(account => ({
      ...account,
      ...applyCharges(
        summarize(monthResult.data.filter(o => o.account_id === account.id)),
        monthCharges.filter(s => s.account_id === account.id)
      )
    }))
    .filter(account => account.orders > 0 || account.charges_usd);

  const dueTotal = round2(Object.values(dues).reduce((sum, d) => sum + d.due_inr, 0));

  res.json({
    month: range.month,
    totals: applyCharges(summarize(monthResult.data), monthCharges),
    pipeline,
    activeOrders: pipelineResult.data.length,
    accounts,
    manufacturerDue: dueTotal,
    recent: recentResult.data,
    open: settings.features.late_alerts ? pipelineResult.data : [],
    holderDue: settings.features.settlement
      ? round2(Object.values(await holderBalances(userId)).reduce((sum, b) => sum + b.due_inr, 0))
      : null,
    settings
  });
}));

module.exports = router;
