const express = require("express");
const crypto = require("crypto");
const { supabaseAdmin: db } = require("../config/supabase");
const { asyncRoute, check, HttpError } = require("../lib/http");
const ebay = require("../lib/ebay");
const { syncAccount } = require("../lib/ebaySync");
const { logActivity } = require("../lib/activity");

const STATE_TTL_MS = 15 * 60 * 1000;

// Where the browser goes back to after the eBay consent page.
const clientUrl = () => (process.env.CLIENT_ORIGIN || "http://localhost:5173").split(",")[0].trim().replace(/\/$/, "");

// The exact public URL eBay calls for account-deletion notifications.
const deletionEndpoint = () =>
  process.env.EBAY_DELETION_ENDPOINT ||
  `${(process.env.RENDER_EXTERNAL_URL || "http://localhost:5000").replace(/\/$/, "")}/api/ebay/account-deletion`;

async function ownedAccount(userId, id) {
  const { data, error } = await db.from("ebay_accounts").select("*")
    .eq("id", id).eq("user_id", userId).maybeSingle();
  check(error);
  if (!data) throw new HttpError(404, "Account not found.");
  return data;
}

// Turn eBay errors into friendly API errors.
function ebayRoute(handler) {
  return asyncRoute(async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (err) {
      if (err instanceof ebay.EbayError) {
        if (err.status >= 500) console.error("eBay error:", err.message, err.details || "");
        throw new HttpError(err.status === 401 || err.status === 400 ? 400 : 502, err.message);
      }
      throw err;
    }
  });
}

// ---------------- Public routes (called by eBay / the browser redirect) ----------------
const publicRouter = express.Router();

// OAuth redirect target (the "Auth accepted URL" of the RuName).
publicRouter.get("/callback", asyncRoute(async (req, res) => {
  const back = (status, reason) => {
    const params = new URLSearchParams({ ebay: status });
    if (reason) params.set("reason", reason.slice(0, 200));
    res.redirect(`${clientUrl()}/?${params}#accounts`);
  };

  const { code, state, error: denied } = req.query;
  if (!state) return back("error", "Missing state.");

  const { data: saved, error } = await db.from("ebay_oauth_states").select("*").eq("state", String(state)).maybeSingle();
  check(error);
  if (saved) await db.from("ebay_oauth_states").delete().eq("state", saved.state);
  if (!saved || Date.now() - new Date(saved.created_at).getTime() > STATE_TTL_MS) {
    return back("error", "The connect link expired. Please try again.");
  }
  if (saved.fin_account_id) return finishHisab(res, saved, code, denied);
  if (denied || !code) return back("error", "eBay access was not granted.");

  try {
    const tokens = await ebay.exchangeCode(String(code));
    const user = await ebay.getUser(tokens.access_token).catch(() => ({}));
    const { error: saveError } = await db.from("ebay_accounts").update({
      refresh_token_enc: ebay.encrypt(tokens.refresh_token),
      refresh_token_expires_at: new Date(Date.now() + (tokens.refresh_token_expires_in || 0) * 1000).toISOString(),
      ebay_user_id: user.userId || null,
      ebay_username: user.username || null,
      connected_at: new Date().toISOString()
    }).eq("id", saved.account_id).eq("user_id", saved.user_id);
    check(saveError);
    ebay.forgetAccessToken(saved.account_id);
    await logActivity(req, {
      userId: saved.user_id, actorEmail: null, action: "connect", entity: "ebay", entityId: saved.account_id,
      summary: `Connected eBay${user.username ? ` as ${user.username}` : ""}`
    });
    back("connected");
  } catch (err) {
    console.error("eBay connect failed:", err.message, err.details || "");
    back("error", err instanceof ebay.EbayError ? err.message : "Could not connect to eBay.");
  }
}));

// The consent flow started from Hisab: save the connection on the Hisab account
// and go back to Hisab. Nothing is written to the Orders app or the activity log.
const financeUrl = () => (process.env.FINANCE_ORIGIN || "http://localhost:5174").split(",")[0].trim().replace(/\/$/, "");

async function finishHisab(res, saved, code, denied) {
  const back = (status, reason) => {
    const params = new URLSearchParams({ ebay: status });
    if (reason) params.set("reason", reason.slice(0, 200));
    res.redirect(`${financeUrl()}/?${params}#accounts`);
  };
  if (denied || !code) return back("error", "eBay access was not granted.");
  try {
    const tokens = await ebay.exchangeCode(String(code));
    const user = await ebay.getUser(tokens.access_token).catch(() => ({}));
    const { error } = await db.from("fin_accounts").update({
      refresh_token_enc: ebay.encrypt(tokens.refresh_token),
      refresh_token_expires_at: new Date(Date.now() + (tokens.refresh_token_expires_in || 0) * 1000).toISOString(),
      ebay_user_id: user.userId || null,
      ebay_username: user.username || null,
      connected_at: new Date().toISOString()
    }).eq("id", saved.fin_account_id).eq("user_id", saved.user_id);
    check(error);
    ebay.forgetAccessToken(saved.fin_account_id);
    back("connected");
  } catch (err) {
    console.error("Hisab eBay connect failed:", err.message, err.details || "");
    back("error", err instanceof ebay.EbayError ? err.message : "Could not connect to eBay.");
  }
}

