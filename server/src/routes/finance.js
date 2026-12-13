// Hisab (money book) API: a separate app with its own tables (fin_*).
// Only money lines live here: earned, charges, investment, payouts. No order details,
// nothing from the Orders app, and nothing written to the activity log.
const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, pick, required, HttpError } = require("../lib/http");
const { monthRange, num, round2 } = require("../lib/calc");
const { marketRate, applyCut } = require("./settings");
const ebay = require("../lib/ebay");
const { syncFinAccount } = require("../lib/finEbaySync");
const crypto = require("crypto");

const router = express.Router();
const T = { settings: "fin_settings", accounts: "fin_accounts", entries: "fin_entries" };

// ---- Settings: $→₹ rate, optional automatic rate ------------------------------
const DEFAULT_RATE = 85;
const REFRESH_MS = 12 * 3600e3;

async function getSettings(userId) {
  const { data, error } = await db.from(T.settings).select("*").eq("user_id", userId).maybeSingle();
  check(error);
  let row = data;
  if (row?.auto_rate) {
    const fetchedAt = row.rate_fetched_at ? new Date(row.rate_fetched_at).getTime() : 0;
    if (Date.now() - fetchedAt > REFRESH_MS) row = await refreshRate(userId, row);
  }
  return {
    usd_inr_rate: Number(row?.usd_inr_rate ?? DEFAULT_RATE),
    auto_rate: Boolean(row?.auto_rate),
    rate_cut_pct: Number(row?.rate_cut_pct ?? 0),
    rate_fetched_at: row?.rate_fetched_at || null,
    rate_error: Boolean(row?.rate_error)
  };
}

async function refreshRate(userId, row) {
  try {
    const update = { usd_inr_rate: applyCut(await marketRate(), row.rate_cut_pct), rate_fetched_at: new Date().toISOString() };
    const { error } = await db.from(T.settings).update(update).eq("user_id", userId);
    if (error) throw error;
    return { ...row, ...update };
  } catch (err) {
    console.error("Finance rate refresh failed:", err.message);
    return { ...row, rate_error: true };
  }
}

router.get("/settings", asyncRoute(async (req, res) => {
  res.json(await getSettings(req.user.id));
}));

router.put("/settings", asyncRoute(async (req, res) => {
  const before = await getSettings(req.user.id);
  const next = { ...before };
  if ("usd_inr_rate" in req.body) {
    const rate = Number(req.body.usd_inr_rate);
    if (!Number.isFinite(rate) || rate <= 0) throw new HttpError(400, "Rate must be a number above 0.");
    next.usd_inr_rate = rate;
  }
  if ("rate_cut_pct" in req.body) {
    const cut = Number(req.body.rate_cut_pct || 0);
    if (!Number.isFinite(cut) || cut < 0 || cut > 20) throw new HttpError(400, "Rate cut must be from 0 to 20%.");
    next.rate_cut_pct = round2(cut);
  }
  if ("auto_rate" in req.body) next.auto_rate = req.body.auto_rate === true;
  const row = {
    user_id: req.user.id, usd_inr_rate: next.usd_inr_rate, auto_rate: next.auto_rate,
    rate_cut_pct: next.rate_cut_pct, updated_at: new Date().toISOString()
  };
  const { error } = await db.from(T.settings).upsert(row);
  check(error);
  if (next.auto_rate && (!before.auto_rate || next.rate_cut_pct !== before.rate_cut_pct)) {
    await refreshRate(req.user.id, row);
  }
  res.json(await getSettings(req.user.id));
}));

// ---- eBay accounts ---------------------------------------------------------------
const ACCOUNT_FIELDS = { text: ["name", "holder_name", "holder_phone"] };

async function ownedAccount(userId, id) {
  const { data, error } = await db.from(T.accounts).select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Account not found.");
  return data;
}

// What the browser may see of an account (never the eBay token).
function publicAccount(a) {
  const { refresh_token_enc, refresh_token_expires_at, ebay_user_id, ...rest } = a;
  return { ...rest, ebay_connected: Boolean(refresh_token_enc) };
}

// ---- Money book -------------------------------------------------------------------
// earned (+), charge (-), investment (-): profit.
// received / paid: money that actually reached your bank, or that you paid back to the account holder.
const KINDS = ["earned", "charge", "investment", "received", "paid"];

