// Monthly eBay statement charges (optional feature): charges on eBay's
// financial statement that are not tied to one order, for one account and month.
import { useState } from "react";
import { FileText, Pencil, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { usd, inr, monthLabel } from "../lib/format";
import { Modal, Field, ErrorBanner, useForm, useSubmit } from "./ui";

export const STATEMENT_LINES = [
  { key: "other_fees_usd", label: "Other fees", hint: "e.g. store subscription, ad fees not on an order" },
  { key: "shipping_labels_usd", label: "Shipping labels" },
  { key: "claims_usd", label: "Claims" },
  { key: "disputes_usd", label: "Payment disputes" },
  { key: "charges_usd", label: "Charges" },
  { key: "refunds_usd", label: "Refunds not entered on orders", hint: "Leave 0 if refunds are already on the orders" }
];

export function StatementCard({ account, month, statement, rate, onChanged }) {
  const [editing, setEditing] = useState(false);
  const action = useSubmit();

  async function remove() {
    if (!window.confirm(`Remove eBay charges for ${monthLabel(month)}?`)) return;
    const ok = await action.run(() => api.deleteStatement(account.id, month).then(() => true));
    if (ok) onChanged();
  }

  return (
    <section className="statement-card">
      <div className="statement-head">
        <div>
          <strong><FileText size={15} /> eBay statement charges</strong>
          <span>Charges from eBay's monthly financial statement that are not on one order.</span>
        </div>
        {statement ? (
          <div className="row-gap">
            <button className="ghost-btn" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>
            <button className="icon-btn" onClick={remove} aria-label="Remove charges" disabled={action.busy}><Trash2 size={15} /></button>
          </div>
        ) : (
          <button className="ghost-btn" onClick={() => setEditing(true)}>Add charges</button>
        )}
      </div>
      {statement && (
        <dl className="money-list">
          {STATEMENT_LINES.filter(l => Number(statement[l.key])).map(l => (
            <FragmentRow key={l.key} label={l.label} value={`− ${usd(statement[l.key])}`} />
          ))}
          {Number(statement.adjustment_usd) !== 0 && (
            <FragmentRow label="Adjustment" value={`${Number(statement.adjustment_usd) > 0 ? "+" : "−"} ${usd(Math.abs(statement.adjustment_usd))}`} />
          )}
          <dt className="strong">Total off payout</dt>
          <dd className="strong">{usd(statement.charges_total_usd)} · {inr(statement.charges_total_inr)}</dd>
        </dl>
      )}
      <ErrorBanner error={action.error} />
      {editing && (
        <StatementForm account={account} month={month} statement={statement} rate={rate}
          onClose={() => setEditing(false)} onSaved={() => { setEditing(false); onChanged(); }} />
      )}
    </section>
  );
}

function FragmentRow({ label, value }) {
  return <><dt>{label}</dt><dd>{value}</dd></>;
}

function StatementForm({ account, month, statement, rate, onClose, onSaved }) {
  const { values, set } = useForm({
    ...Object.fromEntries(STATEMENT_LINES.map(l => [l.key, Number(statement?.[l.key]) ? statement[l.key] : ""])),
    adjustment_usd: Number(statement?.adjustment_usd) ? statement.adjustment_usd : "",
    usd_inr_rate: statement?.usd_inr_rate ?? rate,
    note: statement?.note || ""
  });
  const save = useSubmit();
  const n = key => Number(values[key] || 0);
  const totalUsd = STATEMENT_LINES.reduce((sum, l) => sum + n(l.key), 0) - n("adjustment_usd");

  async function submit(event) {
    event.preventDefault();
    const result = await save.run(() => api.saveStatement(account.id, { ...values, month }));
    if (result) onSaved(result);
  }

  return (
    <Modal title={`eBay charges · ${monthLabel(month)}`} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <p className="field-hint">Copy from eBay → Payments → Reports → Financial statement for {account.name}. Enter charges as positive numbers.</p>
        <div className="grid-2">
          {STATEMENT_LINES.map(l => (
            <Field key={l.key} label={`${l.label} ($)`} hint={l.hint}>
              <input type="number" step="0.01" min="0" value={values[l.key]} onChange={set(l.key)} placeholder="0" inputMode="decimal" />
            </Field>
          ))}
          <Field label="Adjustment ($)" hint="Credit from eBay: positive. Deduction: negative.">
            <input type="number" step="0.01" value={values.adjustment_usd} onChange={set("adjustment_usd")} placeholder="0" />
          </Field>
          <Field label="$ → ₹ rate">
            <input type="number" step="0.0001" min="0.0001" value={values.usd_inr_rate} onChange={set("usd_inr_rate")} required />
          </Field>
        </div>
        <Field label="Note"><input value={values.note} onChange={set("note")} placeholder="Statement number, anything to remember" /></Field>
        <div className="money-preview">
          <div><span>Off payout ($)</span><strong>{usd(totalUsd)}</strong></div>
          <div><span>Off profit (₹)</span><strong>{inr(totalUsd * n("usd_inr_rate"))}</strong></div>
        </div>
        <ErrorBanner error={save.error} />
        <div className="form-actions">
          <button type="button" className="ghost-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn small" disabled={save.busy}>{save.busy ? "Saving..." : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}
