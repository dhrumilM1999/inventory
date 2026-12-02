// Money on an order the way eBay's order page shows it, and monthly
// eBay statement charges that are not tied to one order.
const { supabaseAdmin: db } = require("../config/supabase");
const { num, round2 } = require("./calc");
const { check, HttpError } = require("./http");

// ---- Order breakdown ----------------------------------------------------------
// order total - sales tax - retail delivery fees = sale (what eBay counts as yours)
// transaction + ad + other eBay fees             = fees
const BREAKDOWN = ["order_total_usd", "tax_usd", "delivery_fee_usd", "transaction_fee_usd", "ad_fee_usd", "other_fee_usd"];

// Add sale_usd / fee_usd worked out from the parts (`before` fills parts not sent).
function withSaleAndFees(row, before = {}) {
  if (!BREAKDOWN.some(key => key in row)) return row;
  const part = key => num(key in row ? row[key] : before?.[key]);
  for (const key of BREAKDOWN) if (part(key) < 0) throw new HttpError(400, "Amounts can't be negative.");
  const sale = round2(part("order_total_usd") - part("tax_usd") - part("delivery_fee_usd"));
  if (sale < 0) throw new HttpError(400, "Sales tax and delivery fees can't be more than the order total.");
  return { ...row, sale_usd: sale, fee_usd: round2(part("transaction_fee_usd") + part("ad_fee_usd") + part("other_fee_usd")) };
}

// ---- Monthly statement charges ------------------------------------------------
const STATEMENT_FIELDS = ["other_fees_usd", "shipping_labels_usd", "claims_usd", "disputes_usd", "charges_usd", "refunds_usd"];

// $ taken off the month's payout (adjustment is a credit, so it adds back).
function statementUsd(s) {
  return round2(STATEMENT_FIELDS.reduce((sum, key) => sum + num(s[key]), 0) - num(s.adjustment_usd));
}
const withCharges = s => {
  const usd = statementUsd(s);
  return { ...s, charges_total_usd: usd, charges_total_inr: round2(usd * num(s.usd_inr_rate)) };
};

// Statements for a user, optionally limited to months (from/to "YYYY-MM", inclusive) and an account.
async function statements(userId, { fromMonth, toMonth, accountId, table = "ebay_statements" } = {}) {
  let query = db.from(table).select("*").eq("user_id", userId);
  if (fromMonth) query = query.gte("month", fromMonth);
  if (toMonth) query = query.lte("month", toMonth);
  if (accountId) query = query.eq("account_id", accountId);
  const { data, error } = await query;
  check(error);
  return data.map(withCharges);
}

// Take statement charges off summarize() totals (payout and profit).
function applyCharges(totals, list) {
  const usd = round2(list.reduce((sum, s) => sum + s.charges_total_usd, 0));
  const inr = round2(list.reduce((sum, s) => sum + s.charges_total_inr, 0));
  return {
    ...totals,
    charges_usd: usd,
    charges_inr: inr,
    net_usd: round2(totals.net_usd - usd),
    net_inr: round2(totals.net_inr - inr),
    profit_inr: round2(totals.profit_inr - inr)
  };
}

module.exports = { BREAKDOWN, withSaleAndFees, STATEMENT_FIELDS, statementUsd, statements, applyCharges, withCharges };