// Totals in ₹ for a list of entries.
//   net     = earned - charges              (what you made after eBay took its cut)
//   profit  = net - investment              (after your own spending)
//   pending = net - received + paid         (still to reach your bank)
function totalsOf(entries) {
  const t = { earned: 0, charge: 0, investment: 0, received: 0, paid: 0 };
  const usd = { earned: 0, charge: 0, received: 0 };
  // A $ total is only shown when every line of that kind was in $ (a ₹ line can't be turned back into $).
  const allUsd = { earned: true, charge: true, received: true };
  for (const e of entries) {
    t[e.kind] += num(e.amount_inr);
    if (!(e.kind in usd)) continue;
    if (e.currency === "USD") usd[e.kind] += num(e.amount); else allUsd[e.kind] = false;
  }
  for (const key of Object.keys(t)) t[key] = round2(t[key]);
  const net = round2(t.earned - t.charge);
  return {
    earned_inr: t.earned, charges_inr: t.charge, investment_inr: t.investment, received_inr: t.received, paid_inr: t.paid,
    earned_usd: round2(usd.earned), charges_usd: round2(usd.charge), received_usd: round2(usd.received),
    usd_full: { earned: allUsd.earned, charges: allUsd.charge, received: allUsd.received },
    net_inr: net, profit_inr: round2(net - t.investment), pending_inr: round2(net - t.received + t.paid),
    entries: entries.length
  };
}

// ₹ (and $) per kind + category, biggest first.
function byCategory(entries) {
  const map = new Map();
  for (const e of entries) {
    const key = `${e.kind}|${e.category}`;
    const item = map.get(key) || { kind: e.kind, category: e.category, amount_inr: 0, amount_usd: 0, all_usd: true, count: 0 };
    item.amount_inr += num(e.amount_inr);
    if (e.currency === "USD") item.amount_usd += num(e.amount); else item.all_usd = false;
    item.count += 1;
    map.set(key, item);
  }
  // amount_usd is only meaningful when all_usd is true (every line in the group was in $).
  return [...map.values()]
    .map(c => ({ ...c, amount_inr: round2(c.amount_inr), amount_usd: round2(c.amount_usd) }))
    .sort((a, b) => b.amount_inr - a.amount_inr);
}

async function allEntries(userId, { from, to, accountId } = {}) {
  let query = db.from(T.entries).select("*").eq("user_id", userId);
  if (from) query = query.gte("on_date", from);
  if (to) query = query.lt("on_date", to);
  if (accountId) query = query.eq("account_id", accountId);
  const { data, error } = await query;
  check(error);
  return data;
}

async function cleanEntry(userId, body, before = {}) {
  const value = key => (key in body ? body[key] : before[key]);
  const kind = value("kind");
  if (!KINDS.includes(kind)) throw new HttpError(400, "Pick a type.");
  const category = String(value("category") || "").trim().slice(0, 40);
  required(category, "Category");
  const currency = value("currency") === "USD" ? "USD" : "INR";
  const amount = round2(value("amount"));
  if (!(amount > 0)) throw new HttpError(400, "Amount must be above 0.");
  let rate = null;
  if (currency === "USD") {
    rate = Number(value("usd_inr_rate")) || (await getSettings(userId)).usd_inr_rate;
    if (!(rate > 0)) throw new HttpError(400, "Rate must be above 0.");
  }
  const onDate = String(value("on_date") || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(onDate) || Number.isNaN(Date.parse(onDate))) throw new HttpError(400, "Pick a date.");
  const accountId = value("account_id") || null;
  if (accountId) await ownedAccount(userId, accountId);
  const note = String(value("note") || "").trim().slice(0, 200) || null;
  return {
    kind, category, currency, amount, usd_inr_rate: rate,
    amount_inr: currency === "USD" ? round2(amount * rate) : amount,
    on_date: onDate, account_id: accountId, note
  };
}

const ENTRY_SELECT = "*, fin_accounts(name)";

