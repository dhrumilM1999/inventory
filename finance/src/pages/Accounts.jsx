// eBay accounts: payouts received (settlement), month report and monthly eBay charges.
import { useState } from "react";
import { ChevronLeft, ChevronRight, HandCoins, MessageCircle, Pencil, Plus, Store, Trash2, FileBarChart } from "lucide-react";
import { api } from "../lib/api";
import { usd, inr, shortDate, thisMonth, monthLabel, shiftMonth, whatsappLink } from "../lib/format";
import { PageHeader, Modal, Field, Empty, Loading, ErrorBanner, useLoad, useForm, useSubmit } from "../components/ui";
import { SettlementModal, balanceText } from "../components/Settlement";
import { StatementCard } from "../components/Statement";

export default function Accounts({ settings }) {
  const list = useLoad(() => api.accounts());
  const [editing, setEditing] = useState(null);
  const [settling, setSettling] = useState(null);
  const [report, setReport] = useState(null);
  const rate = settings?.usd_inr_rate || 85;

  return (
    <>
      <PageHeader eyebrow="HISAB" title="eBay accounts">
        <button className="primary-btn small" onClick={() => setEditing("new")}><Plus size={16} /> Add account</button>
      </PageHeader>
      <ErrorBanner error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? <Loading /> : list.data?.length ? (
        <section className="card-grid">
          {list.data.map(a => (
            <article key={a.id} className="panel card">
              <div className="card-head">
                <div><h3>{a.name}</h3><p className="muted">{a.holder_name ? `Holder: ${a.holder_name}` : "No holder added"}</p></div>
                <button className="icon-btn" onClick={() => setEditing(a)} aria-label={`Edit ${a.name}`}><Pencil size={15} /></button>
              </div>
              <dl className="mini-totals">
                <div><dt>Payout (₹)</dt><dd>{inr(a.balance.payout_inr)}</dd></div>
                <div><dt>Received</dt><dd>{inr(a.balance.received_inr)}</dd></div>
                <div><dt>Still to come</dt><dd className={a.balance.due_inr > 0 ? "due" : "pos"}>{inr(a.balance.due_inr)}</dd></div>
              </dl>
              <p className="field-hint">{balanceText(a.balance.due_inr)}</p>
              <div className="row-gap wrap">
                <button className="primary-btn small" onClick={() => setSettling(a)}><HandCoins size={15} /> Payouts</button>
                <button className="ghost-btn" onClick={() => setReport(a)}><FileBarChart size={15} /> Month report</button>
              </div>
            </article>
          ))}
        </section>
      ) : list.data ? <section className="panel"><Empty icon={Store} title="No eBay accounts yet" text="Add the eBay accounts you sell from." /></section> : null}

      {editing && (
        <AccountForm account={editing === "new" ? null : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); list.reload(); }} />
      )}
      {settling && <SettlementModal account={settling} rate={rate} onClose={() => setSettling(null)} onChanged={list.reload} />}
      {report && <Report account={report} rate={rate} onClose={() => setReport(null)} onChanged={list.reload} />}
    </>
  );
}

function AccountForm({ account, onClose, onSaved }) {
  const { values, set } = useForm({ name: account?.name || "", holder_name: account?.holder_name || "", holder_phone: account?.holder_phone || "" });
  const save = useSubmit();
  async function submit(event) {
    event.preventDefault();
    const result = await save.run(() => (account ? api.updateAccount(account.id, values) : api.createAccount(values)));
    if (result) onSaved();
  }
  async function remove() {
    if (!window.confirm(`Delete "${account.name}"? Only works if it has no orders, charges or payouts.`)) return;
    const ok = await save.run(() => api.deleteAccount(account.id).then(() => true));
    if (ok) onSaved();
  }
  return (
    <Modal title={account ? "Edit eBay account" : "Add eBay account"} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <Field label="Account name *"><input value={values.name} onChange={set("name")} required autoFocus /></Field>
        <div className="grid-2">
          <Field label="Holder name"><input value={values.holder_name} onChange={set("holder_name")} /></Field>
          <Field label="Holder WhatsApp"><input value={values.holder_phone} onChange={set("holder_phone")} inputMode="tel" /></Field>
        </div>
        <ErrorBanner error={save.error} />
        <div className="form-actions">
          {account && <button type="button" className="ghost-btn danger" onClick={remove} disabled={save.busy}><Trash2 size={14} /> Delete</button>}
          <button type="button" className="ghost-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn small" disabled={save.busy}>Save</button>
        </div>
      </form>
    </Modal>
  );
}

function reportMessage({ account, month, totals, orders }) {
  return [
    `Hello${account.holder_name ? ` ${account.holder_name}` : ""},`, "",
    `${account.name} – ${monthLabel(month)}`,
    `Orders: ${totals.orders}`,
    `Sales: ${usd(totals.sale_usd)}`,
    `eBay fees: ${usd(totals.fee_usd)}`,
    ...(totals.refund_usd ? [`Refunds: ${usd(totals.refund_usd)}`] : []),
    ...(totals.charges_usd ? [`Other eBay charges (statement): ${usd(totals.charges_usd)}`] : []),
    `Payout: ${usd(totals.net_usd)}`, "",
    ...orders.filter(o => o.status !== "cancelled").slice(0, 20).map(o => `• ${shortDate(o.order_date)} – ${o.product_name} – ${usd(o.net_usd)}`)
  ].join("\n");
}

function Report({ account, rate, onClose, onChanged }) {
  const [month, setMonth] = useState(thisMonth());
  const report = useLoad(() => api.accountReport(account.id, month), [account.id, month]);
  const data = report.data;
  return (
    <Modal title={`${account.name} · month report`} onClose={onClose} wide>
      <div className="month-switch">
        <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
        <strong>{monthLabel(month)}</strong>
        <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month"><ChevronRight size={18} /></button>
      </div>
      <ErrorBanner error={report.error} onRetry={report.reload} />
      {!data ? <Loading /> : (
        <>
          <div className="money-preview">
            <div><span>Orders</span><strong>{data.totals.orders}</strong></div>
            <div><span>Sales</span><strong>{usd(data.totals.sale_usd)}</strong></div>
            <div><span>eBay fees</span><strong>{usd(data.totals.fee_usd)}</strong></div>
            <div><span>Payout</span><strong>{usd(data.totals.net_usd)}</strong></div>
            <div><span>Profit (₹)</span><strong>{inr(data.totals.profit_inr)}</strong></div>
          </div>
          {data.totals.charges_usd ? <p className="field-hint">Payout is after {usd(data.totals.charges_usd)} of eBay statement charges.</p> : null}
          <StatementCard account={account} month={month} statement={data.statement} rate={rate}
            onChanged={() => { report.reload(); onChanged(); }} />
          {data.orders.length ? (
            <ul className="ledger-list">
              {data.orders.map(o => (
                <li key={o.id}>
                  <div><strong>{o.product_name}</strong><span>{shortDate(o.order_date)}{o.status === "cancelled" ? " · Cancelled" : ""}</span></div>
                  <b>{usd(o.net_usd)}</b>
                  <span />
                </li>
              ))}
            </ul>
          ) : <p className="muted">No orders this month.</p>}
          <a className="wa-btn" href={whatsappLink(account.holder_phone, reportMessage(data))} target="_blank" rel="noreferrer">
            <MessageCircle size={16} /> Send on WhatsApp
          </a>
        </>
      )}
    </Modal>
  );
}
