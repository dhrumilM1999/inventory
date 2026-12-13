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

// wa.me link. 10-digit numbers are treated as Indian (+91).
export function whatsappLink(phone, text) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

// ---- Money book ----------------------------------------------------------------
// sign: +1 adds to profit, -1 takes off, 0 = money moving to/from your bank (not profit).
export const KINDS = [
  { key: "earned", label: "Earned", plural: "Earned", sign: 1, tone: "pos", color: "green",
    hint: "Money you made", categories: ["eBay earnings", "eBay credit", "Other income"] },
  { key: "charge", label: "Charge", plural: "Charges", sign: -1, tone: "neg", color: "red",
    hint: "Money taken off: fees, ads, refunds, bank cut",
    categories: ["eBay fees", "Ad fee", "Refund", "Shipping labels", "Other eBay fees", "Bank / Payoneer", "Other"] },
  { key: "investment", label: "Investment", plural: "Investment", sign: -1, tone: "neg", color: "orange",
    hint: "Money you spent: making, packing, stock",
    categories: ["Making", "Shipping", "Packing", "Stock", "Tools", "Other"] },
  { key: "received", label: "Received", plural: "Received", sign: 0, tone: "in", color: "blue",
    hint: "Payout that reached your bank", categories: ["Payout to bank"] },
  { key: "paid", label: "Paid", plural: "Paid", sign: 0, tone: "out", color: "indigo",
    hint: "Money you paid to the account holder", categories: ["Paid to holder"] }
];
export const kindInfo = key => KINDS.find(k => k.key === key) || KINDS[0];

const signOf = kind => { const s = kindInfo(kind).sign; return s > 0 ? "+" : s < 0 ? "−" : ""; };

// "+₹1,200" / "−₹1,200" / "₹1,200" for a line.
export function signedInr(entry) {
  return `${signOf(entry.kind)}${inr(entry.amount_inr)}`;
}

// Earned / charges totals: $ first, ₹ small under it. Falls back to ₹ when some lines were typed in ₹.
// key: "earned" | "charges". Returns { main, sub }.
export function totalMoney(t, key) {
  if (t?.usd_full?.[key]) return { main: usd(t[`${key}_usd`]), sub: inr(t[`${key}_inr`]) };
  return { main: inr(t?.[`${key}_inr`]), sub: null };
}

// Money that reached the bank: ₹ first, $ small under it (only when every payout was in $ and nothing was paid back).
export function receivedMoney(t) {
  const main = inr((t?.received_inr || 0) - (t?.paid_inr || 0));
  const sub = t?.usd_full?.received && !t.paid_inr && t.received_usd ? usd(t.received_usd) : null;
  return { main, sub };
}

// Ad fees are shown in $ only (they're charged in $). Totals and profit still count them in ₹.
export const isAdFee = category => /ad fee|promot/i.test(String(category || ""));
export const showUsdOnly = entry => isAdFee(entry.category) && entry.currency === "USD";

// What to show for one line: "−$4.20" for ad fees in $, otherwise ₹.
export const lineMoney = entry =>
  showUsdOnly(entry) ? `${signOf(entry.kind)}${usd(entry.amount)}` : signedInr(entry);

// Same for a category total from the server (amount_usd counts only when every line was in $).
export const categoryMoney = c =>
  isAdFee(c.category) && c.all_usd ? `${signOf(c.kind)}${usd(c.amount_usd)}` : `${signOf(c.kind)}${inr(c.amount_inr)}`;

// "Mon, 2 Dec" style heading for a day in the book.
export function dayHeading(value) {
  const date = new Date(`${value}T12:00:00`);
  const t = today();
  const y = new Date(Date.now() - 864e5).toLocaleDateString("en-CA");
  if (value === t) return "Today";
  if (value === y) return "Yesterday";
  return date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: value.slice(0, 4) === t.slice(0, 4) ? undefined : "numeric" });
}

// "38%" with no decimals above 10, one decimal below.
export const pct = (part, whole) => {
  if (!whole) return "—";
  const v = (part / whole) * 100;
  return `${v >= 10 ? Math.round(v) : v.toFixed(1)}%`;
};