router.get("/entries", asyncRoute(async (req, res) => {
  let query = db.from(T.entries).select(ENTRY_SELECT).eq("user_id", req.user.id)
    .order("on_date", { ascending: false }).order("created_at", { ascending: false }).limit(2000);
  if (/^\d{4}-\d{2}$/.test(req.query.month || "")) {
    const range = monthRange(req.query.month);
    query = query.gte("on_date", range.from).lt("on_date", range.to);
  }
  if (req.query.account_id) query = query.eq("account_id", req.query.account_id);
  if (KINDS.includes(req.query.kind)) query = query.eq("kind", req.query.kind);
  const { data, error } = await query;
  check(error);
  res.json({ entries: data, totals: totalsOf(data) });
}));

router.post("/entries", asyncRoute(async (req, res) => {
  const row = await cleanEntry(req.user.id, req.body);
  const { data, error } = await db.from(T.entries).insert({ ...row, user_id: req.user.id }).select(ENTRY_SELECT).single();
  check(error);
  res.status(201).json(data);
}));

router.put("/entries/:id", asyncRoute(async (req, res) => {
  const { data: before, error: beforeError } = await db.from(T.entries).select("*")
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  check(beforeError);
  if (!before) throw new HttpError(404, "Entry not found.");
  // Lines from eBay come back on every sync: only the $→₹ rate can be changed.
  const body = before.source === "ebay" ? { usd_inr_rate: req.body.usd_inr_rate ?? before.usd_inr_rate } : req.body;
  const row = await cleanEntry(req.user.id, body, before);
  const { data, error } = await db.from(T.entries).update(row)
    .eq("id", req.params.id).eq("user_id", req.user.id).select(ENTRY_SELECT).single();
  check(error);
  res.json(data);
}));

router.delete("/entries/:id", asyncRoute(async (req, res) => {
  const { error } = await db.from(T.entries).delete().eq("id", req.params.id).eq("user_id", req.user.id);
  check(error);
  res.status(204).end();
}));

// Categories you have used, so the form can suggest them.
router.get("/categories", asyncRoute(async (req, res) => {
  const { data, error } = await db.from(T.entries).select("kind, category").eq("user_id", req.user.id).limit(5000);
  check(error);
  const out = Object.fromEntries(KINDS.map(k => [k, []]));
  for (const { kind, category } of data) if (!out[kind].includes(category)) out[kind].push(category);
  res.json(out);
}));

// ---- Accounts with their balance -------------------------------------------------------
router.get("/accounts", asyncRoute(async (req, res) => {
  const [{ data, error }, entries] = await Promise.all([
    db.from(T.accounts).select("*").eq("user_id", req.user.id).order("name"),
    allEntries(req.user.id)
  ]);
  check(error);
  res.json(data.map(a => {
    const own = entries.filter(e => e.account_id === a.id);
    return { ...publicAccount(a), totals: totalsOf(own), suggest_from: suggestFrom(own) };
  }));
}));

router.post("/accounts", asyncRoute(async (req, res) => {
  const row = pick(req.body, ACCOUNT_FIELDS);
  required(row.name, "Account name");
  const { data, error } = await db.from(T.accounts).insert({ ...row, user_id: req.user.id }).select("*").single();
  check(error);
  res.status(201).json(publicAccount(data));
}));

router.put("/accounts/:id", asyncRoute(async (req, res) => {
  const row = pick(req.body, ACCOUNT_FIELDS);
  if ("name" in row) required(row.name, "Account name");
  const { data, error } = await db.from(T.accounts).update(row)
    .eq("id", req.params.id).eq("user_id", req.user.id).select("*").maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Account not found.");
  res.json(publicAccount(data));
}));

// Deletes the account and all its money lines (its eBay link goes with it).
router.delete("/accounts/:id", asyncRoute(async (req, res) => {
  const { data: account, error: findError } = await db.from(T.accounts).select("id")
    .eq("id", req.params.id).eq("user_id", req.user.id).maybeSingle();
  check(findError);
  if (!account) throw new HttpError(404, "Account not found.");
  const { error: linesError } = await db.from(T.entries).delete().eq("account_id", account.id).eq("user_id", req.user.id);
  check(linesError);
  const { error } = await db.from(T.accounts).delete().eq("id", account.id).eq("user_id", req.user.id);
  check(error);
  res.status(204).end();
}));

