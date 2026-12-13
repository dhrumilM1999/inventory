// Money book: every line of money, grouped by day. No order details.
// Earned and charges are usually $ (eBay); investment is usually ₹; received/paid move money to/from your bank.
import { useMemo, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Plus, RefreshCw, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { usd, inr, shortDate, today, thisMonth, monthLabel, shiftMonth, KINDS, kindInfo, lineMoney, showUsdOnly, dayHeading, totalMoney, receivedMoney } from "../lib/format";
import { lineIcon } from "../components/icons";
import {
  Page, BarButton, Group, Row, Segmented, Sheet, FormRow, Empty, Loading, ErrorBanner, Notice, useLoad, useForm, useSubmit
} from "../components/ui";

export default function Book({ settings, syncTick, onSynced }) {
  const [month, setMonth] = useState(thisMonth());
  const [allMonths, setAllMonths] = useState(false);
  const [kind, setKind] = useState("");
  const [accountId, setAccountId] = useState("");
  const accounts = useLoad(() => api.accounts());
  const list = useLoad(() => api.entries({ month: allMonths ? undefined : month, kind: kind || undefined, account_id: accountId || undefined }),
    [month, allMonths, kind, accountId, syncTick]);
  const [editing, setEditing] = useState(null); // null | "new" | entry
  const t = list.data?.totals;
  const sync = useSubmit();
  const [syncText, setSyncText] = useState("");
  const anyEbay = (accounts.data || []).some(a => a.ebay_connected && a.ebay_sync_from);

  // Lines grouped by day, newest first.
  const days = useMemo(() => {
    const map = new Map();
    for (const e of list.data?.entries || []) {
      if (!map.has(e.on_date)) map.set(e.on_date, []);
      map.get(e.on_date).push(e);
    }
    return [...map.entries()];
  }, [list.data]);

  async function getFromEbay() {
    setSyncText("");
    const data = await sync.run(() => api.ebaySyncAll());
    if (!data) return;
    setSyncText(data.results.map(r => r.error ? `${r.account}: ${r.error}` : `${r.account}: ${r.added} new, ${r.updated} updated`).join(" · ") || "Nothing to get.");
    onSynced?.();
    accounts.reload();
  }

  return (
    <Page title="Money book" subtitle={allMonths ? "All months" : null}
      left={anyEbay && <BarButton icon={RefreshCw} label="Get from eBay" onClick={getFromEbay} disabled={sync.busy} spin={sync.busy}>eBay</BarButton>}
      right={<BarButton icon={Plus} label="Add line" circle onClick={() => setEditing("new")} />}>
      <ErrorBanner error={list.error || accounts.error || sync.error} onRetry={list.reload} />
      {syncText && <Notice>{syncText}</Notice>}

      {!allMonths && (
        <div className="month-pill">
          <BarButton icon={ChevronLeft} label="Previous month" circle onClick={() => setMonth(shiftMonth(month, -1))} />
          <strong>{monthLabel(month)}</strong>
          <BarButton icon={ChevronRight} label="Next month" circle onClick={() => setMonth(shiftMonth(month, 1))} />
        </div>
      )}
      <div className="pill-row" role="group" aria-label="Filters">
        <button className={`pill ${allMonths ? "on" : ""}`} onClick={() => setAllMonths(v => !v)}>All months</button>
        {(accounts.data || []).length > 0 && (
          <select className="pill-select" value={accountId} onChange={e => setAccountId(e.target.value)} aria-label="eBay account">
            <option value="">All accounts</option>
            {accounts.data.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        )}
      </div>
      <Segmented scroll label="Type" value={kind} onChange={setKind}
        options={[{ value: "", label: "All" }, ...KINDS.map(k => ({ value: k.key, label: k.plural }))]} />

      {t && (
        <section className="tiles">
          <div className="tile"><div className="tile-head">Profit</div><div className={`tile-value ${t.profit_inr < 0 ? "neg" : "pos"}`}>{inr(t.profit_inr)}</div>
            <div className="tile-sub">Earned {totalMoney(t, "earned").main} · charges {totalMoney(t, "charges").main}</div></div>
          <div className="tile"><div className="tile-head">Received</div><div className="tile-value">{receivedMoney(t).main}</div>
            <div className="tile-sub">{receivedMoney(t).sub ? `${receivedMoney(t).sub} · ` : ""}Investment {inr(t.investment_inr)}</div></div>
        </section>
      )}

      {list.loading && !list.data ? <Loading text="Loading… the server may take a minute to wake up" /> : days.length ? (
        days.map(([day, lines]) => (
          <Group key={day} header={dayHeading(day)}>
            {lines.map(e => {
              const info = kindInfo(e.kind);
              const ic = lineIcon(e.kind, e.category);
              return (
                <Row key={e.id} icon={ic.icon} color={ic.color}
                  title={<>{e.category}{e.source === "ebay" && <span className="tag ebay">eBay</span>}</>}
                  sub={[info.label, e.fin_accounts?.name, e.note].filter(Boolean).join(" · ")}
                  value={lineMoney(e)} tone={info.tone}
                  valueSub={e.currency === "USD" && !showUsdOnly(e) ? `${usd(e.amount)} @ ${Number(e.usd_inr_rate)}` : null}
                  onPress={() => setEditing(e)} chevron={false} />
              );
            })}
          </Group>
        ))
      ) : list.data ? (
        <Empty icon={BookOpen} title="No lines" text="Change the month or filters, or tap + to add a line." />
      ) : null}

      {editing && editing !== "new" && editing.source === "ebay" ? (
        <EbayLineSheet entry={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
      ) : editing && (
        <EntrySheet entry={editing === "new" ? null : editing} accounts={accounts.data || []}
          rate={settings?.usd_inr_rate || 85} defaultKind={kind || "earned"}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
      )}
    </Page>
  );
}

// A line from eBay: it is updated on every "Get from eBay", so only the $ → ₹ rate can change.
function EbayLineSheet({ entry, onClose, onSaved }) {
  const [rate, setRate] = useState(entry.usd_inr_rate ?? "");
  const save = useSubmit();
  const info = kindInfo(entry.kind);
  const isUsd = entry.currency === "USD";
  async function submit(event) {
    event?.preventDefault();
    if (await save.run(() => api.updateEntry(entry.id, { usd_inr_rate: rate }))) onSaved();
  }
  return (
    <Sheet title="From eBay" onClose={onClose}
      action={isUsd && <button type="button" className="bar-btn strong" onClick={submit} disabled={save.busy}>Save</button>}>
      <form onSubmit={submit}>
        <div className="amount-field">
          <div className={`big ${info.tone}`}>{lineMoney(entry)}</div>
          {isUsd && !showUsdOnly(entry) && <div className="conv">{usd(entry.amount)}</div>}
        </div>
        <Group footer={`Kept up to date each time you get from eBay.${entry.note ? ` ${entry.note}.` : ""}`}>
          <Row title="Type" value={info.label} />
          <Row title="Category" value={entry.category} />
          <Row title="Date" value={shortDate(entry.on_date)} />
          {entry.fin_accounts?.name && <Row title="Account" value={entry.fin_accounts.name} />}
        </Group>
        {isUsd && (
          <Group footer={`≈ ${inr(Number(entry.amount) * Number(rate || 0))}`}>
            <FormRow label="$ → ₹ rate">
              <input type="number" step="0.0001" min="0.0001" value={rate} onChange={e => setRate(e.target.value)} required inputMode="decimal" />
            </FormRow>
          </Group>
        )}
        <ErrorBanner error={save.error} />
      </form>
    </Sheet>
  );
}

function EntrySheet({ entry, accounts, rate, defaultKind, onClose, onSaved }) {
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
    event?.preventDefault();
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
    <Sheet title={entry ? "Edit line" : "New line"} onClose={onClose}
      action={<button type="submit" form="entry-form" className="bar-btn strong" disabled={save.busy}>{entry ? "Save" : "Add"}</button>}>
      <form id="entry-form" onSubmit={submit}>
        <Segmented className="kind-seg" label="Type" value={values.kind} onChange={pickKind}
          options={KINDS.map(k => ({ value: k.key, label: k.label, className: `k-${k.key}` }))} />

        <Group footer={info.hint}>
          <div className="amount-field">
            <Segmented className="cur-seg" label="Currency" value={values.currency}
              onChange={c => setValues(v => ({ ...v, currency: c }))} options={[{ value: "USD", label: "$" }, { value: "INR", label: "₹" }]} />
            <input className="big" type="number" step="0.01" min="0.01" value={values.amount} onChange={set("amount")} required
              inputMode="decimal" placeholder={isUsd ? "$0" : "₹0"} aria-label="Amount" autoFocus={!entry} />
            {isUsd && <div className="conv">≈ {inr(inrValue)}</div>}
          </div>
        </Group>

        <Group header="Category">
          <div className="chips">
            {suggestions.slice(0, 10).map(c => (
              <button key={c} type="button" className={`chip ${values.category === c ? "on" : ""}`}
                onClick={() => setValues(v => ({ ...v, category: c }))}>{c}</button>
            ))}
          </div>
          <FormRow label="Name">
            <input value={values.category} onChange={set("category")} list="cat-list" maxLength={40} required placeholder="Category" />
          </FormRow>
          <datalist id="cat-list">{suggestions.map(c => <option key={c} value={c} />)}</datalist>
        </Group>

        <Group>
          {isUsd && (
            <FormRow label="$ → ₹ rate">
              <input type="number" step="0.0001" min="0.0001" value={values.usd_inr_rate} onChange={set("usd_inr_rate")} required inputMode="decimal" />
            </FormRow>
          )}
          <FormRow label="Date"><input type="date" value={values.on_date} onChange={set("on_date")} required /></FormRow>
          <FormRow label="Account">
            <select value={values.account_id} onChange={set("account_id")}>
              <option value="">None</option>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </FormRow>
          <FormRow label="Note">
            <input value={values.note} onChange={set("note")} maxLength={200} placeholder="Optional" />
          </FormRow>
        </Group>

        <ErrorBanner error={save.error || remove.error} />
        {entry && (
          <Group>
            <button type="button" className="row action danger" onClick={del} disabled={remove.busy}><Trash2 size={18} /> Delete line</button>
          </Group>
        )}
      </form>
    </Sheet>
  );
}
