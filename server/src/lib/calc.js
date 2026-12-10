// Money helpers shared by the API routes.
const num = value => Number(value || 0);
const round2 = value => Math.round(num(value) * 100) / 100;

// Order statuses in pipeline order; each has a matching <status>_at column.
const STATUSES = ["received", "with_manufacturer", "ready", "packed", "shipped", "delivered", "cancelled"];

// "2026-03" -> { from: "2026-03-01", to: "2026-04-01" } (to is exclusive).
function monthRange(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(month || "");
  const now = new Date();
  const year = match ? Number(match[1]) : now.getFullYear();
  const mon = match ? Number(match[2]) : now.getMonth() + 1;
  const pad = n => String(n).padStart(2, "0");
  const nextYear = mon === 12 ? year + 1 : year;
  const nextMon = mon === 12 ? 1 : mon + 1;
  return { month: `${year}-${pad(mon)}`, from: `${year}-${pad(mon)}-01`, to: `${nextYear}-${pad(nextMon)}-01` };
}

module.exports = { num, round2, STATUSES, monthRange };
