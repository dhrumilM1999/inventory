// eBay accounts: one card per account with plain-language money, its eBay link, and actions.
import { useEffect, useState } from "react";
import {
  BookOpen, CalendarDays, CheckCircle2, Link2, MessageCircle, Pencil, Plus, RefreshCw, Store, Trash2, Unlink
} from "lucide-react";
import { api } from "../lib/api";
import { inr, shortDate, whatsappLink, totalMoney, receivedMoney } from "../lib/format";
import { Page, BarButton, Group, Row, Sheet, FormRow, Empty, Loading, ErrorBanner, Notice, useLoad, useForm, useSubmit } from "../components/ui";

function holderMessage(account) {
  const t = account.totals;
  return [
    `Hello${account.holder_name ? ` ${account.holder_name}` : ""},`, "",
    `${account.name} hisab:`,
    `Earned: ${totalMoney(t, "earned").main}`,
    `eBay charges: ${totalMoney(t, "charges").main}`,
    `Received so far: ${receivedMoney(t).main}`,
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
      ? "eBay connected. Pick the first day, then tap “Get money from eBay”."
      : `eBay: ${params.get("reason") || "could not connect."}`);
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`);
  }, []);

  const changed = () => { list.reload(); onSynced?.(); };

  return (
    <Page title="Accounts" subtitle="Your eBay accounts"
      right={<BarButton icon={Plus} label="Add account" circle onClick={() => setEditing("new")} />}>
      {notice && <Notice>{notice}</Notice>}
      <ErrorBanner error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? <Loading /> : list.data?.length ? (
        list.data.map(a => (
          <AccountCard key={a.id} account={a} configured={status.data?.configured} go={go}
            onEdit={() => setEditing(a)} onChanged={changed} />
        ))
      ) : list.data ? (
        <Empty icon={Store} title="No accounts yet" text="Add the eBay accounts you sell from.">
          <button className="btn small" onClick={() => setEditing("new")}>Add account</button>
        </Empty>
      ) : null}

      {editing && (
        <AccountSheet account={editing === "new" ? null : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); changed(); }} />
      )}
    </Page>
  );
}

function AccountCard({ account: a, configured, go, onEdit, onChanged }) {
  const t = a.totals;
  const pending = t.pending_inr;
  const del = useSubmit();

  async function remove() {
    const ok = window.confirm(
      `Delete "${a.name}"?\n\nThis removes the account${a.ebay_connected ? ", its eBay link" : ""} and all its money lines from Hisab. ` +
      "It can't be undone.\n\nYour eBay account itself is not touched.");
    if (!ok) return;
    if (await del.run(() => api.deleteAccount(a.id).then(() => true))) onChanged();
  }

  return (
    <div className="acct">
      <div className="acct-head">
        <div className="acct-title">
          <h2 className="acct-name">{a.name}</h2>
          <span className={`acct-status ${a.ebay_connected ? "on" : ""}`}>
            {a.ebay_connected
              ? <><CheckCircle2 size={13} /> eBay connected{a.ebay_username ? ` · ${a.ebay_username}` : ""}</>
              : "eBay not connected"}
          </span>
        </div>
        <button className="acct-edit" onClick={onEdit} aria-label={`Edit ${a.name}`}><Pencil size={15} /> Edit</button>
      </div>

      {pending > 0 ? (
        <section className="hero">
          <div className="hero-label">Still to come to your bank</div>
          <div className="hero-amount">{inr(pending)}</div>
          <div className="hero-sub">Earned on eBay, minus what eBay took, minus payouts already sent to your bank.</div>
        </section>
      ) : pending === 0 ? (
        <section className="hero green">
          <div className="hero-label">{t.earned_inr || t.charges_inr ? "All money reached your bank" : "No money yet"}</div>
          <div className="hero-amount">{inr(0)}</div>
          <div className="hero-sub">{t.earned_inr || t.charges_inr ? "Nothing is waiting." : "Connect eBay below to get sales, fees and payouts."}</div>
        </section>
      ) : (
        <section className="hero gray">
          <div className="hero-label">{t.profit_inr < 0 ? "Charges are more than earnings" : "Bank got more than this book shows"}</div>
          <div className="hero-amount">− {inr(-pending)}</div>
          <div className="hero-sub">
            Usually some sales happened before the first day this book starts ({a.ebay_sync_from ? shortDate(a.ebay_sync_from) : "not set"}).
            Pick an earlier day under “eBay link” and tap “Get money from eBay”.
          </div>
        </section>
      )}

      <Group header="Money in this account">
        <Row title="Earned" sub="Sales on eBay, before fees" value={totalMoney(t, "earned").main} valueSub={totalMoney(t, "earned").sub} tone="pos" />
        <Row title="eBay took" sub="Fees, ads, refunds, labels" value={`− ${totalMoney(t, "charges").main}`} valueSub={totalMoney(t, "charges").sub && `− ${totalMoney(t, "charges").sub}`} tone="neg" />
        <Row title="Profit" sub="Earned minus what eBay took" value={inr(t.profit_inr)} tone={t.profit_inr < 0 ? "neg" : undefined} />
        <Row title="Sent to your bank" sub="eBay payouts" value={receivedMoney(t).main} valueSub={receivedMoney(t).sub} />
      </Group>

      <EbayGroup account={a} configured={configured} onChanged={onChanged} />

      <Group header="More">
        <Row icon={BookOpen} color="indigo" title="See every line" sub="Open the money book" onPress={() => go("book")} chevron />
        {a.holder_phone ? (
          <a className="row has-icon tap" href={whatsappLink(a.holder_phone, holderMessage(a))} target="_blank" rel="noreferrer">
            <span className="row-icon ic-green"><MessageCircle /></span>
            <span className="row-main"><span className="row-title">Send hisab on WhatsApp</span>
              <span className="row-sub">To {a.holder_name || a.holder_phone}</span></span>
          </a>
        ) : (
          <Row icon={MessageCircle} color="gray" title="Add holder's WhatsApp" sub="To send them the hisab in one tap" onPress={onEdit} chevron />
        )}
        <button type="button" className="row has-icon tap danger-row" onClick={remove} disabled={del.busy}>
          <span className="row-icon ic-red"><Trash2 /></span>
          <span className="row-main"><span className="row-title">{del.busy ? "Deleting…" : "Delete account"}</span>
            <span className="row-sub">Removes it and its money lines from Hisab</span></span>
        </button>
        {del.error && <div className="row"><span className="neg">{del.error}</span></div>}
      </Group>
    </div>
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
      !window.confirm(`Get everything from eBay again, starting ${shortDate(from)}?`)) return;
    const data = await job.run(() => api.ebaySync(account.id, changedStart ? from : undefined));
    if (data) { setResult(data); onChanged(); }
  }
  async function disconnect() {
    if (!window.confirm(`Disconnect eBay from "${account.name}"?\n\nLines already got from eBay stay. Hisab stops getting new ones.`)) return;
    if (await job.run(() => api.ebayDisconnect(account.id).then(() => true))) onChanged();
  }

  if (!account.ebay_connected) {
    return (
      <Group header="eBay link" footer={configured === false
        ? "eBay keys aren't set up on the server yet."
        : "Sign in to eBay once. After that Hisab gets every sale, fee, refund and payout by itself."}>
        <Row icon={Link2} color="blue" title="Connect eBay" sub="Opens the eBay sign-in page"
          onPress={configured === false || job.busy ? undefined : connect} chevron />
        {job.error && <div className="row"><span className="neg">{job.error}</span></div>}
      </Group>
    );
  }
  const footer = result
    ? `Done: ${result.added} new, ${result.updated} updated${result.removed ? `, ${result.removed} removed` : ""}${result.skipped ? ` · ${result.skipped} not in $ skipped` : ""}.`
    : "Hisab also checks eBay by itself each time you open it. Pick an earlier first day to get older money too.";
  return (
    <Group header="eBay link" footer={footer}>
      <Row icon={Store} color="blue" title={account.ebay_username || "Connected"}
        sub={account.ebay_synced_at ? `Last checked ${shortDate(account.ebay_synced_at)}` : "Not checked yet"} />
      <FormRow label={<span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}><span className="row-icon ic-orange"><CalendarDays /></span>Get money from</span>}>
        <input type="date" value={from} max={new Date().toISOString().slice(0, 10)} onChange={e => setFrom(e.target.value)} />
      </FormRow>
      <button type="button" className="row action" onClick={sync} disabled={job.busy || !from}>
        <RefreshCw size={18} className={job.busy ? "spin" : ""} /> {job.busy ? "Getting…" : "Get money from eBay"}
      </button>
      <button type="button" className="row action danger" onClick={disconnect} disabled={job.busy}><Unlink size={18} /> Disconnect eBay</button>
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
  return (
    <Sheet title={account ? "Edit account" : "New account"} onClose={onClose}
      action={<button type="submit" form="account-form" className="bar-btn strong" disabled={save.busy}>{account ? "Save" : "Add"}</button>}>
      <form id="account-form" onSubmit={submit}>
        <Group header="Account name">
          <FormRow label="Name"><input value={values.name} onChange={set("name")} required autoFocus placeholder="e.g. Zavorskia" /></FormRow>
        </Group>
        <Group header="Account holder" footer="Optional. Add a WhatsApp number to send them the hisab in one tap.">
          <FormRow label="Name"><input value={values.holder_name} onChange={set("holder_name")} placeholder="Optional" /></FormRow>
          <FormRow label="WhatsApp"><input value={values.holder_phone} onChange={set("holder_phone")} inputMode="tel" placeholder="Optional" /></FormRow>
        </Group>
        <ErrorBanner error={save.error} />
      </form>
    </Sheet>
  );
}
