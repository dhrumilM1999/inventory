const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, HttpError } = require("../lib/http");
const { logActivity, diff } = require("../lib/activity");
const { round2 } = require("../lib/calc");

const router = express.Router();
const DEFAULT_RATE = 85;
const DEFAULT_LATE_DAYS = 7;

// Optional features: all off until switched on in Settings.
// Turning one off only hides it; saved data is kept.
// Money features moved to the separate Hisab app.
const FEATURES = ["late_alerts", "photos", "jewelry", "team"];

// ---- Automatic $→₹ rate (optional feature) ----------------------------------
// Market rate from a free public source (no key, no user data sent),
// refreshed at most every 12 hours per user, shared in memory for an hour.
const RATE_URL = "https://open.er-api.com/v6/latest/USD";
const REFRESH_MS = 12 * 3600e3;
let marketCache = { rate: null, at: 0 };

async function marketRate() {
  if (marketCache.rate && Date.now() - marketCache.at < 3600e3) return marketCache.rate;
  const res = await fetch(RATE_URL, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`rate source answered ${res.status}`);
  const body = await res.json();
  const rate = Number(body?.rates?.INR);
  if (!(rate > 40 && rate < 200)) throw new Error("rate source sent an unexpected value");
  marketCache = { rate, at: Date.now() };
  return rate;
}

const applyCut = (rate, cutPct) => round2(rate * (1 - Number(cutPct || 0) / 100));

// Save a fresh rate if automatic rate is on and the saved one is old (or `force`).
// Never throws: a failed fetch keeps the last rate.
async function refreshRate(userId, row, force = false) {
  if (row?.features?.auto_rate !== true) return row;
  const fetchedAt = row.rate_fetched_at ? new Date(row.rate_fetched_at).getTime() : 0;
  if (!force && Date.now() - fetchedAt < REFRESH_MS) return row;
  try {
    const rate = applyCut(await marketRate(), row.rate_cut_pct);
    const update = { usd_inr_rate: rate, rate_fetched_at: new Date().toISOString() };
    const { error } = await db.from("settings").update(update).eq("user_id", userId);
    if (error) throw error;
    return { ...row, ...update };
  } catch (err) {
    console.error("Automatic rate refresh failed:", err.message);
    return { ...row, rate_error: true };
  }
}

async function getSettings(userId) {
  const { data, error } = await db.from("settings")
    .select("usd_inr_rate, features, late_after_days, rate_cut_pct, rate_fetched_at")
    .eq("user_id", userId).maybeSingle();
  check(error);
  const row = data ? await refreshRate(userId, data) : null;
  const saved = row?.features || {};
  return {
    usd_inr_rate: Number(row?.usd_inr_rate ?? DEFAULT_RATE),
    late_after_days: Number(row?.late_after_days ?? DEFAULT_LATE_DAYS),
    rate_cut_pct: Number(row?.rate_cut_pct ?? 0),
    rate_fetched_at: row?.rate_fetched_at || null,
    rate_error: Boolean(row?.rate_error),
    features: Object.fromEntries(FEATURES.map(key => [key, saved[key] === true]))
  };
}

const onOff = value => (value ? "On" : "Off");

// Body may hold any of: usd_inr_rate, late_after_days, rate_cut_pct, features: { key: bool }.
router.put("/", asyncRoute(async (req, res) => {
  const before = await getSettings(req.user.id);
  const next = { ...before, features: { ...before.features } };

  if ("usd_inr_rate" in req.body) {
    const rate = Number(req.body.usd_inr_rate);
    if (!Number.isFinite(rate) || rate <= 0) throw new HttpError(400, "Rate must be a number above 0.");
    next.usd_inr_rate = rate;
  }
  if ("late_after_days" in req.body) {
    const days = Number(req.body.late_after_days);
    if (!Number.isInteger(days) || days < 1 || days > 90) throw new HttpError(400, "Days must be a whole number from 1 to 90.");
    next.late_after_days = days;
  }
  if ("rate_cut_pct" in req.body) {
    const cut = Number(req.body.rate_cut_pct || 0);
    if (!Number.isFinite(cut) || cut < 0 || cut > 20) throw new HttpError(400, "Rate cut must be from 0 to 20%.");
    next.rate_cut_pct = round2(cut);
  }
  for (const key of FEATURES) {
    if (req.body.features && key in req.body.features) next.features[key] = req.body.features[key] === true;
  }

  const row = {
    user_id: req.user.id,
    usd_inr_rate: next.usd_inr_rate,
    late_after_days: next.late_after_days,
    rate_cut_pct: next.rate_cut_pct,
    features: next.features,
    updated_at: new Date().toISOString()
  };
  const { error } = await db.from("settings").upsert(row);
  check(error);

  const changes = [
    ...diff(before, { usd_inr_rate: next.usd_inr_rate, late_after_days: next.late_after_days, rate_cut_pct: next.rate_cut_pct }),
    ...diff(before.features, next.features).map(c => ({ ...c, from: onOff(c.from), to: onOff(c.to) }))
  ];
  if (changes.length) {
    await logActivity(req, {
      action: "update", entity: "settings", changes,
      summary: `Changed settings: ${changes.map(c => `${c.label} ${c.to}`).join(", ")}`
    });
  }

  // Automatic rate switched on, or its cut changed: fetch now.
  const rateNow = next.features.auto_rate &&
    (!before.features.auto_rate || next.rate_cut_pct !== before.rate_cut_pct);
  if (rateNow) await refreshRate(req.user.id, { ...row, rate_fetched_at: null }, true);

  res.json(await getSettings(req.user.id));
}));

// market_rate: today's $→₹ rate for showing ₹ amounts in $ (saved rate if the source is down).
router.get("/", asyncRoute(async (req, res) => {
  const settings = await getSettings(req.user.id);
  const market = await marketRate().catch(() => null);
  res.json({ ...settings, market_rate: market || settings.usd_inr_rate, market_rate_live: Boolean(market) });
}));

module.exports = { router, getSettings, FEATURES, marketRate, applyCut };
