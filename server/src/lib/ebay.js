// eBay REST API client: OAuth (authorization code grant), token refresh,
// and helpers for the Fulfillment, Finances and Identity APIs.
//
// Environment:
//   EBAY_CLIENT_ID, EBAY_CLIENT_SECRET, EBAY_RUNAME   (required to connect)
//   EBAY_ENV = production | sandbox                   (default production)
//   EBAY_VERIFICATION_TOKEN                           (account deletion endpoint)
const crypto = require("crypto");

const HOSTS = {
  production: { auth: "https://auth.ebay.com", api: "https://api.ebay.com", apiz: "https://apiz.ebay.com" },
  sandbox: { auth: "https://auth.sandbox.ebay.com", api: "https://api.sandbox.ebay.com", apiz: "https://apiz.sandbox.ebay.com" }
};

const SCOPES = [
  "https://api.ebay.com/oauth/api_scope",
  "https://api.ebay.com/oauth/api_scope/sell.fulfillment.readonly",
  "https://api.ebay.com/oauth/api_scope/sell.finances",
  "https://api.ebay.com/oauth/api_scope/commerce.identity.readonly"
];

function config() {
  const env = process.env.EBAY_ENV === "sandbox" ? "sandbox" : "production";
  return {
    env,
    hosts: HOSTS[env],
    clientId: process.env.EBAY_CLIENT_ID || "",
    clientSecret: process.env.EBAY_CLIENT_SECRET || "",
    ruName: process.env.EBAY_RUNAME || ""
  };
}

const isConfigured = () => {
  const c = config();
  return Boolean(c.clientId && c.clientSecret && c.ruName);
};

class EbayError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// ---------- Refresh token encryption (AES-256-GCM) ----------
// Key is derived from the client secret, so rotating the secret simply
// requires reconnecting the accounts.
function tokenKey() {
  const { clientSecret } = config();
  if (!clientSecret) throw new EbayError("eBay is not configured.", 503);
  return crypto.createHash("sha256").update(`stockwise-ebay-refresh-token:${clientSecret}`).digest();
}

function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", tokenKey(), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(b => b.toString("base64")).join(".");
}

function decrypt(payload) {
  const [iv, tag, data] = String(payload).split(".").map(p => Buffer.from(p, "base64"));
  const decipher = crypto.createDecipheriv("aes-256-gcm", tokenKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

// ---------- OAuth ----------
function consentUrl(state) {
  const c = config();
  const params = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: c.ruName,
    response_type: "code",
    scope: SCOPES.join(" "),
    state,
    prompt: "login"
  });
  return `${c.hosts.auth}/oauth2/authorize?${params}`;
}

