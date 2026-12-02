// Holder settlement (optional feature): money between you and an eBay account holder.
import { useState } from "react";
import { MessageCircle, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { inr, usd, shortDate, today, whatsappLink } from "../lib/format";
import { Modal, Field, Loading, ErrorBanner, useLoad, useForm, useSubmit } from "./ui";

export const ENTRY_TYPES = [
  { key: "received", label: "Money received", sign: "−", hint: "eBay payout that reached your bank / Payoneer, or money the holder sent you" },
  { key: "kept", label: "Holder kept (share)", sign: "−", hint: "Their share or commission they kept" },
  { key: "paid", label: "I paid holder", sign: "+", hint: "Money you sent to the holder" }
];
const typeLabel = key => ENTRY_TYPES.find(t => t.key === key)?.label || key;

// "Holder still has to send you" (positive) or "You owe the holder" (negative).
export function balanceText(due) {
  if (Math.abs(due) < 1) return "Settled";
  return due > 0 ? `Holder to send you ${inr(due)}` : `You owe holder ${inr(-due)}`;
}

export function settlementMessage({ account, totals, entries }) {
  const lines = [
    `Hello${account.holder_name ? ` ${account.holder_name}` : ""},`,
    "",
    `Account: ${account.name} – settlement (${shortDate(new Date())})`,
    `Payout from eBay (approx. in ₹): ${inr(totals.payout_inr)}`,
    `Received: ${inr(totals.received_inr)}`
  ];
  if (totals.kept_inr) lines.push(`Your share kept: ${inr(totals.kept_inr)}`);
  if (totals.paid_inr) lines.push(`I sent you: ${inr(totals.paid_inr)}`);
  lines.push(totals.due_inr >= 0 ? `Balance to send: ${inr(totals.due_inr)}` : `I owe you: ${inr(-totals.due_inr)}`);
  if (entries.length) {
    lines.push("", "Last entries:");
    for (const e of entries.slice(0, 10)) lines.push(`• ${shortDate(e.on_date)} – ${typeLabel(e.type)} ${inr(e.amount_inr)}${e.amount_usd ? ` (${usd(e.amount_usd)})` : ""}${e.note ? ` (${e.note})` : ""}`);
  }
  return lines.join("\n");
}

export function SettlementModal({ account, rate, onClose, onChanged }) {
  const ledger = useLoad(() => api.settlement(account.id), [account.id]);
  const [adding, setAdding] = useState(false);
  const action = useSubmit();
  const data = ledger.data;

  async function remove(entry) {
    if (!window.confirm(`Delete this entry (${typeLabel(entry.type)} ${inr(entry.amount_inr)})?`)) return;
    const result = await action.run(() => api.deleteSettlement(account.id, entry.id));
    if (result) { ledger.setData(result); onChanged?.(); }
  }

  return (
    <Modal title={`Settlement · ${account.name}`} onClose={onClose} wide>
      <ErrorBanner error={ledger.error || action.error} onRetry={ledger.reload} />
      {!data ? <Loading /> : (
        <>
          <div className="money-preview">
            <div><span>Payout (₹, approx.)</span><strong>{inr(data.totals.payout_inr)}</strong></div>
            <div><span>Money received</span><strong>{inr(data.totals.received_inr)}</strong></div>
            <div><span>Holder kept (share)</span><strong>{inr(data.totals.kept_inr)}</strong></div>
            <div><span>I paid holder</span><strong>{inr(data.totals.paid_inr)}</strong></div>
          </div>
          <div className={`big-number ${data.totals.due_inr > 0 ? "due" : ""}`}>{balanceText(data.totals.due_inr)}</div>
          <p className="field-hint">Payout is worked out from each order's $ payout × its rate, so the bank amount can differ a little.</p>

          <div className="row-gap wrap">
            <button className="primary-btn small" onClick={() => setAdding(true)}><Plus size={15} /> Add entry</button>
            <a className="wa-btn" href={whatsappLink(account.holder_phone, settlementMessage(data))} target="_blank" rel="noreferrer">
              <MessageCircle size={16} /> Send on WhatsApp
            </a>
          </div>

          <h4 className="form-section">Entries</h4>
          {data.entries.length ? (
            <ul className="ledger-list">
              {data.entries.map(e => (
                <li key={e.id}>
                  <div>
                    <strong>{typeLabel(e.type)}</strong>
                    <span>{shortDate(e.on_date)}{e.ref ? ` · ID ${e.ref}` : ""}{e.note ? ` · ${e.note}` : ""}</span>
                  </div>
                  <b>{inr(e.amount_inr)}{e.amount_usd ? <small className="ledger-usd">{usd(e.amount_usd)} × {Number(e.usd_inr_rate)}</small> : null}</b>
                  <button className="icon-btn" onClick={() => remove(e)} aria-label="Delete entry" disabled={action.busy}><Trash2 size={15} /></button>
                </li>
              ))}
            </ul>
          ) : <p className="muted">No entries yet. Add each eBay payout that reaches your bank, money the holder sends you, or their share.</p>}
        </>
      )}
      {adding && (
        <EntryForm account={account} rate={rate} onClose={() => setAdding(false)}
          onSaved={result => { setAdding(false); ledger.setData(result); onChanged?.(); }} />
      )}
    </Modal>
  );
}

function EntryForm({ account, rate, onClose, onSaved }) {
  const { values, set } = useForm({
    type: "received", currency: "usd", amount_inr: "", amount_usd: "", usd_inr_rate: rate || 85, ref: "", on_date: today(), note: ""
  });
  const save = useSubmit();
  const type = ENTRY_TYPES.find(t => t.key === values.type);
  const inUsd = values.currency === "usd";
  const inrFromUsd = Number(values.amount_usd || 0) * Number(values.usd_inr_rate || 0);

  async function submit(event) {
    event.preventDefault();
    const { currency, ...rest } = values;
    const body = inUsd
      ? { ...rest, amount_inr: "" }
      : { ...rest, amount_usd: "", usd_inr_rate: "" };
    const result = await save.run(() => api.addSettlement(account.id, body));
    if (result) onSaved(result);
  }

  return (
    <Modal title="Add settlement entry" onClose={onClose}>
      <form onSubmit={submit} className="form">
        <div className="chips">
          {ENTRY_TYPES.map(t => (
            <button type="button" key={t.key} className={`chip ${values.type === t.key ? "on" : ""}`} onClick={() => set("type")(t.key)}>{t.label}</button>
          ))}
        </div>
        <p className="field-hint">{type.hint}</p>
        <div className="chips" role="group" aria-label="Currency">
          <button type="button" className={`chip ${inUsd ? "on" : ""}`} onClick={() => set("currency")("usd")}>In $ (eBay payout)</button>
          <button type="button" className={`chip ${!inUsd ? "on" : ""}`} onClick={() => set("currency")("inr")}>In ₹</button>
        </div>
        <div className="grid-2">
          {inUsd ? (
            <>
              <Field label="Amount ($) *">
                <input type="number" step="0.01" min="0.01" value={values.amount_usd} onChange={set("amount_usd")} required inputMode="decimal" autoFocus placeholder="193.09" />
              </Field>
              <Field label="$ → ₹ rate *" hint={`= ${inr(inrFromUsd)}`}>
                <input type="number" step="0.0001" min="0.0001" value={values.usd_inr_rate} onChange={set("usd_inr_rate")} required inputMode="decimal" />
              </Field>
            </>
          ) : (
            <Field label="Amount (₹) *">
              <input type="number" step="0.01" min="0.01" value={values.amount_inr} onChange={set("amount_inr")} required inputMode="decimal" autoFocus />
            </Field>
          )}
          <Field label="Date"><input type="date" value={values.on_date} onChange={set("on_date")} required /></Field>
          <Field label="Payout ID / ref" hint="eBay payout ID, UPI ref…"><input value={values.ref} onChange={set("ref")} maxLength={80} placeholder="7889789321" /></Field>
        </div>
        <Field label="Note"><input value={values.note} onChange={set("note")} placeholder="Bank, Payoneer, month…" /></Field>
        <ErrorBanner error={save.error} />
        <div className="form-actions">
          <button type="button" className="ghost-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn small" disabled={save.busy}>{save.busy ? "Saving..." : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}
