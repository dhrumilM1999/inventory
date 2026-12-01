// Money helpers shared by the API routes.
const num = value => Number(value || 0);
const round2 = value => Math.round(num(value) * 100) / 100;

// Order statuses in pipeline order; each has a matching <status>_at column.
const STATUSES = ["received", "with_manufacturer", "ready", "packed", "shipped", "delivered", "cancelled"];

// Profit for one order in INR: payout (sale - eBay fees - refund to the buyer)
// converted at the order's rate, minus making, shipping, packing, return and other costs.
function orderMoney(order) {
  const netUsd = num(order.sale_usd) - num(order.fee_usd) - num(order.refund_usd);
  const netInr = netUsd * num(order.usd_inr_rate);
  const costInr = num(order.making_inr) + num(order.shipping_inr) + num(order.packing_inr)
    + num(order.other_inr) + num(order.return_inr);
  return {
    net_usd: round2(netUsd),
    net_inr: round2(netInr),
    cost_inr: round2(costInr),
    profit_inr: round2(netInr - costInr)
  };
}

// Totals across a list of orders. Cancelled orders are left out.
function summarize(orders) {
  const totals = {
    orders: 0, sale_usd: 0, fee_usd: 0, refund_usd: 0, net_usd: 0, net_inr: 0,
    making_inr: 0, shipping_inr: 0, packing_inr: 0, other_inr: 0, return_inr: 0,
    cost_inr: 0, profit_inr: 0
  };
  for (const order of orders) {
    if (order.status === "cancelled") continue;
    const money = orderMoney(order);
    totals.orders += 1;
    totals.sale_usd += num(order.sale_usd);
    totals.fee_usd += num(order.fee_usd);
    totals.refund_usd += num(order.refund_usd);
    totals.return_inr += num(order.return_inr);
    totals.net_usd += money.net_usd;
    totals.net_inr += money.net_inr;
    totals.making_inr += num(order.making_inr);
    totals.shipping_inr += num(order.shipping_inr);
    totals.packing_inr += num(order.packing_inr);
    totals.other_inr += num(order.other_inr);
    totals.cost_inr += money.cost_inr;
    totals.profit_inr += money.profit_inr;
  }
  for (const key of Object.keys(totals)) totals[key] = round2(totals[key]);
  return totals;
}

// "2026-03" -> { from: "2026-03-01", to: "2026-04-01" } (to is exclusive).
function monthRange(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(month || "");
  const now = new Date();
  const year = match ? Number(match[1]) : now.getFullYear();
  const mon = match ? Number(match[2]) : now.getMonth() + 1;
  const pad = n => String(n).padStart(2, "0");
  const nextYear = mon === 12 ? year + 1 : year;
  const nextMon = mon === 12 ? 1 : mon + 1;
  return { month: `${year}-${pad(mon)}`, from: `${year}-${pad(mon)}-01`, to: `${nextYear}-${pad(nextMon)}-01` };
}

module.exports = { num, round2, STATUSES, orderMoney, summarize, monthRange };
