import { useState } from "react";
import { Plus, Store, Pencil, Trash2, MessageCircle, ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "../lib/api";
import { usd, inr, shortDate, thisMonth, monthLabel, shiftMonth, whatsappLink } from "../lib/format";
import {
  PageHeader, Modal, Field, Empty, Loading, ErrorBanner, StatusBadge, useLoad, useForm, useSubmit, pressable
} from "../components/ui";

// WhatsApp text for an account holder: payout in $ and costs in ₹ (no profit).
export function accountMessage(report) {
  const { account, month, totals, orders } = report;
  const active = orders.filter(o => o.status !== "cancelled");
  const lines = [
    `Hello${account.holder_name ? ` ${account.holder_name}` : ""},`,
    "",
    `eBay account: ${account.name}`,
    `Month: ${monthLabel(month)}`,
    "",
    `Orders: ${totals.orders}`,
    `Sales: ${usd(totals.sale_usd)}`,
    `eBay fees: ${usd(totals.fee_usd)}`,
    `Payout: ${usd(totals.net_usd)}`,
    "",
    "Expenses:",
    `Making: ${inr(totals.making_inr)}`,
    `Shipping: ${inr(totals.shipping_inr)}`,
    `Packing: ${inr(totals.packing_inr)}`
  ];
  if (totals.other_inr) lines.push(`Other: ${inr(totals.other_inr)}`);
  lines.push(`Total expenses: ${inr(totals.cost_inr)}`);
  if (active.length) {
    lines.push("", "Order details:");
    for (const o of active.slice(0, 20)) {
      lines.push(`• ${shortDate(o.order_date)} – ${o.product_name}${o.ebay_order_no ? ` (#${o.ebay_order_no})` : ""} – payout ${usd(o.net_usd)}, making ${inr(o.making_inr)}, shipping ${inr(o.shipping_inr)}`);
    }
    if (active.length > 20) lines.push(`…and ${active.length - 20} more`);
  }
  return lines.join("\n");
}

export default function Accounts() {
  const list = useLoad(() => api.accounts());
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(null);

  return (
    <>
      <PageHeader eyebrow="EBAY" title="eBay accounts">
        <button className="primary-btn small" onClick={() => setEditing("new")}><Plus size={16} /> Add account</button>
      </PageHeader>
      <ErrorBanner error={list.error} onRetry={list.reload} />

      {list.loading && !list.data ? <Loading /> :
        list.data?.length ? (
          <section className="card-grid">
            {list.data.map(a => (
              <article key={a.id} className="panel card clickable" {...pressable(() => setOpen(a), `Open ${a.name}`)}>
                <div className="card-head">
                  <div><h3>{a.name}</h3><p className="muted">{a.holder_name || "No holder name"}{a.holder_phone ? ` · ${a.holder_phone}` : ""}</p></div>
                  <Store size={18} className="faint" />
                </div>
                <p className="muted">Open to see the monthly report and send it on WhatsApp.</p>
              </article>
            ))}
          </section>
        ) : (
          <section className="panel">
            <Empty icon={Store} title="No eBay accounts yet" text="Add each eBay account you manage, with its holder's WhatsApp number.">
              <button className="primary-btn small" onClick={() => setEditing("new")}><Plus size={16} /> Add account</button>
            </Empty>
          </section>
        )}

      {editing && (
        <AccountForm
          account={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); list.reload(); }}
        />
      )}
      {open && (
        <Report
          account={open}
          onClose={() => setOpen(null)}
          onEdit={() => { setEditing(open); setOpen(null); }}
          onDeleted={() => { setOpen(null); list.reload(); }}
        />
      )}
    </>
  );
}

function AccountForm({ account, onClose, onSaved }) {
  const { values, set } = useForm({
    name: account?.name || "", holder_name: account?.holder_name || "", holder_phone: account?.holder_phone || ""
  });
  const save = useSubmit();

  async function submit(event) {
    event.preventDefault();
    const result = await save.run(() => account ? api.updateAccount(account.id, values) : api.createAccount(values));
    if (result) onSaved(result);
  }

  return (
    <Modal title={account ? "Edit eBay account" : "Add eBay account"} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Account name *" hint="eBay username or a name you recognise">
          <input value={values.name} onChange={set("name")} required autoFocus />
        </Field>
        <Field label="Account holder name"><input value={values.holder_name} onChange={set("holder_name")} /></Field>
        <Field label="Holder's WhatsApp number" hint="10-digit Indian number, or with country code">
          <input value={values.holder_phone} onChange={set("holder_phone")} inputMode="tel" />
        </Field>
        <ErrorBanner error={save.error} />
        <div className="form-actions">
          <button type="button" className="ghost-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn small" disabled={save.busy}>{save.busy ? "Saving..." : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

function Report({ account, onClose, onEdit, onDeleted }) {
  const [month, setMonth] = useState(thisMonth());
  const report = useLoad(() => api.accountReport(account.id, month), [account.id, month]);
  const action = useSubmit();
  const data = report.data;

  async function remove() {
    if (!window.confirm(`Delete account "${account.name}"? Accounts with orders can't be deleted.`)) return;
    const ok = await action.run(() => api.deleteAccount(account.id).then(() => true));
    if (ok) onDeleted();
  }

  return (
    <Modal title={account.name} onClose={onClose} wide>
      <div className="month-switch">
        <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
        <strong>{monthLabel(month)}</strong>
        <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month"><ChevronRight size={18} /></button>
      </div>

      <ErrorBanner error={report.error || action.error} onRetry={report.reload} />
      {!data || report.loading ? <Loading /> : (
        <>
          <div className="money-preview">
            <div><span>Orders</span><strong>{data.totals.orders}</strong></div>
            <div><span>Sales</span><strong>{usd(data.totals.sale_usd)}</strong></div>
            <div><span>eBay fees</span><strong>{usd(data.totals.fee_usd)}</strong></div>
            <div><span>Payout</span><strong>{usd(data.totals.net_usd)}</strong></div>
          </div>
          <div className="money-preview">
            <div><span>Making</span><strong>{inr(data.totals.making_inr)}</strong></div>
            <div><span>Shipping</span><strong>{inr(data.totals.shipping_inr)}</strong></div>
            <div><span>Packing + other</span><strong>{inr(data.totals.packing_inr + data.totals.other_inr)}</strong></div>
            <div><span>Total expenses</span><strong>{inr(data.totals.cost_inr)}</strong></div>
          </div>

          <div className="row-gap wrap">
            <a className="wa-btn" href={whatsappLink(account.holder_phone, accountMessage(data))} target="_blank" rel="noreferrer">
              <MessageCircle size={16} /> Send report on WhatsApp
            </a>
            <span className="field-hint">The message shows payout in $ and expenses only — not your profit.</span>
          </div>

          <h4 className="form-section">Orders this month</h4>
          {data.orders.length ? (
            <ul className="ledger-list">
              {data.orders.map(o => (
                <li key={o.id}>
                  <div><strong>{o.product_name}</strong><span>{shortDate(o.order_date)}{o.ebay_order_no ? ` · #${o.ebay_order_no}` : ""}{o.manufacturers?.name ? ` · ${o.manufacturers.name}` : ""}</span></div>
                  <StatusBadge status={o.status} />
                  <b>{usd(o.net_usd)}</b>
                </li>
              ))}
            </ul>
          ) : <p className="muted">No orders in this month.</p>}
        </>
      )}

      <div className="form-actions spread">
        <button className="ghost-btn danger" onClick={remove} disabled={action.busy}><Trash2 size={15} /> Delete</button>
        <button className="ghost-btn" onClick={onEdit}><Pencil size={15} /> Edit details</button>
      </div>
    </Modal>
  );
}
