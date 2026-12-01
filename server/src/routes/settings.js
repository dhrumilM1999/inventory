const express = require("express");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, HttpError } = require("../lib/http");

const router = express.Router();
const DEFAULT_RATE = 85;

async function getSettings(userId) {
  const { data, error } = await db.from("settings").select("usd_inr_rate").eq("user_id", userId).maybeSingle();
  check(error);
  return { usd_inr_rate: Number(data?.usd_inr_rate ?? DEFAULT_RATE) };
}

router.get("/", asyncRoute(async (req, res) => {
  res.json(await getSettings(req.user.id));
}));

router.put("/", asyncRoute(async (req, res) => {
  const rate = Number(req.body.usd_inr_rate);
  if (!Number.isFinite(rate) || rate <= 0) throw new HttpError(400, "Rate must be a number above 0.");
  const { error } = await db.from("settings").upsert({
    user_id: req.user.id, usd_inr_rate: rate, updated_at: new Date().toISOString()
  });
  check(error);
  res.json(await getSettings(req.user.id));
}));

module.exports = { router, getSettings };
