// eBay accounts: each one's money from the book, and what is still to reach your bank.
import { useEffect, useState } from "react";
import { Link2, MessageCircle, Pencil, Plus, RefreshCw, Store, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { inr, shortDate, whatsappLink } from "../lib/format";
import { PageHeader, Modal, Field, Empty, Loading, ErrorBanner, useLoad, useForm, useSubmit } from "../components/ui";

function holderMessage(account) {
  const t = account.totals;
  return [
    `Hello${account.holder_name ? ` ${account.holder_name}` : ""},`, "",
    `${account.name} hisab:`,
    `Earned: ${inr(t.earned_inr)}`,
    `eBay charges: ${inr(t.charges_inr)}`,
    `Received so far: ${inr(t.received_inr - t.paid_inr)}`,
    `Still to send: ${inr(t.pending_inr)}`
  ].join("\n");
}

export default function Accounts({ go }) {
  const list = useLoad(() => api.accounts());
  const status = useLoad(() => api.ebayStatus());
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState("");

  // Back from the eBay login page: show the result once, then clean the address bar.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("ebay");
    if (!result) return;
    setNotice(result === "connected"
      ? "eBay connected. Pick the start date and press “Get from eBay”."
      : `eBay: ${params.get("reason") || "could not connect."}`);
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`);
  }, []);

  return (
    <>
      <PageHeader eyebrow="HISAB" title="eBay accounts">
        <button className="primary-btn small" onClick={() => setEditing("new")}><Plus size={16} /> Add account</button>
      </PageHeader>
      {notice && <div className="notice-banner" role="status">{notice}</div>}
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
                <div><dt>Earned</dt><dd className="pos">{inr(a.totals.earned_inr)}</dd></div>
                <div><dt>Charges</dt><dd className="neg">{inr(a.totals.charges_inr)}</dd></div>
                <div><dt>Received</dt><dd>{inr(a.totals.received_inr - a.totals.paid_inr)}</dd></div>
                <div><dt>Profit</dt><dd className={a.totals.profit_inr < 0 ? "neg" : "pos"}>{inr(a.totals.profit_inr)}</dd></div>
              </dl>
              <p className="field-hint">
                {a.totals.pending_inr > 0 ? <>Still to reach your bank: <b>{inr(a.totals.pending_inr)}</b></>
                  : a.totals.pending_inr < 0 ? <>Received {inr(-a.totals.pending_inr)} more than earned</> : "All settled"}
              </p>
              <EbayBox account={a} configured={status.data?.configured} onChanged={list.reload} />
              <div className="row-gap wrap">
                <button className="primary-btn small" onClick={() => go("book")}>Money book</button>
                {a.holder_phone && (
                  <a className="wa-btn" href={whatsappLink(a.holder_phone, holderMessage(a))} target="_blank" rel="noreferrer">
                    <MessageCircle size={15} /> Send hisab
                  </a>
                )}
              </div>
            </article>
          ))}
        </section>
      ) : list.data ? <section className="panel"><Empty icon={Store} title="No eBay accounts yet" text="Add the eBay accounts you sell from." /></section> : null}

      {editing && (
        <AccountForm account={editing === "new" ? null : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); list.reload(); }} />
      )}
    </>
  );
}

// Connect to eBay, choose the first day, and get earnings, charges and payouts.
function EbayBox({ account, configured, onChanged }) {
  const [from, setFrom] = useState(account.ebay_sync_from || account.suggest_from || "");
  const [result, setResult] = useState(null);
  const job = useSubmit();

  async function connect() {
    const data = await job.run(() => api.ebayConnect(account.id));
    if (data?.url) window.location.assign(data.url);
  }
  async function sync() {
    const changedStart = from && from !== account.ebay_sync_from;
    if (changedStart && account.ebay_sync_from &&
      !window.confirm(`Read everything from eBay again, starting ${shortDate(from)}?`)) return;
    const data = await job.run(() => api.ebaySync(account.id, changedStart ? from : undefined));
    if (data) { setResult(data); onChanged(); }
  }
  async function disconnect() {
    if (!window.confirm(`Disconnect eBay from "${account.name}"? Lines already got from eBay stay.`)) return;
    if (await job.run(() => api.ebayDisconnect(account.id).then(() => true))) onChanged();
  }

  if (configured === false && !account.ebay_connected) return null;
  if (!account.ebay_connected) {
    return (
      <div className="ebay-box">
        <p className="field-hint">Connect eBay to get earnings, fees and payouts by itself.</p>
        <button className="ghost-btn small" onClick={connect} disabled={job.busy}><Link2 size={14} /> Connect eBay</button>
        <ErrorBanner error={job.error} />
      </div>
    );
  }
  return (
    <div className="ebay-box">
      <p className="field-hint">
        eBay: <b>{account.ebay_username || "connected"}</b>
        {account.ebay_synced_at ? <> · last got {shortDate(account.ebay_synced_at.slice(0, 10))}</> : " · not got yet"}
      </p>
      <div className="row-gap wrap">
        <label className="ebay-from">From
          <input type="date" value={from} max={new Date().toISOString().slice(0, 10)} onChange={e => setFrom(e.target.value)} />
        </label>
        <button className="primary-btn small" onClick={sync} disabled={job.busy || !from}>
          <RefreshCw size={14} className={job.busy ? "spin" : ""} /> {job.busy ? "Getting…" : "Get from eBay"}
        </button>
        <button className="ghost-btn small" onClick={disconnect} disabled={job.busy}>Disconnect</button>
      </div>
      {!account.ebay_sync_from && <p className="field-hint">Lines you typed yourself for days before this date stay as they are. Pick a day after them so nothing counts twice.</p>}
      {result && (
        <p className="field-hint">
          Done: {result.added} new, {result.updated} updated{result.removed ? `, ${result.removed} removed` : ""} lines
          {result.skipped ? ` · ${result.skipped} not in $ skipped` : ""}.
        </p>
      )}
      <ErrorBanner error={job.error} />
    </div>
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
    if (!window.confirm(`Delete "${account.name}"? Its money book lines stay, without an account.`)) return;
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