// Marketplace Account Deletion: challenge (GET) and notifications (POST).
publicRouter.get("/account-deletion", (req, res) => {
  const challengeCode = String(req.query.challenge_code || "");
  const token = process.env.EBAY_VERIFICATION_TOKEN || "";
  if (!challengeCode || !token) return res.status(400).json({ error: "Not configured." });
  const challengeResponse = crypto.createHash("sha256")
    .update(challengeCode).update(token).update(deletionEndpoint())
    .digest("hex");
  res.status(200).type("application/json").send(JSON.stringify({ challengeResponse }));
});

async function verifySignature(req) {
  const header = req.get("x-ebay-signature");
  if (!header || !req.rawBody) return false;
  const { kid, signature } = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  const pem = await ebay.notificationPublicKey(kid);
  return crypto.verify("sha1", req.rawBody, pem, Buffer.from(signature, "base64"));
}

publicRouter.post("/account-deletion", asyncRoute(async (req, res) => {
  let valid = false;
  try {
    valid = await verifySignature(req);
  } catch (err) {
    console.error("eBay deletion signature check failed:", err.message);
  }
  if (!valid) return res.status(412).end();

  const data = req.body?.notification?.data || {};
  const username = data.username ? String(data.username) : null;
  const userId = data.userId ? String(data.userId) : null;

  // Remove the person's eBay data: buyer details on orders, and the
  // connection if they were one of our connected sellers.
  if (username) {
    const { error } = await db.from("orders")
      .update({ buyer_username: null, customer_name: null, customer_country: null })
      .eq("buyer_username", username);
    check(error);
  }
  if (userId) {
    const { error } = await db.from("ebay_accounts").update({
      ebay_user_id: null, ebay_username: null, refresh_token_enc: null,
      refresh_token_expires_at: null, connected_at: null
    }).eq("ebay_user_id", userId);
    check(error);
    const { error: finError } = await db.from("fin_accounts").update({
      ebay_user_id: null, ebay_username: null, refresh_token_enc: null,
      refresh_token_expires_at: null, connected_at: null
    }).eq("ebay_user_id", userId);
    check(finError);
  }
  res.status(204).end();
}));

// ---------------- Signed-in routes ----------------
const router = express.Router();

router.get("/status", (_req, res) => {
  res.json({ configured: ebay.isConfigured(), env: ebay.config().env });
});

router.post("/accounts/:id/connect", ebayRoute(async (req, res) => {
  if (!ebay.isConfigured()) throw new HttpError(503, "eBay keys are not set up on the server yet.");
  const account = await ownedAccount(req.user.id, req.params.id);
  const state = crypto.randomBytes(24).toString("base64url");
  await db.from("ebay_oauth_states").delete()
    .eq("user_id", req.user.id).lt("created_at", new Date(Date.now() - STATE_TTL_MS).toISOString());
  const { error } = await db.from("ebay_oauth_states")
    .insert({ state, user_id: req.user.id, account_id: account.id });
  check(error);
  res.json({ url: ebay.consentUrl(state) });
}));

router.post("/accounts/:id/sync", ebayRoute(async (req, res) => {
  const account = await ownedAccount(req.user.id, req.params.id);
  const result = await syncAccount(req.user.id, account);
  await logActivity(req, {
    action: "sync", entity: "ebay", entityId: account.id,
    summary: `Synced eBay orders for "${account.name}": ${result.created} new, ${result.updated} updated`
  });
  res.json(result);
}));

router.post("/accounts/:id/disconnect", ebayRoute(async (req, res) => {
  const account = await ownedAccount(req.user.id, req.params.id);
  const { error } = await db.from("ebay_accounts").update({
    refresh_token_enc: null, refresh_token_expires_at: null, connected_at: null
  }).eq("id", account.id).eq("user_id", req.user.id);
  check(error);
  ebay.forgetAccessToken(account.id);
  await logActivity(req, { action: "disconnect", entity: "ebay", entityId: account.id, summary: `Disconnected eBay from "${account.name}"` });
  res.status(204).end();
}));

module.exports = { router, publicRouter, deletionEndpoint };
