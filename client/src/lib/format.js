const usdFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const inrFormat = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export const usd = value => usdFormat.format(Number(value || 0));
export const inr = value => inrFormat.format(Math.round(Number(value || 0)));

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
