// Yearly report (optional feature): month by month, by eBay account, by manufacturer.
const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check } = require("../lib/http");
const { summarize } = require("../lib/calc");

const router = express.Router();

router.get("/", asyncRoute(async (req, res) => {
  const thisYear = new Date().getFullYear();
  const year = /^\d{4}$/.test(req.query.year || "") ? Number(req.query.year) : thisYear;

  const [ordersResult, firstResult, accountsResult, makersResult] = await Promise.all([
    db.from("orders").select("*").eq("user_id", req.user.id)
      .gte("order_date", `${year}-01-01`).lt("order_date", `${year + 1}-01-01`),
    db.from("orders").select("order_date").eq("user_id", req.user.id)
      .order("order_date", { ascending: true }).limit(1),
    db.from("ebay_accounts").select("id, name").eq("user_id", req.user.id).order("name"),
    db.from("manufacturers").select("id, name").eq("user_id", req.user.id).order("name")
  ]);
  check(ordersResult.error);
  check(firstResult.error);
  check(accountsResult.error);
  check(makersResult.error);
  const orders = ordersResult.data;

  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { month, ...summarize(orders.filter(o => o.order_date.startsWith(month))) };
  });
  const group = (list, key) => list
    .map(item => ({ id: item.id, name: item.name, ...summarize(orders.filter(o => o[key] === item.id)) }))
    .filter(item => item.orders > 0);
  const unassigned = summarize(orders.filter(o => !o.manufacturer_id));

  const firstYear = firstResult.data[0] ? Number(firstResult.data[0].order_date.slice(0, 4)) : thisYear;
  const years = [];
  for (let y = Math.max(thisYear, year); y >= Math.min(firstYear, year); y -= 1) years.push(y);

  res.json({
    year,
    years,
    totals: summarize(orders),
    cancelled: orders.filter(o => o.status === "cancelled").length,
    months,
    accounts: group(accountsResult.data, "account_id"),
    manufacturers: [
      ...group(makersResult.data, "manufacturer_id"),
      ...(unassigned.orders ? [{ id: null, name: "Not assigned", ...unassigned }] : [])
    ]
  });
}));

module.exports = router;
