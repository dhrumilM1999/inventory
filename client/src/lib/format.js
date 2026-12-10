const usdFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const inrFormat = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export const usd = value => usdFormat.format(Number(value || 0));
export const inr = value => inrFormat.format(Math.round(Number(value || 0)));

// $→₹ rate used to show ₹ amounts in $. Set once settings load; components subscribe.
let usdRate = { rate: 85, live: false };
const rateListeners = new Set();
export const getRate = () => usdRate;
export function setRate(rate, live) {
  if (!(Number(rate) > 0)) return;
  usdRate = { rate: Number(rate), live: Boolean(live) };
  rateListeners.forEach(fn => fn());
}
export function subscribeRate(fn) { rateListeners.add(fn); return () => rateListeners.delete(fn); }
export const inrToUsd = value => usd(Number(value || 0) / usdRate.rate);

export function shortDate(value) {
  if (!value) return "";
  const date = typeof value === "string" && value.length === 10 ? new Date(`${value}T12:00:00`) : new Date(value);
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
export const thisMonth = () => today().slice(0, 7);

export function monthLabel(month) {
  const [year, mon] = month.split("-").map(Number);
  return new Date(year, mon - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function shiftMonth(month, delta) {
  const [year, mon] = month.split("-").map(Number);
  const date = new Date(year, mon - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

// Order pipeline, in order. "cancelled" sits outside the main flow.
export const STATUSES = [
  { key: "received", label: "Order received", short: "Received" },
  { key: "with_manufacturer", label: "With manufacturer", short: "Manufacturing" },
  { key: "ready", label: "Product ready", short: "Ready" },
  { key: "packed", label: "Packed / shipment done", short: "Packed" },
  { key: "shipped", label: "Parcel shipped", short: "Shipped" },
  { key: "delivered", label: "Delivered", short: "Delivered" }
];
export const CANCELLED = { key: "cancelled", label: "Cancelled", short: "Cancelled" };
export const statusInfo = key => STATUSES.find(s => s.key === key) || CANCELLED;
export const nextStatus = key => {
  const index = STATUSES.findIndex(s => s.key === key);
  return index >= 0 && index < STATUSES.length - 1 ? STATUSES[index + 1] : null;
};

export const PAYMENT_MODES = [
  { key: "upi", label: "UPI" },
  { key: "bank", label: "Bank transfer" },
  { key: "cash", label: "Cash" },
  { key: "other", label: "Other" }
];

// wa.me link. 10-digit numbers are treated as Indian (+91).
export function whatsappLink(phone, text) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

// ---- eBay order money, as on eBay's order page ------------------------------
// Order total - sales tax - retail delivery fees - transaction fees - ad fee - other = order earnings.
export const EBAY_PARTS = [
  { key: "order_total_usd", label: "Order total", hint: "What the buyer paid", placeholder: "248.71" },
  { key: "tax_usd", label: "Sales tax", hint: "eBay collected from buyer", minus: true, placeholder: "18.40" },
  { key: "delivery_fee_usd", label: "Retail delivery fees", hint: "eBay collected from buyer", minus: true, placeholder: "0.31" },
  { key: "transaction_fee_usd", label: "Transaction fees", minus: true, placeholder: "36.96" },
  { key: "ad_fee_usd", label: "Ad fee", hint: "Ad Fee General / Promoted listing", minus: true, placeholder: "34.82" },
  { key: "other_fee_usd", label: "Other eBay fees", hint: "Anything else on the order", minus: true, placeholder: "0" }
];
export function orderEarnings(values) {
  const n = key => Number(values?.[key] || 0);
  const sale = n("order_total_usd") - n("tax_usd") - n("delivery_fee_usd");
  const fees = n("transaction_fee_usd") + n("ad_fee_usd") + n("other_fee_usd");
  return { sale, fees, earnings: sale - fees };
}

// ---- Optional feature: late order alerts --------------------------------
const DAY = 864e5;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Why an open order needs attention, or null.
// late  – eBay ship-by date has passed
// soon  – ship-by date is today or within 2 days
// stuck – sitting at the same step for `lateAfterDays` days or more
export function lateInfo(order, lateAfterDays = 7) {
  if (!order || ["shipped", "delivered", "cancelled"].includes(order.status)) return null;
  if (order.ship_by_date) {
    const left = Math.round((new Date(`${order.ship_by_date}T12:00:00`) - new Date(`${today()}T12:00:00`)) / DAY);
    if (left < 0) return { level: "late", short: `Ship-by passed ${-left}d`, text: `Ship-by date ${shortDate(order.ship_by_date)} passed ${plural(-left, "day")} ago` };
    if (left <= 2) return { level: "soon", short: left === 0 ? "Ship today" : `Ship in ${left}d`, text: `Must ship by ${shortDate(order.ship_by_date)}` };
  }
  const since = order[`${order.status}_at`] || order.received_at;
  if (since) {
    const days = Math.floor((Date.now() - new Date(since)) / DAY);
    if (days >= lateAfterDays) {
      const step = statusInfo(order.status);
      return { level: "stuck", short: `${days}d ${step.short.toLowerCase()}`, text: `${step.label} for ${plural(days, "day")}` };
    }
  }
  return null;
}

// ---- Optional feature: jewelry details ----------------------------------
export const SPEC_FIELDS = [
  { key: "metal", label: "Metal", placeholder: "14k White gold", options: ["10k Yellow gold", "10k White gold", "14k Yellow gold", "14k White gold", "14k Rose gold", "18k Yellow gold", "18k White gold", "18k Rose gold", "Platinum", "925 Silver"] },
  { key: "carat", label: "Carat", placeholder: "4 ct" },
  { key: "shape", label: "Shape", placeholder: "Round", options: ["Round", "Oval", "Princess", "Cushion", "Emerald", "Pear", "Marquise", "Radiant", "Asscher", "Heart"] },
  { key: "ring_size", label: "Ring size", placeholder: "US 7" },
  { key: "stone", label: "Stone / quality", placeholder: "Lab diamond, F VS1", span: 2 }
];

export const specsLine = order =>
  SPEC_FIELDS.map(f => order?.[f.key]).filter(Boolean).join(" · ");

// WhatsApp text for the manufacturer: what to make (no prices, no customer details).
export function manufacturerMessage(order, { withShipBy } = {}) {
  const lines = [
    `Hello ${order.manufacturers?.name || ""},`.replace(" ,", ","),
    "",
    `New work: ${order.product_name}`
  ];
  if (order.ebay_order_no) lines.push(`Order: #${order.ebay_order_no}`);
  for (const f of SPEC_FIELDS) if (order[f.key]) lines.push(`${f.label}: ${order[f.key]}`);
  if (withShipBy && order.ship_by_date) lines.push(`Needed before: ${shortDate(order.ship_by_date)}`);
  return lines.join("\n");
}
