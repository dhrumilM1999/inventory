import { useEffect, useState } from "react";
import { Plus, Store, Pencil, Trash2, MessageCircle, ChevronLeft, ChevronRight, RefreshCw, Link2, Unlink } from "lucide-react";
import { api } from "../lib/api";
import { usd, inr, shortDate, thisMonth, monthLabel, shiftMonth, whatsappLink } from "../lib/format";
import { SettlementModal, balanceText } from "../components/Settlement";
import { StatementCard } from "../components/Statement";
import { HandCoins } from "lucide-react";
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
    ...(totals.refund_usd ? [`Refunds: ${usd(totals.refund_usd)}`] : []),
    ...(totals.charges_usd ? [`Other eBay charges (statement): ${usd(totals.charges_usd)}`] : []),
    `Payout: ${usd(totals.net_usd)}`,
    "",
    "Expenses:",
    `Making: ${inr(totals.making_inr)}`,
    `Shipping: ${inr(totals.shipping_inr)}`,
    `Packing: ${inr(totals.packing_inr)}`
  ];
  if (totals.return_inr) lines.push(`Returns: ${inr(totals.return_inr)}`);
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

// Read and clear the ?ebay=... flag the server adds after the eBay consent page.
function takeEbayReturn() {
  const params = new URLSearchParams(window.location.search);
  const status = params.get("ebay");
  if (!status) return null;
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`);
  return { status, reason: params.get("reason") };
}
// Read once at load (StrictMode runs state initialisers twice in development).
let pendingReturn = takeEbayReturn();

function timeAgo(value) {
  if (!value) return "never";
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return shortDate(value);
}

// Connect / sync controls for one account (shown on its card).
function EbayControls({ account, configured, onChanged }) {
  const action = useSubmit();
  const [result, setResult] = useState(null);
  const connected = Boolean(account.connected_at);
  const stop = e => e.stopPropagation();

  async function connect() {
    const res = await action.run(() => api.ebayConnect(account.id));
    if (res?.url) window.location.assign(res.url);
  }
  async function sync() {
    setResult(null);
    const res = await action.run(() => api.ebaySync(account.id));
    if (res) { setResult(res); onChanged(); }
  }
  async function disconnect() {
    if (!window.confirm(`Disconnect eBay from "${account.name}"? Imported orders stay.`)) return;
    const ok = await action.run(() => api.ebayDisconnect(account.id).then(() => true));
    if (ok) onChanged();
  }

  return (
    <div className="ebay-box" onClick={stop} onKeyDown={stop}>
      <div className="ebay-line">
        <span className={`dot-status ${connected ? "on" : ""}`} aria-hidden="true" />
        {connected
          ? <span>eBay connected{account.ebay_username ? ` as ${account.ebay_username}` : ""} · synced {timeAgo(account.last_synced_at)}</span>
          : <span>{configured ? "eBay not connected" : "eBay keys not set up on the server yet"}</span>}
      </div>
      <div className="row-gap">
        {connected ? (
          <>
            <button className="primary-btn small" onClick={sync} disabled={action.busy}>
              <RefreshCw size={15} className={action.busy ? "spin" : ""} /> {action.busy ? "Syncing…" : "Sync orders"}
            </button>
            <button className="ghost-btn" onClick={disconnect} disabled={action.busy}><Unlink size={15} /> Disconnect</button>
          </>
        ) : (
          <button className="primary-btn small" onClick={connect} disabled={action.busy || !configured}>
            <Link2 size={15} /> Connect eBay
          </button>
        )}
      </div>
      {result && (
        <p className="sync-result" role="status">
          {result.created} new, {result.updated} updated ({result.fetched} from eBay).
          {result.feeFallbacks ? ` Exact fees unavailable for ${result.feeFallbacks}; used eBay's order fee.` : ""}
        </p>
      )}
      <ErrorBanner error={action.error} />
    </div>
  );
}

export default function Accounts({ settings }) {
  const list = useLoad(() => api.accounts());
  const settle = !!settings?.features?.settlement;
  const balances = useLoad(() => (settle ? api.settlementSummary() : Promise.resolve({})), [settle]);
  const [settling, setSettling] = useState(null);
  const status = useLoad(() => api.ebayStatus());
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(null);
  const [returned] = useState(() => pendingReturn);
  useEffect(() => { pendingReturn = null; }, []);
  const configured = Boolean(status.data?.configured);

  return (
    <>
      <PageHeader eyebrow="EBAY" title="eBay accounts">
        <button className="primary-btn small" onClick={() => setEditing("new")}><Plus size={16} /> Add account</button>
      </PageHeader>
      {returned?.status === "connected" && <div className="notice-banner" role="status">eBay account connected. Press “Sync orders” to import your orders.</div>}
      {returned?.status === "error" && <ErrorBanner error={`eBay connection failed: ${returned.reason || "unknown error"}`} />}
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
                <EbayControls account={a} configured={configured} onChanged={list.reload} />
                {settle && (
                  <div className="settle-line" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
                    <span className={(balances.data?.[a.id]?.due_inr || 0) > 0 ? "due" : ""}>{balanceText(balances.data?.[a.id]?.due_inr || 0)}</span>
                    <button className="ghost-btn" onClick={() => setSettling(a)}><HandCoins size={15} /> Settlement</button>
                  </div>
                )}
                <p className="muted card-foot">Tap the card for the monthly report and WhatsApp.</p>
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

      {settling && (
        <SettlementModal account={settling} rate={settings?.usd_inr_rate || 85} onClose={() => setSettling(null)} onChanged={balances.reload} />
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
          settings={settings}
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

function Report({ account, settings, onClose, onEdit, onDeleted }) {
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
          {data.totals.charges_usd ? <p className="field-hint">Payout is after {usd(data.totals.charges_usd)} of eBay statement charges.</p> : null}
          {(settings?.features?.statements || data.statement) && (
            <StatementCard account={account} month={month} statement={data.statement}
              rate={settings?.usd_inr_rate || 85} onChanged={report.reload} />
          )}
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