// ---- eBay: earnings, charges and payouts straight from eBay -------------------------------
// First day eBay lines should start: the day after the last line you typed for this account
// (so nothing is counted twice), or the 1st of this month.
function suggestFrom(entries) {
  const typed = entries.filter(e => e.source !== "ebay" && ["earned", "charge"].includes(e.kind)).map(e => e.on_date).sort();
  const last = typed[typed.length - 1];
  if (!last) return `${new Date().toISOString().slice(0, 7)}-01`;
  return new Date(Date.parse(`${last}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
}

// Turn eBay errors into friendly API errors.
function ebayRoute(handler) {
  return asyncRoute(async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (err) {
      if (err instanceof ebay.EbayError) {
        if (err.status >= 500) console.error("Hisab eBay error:", err.message, err.details || "");
        throw new HttpError(err.status === 401 || err.status === 400 ? 400 : 502, err.message);
      }
      throw err;
    }
  });
}

router.get("/ebay/status", (_req, res) => {
  res.json({ configured: ebay.isConfigured() });
});

router.post("/accounts/:id/ebay/connect", ebayRoute(async (req, res) => {
  if (!ebay.isConfigured()) throw new HttpError(503, "eBay keys are not set up on the server yet.");
  const account = await ownedAccount(req.user.id, req.params.id);
  const state = crypto.randomBytes(24).toString("base64url");
  await db.from("ebay_oauth_states").delete()
    .eq("user_id", req.user.id).lt("created_at", new Date(Date.now() - 15 * 60e3).toISOString());
  const { error } = await db.from("ebay_oauth_states")
    .insert({ state, user_id: req.user.id, fin_account_id: account.id });
  check(error);
  res.json({ url: ebay.consentUrl(state) });
}));

router.post("/accounts/:id/ebay/disconnect", asyncRoute(async (req, res) => {
  const account = await ownedAccount(req.user.id, req.params.id);
  const { error } = await db.from(T.accounts).update({
    refresh_token_enc: null, refresh_token_expires_at: null, connected_at: null
  }).eq("id", account.id).eq("user_id", req.user.id);
  check(error);
  ebay.forgetAccessToken(account.id);
  res.status(204).end();
}));

// Get money from eBay for one account. The first time, send { from: "YYYY-MM-DD" }.
router.post("/accounts/:id/ebay/sync", ebayRoute(async (req, res) => {
  let account = await ownedAccount(req.user.id, req.params.id);
  if (req.body?.from) {
    const from = String(req.body.from).slice(0, 10);
    const time = Date.parse(`${from}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || Number.isNaN(time)) throw new HttpError(400, "Pick a start date.");
    if (time > Date.now()) throw new HttpError(400, "Start date can't be in the future.");
    if (Date.now() - time > 3 * 365 * 864e5) throw new HttpError(400, "eBay gives at most 3 years back.");
    // A new start date reads everything again from that day.
    const { data, error } = await db.from(T.accounts).update({ ebay_sync_from: from, ebay_synced_at: null })
      .eq("id", account.id).eq("user_id", req.user.id).select("*").single();
    check(error);
    account = data;
  }
  const { usd_inr_rate } = await getSettings(req.user.id);
  res.json(await syncFinAccount(req.user.id, account, usd_inr_rate));
}));

// Get money from eBay for every connected account that has a start date.
// { stale: true } only does accounts not got in the last few hours (used when the app opens).
const STALE_MS = 4 * 3600e3;
router.post("/ebay/sync", ebayRoute(async (req, res) => {
  const { data, error } = await db.from(T.accounts).select("*").eq("user_id", req.user.id)
    .not("refresh_token_enc", "is", null).not("ebay_sync_from", "is", null);
  check(error);
  const due = req.body?.stale
    ? data.filter(a => !a.ebay_synced_at || Date.now() - new Date(a.ebay_synced_at).getTime() > STALE_MS)
    : data;
  if (!due.length) return res.json({ results: [] });
  const { usd_inr_rate } = await getSettings(req.user.id);
  const results = [];
  for (const account of due) {
    try {
      results.push({ account: account.name, ...(await syncFinAccount(req.user.id, account, usd_inr_rate)) });
    } catch (err) {
      results.push({ account: account.name, error: err.message });
    }
  }
  res.json({ results });
}));

// Live from eBay, per connected account: money in eBay now and payouts on the way.
// Read-only and not saved; cached for a few minutes so the dashboard stays quick.
const liveCache = new Map();
const LIVE_MS = 3 * 60e3;
const amountOf = a => ({ value: round2(num(a?.value)), currency: a?.currency || "USD" });

