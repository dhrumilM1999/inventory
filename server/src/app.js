const express = require("express");
const cors = require("cors");
const { requireAuth } = require("./middleware/requireAuth");
const dashboardRoutes = require("./routes/dashboard");
const orderRoutes = require("./routes/orders");
const { router: photoRoutes } = require("./routes/photos");
const { router: accountRoutes } = require("./routes/accounts");
const teamRoutes = require("./routes/team");
const financeRoutes = require("./routes/finance");
const { router: manufacturerRoutes } = require("./routes/manufacturers");
const { router: settingsRoutes } = require("./routes/settings");
const { router: ebayRoutes, publicRouter: ebayPublicRoutes } = require("./routes/ebay");
const { router: activityRoutes, publicRouter: activityPublicRoutes } = require("./routes/activity");

const app = express();
// Render sits behind a proxy; use X-Forwarded-For for the visitor's IP in the activity log.
app.set("trust proxy", true);

// CLIENT_ORIGIN may list several origins, comma-separated
// (e.g. the Vercel URL plus http://localhost:5173).
// FINANCE_ORIGIN is the finance app's site (comma-separated too); local finance dev runs on :5174.
const allowedOrigins = [process.env.CLIENT_ORIGIN || "http://localhost:5173", process.env.FINANCE_ORIGIN || "http://localhost:5174"].join(",")
  .split(",")
  .map(origin => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

app.use(cors({
  origin: allowedOrigins,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Share-Token"]
}));
// Photo uploads arrive as base64 JSON; they get a bigger limit than everything else.
app.use("/api/orders/:orderId/photos", express.json({ limit: "8mb" }));
// Keep the raw body: eBay notification signatures are checked against it.
app.use(express.json({ limit: "1mb", verify: (req, _res, buf) => { req.rawBody = buf; } }));

// RENDER_GIT_COMMIT is set by Render; shows which commit is live.
app.get("/api/health", (_req, res) => res.json({
  status: "ok",
  version: (process.env.RENDER_GIT_COMMIT || "local").slice(0, 7)
}));

// eBay calls these directly (OAuth redirect, account-deletion notifications).
app.use("/api/ebay", ebayPublicRoutes);
// Activity log through a secret share link (no sign-in).
app.use("/api/activity", activityPublicRoutes);

// Everything below needs a signed-in user.
app.use("/api", requireAuth);
app.use("/api/ebay", ebayRoutes);
app.use("/api/activity", activityRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/orders/:orderId/photos", photoRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/accounts", accountRoutes);
app.use("/api/team", teamRoutes);
// Separate finance ("Hisab") app, its own tables.
app.use("/api/fin", financeRoutes);
app.use("/api/manufacturers", manufacturerRoutes);
app.use("/api/settings", settingsRoutes);

app.use("/api", (_req, res) => res.status(404).json({ error: "Not found." }));

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err.cause || err);
  res.status(status).json({ error: status >= 500 ? "Something went wrong on the server." : err.message });
});

module.exports = app;
