// Yearly report (optional feature): month by month, by eBay account, by manufacturer.
const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check } = require("../lib/http");
const { summarize } = require("../lib/calc");
const { statements, applyCharges } = require("../lib/charges");

const router = express.Router();

router.get("/", asyncRoute(async (req, res) => {
  const thisYear = new Date().getFullYear();
  const year = /^\d{4}$/.test(req.query.year || "") ? Number(req.query.year) : thisYear;

  const [ordersResult, firstResult, accountsResult, makersResult, yearCharges] = await Promise.all([
    db.from("orders").select("*").eq("user_id", req.user.id)
      .gte("order_date", `${year}-01-01`).lt("order_date", `${year + 1}-01-01`),
    db.from("orders").select("order_date").eq("user_id", req.user.id)
      .order("order_date", { ascending: true }).limit(1),
    db.from("ebay_accounts").select("id, name").eq("user_id", req.user.id).order("name"),
    db.from("manufacturers").select("id, name").eq("user_id", req.user.id).order("name"),
    statements(req.user.id, { fromMonth: `${year}-01`, toMonth: `${year}-12` })
  ]);
  check(ordersResult.error);
  check(firstResult.error);
  check(accountsResult.error);
  check(makersResult.error);
  const orders = ordersResult.data;

  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return {
      month,
      ...applyCharges(summarize(orders.filter(o => o.order_date.startsWith(month))), yearCharges.filter(s => s.month === month))
    };
  });
  // Statement charges belong to an eBay account, not to a manufacturer.
  const group = (list, key, withCharges) => list
    .map(item => {
      const totals = summarize(orders.filter(o => o[key] === item.id));
      return { id: item.id, name: item.name, ...(withCharges ? applyCharges(totals, yearCharges.filter(s => s.account_id === item.id)) : totals) };
    })
    .filter(item => item.orders > 0 || item.charges_usd);
  const unassigned = summarize(orders.filter(o => !o.manufacturer_id));

  const firstYear = firstResult.data[0] ? Number(firstResult.data[0].order_date.slice(0, 4)) : thisYear;
  const years = [];
  for (let y = Math.max(thisYear, year); y >= Math.min(firstYear, year); y -= 1) years.push(y);

  res.json({
    year,
    years,
    totals: applyCharges(summarize(orders), yearCharges),
    cancelled: orders.filter(o => o.status === "cancelled").length,
    months,
    accounts: group(accountsResult.data, "account_id", true),
    manufacturers: [
      ...group(makersResult.data, "manufacturer_id"),
      ...(unassigned.orders ? [{ id: null, name: "Not assigned", ...unassigned }] : [])
    ]
  });
}));

module.exports = router;
