const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, HttpError } = require("../lib/http");
const { logActivity, diff } = require("../lib/activity");

const router = express.Router();
const DEFAULT_RATE = 85;
const DEFAULT_LATE_DAYS = 7;

// Optional features: all off until switched on in Settings.
// Turning one off only hides it; saved data is kept.
const FEATURES = ["late_alerts", "photos", "jewelry"];

async function getSettings(userId) {
  const { data, error } = await db.from("settings")
    .select("usd_inr_rate, features, late_after_days").eq("user_id", userId).maybeSingle();
  check(error);
  const saved = data?.features || {};
  return {
    usd_inr_rate: Number(data?.usd_inr_rate ?? DEFAULT_RATE),
    late_after_days: Number(data?.late_after_days ?? DEFAULT_LATE_DAYS),
    features: Object.fromEntries(FEATURES.map(key => [key, saved[key] === true]))
  };
}

const onOff = value => (value ? "On" : "Off");

// Body may hold any of: usd_inr_rate, late_after_days, features: { key: bool }.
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
  for (const key of FEATURES) {
    if (req.body.features && key in req.body.features) next.features[key] = req.body.features[key] === true;
  }

  const { error } = await db.from("settings").upsert({
    user_id: req.user.id,
    usd_inr_rate: next.usd_inr_rate,
    late_after_days: next.late_after_days,
    features: next.features,
    updated_at: new Date().toISOString()
  });
  check(error);

  const changes = [
    ...diff(before, { usd_inr_rate: next.usd_inr_rate, late_after_days: next.late_after_days }),
    ...diff(before.features, next.features).map(c => ({ ...c, from: onOff(c.from), to: onOff(c.to) }))
  ];
  if (changes.length) {
    await logActivity(req, {
      action: "update", entity: "settings", changes,
      summary: `Changed settings: ${changes.map(c => `${c.label} ${c.to}`).join(", ")}`
    });
  }
  res.json(await getSettings(req.user.id));
}));

router.get("/", asyncRoute(async (req, res) => {
  res.json(await getSettings(req.user.id));
}));

module.exports = { router, getSettings, FEATURES };
