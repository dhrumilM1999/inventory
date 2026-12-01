const express = require("express");
const crypto = require("crypto");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, HttpError } = require("../lib/http");
const { logActivity } = require("../lib/activity");

const PAGE_SIZE = 100;
const ENTRY_COLS = "id, created_at, actor_email, action, entity, summary, changes, ip, user_agent";

async function activeLink(userId) {
  const { data, error } = await db.from("activity_share_links").select("token, created_at")
    .eq("user_id", userId).is("revoked_at", null)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  check(error);
  return data;
}

async function revokeAll(userId) {
  const { error } = await db.from("activity_share_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", userId).is("revoked_at", null);
  check(error);
}

// ---------------- Public: read the log with a secret share token ----------------
const publicRouter = express.Router();

publicRouter.get("/shared", asyncRoute(async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.set("X-Robots-Tag", "noindex, nofollow");
  const token = String(req.get("x-share-token") || "");
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw new HttpError(404, "This link is not valid.");

  const { data: link, error } = await db.from("activity_share_links").select("user_id, revoked_at")
    .eq("token", token).maybeSingle();
  check(error);
  if (!link || link.revoked_at) throw new HttpError(404, "This link is not valid or has been turned off.");

  let query = db.from("activity_log").select(ENTRY_COLS)
    .eq("user_id", link.user_id).order("id", { ascending: false }).limit(PAGE_SIZE + 1);
  const before = Number(req.query.before);
  if (Number.isInteger(before) && before > 0) query = query.lt("id", before);
  const { data: rows, error: logError } = await query;
  check(logError);

  const { data: owner } = await db.auth.admin.getUserById(link.user_id);
  res.json({
    owner: owner?.user?.email || null,
    entries: rows.slice(0, PAGE_SIZE),
    hasMore: rows.length > PAGE_SIZE
  });
}));

// ---------------- Signed-in ----------------
const router = express.Router();

// Called by the app right after a sign-in / sign-up / before sign-out.
router.post("/session", asyncRoute(async (req, res) => {
  const event = ["login", "signup", "logout"].includes(req.body?.event) ? req.body.event : "login";
  const text = { login: "Signed in", signup: "Created account and signed in", logout: "Signed out" }[event];
  await logActivity(req, { action: event === "logout" ? "logout" : "login", entity: "session", summary: text });
  res.status(204).end();
}));

router.get("/link", asyncRoute(async (req, res) => {
  res.json({ link: await activeLink(req.user.id) });
}));

// Create a new secret link (any older link stops working).
router.post("/link", asyncRoute(async (req, res) => {
  await revokeAll(req.user.id);
  const token = crypto.randomBytes(24).toString("base64url");
  const { data, error } = await db.from("activity_share_links")
    .insert({ token, user_id: req.user.id }).select("token, created_at").single();
  check(error);
  res.status(201).json({ link: data });
}));

router.delete("/link", asyncRoute(async (req, res) => {
  await revokeAll(req.user.id);
  res.status(204).end();
}));

module.exports = { router, publicRouter };