async function liveFor(account) {
  const cached = liveCache.get(account.id);
  if (cached && cached.at > Date.now() - LIVE_MS) return cached.data;
  const token = await ebay.accessTokenFor(account);
  const market = account.marketplace_id || "EBAY_US";
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [funds, payouts] = await Promise.all([
    ebay.getFundsSummary(token, market),
    ebay.getPayouts(token, since, new Date().toISOString(), market)
  ]);
  const payout = p => ({
    id: p.payoutId, date: p.payoutDate || p.lastAttemptedPayoutDate || null, amount: amountOf(p.amount),
    status: p.payoutStatus, memo: p.payoutMemo || p.payoutStatusDescription || null,
    to: p.payoutInstrument?.nickname || p.payoutInstrument?.instrumentType || null
  });
  const data = {
    funds: {
      available: amountOf(funds.availableFunds), processing: amountOf(funds.processingFunds),
      on_hold: amountOf(funds.fundsOnHold), total: amountOf(funds.totalFunds)
    },
    on_the_way: payouts.filter(p => p.payoutStatus === "INITIATED").map(payout),
    failed: payouts.filter(p => /FAILED|REVERSED/.test(p.payoutStatus || "")).map(payout),
    last_paid: payouts.filter(p => p.payoutStatus === "SUCCEEDED").map(payout)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || null
  };
  liveCache.set(account.id, { at: Date.now(), data });
  return data;
}

router.get("/ebay/live", asyncRoute(async (req, res) => {
  const { data, error } = await db.from(T.accounts).select("*").eq("user_id", req.user.id)
    .not("refresh_token_enc", "is", null).order("name");
  check(error);
  const accounts = await Promise.all(data.map(async a => {
    try {
      return { id: a.id, name: a.name, ...(await liveFor(a)) };
    } catch (err) {
      return { id: a.id, name: a.name, error: err instanceof ebay.EbayError ? err.message : "Could not reach eBay." };
    }
  }));
  res.json({ configured: ebay.isConfigured(), accounts });
}));

// ---- Dashboard: one month + all-time pending ----------------------------------------------
router.get("/dashboard", asyncRoute(async (req, res) => {
  const userId = req.user.id;
  const range = monthRange(req.query.month);
  const [all, accountsResult, settings] = await Promise.all([
    allEntries(userId),
    db.from(T.accounts).select("id, name").eq("user_id", userId).order("name"),
    getSettings(userId)
  ]);
  check(accountsResult.error);
  const month = all.filter(e => e.on_date >= range.from && e.on_date < range.to);
  res.json({
    month: range.month,
    totals: totalsOf(month),
    categories: byCategory(month),
    allTime: totalsOf(all),
    accounts: accountsResult.data
      .map(a => ({ ...a, totals: totalsOf(all.filter(e => e.account_id === a.id)) }))
      .filter(a => a.totals.entries > 0),
    settings
  });
}));

// ---- Yearly report -----------------------------------------------------------------
router.get("/reports", asyncRoute(async (req, res) => {
  const thisYear = new Date().getFullYear();
  const year = /^\d{4}$/.test(req.query.year || "") ? Number(req.query.year) : thisYear;
  const [entries, firstResult, accountsResult] = await Promise.all([
    allEntries(req.user.id, { from: `${year}-01-01`, to: `${year + 1}-01-01` }),
    db.from(T.entries).select("on_date").eq("user_id", req.user.id).order("on_date", { ascending: true }).limit(1),
    db.from(T.accounts).select("id, name").eq("user_id", req.user.id).order("name")
  ]);
  check(firstResult.error);
  check(accountsResult.error);
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { month, ...totalsOf(entries.filter(e => e.on_date.startsWith(month))) };
  });
  const firstYear = firstResult.data[0] ? Number(firstResult.data[0].on_date.slice(0, 4)) : thisYear;
  const years = [];
  for (let y = Math.max(thisYear, year); y >= Math.min(firstYear, year); y -= 1) years.push(y);
  res.json({
    year, years,
    totals: totalsOf(entries),
    categories: byCategory(entries),
    months,
    accounts: accountsResult.data
      .map(a => ({ ...a, ...totalsOf(entries.filter(e => e.account_id === a.id)) }))
      .filter(a => a.entries > 0)
  });
}));

module.exports = router;
