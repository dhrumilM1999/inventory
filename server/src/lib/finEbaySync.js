// Hisab: turn eBay Finances API data into money-book lines.
// Lines are daily totals per category (no order numbers, products or buyers),
// plus one "Payout to bank" line per eBay payout.
const { supabaseAdmin: db } = require("../config/supabase");
const ebay = require("./ebay");
const { num, round2 } = require("./calc");
const { check } = require("./http");

const OVERLAP_DAYS = 3; // re-read the last few days to catch late changes
const DAY = 864e5;

const dayOf = iso => String(iso || "").slice(0, 10);
const utcDayStart = date => new Date(`${dayOf(date.toISOString())}T00:00:00.000Z`);

// Category for a non-sale transaction that costs you money.
function chargeCategory(t) {
  switch (t.transactionType) {
    case "REFUND": return "Refund";
    case "DISPUTE": return "Dispute";
    case "SHIPPING_LABEL": return "Shipping labels";
    case "NON_SALE_CHARGE": return /AD_FEE|PROMOT/i.test(String(t.feeType || "")) ? "Ad fee" : "Other eBay fees";
    case "ADJUSTMENT": return "Adjustment";
    case "PURCHASE": return "eBay purchase";
    case "CREDIT": return "eBay credit";
    default: return null;
  }
}

// Not money earned or spent: moving your own money around (or loans).
const SKIP_TYPES = new Set(["TRANSFER", "WITHDRAWAL", "LOAN_REPAYMENT"]);

// eBay transactions -> Map(key -> { on_date, kind, category, amount, count }).
function linesFromTransactions(accountId, transactions) {
  const lines = new Map();
  let skipped = 0;
  const add = (date, kind, category, amount) => {
    if (!(amount > 0)) return;
    const key = `ebay:${accountId}:${date}:${kind}:${category}`;
    const line = lines.get(key) || { ext_key: key, on_date: date, kind, category, amount: 0, count: 0 };
    line.amount += amount;
    line.count += 1;
    lines.set(key, line);
  };

  for (const t of transactions) {
    if (SKIP_TYPES.has(t.transactionType)) continue;
    if ((t.amount?.currency || "USD") !== "USD") { skipped += 1; continue; }
    const date = dayOf(t.transactionDate);
    if (!date) continue;
    const amount = num(t.amount?.value);
    const credit = t.bookingEntry !== "DEBIT";

    if (t.transactionType === "SALE") {
      const fees = num(t.totalFeeAmount?.value);
      if (credit) {
        // amount is what's left after fees, so earnings = amount + fees.
        add(date, "earned", "eBay earnings", amount + fees);
        add(date, "charge", "eBay fees", fees);
      } else {
        add(date, "charge", "eBay fees", amount);
      }
      continue;
    }
    const category = chargeCategory(t);
    if (!category) continue;
    if (credit) add(date, "earned", "eBay credit", amount);
    else add(date, "charge", category, amount);
  }

  for (const line of lines.values()) line.amount = round2(line.amount);
  for (const [key, line] of lines) if (!(line.amount > 0)) lines.delete(key);
  return { lines, skipped };
}

// Successful payouts -> received lines.
function linesFromPayouts(accountId, payouts) {
  const lines = new Map();
  for (const p of payouts) {
    if (p.payoutStatus !== "SUCCEEDED" || !p.payoutId) continue;
    const currency = p.amount?.currency === "INR" ? "INR" : p.amount?.currency === "USD" ? "USD" : null;
    const amount = round2(num(p.amount?.value));
    if (!currency || !(amount > 0)) continue;
    const key = `ebay:${accountId}:payout:${p.payoutId}`;
    lines.set(key, {
      ext_key: key, on_date: dayOf(p.payoutDate), kind: "received", category: "Payout to bank",
      amount, currency, note: `eBay payout ${p.payoutId}`
    });
  }
  return lines;
}

// Window to read: from the chosen start date, or a few days before the last sync.
function syncWindow(account, now = new Date()) {
  const startFrom = new Date(`${account.ebay_sync_from}T00:00:00.000Z`);
  let from = startFrom;
  if (account.ebay_synced_at) {
    const again = utcDayStart(new Date(new Date(account.ebay_synced_at).getTime() - OVERLAP_DAYS * DAY));
    if (again > from) from = again;
  }
  return { from, to: now };
}

