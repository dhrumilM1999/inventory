// Import eBay orders into the app's orders table.
const { supabaseAdmin: db } = require("../config/supabase");
const ebay = require("./ebay");
const { round2, num, STATUSES } = require("./calc");
const { check } = require("./http");
const { getSettings } = require("../routes/settings");

const FIRST_SYNC_DAYS = 90;
const OVERLAP_DAYS = 2; // re-read recently changed orders to catch updates

const money = amount => num(amount?.value);

// Fees for an order from Finances API transactions:
// selling fees on the SALE + any ad/other charges tied to the order, minus refunds.
// Split like eBay's order page: transaction fees (on the sale), ad fees, other charges.
function feesFromTransactions(transactions) {
  let transaction = 0;
  let ad = 0;
  let other = 0;
  let refunds = 0;
  for (const t of transactions) {
    if (t.transactionType === "SALE") transaction += money(t.totalFeeAmount);
    else if (t.transactionType === "NON_SALE_CHARGE" && t.bookingEntry === "DEBIT") {
      if (/AD|PROMOT/i.test(String(t.feeType || ""))) ad += money(t.amount);
      else other += money(t.amount);
    } else if (t.transactionType === "REFUND") refunds += money(t.amount);
  }
  return {
    transaction: round2(transaction), ad: round2(ad), other: round2(other),
    fees: round2(transaction + ad + other), refunds: round2(refunds)
  };
}

// eBay order JSON -> our order columns (only the fields eBay knows about).
function mapOrder(order, transactions) {
  const items = order.lineItems || [];
  // eBay collects and pays these for the buyer: sales tax, and retail delivery fees.
  let tax = 0;
  let deliveryFee = 0;
  for (const item of items) {
    for (const t of item.ebayCollectAndRemitTaxes || []) {
      if (/DELIVERY/i.test(String(t.taxType || ""))) deliveryFee += money(t.amount);
      else tax += money(t.amount);
    }
  }
  const total = money(order.pricingSummary?.total);
  const currency = order.pricingSummary?.total?.currency || "USD";

  let split = { transaction: money(order.totalMarketplaceFee), ad: 0, other: 0 };
  let refunds = 0;
  if (transactions?.length) {
    const found = feesFromTransactions(transactions);
    split = found;
    refunds = found.refunds;
  }

  const shipTo = order.fulfillmentStartInstructions?.[0]?.shippingStep?.shipTo;
  // Earliest ship-by date across the items (eBay's handling-time deadline).
  const shipBy = items
    .map(i => i.lineItemFulfillmentInstructions?.shipByDate)
    .filter(Boolean).sort()[0];
  const title = items
    .map(i => `${i.title}${Number(i.quantity) > 1 ? ` ×${i.quantity}` : ""}`)
    .join("; ") || "eBay order";

  return {
    fields: {
      ebay_order_id: order.orderId,
      ebay_order_no: order.orderId,
      sku: items.map(i => i.sku).filter(Boolean).join(", ") || null,
      quantity: items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0) || 1,
      customer_name: shipTo?.fullName || null,
      customer_country: shipTo?.contactAddress?.countryCode || null,
      buyer_username: order.buyer?.username || null,
      order_total_usd: round2(total),
      tax_usd: round2(tax),
      delivery_fee_usd: round2(deliveryFee),
      transaction_fee_usd: round2(split.transaction),
      ad_fee_usd: round2(split.ad),
      other_fee_usd: round2(split.other),
      sale_usd: Math.max(0, round2(total - tax - deliveryFee)),
      fee_usd: Math.max(0, round2(split.transaction + split.ad + split.other)),
      refund_usd: Math.max(0, round2(refunds))
    },
    title: title.slice(0, 300),
    orderDate: (order.creationDate || new Date().toISOString()).slice(0, 10),
    createdAt: order.creationDate || new Date().toISOString(),
    shipByDate: shipBy ? shipBy.slice(0, 10) : null,
    currency,
    cancelled: order.cancelStatus?.cancelState === "CANCELED",
    fulfilled: order.orderFulfillmentStatus === "FULFILLED"
  };
}

