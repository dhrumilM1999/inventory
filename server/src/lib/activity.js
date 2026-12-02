// Activity log: records sign-ins and every add / change / delete.
// Logging never breaks the request: failures are only printed.
const { supabaseAdmin: db } = require("../config/supabase");

const LABELS = {
  name: "Name", phone: "WhatsApp", holder_name: "Holder name", holder_phone: "Holder WhatsApp",
  account_id: "eBay account", manufacturer_id: "Manufacturer", ebay_order_no: "eBay order no.",
  product_name: "Product", customer_name: "Customer", customer_country: "Country", order_date: "Order date",
  sale_usd: "Sale ($)", fee_usd: "eBay fees ($)", usd_inr_rate: "$→₹ rate",
  making_inr: "Making (₹)", shipping_inr: "Shipping (₹)", packing_inr: "Packing (₹)", other_inr: "Other (₹)",
  status: "Status", courier: "Courier", tracking_no: "Tracking no.", notes: "Notes",
  amount_inr: "Amount (₹)", paid_on: "Paid on", mode: "Mode", note: "Note",
  ship_by_date: "Ship-by date", metal: "Metal", carat: "Carat", shape: "Shape", ring_size: "Ring size", stone: "Stone",
  order_total_usd: "Order total ($)", tax_usd: "Sales tax ($)", delivery_fee_usd: "Retail delivery fees ($)",
  transaction_fee_usd: "Transaction fees ($)", ad_fee_usd: "Ad fee ($)", other_fee_usd: "Other eBay fees ($)",
  other_fees_usd: "Other fees ($)", shipping_labels_usd: "Shipping labels ($)", claims_usd: "Claims ($)",
  disputes_usd: "Payment disputes ($)", charges_usd: "Charges ($)", refunds_usd: "Refunds ($)", adjustment_usd: "Adjustment ($)",
  statements: "Monthly eBay charges", team: "Team",
  amount_usd: "Amount ($)", ref: "Payout ID / ref",
  refund_usd: "Refund ($)", return_inr: "Return cost (₹)", rate_cut_pct: "Rate cut (%)", on_date: "Date",
  settlement: "Holder settlement", refunds: "Refunds & returns", reports: "Reports", auto_rate: "Automatic $→₹ rate",
  late_after_days: "Late after (days)", late_alerts: "Late order alerts", photos: "Order photos", jewelry: "Jewelry details"
};

const norm = value => {
  if (value === undefined || value === "") return null;
  if (typeof value === "number") return value;
  if (value !== null && !Number.isNaN(Number(value)) && /^-?\d+(\.\d+)?$/.test(String(value))) return Number(value);
  return value;
};

// Fields whose value differs between `before` and `after` (only keys present in `after`).
function diff(before, after, nameOf = {}) {
  const changes = [];
  for (const key of Object.keys(after || {})) {
    if (!(key in LABELS)) continue;
    const from = norm(before?.[key]);
    const to = norm(after[key]);
    if (from === to) continue;
    changes.push({
      field: key,
      label: LABELS[key],
      from: nameOf[key]?.(before?.[key]) ?? from,
      to: nameOf[key]?.(after[key]) ?? to
    });
  }
  return changes;
}

function requestMeta(req) {
  if (!req) return {};
  return {
    ip: (req.ip || "").replace(/^::ffff:/, "") || null,
    user_agent: (req.get("user-agent") || "").slice(0, 300) || null
  };
}

async function logActivity(req, entry) {
  try {
    const { error } = await db.from("activity_log").insert({
      user_id: entry.userId || req?.user?.id,
      actor_email: entry.actorEmail !== undefined ? entry.actorEmail : req?.user?.email || null,
      action: entry.action,
      entity: entry.entity || null,
      entity_id: entry.entityId != null ? String(entry.entityId) : null,
      summary: String(entry.summary).slice(0, 500),
      changes: entry.changes?.length ? entry.changes : null,
      ...requestMeta(req)
    });
    if (error) console.error("Activity log failed:", error.message);
  } catch (err) {
    console.error("Activity log failed:", err.message);
  }
}

// Look up names for account / manufacturer ids so changes read nicely.
async function idNamers(userId) {
  const [accounts, makers] = await Promise.all([
    db.from("ebay_accounts").select("id, name").eq("user_id", userId),
    db.from("manufacturers").select("id, name").eq("user_id", userId)
  ]);
  const a = new Map((accounts.data || []).map(r => [r.id, r.name]));
  const m = new Map((makers.data || []).map(r => [r.id, r.name]));
  return {
    account_id: id => (id ? a.get(id) || "(deleted)" : null),
    manufacturer_id: id => (id ? m.get(id) || "(deleted)" : null)
  };
}

module.exports = { logActivity, diff, idNamers, LABELS };