async function syncFinAccount(userId, account, rate) {
  if (!account.refresh_token_enc) throw new ebay.EbayError("Connect this account to eBay first.", 400);
  if (!account.ebay_sync_from) throw new ebay.EbayError("Pick the date to start from first.", 400);
  const { from, to } = syncWindow(account);
  const token = await ebay.accessTokenFor(account);
  const market = account.marketplace_id || "EBAY_US";

  // eBay allows at most 36 months per request; read in yearly pieces.
  const transactions = [];
  const payouts = [];
  for (let start = from; start < to; start = new Date(start.getTime() + 365 * DAY)) {
    const end = new Date(Math.min(start.getTime() + 365 * DAY, to.getTime()));
    const [t, p] = await Promise.all([
      ebay.getTransactions(token, start.toISOString(), end.toISOString(), market),
      ebay.getPayouts(token, start.toISOString(), end.toISOString(), market)
    ]);
    transactions.push(...t);
    payouts.push(...p);
  }

  const { lines: dayLines, skipped } = linesFromTransactions(account.id, transactions);
  const payoutLines = linesFromPayouts(account.id, payouts);
  const fromDate = dayOf(from.toISOString());

  // Lines already saved from eBay: those in the window, plus any line eBay sent again.
  const columns = "id, ext_key, on_date, usd_inr_rate";
  const { data: existing, error } = await db.from("fin_entries").select(columns)
    .eq("user_id", userId).eq("account_id", account.id).eq("source", "ebay").gte("on_date", fromDate);
  check(error);
  const saved = new Map(existing.map(e => [e.ext_key, e]));
  const missing = [...dayLines.keys(), ...payoutLines.keys()].filter(key => !saved.has(key));
  for (let i = 0; i < missing.length; i += 200) {
    const { data, error: keyError } = await db.from("fin_entries").select(columns)
      .eq("user_id", userId).in("ext_key", missing.slice(i, i + 200));
    check(keyError);
    for (const e of data) saved.set(e.ext_key, e);
  }

  const inserts = [];
  let updated = 0;
  const all = [
    ...[...dayLines.values()].map(l => ({ ...l, currency: "USD", note: `From eBay · ${l.count} ${l.count === 1 ? "item" : "items"}` })),
    ...payoutLines.values()
  ];
  for (const line of all) {
    const before = saved.get(line.ext_key);
    // Keep the rate a line already has; new lines get today's rate.
    const lineRate = line.currency === "USD" ? Number(before?.usd_inr_rate) || rate : null;
    const row = {
      kind: line.kind, category: line.category, currency: line.currency, amount: line.amount,
      usd_inr_rate: lineRate, amount_inr: line.currency === "USD" ? round2(line.amount * lineRate) : line.amount,
      on_date: line.on_date, note: line.note
    };
    if (before) {
      const { error: upError } = await db.from("fin_entries").update(row).eq("id", before.id).eq("user_id", userId);
      check(upError);
      updated += 1;
    } else {
      inserts.push({ ...row, user_id: userId, account_id: account.id, source: "ebay", ext_key: line.ext_key });
    }
  }
  if (inserts.length) {
    const { error: insError } = await db.from("fin_entries").insert(inserts);
    check(insError);
  }

  // A day total that no longer exists on eBay (e.g. everything reversed) is removed.
  const stale = existing.filter(e => !e.ext_key.includes(":payout:") && !dayLines.has(e.ext_key)).map(e => e.id);
  if (stale.length) {
    const { error: delError } = await db.from("fin_entries").delete().in("id", stale).eq("user_id", userId);
    check(delError);
  }

  const now = new Date().toISOString();
  const { error: syncError } = await db.from("fin_accounts")
    .update({ ebay_synced_at: now }).eq("id", account.id).eq("user_id", userId);
  check(syncError);

  return {
    transactions: transactions.length, payouts: payouts.length,
    added: inserts.length, updated, removed: stale.length, skipped, from: fromDate
  };
}

module.exports = { syncFinAccount, linesFromTransactions, linesFromPayouts, syncWindow };
