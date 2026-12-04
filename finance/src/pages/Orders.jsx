// Orders come in from the Orders app; here you only enter the money (payout, rate, ₹ costs).
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardList, Pencil, Search, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { usd, inr, shortDate, today, thisMonth, monthLabel, shiftMonth, EBAY_PARTS, orderEarnings } from "../lib/format";
import { PageHeader, Modal, Field, Empty, Loading, ErrorBanner, useLoad, useForm, useSubmit, pressable } from "../components/ui";

const COSTS = [
  { key: "making_inr", label: "Making (₹)" },
  { key: "shipping_inr", label: "Shipping (₹)" },
  { key: "packing_inr", label: "Packing (₹)" },
  { key: "other_inr", label: "Other (₹)" },
  { key: "return_inr", label: "Return cost (₹)" }
];

export default function Orders({ settings }) {
  const [month, setMonth] = useState(thisMonth());
  const [allMonths, setAllMonths] = useState(true);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [accountId, setAccountId] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const accounts = useLoad(() => api.accounts());
  const list = useLoad(() => api.orders({ month: allMonths ? undefined : month, account_id: accountId || undefined, q: search || undefined }),
    [month, allMonths, accountId, search]);
  const [editing, setEditing] = useState(null); // null | order
  // An active order with no $ yet still needs its money entered.
  const needsMoney = o => o.status !== "cancelled" && !(Number(o.sale_usd) > 0);
  const shown = (list.data || []).filter(o => !pendingOnly || needsMoney(o));
  const pending = (list.data || []).filter(needsMoney).length;

  const totals = useMemo(() => {
    const live = (list.data || []).filter(o => o.status !== "cancelled");
    return {
      orders: live.length,
      net_usd: live.reduce((s, o) => s + o.net_usd, 0),
      profit_inr: live.reduce((s, o) => s + o.profit_inr, 0)
    };
  }, [list.data]);

  return (
    <>
      <PageHeader eyebrow="HISAB" title="Orders" />
      <p className="muted fin-note">Orders come from the Orders app on their own. Tap one to enter its money.</p>
      <ErrorBanner error={list.error || accounts.error} onRetry={list.reload} />

      <section className="toolbar">
        {!allMonths && (
          <div className="month-switch">
            <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
            <strong>{monthLabel(month)}</strong>
            <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month"><ChevronRight size={18} /></button>
          </div>
        )}
        <button className={`chip ${allMonths ? "on" : ""}`} onClick={() => setAllMonths(v => !v)}>All months</button>
        <button className={`chip ${pendingOnly ? "on" : ""}`} onClick={() => setPendingOnly(v => !v)}>Money not entered{pending ? ` (${pending})` : ""}</button>
        <select value={accountId} onChange={e => setAccountId(e.target.value)} aria-label="eBay account">
          <option value="">All accounts</option>
          {(accounts.data || []).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <form className="search" onSubmit={e => { e.preventDefault(); setSearch(q.trim()); }}>
          <Search size={16} />
          <input value={q} onChange={e => setQ(e.target.value)} onBlur={() => setSearch(q.trim())} placeholder="Product or order no." aria-label="Search" />
        </form>
      </section>

      {list.data && (
        <p className="muted fin-summary">
          {totals.orders} order{totals.orders === 1 ? "" : "s"} · payout {usd(totals.net_usd)} · profit <b>{inr(totals.profit_inr)}</b>
        </p>
      )}

      {list.loading && !list.data ? <Loading /> : shown.length ? (
        <ul className="fin-orders">
          {shown.map(o => (
            <li key={o.id} className={o.status === "cancelled" ? "cancelled" : ""} {...pressable(() => setEditing(o), `Edit ${o.product_name}`)}>
              <div>
                <strong>{o.product_name}</strong>
                <span>{shortDate(o.order_date)} · {o.fin_accounts?.name}{o.ebay_order_no ? ` · #${o.ebay_order_no}` : ""}{o.status === "cancelled" ? " · Cancelled" : ""}</span>
              </div>
              {needsMoney(o) ? (
                <span className="fin-pending">Enter money</span>
              ) : (
                <div className="fin-money">
                  <b>{usd(o.net_usd)}</b>
                  <span className={o.profit_inr < 0 ? "neg" : "pos"}>{inr(o.profit_inr)}</span>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : list.data ? <section className="panel"><Empty icon={ClipboardList} title="No orders" text={pendingOnly ? "Every order has its money entered." : "Change the month or filters. New orders come from the Orders app."} /></section> : null}

      {editing && (
        <OrderForm order={editing} accounts={accounts.data || []} rate={settings?.usd_inr_rate || 85}
          simple={!!settings?.simple_entry}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
      )}
    </>
  );
}

// eBay deductions shown in the full breakdown; simple entry hides them.
const DEDUCTIONS = ["tax_usd", "delivery_fee_usd", "transaction_fee_usd", "ad_fee_usd", "other_fee_usd"];

function OrderForm({ order, accounts, rate, simple, onClose, onSaved }) {
  const blank = v => (Number(v) ? v : "");
  // Simple entry: one "order earnings" field. An order saved with a breakdown keeps showing it.
  const oneField = simple && !DEDUCTIONS.some(k => Number(order?.[k]) > 0);
  // Linked orders take their details and making cost from the Orders app.
  const locked = Boolean(order?.linked);
  const { values, set } = useForm({
    account_id: order?.account_id || accounts[0]?.id || "",
    product_name: order?.product_name || "",
    ebay_order_no: order?.ebay_order_no || "",
    order_date: order?.order_date || today(),
    status: order?.status || "active",
    ...Object.fromEntries(EBAY_PARTS.map(p => [p.key, blank(order?.[p.key])])),
    refund_usd: blank(order?.refund_usd),
    usd_inr_rate: order?.usd_inr_rate ?? rate,
    ...Object.fromEntries(COSTS.map(c => [c.key, blank(order?.[c.key])])),
    notes: order?.notes || "",
    earnings_usd: blank(order ? Number(order.sale_usd) - Number(order.fee_usd) : "")
  });
  const save = useSubmit();
  const remove = useSubmit();
  const n = key => Number(values[key] || 0);
  const netUsd = (oneField ? n("earnings_usd") : orderEarnings(values).earnings) - n("refund_usd");
  const costs = COSTS.reduce((s, c) => s + n(c.key), 0);
  const profit = netUsd * n("usd_inr_rate") - costs;

  async function submit(event) {
    event.preventDefault();
    const { earnings_usd, ...rest } = values;
    // One field: the earnings become the order total, with no eBay deductions.
    const body = oneField
      ? { ...rest, order_total_usd: earnings_usd, ...Object.fromEntries(DEDUCTIONS.map(k => [k, 0])) }
      : rest;
    const result = await save.run(() => (order ? api.updateOrder(order.id, body) : api.createOrder(body)));
    if (result) onSaved();
  }
  async function del() {
    if (!window.confirm(`Delete "${order.product_name}" from Hisab? This can't be undone.`)) return;
    const ok = await remove.run(() => api.deleteOrder(order.id).then(() => true));
    if (ok) onSaved();
  }

  return (
    <Modal title={order ? "Edit order" : "Add order"} onClose={onClose} wide>
      <form onSubmit={submit} className="form">
        <div className="grid-2">
          <Field label="Product *" span={2}><input value={values.product_name} onChange={set("product_name")} required disabled={locked} /></Field>
          <Field label="eBay account *">
            <select value={values.account_id} onChange={set("account_id")} required disabled={locked}>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label="eBay order no."><input value={values.ebay_order_no} onChange={set("ebay_order_no")} disabled={locked} /></Field>
          <Field label="Order date"><input type="date" value={values.order_date} onChange={set("order_date")} required disabled={locked} /></Field>
          <Field label="Status">
            <select value={values.status} onChange={set("status")} disabled={locked}>
              <option value="active">Active</option>
              <option value="cancelled">Cancelled (not counted)</option>
            </select>
          </Field>
        </div>
        {locked && <p className="field-hint">Product, account, date, status and making cost come from the Orders app. Change them there.</p>}

        <h4 className="form-section">eBay money ($){!oneField && <span className="optional"> as on the eBay order page</span>}</h4>
        <div className="grid-3">
          {oneField ? (
            <Field label="Order earnings ($) *" hint="What eBay shows as order earnings">
              <input type="number" step="0.01" min="0" value={values.earnings_usd} onChange={set("earnings_usd")} required
                placeholder="1783.33" inputMode="decimal" autoFocus />
            </Field>
          ) : EBAY_PARTS.map(p => (
            <Field key={p.key} label={`${p.minus ? "− " : ""}${p.label}`} hint={p.hint}>
              <input type="number" step="0.01" min="0" value={values[p.key]} onChange={set(p.key)} placeholder={p.placeholder} inputMode="decimal" />
            </Field>
          ))}
          {(!oneField || Number(values.refund_usd) > 0) && (
            <Field label="− Refund to buyer ($)">
              <input type="number" step="0.01" min="0" value={values.refund_usd} onChange={set("refund_usd")} placeholder="0" inputMode="decimal" />
            </Field>
          )}
          <Field label="$ → ₹ rate">
            <input type="number" step="0.0001" min="0.0001" value={values.usd_inr_rate} onChange={set("usd_inr_rate")} required inputMode="decimal" />
          </Field>
        </div>
        {!oneField && <p className="earnings-line">Payout <b>{usd(netUsd)}</b> ≈ {inr(netUsd * n("usd_inr_rate"))}</p>}

        <h4 className="form-section">Costs (₹)</h4>
        <div className="grid-3">
          {COSTS.map(c => (
            <Field key={c.key} label={c.label}>
              <input type="number" step="0.01" min="0" value={values[c.key]} onChange={set(c.key)} placeholder="0" inputMode="decimal"
                disabled={locked && c.key === "making_inr"} />
            </Field>
          ))}
        </div>
        <Field label="Notes"><textarea rows={2} value={values.notes} onChange={set("notes")} /></Field>

        <div className="money-preview">
          <div><span>Payout (₹)</span><strong>{inr(netUsd * n("usd_inr_rate"))}</strong></div>
          <div><span>Costs (₹)</span><strong>{inr(costs)}</strong></div>
          <div><span>Profit (₹)</span><strong className={profit < 0 ? "neg" : "pos"}>{inr(profit)}</strong></div>
        </div>
        <ErrorBanner error={save.error || remove.error} />
        <div className="form-actions">
          {order && !locked && <button type="button" className="ghost-btn danger" onClick={del} disabled={remove.busy}><Trash2 size={14} /> Delete</button>}
          <button type="button" className="ghost-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn small" disabled={save.busy}>{save.busy ? "Saving..." : order ? <><Pencil size={14} /> Save</> : "Add order"}</button>
        </div>
      </form>
    </Modal>
  );
}
