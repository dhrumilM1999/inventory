// eBay accounts: each one's money from the book, its eBay connection, and what is still to reach your bank.
import { useEffect, useState } from "react";
import { BookOpen, CalendarDays, Link2, MessageCircle, Plus, RefreshCw, Store, Unlink, UserRound } from "lucide-react";
import { api } from "../lib/api";
import { inr, shortDate, whatsappLink } from "../lib/format";
import { Page, BarButton, Group, Row, Sheet, FormRow, Empty, Loading, ErrorBanner, Notice, useLoad, useForm, useSubmit } from "../components/ui";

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

export default function Accounts({ go, onSynced }) {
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
      ? "eBay connected. Check the start date, then tap “Get from eBay”."
      : `eBay: ${params.get("reason") || "could not connect."}`);
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`);
  }, []);

  return (
    <Page title="Accounts" subtitle="Your eBay accounts"
      right={<BarButton icon={Plus} label="Add account" circle onClick={() => setEditing("new")} />}>
      {notice && <Notice>{notice}</Notice>}
      <ErrorBanner error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? <Loading /> : list.data?.length ? (
        list.data.map(a => (
          <AccountCard key={a.id} account={a} configured={status.data?.configured} go={go}
            onEdit={() => setEditing(a)} onChanged={() => { list.reload(); onSynced?.(); }} />
        ))
      ) : list.data ? (
        <Empty icon={Store} title="No accounts yet" text="Add the eBay accounts you sell from.">
          <button className="btn small" onClick={() => setEditing("new")}>Add account</button>
        </Empty>
      ) : null}

      {editing && (
        <AccountSheet account={editing === "new" ? null : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); list.reload(); }} />
      )}
    </Page>
  );
}

function AccountCard({ account: a, configured, go, onEdit, onChanged }) {
  const t = a.totals;
  return (
    <>
      <section className={`hero ${t.pending_inr <= 0 ? "green" : ""}`}>
        <div className="hero-label">{a.name}</div>
        <div className="hero-amount">{inr(Math.max(0, t.pending_inr))}</div>
        <div className="hero-sub">{t.pending_inr > 0 ? "Still to reach your bank" : t.pending_inr < 0 ? `Received ${inr(-t.pending_inr)} more than earned` : "All settled"}</div>
        <div className="hero-row">
          <div><span>Earned</span><b>{inr(t.earned_inr)}</b></div>
          <div><span>Charges</span><b>{inr(t.charges_inr)}</b></div>
          <div><span>Profit</span><b>{inr(t.profit_inr)}</b></div>
        </div>
      </section>
      <EbayGroup account={a} configured={configured} onChanged={onChanged} />
      <Group>
        <Row icon={BookOpen} color="indigo" title="Money book" onPress={() => go("book")} />
        <Row icon={UserRound} color="gray" title="Holder" value={a.holder_name || "Not added"} onPress={onEdit} />
        {a.holder_phone && (
          <a className="row has-icon tap" href={whatsappLink(a.holder_phone, holderMessage(a))} target="_blank" rel="noreferrer">
            <span className="row-icon ic-green"><MessageCircle /></span>
            <span className="row-main"><span className="row-title">Send hisab on WhatsApp</span></span>
          </a>
        )}
      </Group>
    </>
  );
}

// Connect to eBay, choose the first day, and get earnings, charges and payouts.
function EbayGroup({ account, configured, onChanged }) {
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

  if (!account.ebay_connected) {
    return (
      <Group header="eBay" footer={configured === false
        ? "eBay keys aren't set up on the server yet."
        : "Connect to get earnings, fees, refunds and payouts from eBay by itself."}>
        <Row icon={Link2} color="blue" title="Connect eBay" onPress={configured === false || job.busy ? undefined : connect} />
        {job.error && <div className="row"><span className="neg">{job.error}</span></div>}
      </Group>
    );
  }
  const footer = result
    ? `Done: ${result.added} new, ${result.updated} updated${result.removed ? `, ${result.removed} removed` : ""} lines${result.skipped ? ` · ${result.skipped} not in $ skipped` : ""}.`
    : !account.ebay_sync_from
      ? "Lines you typed yourself before this date stay as they are. Pick a day after them so nothing counts twice."
      : "Hisab also gets new money by itself when you open it.";
  return (
    <Group header="eBay" footer={footer}>
      <Row icon={Store} color="blue" title={account.ebay_username || "Connected"}
        sub={account.ebay_synced_at ? `Last got ${shortDate(account.ebay_synced_at)}` : "Not got yet"} />
      <FormRow label={<span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}><span className="row-icon ic-orange"><CalendarDays /></span>Start from</span>}>
        <input type="date" value={from} max={new Date().toISOString().slice(0, 10)} onChange={e => setFrom(e.target.value)} />
      </FormRow>
      <button type="button" className="row action" onClick={sync} disabled={job.busy || !from}>
        <RefreshCw size={18} className={job.busy ? "spin" : ""} /> {job.busy ? "Getting…" : "Get from eBay"}
      </button>
      <button type="button" className="row action danger" onClick={disconnect} disabled={job.busy}><Unlink size={18} /> Disconnect</button>
      {job.error && <div className="row"><span className="neg">{job.error}</span></div>}
    </Group>
  );
}

function AccountSheet({ account, onClose, onSaved }) {
  const { values, set } = useForm({ name: account?.name || "", holder_name: account?.holder_name || "", holder_phone: account?.holder_phone || "" });
  const save = useSubmit();
  async function submit(event) {
    event?.preventDefault();
    const result = await save.run(() => (account ? api.updateAccount(account.id, values) : api.createAccount(values)));
    if (result) onSaved();
  }
  async function remove() {
    if (!window.confirm(`Delete "${account.name}"? Its money book lines stay, without an account.`)) return;
    const ok = await save.run(() => api.deleteAccount(account.id).then(() => true));
    if (ok) onSaved();
  }
  return (
    <Sheet title={account ? "Edit account" : "New account"} onClose={onClose}
      action={<button type="submit" form="account-form" className="bar-btn strong" disabled={save.busy}>{account ? "Save" : "Add"}</button>}>
      <form id="account-form" onSubmit={submit}>
        <Group>
          <FormRow label="Name"><input value={values.name} onChange={set("name")} required autoFocus placeholder="eBay account" /></FormRow>
        </Group>
        <Group header="Account holder" footer="Add a WhatsApp number to send them the hisab in one tap.">
          <FormRow label="Name"><input value={values.holder_name} onChange={set("holder_name")} placeholder="Optional" /></FormRow>
          <FormRow label="WhatsApp"><input value={values.holder_phone} onChange={set("holder_phone")} inputMode="tel" placeholder="Optional" /></FormRow>
        </Group>
        <ErrorBanner error={save.error} />
        {account && (
          <Group>
            <button type="button" className="row action danger" onClick={remove} disabled={save.busy}>Delete account</button>
          </Group>
        )}
      </form>
    </Sheet>
  );
}