async function tokenRequest(body) {
  const c = config();
  const res = await fetch(`${c.hosts.api}/identity/v1/oauth2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${c.clientId}:${c.clientSecret}`).toString("base64")}`
    },
    body: new URLSearchParams(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new EbayError(data.error_description || data.error || `eBay token request failed (${res.status}).`, res.status, data);
  }
  return data;
}

const exchangeCode = code =>
  tokenRequest({ grant_type: "authorization_code", code, redirect_uri: config().ruName });

const refreshAccessToken = refreshToken =>
  tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken, scope: SCOPES.join(" ") });

// Application token (client credentials) – used for the Notification API.
let appToken = null;
async function applicationToken() {
  if (appToken && appToken.expiresAt > Date.now() + 60_000) return appToken.token;
  const data = await tokenRequest({ grant_type: "client_credentials", scope: "https://api.ebay.com/oauth/api_scope" });
  appToken = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return appToken.token;
}

// Access tokens per eBay account, cached in memory (they last ~2 hours).
const accessCache = new Map();
async function accessTokenFor(account) {
  const cached = accessCache.get(account.id);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  if (!account.refresh_token_enc) throw new EbayError("This eBay account is not connected.", 400);
  let refreshToken;
  try {
    refreshToken = decrypt(account.refresh_token_enc);
  } catch {
    throw new EbayError("Saved eBay connection can't be read (the eBay secret changed). Please reconnect.", 401);
  }
  try {
    const data = await refreshAccessToken(refreshToken);
    accessCache.set(account.id, { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 });
    return data.access_token;
  } catch (err) {
    if (err.details?.error === "invalid_grant") {
      throw new EbayError("eBay connection expired or was revoked. Please reconnect this account.", 401);
    }
    throw err;
  }
}
const forgetAccessToken = accountId => accessCache.delete(accountId);

// ---------- REST helpers ----------
async function apiGet(url, token, marketplaceId) {
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
  if (marketplaceId) headers["X-EBAY-C-MARKETPLACE-ID"] = marketplaceId;
  const res = await fetch(url, { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const first = data.errors?.[0];
    throw new EbayError(first?.longMessage || first?.message || `eBay request failed (${res.status}).`, res.status, data);
  }
  return data;
}

async function getUser(token) {
  return apiGet(`${config().hosts.apiz}/commerce/identity/v1/user/`, token);
}

// All orders modified since `sinceIso`, following pagination.
async function getOrdersSince(token, sinceIso) {
  const { api } = config().hosts;
  const orders = [];
  let url = `${api}/sell/fulfillment/v1/order?` + new URLSearchParams({
    filter: `lastmodifieddate:[${sinceIso}..]`,
    limit: "200"
  });
  for (let page = 0; url && page < 50; page += 1) {
    const data = await apiGet(url, token);
    orders.push(...(data.orders || []));
    url = data.next || null;
  }
  return orders;
}

// Finance transactions for one order (fees, ad fees, net payout).
async function getOrderTransactions(token, orderId, marketplaceId) {
  const url = `${config().hosts.apiz}/sell/finances/v1/transaction?` + new URLSearchParams({
    filter: `orderId:{${orderId}}`,
    limit: "200"
  });
  const data = await apiGet(url, token, marketplaceId);
  return data.transactions || [];
}

// Follows `next` links until the list ends (or `max` pages).
async function getAllPages(firstUrl, token, marketplaceId, listKey, max = 100) {
  const out = [];
  let url = firstUrl;
  for (let page = 0; url && page < max; page += 1) {
    const data = await apiGet(url, token, marketplaceId);
    out.push(...(data[listKey] || []));
    url = data.next || null;
  }
  return out;
}

// All money transactions (sales, fees, refunds, credits…) between two ISO times.
function getTransactions(token, fromIso, toIso, marketplaceId) {
  const url = `${config().hosts.apiz}/sell/finances/v1/transaction?` + new URLSearchParams({
    filter: `transactionDate:[${fromIso}..${toIso}]`, limit: "1000", sort: "transactionDate"
  });
  return getAllPages(url, token, marketplaceId, "transactions");
}

// Payouts sent to the seller's bank between two ISO times.
function getPayouts(token, fromIso, toIso, marketplaceId) {
  const url = `${config().hosts.apiz}/sell/finances/v1/payout?` + new URLSearchParams({
    filter: `payoutDate:[${fromIso}..${toIso}]`, limit: "200", sort: "payoutDate"
  });
  return getAllPages(url, token, marketplaceId, "payouts");
}

// Money sitting in the eBay account now: available, processing, on hold, total.
function getFundsSummary(token, marketplaceId) {
  return apiGet(`${config().hosts.apiz}/sell/finances/v1/seller_funds_summary`, token, marketplaceId);
}

// Public key used to verify account-deletion notification signatures.
const publicKeys = new Map();
async function notificationPublicKey(kid) {
  const cached = publicKeys.get(kid);
  if (cached && cached.expiresAt > Date.now()) return cached.pem;
  const token = await applicationToken();
  const data = await apiGet(`${config().hosts.api}/commerce/notification/v1/public_key/${encodeURIComponent(kid)}`, token);
  const body = String(data.key || "")
    .replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g, "");
  const pem = `-----BEGIN PUBLIC KEY-----\n${body.match(/.{1,64}/g).join("\n")}\n-----END PUBLIC KEY-----\n`;
  publicKeys.set(kid, { pem, expiresAt: Date.now() + 60 * 60 * 1000 });
  return pem;
}

module.exports = {
  SCOPES, config, isConfigured, EbayError, encrypt, decrypt,
  consentUrl, exchangeCode, accessTokenFor, forgetAccessToken,
  getUser, getOrdersSince, getOrderTransactions, getTransactions, getPayouts, getFundsSummary, notificationPublicKey
};
