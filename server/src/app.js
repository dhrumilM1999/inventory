const express = require("express");
const cors = require("cors");
const { requireAuth } = require("./middleware/requireAuth");
const dashboardRoutes = require("./routes/dashboard");
const orderRoutes = require("./routes/orders");
const accountRoutes = require("./routes/accounts");
const { router: manufacturerRoutes } = require("./routes/manufacturers");
const { router: settingsRoutes } = require("./routes/settings");

const app = express();

// CLIENT_ORIGIN may list several origins, comma-separated
// (e.g. the Vercel URL plus http://localhost:5173).
const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",")
  .map(origin => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

app.use(cors({
  origin: allowedOrigins,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json({ limit: "1mb" }));

// RENDER_GIT_COMMIT is set by Render; shows which commit is live.
app.get("/api/health", (_req, res) => res.json({
  status: "ok",
  version: (process.env.RENDER_GIT_COMMIT || "local").slice(0, 7)
}));

// Everything below needs a signed-in user.
app.use("/api", requireAuth);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/accounts", accountRoutes);
app.use("/api/manufacturers", manufacturerRoutes);
app.use("/api/settings", settingsRoutes);

app.use("/api", (_req, res) => res.status(404).json({ error: "Not found." }));

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err.cause || err);
  res.status(status).json({ error: status >= 500 ? "Something went wrong on the server." : err.message });
});

module.exports = app;
