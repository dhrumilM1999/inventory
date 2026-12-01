const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check } = require("../lib/http");
const { STATUSES, summarize, monthRange, round2 } = require("../lib/calc");
const { balances } = require("./manufacturers");

const router = express.Router();

// Month summary + current pipeline + per-account totals + manufacturer dues.
router.get("/", asyncRoute(async (req, res) => {
  const userId = req.user.id;
  const range = monthRange(req.query.month);

  const [monthResult, pipelineResult, accountsResult, recentResult, dues] = await Promise.all([
    db.from("orders").select("*").eq("user_id", userId)
      .gte("order_date", range.from).lt("order_date", range.to),
    db.from("orders").select("status").eq("user_id", userId)
      .not("status", "in", "(delivered,cancelled)"),
    db.from("ebay_accounts").select("id, name").eq("user_id", userId).order("name"),
    db.from("orders").select("id, product_name, ebay_order_no, status, order_date, ebay_accounts(name)")
      .eq("user_id", userId).order("updated_at", { ascending: false }).limit(6),
    balances(userId)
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
      ...summarize(monthResult.data.filter(o => o.account_id === account.id))
    }))
    .filter(account => account.orders > 0);

  const dueTotal = round2(Object.values(dues).reduce((sum, d) => sum + d.due_inr, 0));

  res.json({
    month: range.month,
    totals: summarize(monthResult.data),
    pipeline,
    activeOrders: pipelineResult.data.length,
    accounts,
    manufacturerDue: dueTotal,
    recent: recentResult.data
  });
}));

module.exports = router;
