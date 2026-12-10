import { useState } from "react";
import { Plus, Factory, Pencil, Trash2, MessageCircle, Wallet } from "lucide-react";
import { api } from "../lib/api";
import { inr, shortDate, today, PAYMENT_MODES, whatsappLink } from "../lib/format";
import {
  Money, PageHeader, Modal, Field, Empty, Loading, ErrorBanner, StatusBadge, useLoad, useForm, useSubmit, pressable
} from "../components/ui";

const modeLabel = key => PAYMENT_MODES.find(m => m.key === key)?.label || key;

// WhatsApp text for a manufacturer's khata.
export function khataMessage(ledger) {
  const { manufacturer, totals, orders, payments } = ledger;
  const lines = [
    `Hello ${manufacturer.name},`,
    "",
    `Khata summary (${shortDate(new Date())})`,
    `Total work: ${totals.orders} order${totals.orders === 1 ? "" : "s"} – ${inr(totals.total_inr)}`,
    `Paid: ${inr(totals.paid_inr)}`,
    `Balance due: ${inr(totals.due_inr)}`
  ];
  if (orders.length) {
    lines.push("", "Orders:");
    for (const o of orders.slice(0, 15)) lines.push(`• ${shortDate(o.order_date)} – ${o.product_name} – ${inr(o.making_inr)}`);
    if (orders.length > 15) lines.push(`…and ${orders.length - 15} more`);
  }
  if (payments.length) {
    lines.push("", "Payments:");
    for (const p of payments.slice(0, 10)) lines.push(`• ${shortDate(p.paid_on)} – ${inr(p.amount_inr)} (${modeLabel(p.mode)})`);
    if (payments.length > 10) lines.push(`…and ${payments.length - 10} more`);
  }
  return lines.join("\n");
}

export default function Manufacturers() {
  const list = useLoad(() => api.manufacturers());
  const [editing, setEditing] = useState(null); // null | "new" | manufacturer
  const [open, setOpen] = useState(null);

  return (
    <>
      <PageHeader eyebrow="KHATA" title="Manufacturers">
        <button className="primary-btn small" onClick={() => setEditing("new")}><Plus size={16} /> Add manufacturer</button>
      </PageHeader>
      <ErrorBanner error={list.error} onRetry={list.reload} />

      {list.loading && !list.data ? <Loading /> :
        list.data?.length ? (
          <section className="card-grid">
            {list.data.map(m => (
              <article key={m.id} className="panel card clickable" {...pressable(() => setOpen(m), `Open khata of ${m.name}`)}>
                <div className="card-head">
                  <div><h3>{m.name}</h3><p className="muted">{m.phone || "No WhatsApp number"}</p></div>
                  <span className="subtle-tag">{m.orders} {m.orders === 1 ? "order" : "orders"}</span>
                </div>
                <dl className="mini-totals">
                  <div><dt>Total work</dt><dd><Money inr={m.total_inr} /></dd></div>
                  <div><dt>Paid</dt><dd><Money inr={m.paid_inr} /></dd></div>
                  <div><dt>Balance due</dt><dd className={m.due_inr > 0 ? "due" : "pos"}><Money inr={m.due_inr} /></dd></div>
                </dl>
              </article>
            ))}
          </section>
        ) : (
          <section className="panel">
            <Empty icon={Factory} title="No manufacturers yet" text="Add the people who make your products.">
              <button className="primary-btn small" onClick={() => setEditing("new")}><Plus size={16} /> Add manufacturer</button>
            </Empty>
          </section>
        )}

      {editing && (
        <ManufacturerForm
          manufacturer={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); list.reload(); }}
        />
      )}
      {open && (
        <Ledger
          manufacturer={open}
          onClose={() => { setOpen(null); list.reload(); }}
          onEdit={() => { setEditing(open); setOpen(null); }}
          onDeleted={() => { setOpen(null); list.reload(); }}
        />
      )}
    </>
  );
}

