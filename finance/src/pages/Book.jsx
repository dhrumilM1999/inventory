// Money book: every line of money, with no order details.
// Earned and charges are usually $ (eBay); investment is usually ₹; received/paid move money to/from your bank.
import { useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Plus, RefreshCw, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { usd, inr, shortDate, today, thisMonth, monthLabel, shiftMonth, KINDS, kindInfo, signedInr } from "../lib/format";
import { PageHeader, Modal, Field, Empty, Loading, ErrorBanner, useLoad, useForm, useSubmit, pressable } from "../components/ui";

export default function Book({ settings }) {
  const [month, setMonth] = useState(thisMonth());
  const [allMonths, setAllMonths] = useState(false);
  const [kind, setKind] = useState("");
  const [accountId, setAccountId] = useState("");
  const accounts = useLoad(() => api.accounts());
  const list = useLoad(() => api.entries({ month: allMonths ? undefined : month, kind: kind || undefined, account_id: accountId || undefined }),
    [month, allMonths, kind, accountId]);
  const [editing, setEditing] = useState(null); // null | "new" | entry
  const t = list.data?.totals;
  const sync = useSubmit();
  const [syncText, setSyncText] = useState("");
  const anyEbay = (accounts.data || []).some(a => a.ebay_connected && a.ebay_sync_from);

  async function getFromEbay() {
    setSyncText("");
    const data = await sync.run(() => api.ebaySyncAll());
    if (!data) return;
    setSyncText(data.results.map(r => r.error ? `${r.account}: ${r.error}` : `${r.account}: ${r.added} new, ${r.updated} updated`).join(" · "));
    list.reload();
    accounts.reload();
  }

  return (
    <>
      <PageHeader eyebrow="HISAB" title="Money book">
        {anyEbay && (
          <button className="ghost-btn small" onClick={getFromEbay} disabled={sync.busy}>
            <RefreshCw size={15} className={sync.busy ? "spin" : ""} /> {sync.busy ? "Getting…" : "Get from eBay"}
          </button>
        )}
        <button className="primary-btn small" onClick={() => setEditing("new")}><Plus size={16} /> Add entry</button>
      </PageHeader>
      <ErrorBanner error={list.error || accounts.error || sync.error} onRetry={list.reload} />
      {syncText && <div className="notice-banner" role="status">{syncText}</div>}

      <section className="toolbar">
        {!allMonths && (
          <div className="month-switch">
            <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
            <strong>{monthLabel(month)}</strong>
            <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month"><ChevronRight size={18} /></button>
          </div>
        )}
        <button className={`chip ${allMonths ? "on" : ""}`} onClick={() => setAllMonths(v => !v)}>All months</button>
        <select value={accountId} onChange={e => setAccountId(e.target.value)} aria-label="eBay account">
          <option value="">All accounts</option>
          {(accounts.data || []).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </section>
      <div className="chip-row" role="group" aria-label="Type">
        <button className={`chip ${!kind ? "on" : ""}`} onClick={() => setKind("")}>All</button>
        {KINDS.map(k => (
          <button key={k.key} className={`chip ${kind === k.key ? "on" : ""}`} onClick={() => setKind(kind === k.key ? "" : k.key)}>{k.plural}</button>
        ))}
      </div>

      {t && (
        <section className="book-sum">
          <div><span>Earned</span><b className="pos">{inr(t.earned_inr)}</b></div>
          <div><span>Charges</span><b className="neg">{inr(t.charges_inr)}</b></div>
          <div><span>Investment</span><b className="neg">{inr(t.investment_inr)}</b></div>
          <div><span>Profit</span><b className={t.profit_inr < 0 ? "neg" : "pos"}>{inr(t.profit_inr)}</b></div>
          <div><span>Received</span><b>{inr(t.received_inr - t.paid_inr)}</b></div>
        </section>
      )}

      {list.loading && !list.data ? <Loading text="Loading… (the server may take up to a minute to wake up)" /> : list.data?.entries.length ? (
        <ul className="book-list">
          {list.data.entries.map(e => {
            const info = kindInfo(e.kind);
            return (
              <li key={e.id} {...pressable(() => setEditing(e), `Edit ${e.category}`)}>
                <span className={`kind-dot k-${e.kind}`} aria-hidden="true" />
                <div className="book-main">
                  <strong>{e.category}{e.source === "ebay" && <em className="src-tag">eBay</em>}</strong>
                  <span>{shortDate(e.on_date)} · {info.label}{e.fin_accounts?.name ? ` · ${e.fin_accounts.name}` : ""}{e.note ? ` · ${e.note}` : ""}</span>
                </div>
                <div className="book-amt">
                  <b className={info.tone}>{signedInr(e)}</b>
                  {e.currency === "USD" && <span>{usd(e.amount)} @ {Number(e.usd_inr_rate)}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      ) : list.data ? (
        <section className="panel"><Empty icon={BookOpen} title="Nothing here" text="Change the month or filters, or add an entry." /></section>
      ) : null}

      {editing && editing !== "new" && editing.source === "ebay" ? (
        <EbayLineForm entry={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
      ) : editing && (
        <EntryForm entry={editing === "new" ? null : editing} accounts={accounts.data || []}
          rate={settings?.usd_inr_rate || 85} defaultKind={kind || "earned"}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
      )}
    </>
  );
}

// A line from eBay: it is updated on every "Get from eBay", so only the $ → ₹ rate can change.
function EbayLineForm({ entry, onClose, onSaved }) {
  const [rate, setRate] = useState(entry.usd_inr_rate ?? "");
  const save = useSubmit();
  const info = kindInfo(entry.kind);
  async function submit(event) {
    event.preventDefault();
    if (await save.run(() => api.updateEntry(entry.id, { usd_inr_rate: rate }))) onSaved();
  }
  return (
    <Modal title="Line from eBay" onClose={onClose}>
      <form onSubmit={submit} className="form">
        <dl className="mini-totals">
          <div><dt>Type</dt><dd>{info.label}</dd></div>
          <div><dt>Category</dt><dd>{entry.category}</dd></div>
          <div><dt>Date</dt><dd>{shortDate(entry.on_date)}</dd></div>
          <div><dt>Amount</dt><dd>{entry.currency === "USD" ? usd(entry.amount) : inr(entry.amount)}</dd></div>
        </dl>
        <p className="field-hint">This line comes from eBay{entry.fin_accounts?.name ? ` (${entry.fin_accounts.name})` : ""} and is kept up to date by “Get from eBay”. {entry.note}</p>
        {entry.currency === "USD" && (
          <Field label="$ → ₹ rate" hint={`≈ ${inr(Number(entry.amount) * Number(rate || 0))}`}>
            <input type="number" step="0.0001" min="0.0001" value={rate} onChange={e => setRate(e.target.value)} required inputMode="decimal" />
          </Field>
        )}
        <ErrorBanner error={save.error} />
        <div className="form-actions">
          <button type="button" className="ghost-btn" onClick={onClose}>Close</button>
          {entry.currency === "USD" && <button className="primary-btn small" disabled={save.busy}>{save.busy ? "Saving..." : "Save rate"}</button>}
        </div>
      </form>
    </Modal>
  );
}

function EntryForm({ entry, accounts, rate, defaultKind, onClose, onSaved }) {
  const startKind = entry?.kind || defaultKind;
  const { values, set, setValues } = useForm({
    kind: startKind,
    category: entry?.category || kindInfo(startKind).categories[0],
    currency: entry?.currency || (["earned", "charge"].includes(startKind) ? "USD" : "INR"),
    amount: entry?.amount ?? "",
    usd_inr_rate: entry?.usd_inr_rate ?? rate,
    on_date: entry?.on_date || today(),
    account_id: entry ? entry.account_id || "" : accounts[0]?.id || "",
    note: entry?.note || ""
  });
  const used = useLoad(() => api.categories());
  const save = useSubmit();
  const remove = useSubmit();
  const info = kindInfo(values.kind);
  const suggestions = [...new Set([...info.categories, ...(used.data?.[values.kind] || [])])];
  const isUsd = values.currency === "USD";
  const inrValue = isUsd ? Number(values.amount || 0) * Number(values.usd_inr_rate || 0) : Number(values.amount || 0);

  function pickKind(key) {
    const next = kindInfo(key);
    setValues(v => ({
      ...v, kind: key,
      // Swap the category for the new type's default unless you typed your own.
      category: kindInfo(v.kind).categories.includes(v.category) || !v.category ? next.categories[0] : v.category,
      currency: entry ? v.currency : ["earned", "charge"].includes(key) ? "USD" : "INR"
    }));
  }

  async function submit(event) {
    event.preventDefault();
    const body = { ...values, account_id: values.account_id || null, usd_inr_rate: isUsd ? values.usd_inr_rate : null };
    const result = await save.run(() => (entry ? api.updateEntry(entry.id, body) : api.createEntry(body)));
    if (result) onSaved();
  }
  async function del() {
    if (!window.confirm(`Delete this ${info.label.toLowerCase()} line (${entry.category}, ${inr(entry.amount_inr)})? This can't be undone.`)) return;
    const ok = await remove.run(() => api.deleteEntry(entry.id).then(() => true));
    if (ok) onSaved();
  }

  return (
    <Modal title={entry ? "Edit entry" : "Add entry"} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <div className="kind-pick" role="radiogroup" aria-label="Type">
          {KINDS.map(k => (
            <button key={k.key} type="button" role="radio" aria-checked={values.kind === k.key}
              className={`kind-opt k-${k.key} ${values.kind === k.key ? "on" : ""}`} onClick={() => pickKind(k.key)}>
              {k.label}
            </button>
          ))}
        </div>
        <p className="field-hint">{info.hint}</p>

        <Field label="Category *">
          <input value={values.category} onChange={set("category")} list="cat-list" maxLength={40} required />
          <datalist id="cat-list">{suggestions.map(c => <option key={c} value={c} />)}</datalist>
        </Field>
        <div className="chip-row tight">
          {suggestions.slice(0, 8).map(c => (
            <button key={c} type="button" className={`chip small ${values.category === c ? "on" : ""}`}
              onClick={() => setValues(v => ({ ...v, category: c }))}>{c}</button>
          ))}
        </div>

        <div className="grid-2">
          <Field label="Amount *">
            <div className="amount-row">
              <div className="cur-toggle" role="radiogroup" aria-label="Currency">
                {["USD", "INR"].map(c => (
                  <button key={c} type="button" role="radio" aria-checked={values.currency === c}
                    className={values.currency === c ? "on" : ""} onClick={() => setValues(v => ({ ...v, currency: c }))}>
                    {c === "USD" ? "$" : "₹"}
                  </button>
                ))}
              </div>
              <input type="number" step="0.01" min="0.01" value={values.amount} onChange={set("amount")} required
                inputMode="decimal" placeholder={isUsd ? "158.22" : "5000"} autoFocus={!entry} />
            </div>
          </Field>
          {isUsd ? (
            <Field label="$ → ₹ rate" hint={`≈ ${inr(inrValue)}`}>
              <input type="number" step="0.0001" min="0.0001" value={values.usd_inr_rate} onChange={set("usd_inr_rate")} required inputMode="decimal" />
            </Field>
          ) : <div />}
          <Field label="Date *"><input type="date" value={values.on_date} onChange={set("on_date")} required /></Field>
          <Field label="eBay account">
            <select value={values.account_id} onChange={set("account_id")}>
              <option value="">— None —</option>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Note" hint="Optional, e.g. payout ID or what it was for">
          <input value={values.note} onChange={set("note")} maxLength={200} />
        </Field>

        <ErrorBanner error={save.error || remove.error} />
        <div className="form-actions">
          {entry && <button type="button" className="ghost-btn danger" onClick={del} disabled={remove.busy}><Trash2 size={14} /> Delete</button>}
          <button type="button" className="ghost-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn small" disabled={save.busy}>{save.busy ? "Saving..." : entry ? "Save" : "Add entry"}</button>
        </div>
      </form>
    </Modal>
  );
}