// Statuses only move forward from eBay's side; never overwrite manual progress.
function statusUpdate(current, mapped, now) {
  if (mapped.cancelled && !["cancelled", "delivered"].includes(current)) {
    return { status: "cancelled", cancelled_at: now };
  }
  const shippedIndex = STATUSES.indexOf("shipped");
  if (mapped.fulfilled && STATUSES.indexOf(current) < shippedIndex && current !== "cancelled") {
    return { status: "shipped", shipped_at: now };
  }
  return {};
}

async function syncAccount(userId, account) {
  if (!account.refresh_token_enc) throw new ebay.EbayError("Connect this eBay account first.", 400);
  const startedAt = new Date();
  const since = account.last_synced_at
    ? new Date(new Date(account.last_synced_at).getTime() - OVERLAP_DAYS * 864e5)
    : new Date(startedAt.getTime() - FIRST_SYNC_DAYS * 864e5);

  const token = await ebay.accessTokenFor(account);
  const orders = await ebay.getOrdersSince(token, since.toISOString());

  // getSettings also refreshes the automatic rate when that feature is on.
  const rate = num((await getSettings(userId)).usd_inr_rate) || 85;

  const ids = orders.map(o => o.orderId);
  const existing = new Map();
  if (ids.length) {
    const { data, error } = await db.from("orders").select("id, ebay_order_id, status, account_id, ship_by_date")
      .eq("user_id", userId).in("ebay_order_id", ids);
    check(error);
    for (const row of data) existing.set(row.ebay_order_id, row);
  }

  let created = 0;
  let updated = 0;
  let feeFallbacks = 0;
  const now = startedAt.toISOString();

  for (const order of orders) {
    let transactions = null;
    try {
      transactions = await ebay.getOrderTransactions(token, order.orderId, account.marketplace_id);
    } catch {
      feeFallbacks += 1; // fall back to totalMarketplaceFee from the order
    }
    const mapped = mapOrder(order, transactions);
    const currencyNote = mapped.currency !== "USD" ? `eBay amounts are in ${mapped.currency}.` : null;
    const row = existing.get(order.orderId);

    if (!row) {
      const status = mapped.cancelled ? "cancelled" : mapped.fulfilled ? "shipped" : "received";
      const { error } = await db.from("orders").insert({
        ...mapped.fields,
        user_id: userId,
        account_id: account.id,
        source: "ebay",
        product_name: mapped.title,
        order_date: mapped.orderDate,
        ship_by_date: mapped.shipByDate,
        usd_inr_rate: rate,
        status,
        received_at: mapped.createdAt,
        ...(status === "shipped" ? { shipped_at: now } : {}),
        ...(status === "cancelled" ? { cancelled_at: now } : {}),
        notes: currencyNote,
        ebay_synced_at: now
      });
      if (error?.code === "23505") continue; // imported by a parallel sync
      check(error);
      created += 1;
    } else {
      const { error } = await db.from("orders").update({
        ...mapped.fields,
        ...statusUpdate(row.status, mapped, now),
        // Fill the ship-by date once; a date you typed yourself is kept.
        ...(!row.ship_by_date && mapped.shipByDate ? { ship_by_date: mapped.shipByDate } : {}),
        ebay_synced_at: now,
        updated_at: now
      }).eq("id", row.id).eq("user_id", userId);
      check(error);
      updated += 1;
    }
  }

  const { error: syncError } = await db.from("ebay_accounts")
    .update({ last_synced_at: now }).eq("id", account.id).eq("user_id", userId);
  check(syncError);

  return { fetched: orders.length, created, updated, feeFallbacks, since: since.toISOString() };
}

module.exports = { syncAccount, mapOrder, feesFromTransactions, statusUpdate };