function ManufacturerForm({ manufacturer, onClose, onSaved }) {
  const { values, set } = useForm({ name: manufacturer?.name || "", phone: manufacturer?.phone || "" });
  const save = useSubmit();

  async function submit(event) {
    event.preventDefault();
    const result = await save.run(() =>
      manufacturer ? api.updateManufacturer(manufacturer.id, values) : api.createManufacturer(values));
    if (result) onSaved(result);
  }

  return (
    <Modal title={manufacturer ? "Edit manufacturer" : "Add manufacturer"} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Name *"><input value={values.name} onChange={set("name")} required autoFocus /></Field>
        <Field label="WhatsApp number" hint="10-digit Indian number, or with country code">
          <input value={values.phone} onChange={set("phone")} inputMode="tel" placeholder="98765 43210" />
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

function Ledger({ manufacturer, onClose, onEdit, onDeleted }) {
  const ledger = useLoad(() => api.ledger(manufacturer.id), [manufacturer.id]);
  const [paying, setPaying] = useState(false);
  const action = useSubmit();
  const data = ledger.data;

  async function removePayment(payment) {
    if (!window.confirm(`Delete payment of ${inr(payment.amount_inr)} on ${shortDate(payment.paid_on)}?`)) return;
    await action.run(() => api.deletePayment(manufacturer.id, payment.id));
    ledger.reload();
  }

  async function remove() {
    if (!window.confirm(`Delete ${manufacturer.name}?`)) return;
    const ok = await action.run(() => api.deleteManufacturer(manufacturer.id).then(() => true));
    if (ok) onDeleted();
  }

  return (
    <Modal title={`${manufacturer.name} – Khata`} onClose={onClose} wide>
      <ErrorBanner error={ledger.error || action.error} onRetry={ledger.reload} />
      {!data ? <Loading /> : (
        <>
          <div className="money-preview">
            <div><span>Orders</span><strong>{data.totals.orders}</strong></div>
            <div><span>Total work</span><strong><Money inr={data.totals.total_inr} /></strong></div>
            <div><span>Paid</span><strong><Money inr={data.totals.paid_inr} /></strong></div>
            <div className={data.totals.due_inr > 0 ? "due" : "pos"}><span>Balance due</span><strong><Money inr={data.totals.due_inr} /></strong></div>
          </div>

          <div className="row-gap wrap">
            <a className="wa-btn" href={whatsappLink(data.manufacturer.phone, khataMessage(data))} target="_blank" rel="noreferrer">
              <MessageCircle size={16} /> Send khata on WhatsApp
            </a>
            <button className="primary-btn small" onClick={() => setPaying(true)}><Wallet size={15} /> Add payment</button>
          </div>
          {!data.manufacturer.phone && <p className="field-hint">No number saved: WhatsApp will ask you to pick the contact.</p>}

          <div className="detail-grid">
            <section>
              <h4 className="form-section">Orders (work)</h4>
              {data.orders.length ? (
                <ul className="ledger-list">
                  {data.orders.map(o => (
                    <li key={o.id}>
                      <div><strong>{o.product_name}</strong><span>{shortDate(o.order_date)} · {o.ebay_accounts?.name}</span></div>
                      <StatusBadge status={o.status} />
                      <b><Money inr={o.making_inr} /></b>
                    </li>
                  ))}
                </ul>
              ) : <p className="muted">No orders assigned yet.</p>}
            </section>
            <section>
              <h4 className="form-section">Payments</h4>
              {data.payments.length ? (
                <ul className="ledger-list">
                  {data.payments.map(p => (
                    <li key={p.id}>
                      <div><strong><Money inr={p.amount_inr} inline /></strong><span>{shortDate(p.paid_on)} · {modeLabel(p.mode)}{p.note ? ` · ${p.note}` : ""}</span></div>
                      <button className="icon-btn" onClick={() => removePayment(p)} aria-label="Delete payment"><Trash2 size={15} /></button>
                    </li>
                  ))}
                </ul>
              ) : <p className="muted">No payments yet.</p>}
            </section>
          </div>
        </>
      )}

      <div className="form-actions spread">
        <button className="ghost-btn danger" onClick={remove} disabled={action.busy}><Trash2 size={15} /> Delete</button>
        <button className="ghost-btn" onClick={onEdit}><Pencil size={15} /> Edit details</button>
      </div>

      {paying && (
        <PaymentForm
          manufacturer={manufacturer}
          due={data?.totals.due_inr}
          onClose={() => setPaying(false)}
          onSaved={() => { setPaying(false); ledger.reload(); }}
        />
      )}
    </Modal>
  );
}

function PaymentForm({ manufacturer, due, onClose, onSaved }) {
  const { values, set } = useForm({ amount_inr: "", paid_on: today(), mode: "upi", note: "" });
  const save = useSubmit();

  async function submit(event) {
    event.preventDefault();
    const result = await save.run(() => api.addPayment(manufacturer.id, values));
    if (result) onSaved(result);
  }

  return (
    <Modal title={`Payment to ${manufacturer.name}`} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Amount (₹) *" hint={due > 0 ? `Balance due: ${inr(due)}` : undefined}>
          <input type="number" min="1" step="0.01" value={values.amount_inr} onChange={set("amount_inr")} required autoFocus />
        </Field>
        <div className="grid-2">
          <Field label="Date"><input type="date" value={values.paid_on} onChange={set("paid_on")} required /></Field>
          <Field label="Mode">
            <select value={values.mode} onChange={set("mode")}>
              {PAYMENT_MODES.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Note"><input value={values.note} onChange={set("note")} /></Field>
        <ErrorBanner error={save.error} />
        <div className="form-actions">
          <button type="button" className="ghost-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn small" disabled={save.busy}>{save.busy ? "Saving..." : "Save payment"}</button>
        </div>
      </form>
    </Modal>
  );
}
