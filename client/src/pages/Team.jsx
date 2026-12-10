// Team (optional feature): see your team's orders — product, status, eBay account
// and khata — but never anyone's money. Each person's own data stays private.
import { useMemo, useState } from "react";
import { Copy, LogOut, MessageCircle, RefreshCw, ShieldCheck, Trash2, Users } from "lucide-react";
import { api } from "../lib/api";
import { shortDate, STATUSES, whatsappLink } from "../lib/format";
import {
  PageHeader, Field, Empty, Loading, ErrorBanner, StatusBadge, Switch, useLoad, useForm, useSubmit
} from "../components/ui";

const isOpen = o => o.status !== "delivered" && o.status !== "cancelled";

export default function Team() {
  const team = useLoad(() => api.team());
  const data = team.data;

  return (
    <>
      <PageHeader eyebrow="TEAM" title={data?.team ? data.team.name : "Team"} />
      <ErrorBanner error={team.error} onRetry={team.reload} />
      {!data ? <Loading /> : data.team
        ? <TeamHome data={data} onChange={team.setData} />
        : <NoTeam onDone={team.setData} />}
    </>
  );
}

function NoTeam({ onDone }) {
  const create = useForm({ name: "", display_name: "" });
  const join = useForm({ code: "", display_name: "" });
  const save = useSubmit();

  async function submit(event, action) {
    event.preventDefault();
    const result = await save.run(action);
    if (result) onDone(result);
  }

  return (
    <>
      <p className="muted team-intro">
        <ShieldCheck size={16} /> Everyone keeps their own login and data. In a team you see each other's orders
        (product, status, eBay account, khata) — never sales, fees, payouts, costs, profit or khata payments.
      </p>
      <section className="card-grid">
        <form className="panel form" onSubmit={e => submit(e, () => api.createTeam(create.values))}>
          <h3>Make a team</h3>
          <p className="muted">You get an invite code to send to the others.</p>
          <Field label="Team name"><input value={create.values.name} onChange={create.set("name")} maxLength={60} required placeholder="e.g. ZWJ" /></Field>
          <Field label="Your name in the team"><input value={create.values.display_name} onChange={create.set("display_name")} maxLength={40} required placeholder="e.g. Dhrumil" /></Field>
          <button className="primary-btn small" disabled={save.busy}>Make team</button>
        </form>
        <form className="panel form" onSubmit={e => submit(e, () => api.joinTeam(join.values))}>
          <h3>Join a team</h3>
          <p className="muted">Ask the team owner for the 8-letter invite code.</p>
          <Field label="Invite code"><input value={join.values.code} onChange={join.set("code")} required placeholder="ABCD2345"
            autoCapitalize="characters" autoComplete="off" className="mono" /></Field>
          <Field label="Your name in the team"><input value={join.values.display_name} onChange={join.set("display_name")} maxLength={40} required /></Field>
          <button className="primary-btn small" disabled={save.busy}>Join team</button>
        </form>
      </section>
      <ErrorBanner error={save.error} />
    </>
  );
}

function TeamHome({ data, onChange }) {
  const { team, me, members } = data;
  const action = useSubmit();
  const [copied, setCopied] = useState(false);
  const run = async (fn, message) => {
    if (message && !window.confirm(message)) return;
    const result = await action.run(fn);
    if (result) onChange(result);
  };
  const inviteText = `Join my team "${team.name}" on OrderDekho: ${window.location.origin}/#team\nInvite code: ${team.invite_code}\n\nYou only see orders (product, status, account, khata). Money stays private.`;

  async function copy() {
    try { await navigator.clipboard.writeText(team.invite_code); setCopied(true); } catch { /* ignore */ }
  }

  return (
    <>
      <section className="card-grid team-top">
        <article className="panel">
          <h3>Invite people</h3>
          <div className="team-code">
            <span className="mono">{team.invite_code}</span>
            <button className="ghost-btn" onClick={copy}><Copy size={14} /> {copied ? "Copied" : "Copy"}</button>
          </div>
          <div className="row-gap wrap">
            <a className="wa-btn" href={whatsappLink("", inviteText)} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Send on WhatsApp</a>
            {team.is_owner && (
              <button className="ghost-btn" disabled={action.busy}
                onClick={() => run(() => api.updateTeam({ new_code: true }), "Make a new code? The old code will stop working (people already in stay in).")}>
                <RefreshCw size={14} /> New code
              </button>
            )}
          </div>
        </article>

        <article className="panel">
          <h3>Me</h3>
          <div className="feature-row">
            <div className="feature-text">
              <strong>Share my orders with the team</strong>
              <span>Only product, dates, status, eBay account and khata name. No money, buyer or tracking.</span>
            </div>
            <Switch checked={me.share_orders} label="Share my orders" disabled={action.busy}
              onChange={value => run(() => api.updateTeamMe({ share_orders: value }))} />
          </div>
          <button className="ghost-btn danger" disabled={action.busy}
            onClick={() => run(() => api.leaveTeam(), team.is_owner
              ? `Delete team "${team.name}" for everyone? Nobody's own orders or data are deleted.`
              : `Leave team "${team.name}"?`)}>
            {team.is_owner ? <><Trash2 size={14} /> Delete team</> : <><LogOut size={14} /> Leave team</>}
          </button>
        </article>
      </section>

      <section className="panel">
        <h3>People ({members.length})</h3>
        <ul className="ledger-list">
          {members.map(m => (
            <li key={m.user_id}>
              <div>
                <strong>{m.display_name}{m.is_me ? " (you)" : ""}</strong>
                <span>{m.is_owner ? "Owner · " : ""}Joined {shortDate(m.joined_at)} · {m.share_orders ? "Sharing orders" : "Not sharing orders"}</span>
              </div>
              <b />
              {team.is_owner && !m.is_me ? (
                <button className="icon-btn" aria-label={`Remove ${m.display_name}`} disabled={action.busy}
                  onClick={() => run(() => api.removeTeamMember(m.user_id), `Remove ${m.display_name} from the team?`)}><Trash2 size={15} /></button>
              ) : <span />}
            </li>
          ))}
        </ul>
      </section>
      <ErrorBanner error={action.error} />

      <TeamOrders key={members.map(m => `${m.user_id}${m.share_orders}`).join()} />
    </>
  );
}

function TeamOrders() {
  const year = String(new Date().getFullYear());
  const [shownYear, setShownYear] = useState(year);
  const list = useLoad(() => api.teamOrders({ year: shownYear === "all" ? undefined : shownYear }), [shownYear]);
  const [person, setPerson] = useState("all");
  const [status, setStatus] = useState("all");

  const all = list.data?.orders || [];
  const people = useMemo(() => [...new Set(all.map(o => o.person))], [all]);
  const byPerson = person === "all" ? all : all.filter(o => o.person === person);
  const shown = byPerson.filter(o => status === "all" || (status === "open" ? isOpen(o) : o.status === status));

  return (
    <section className="panel">
      <div className="card-head">
        <h3>Team orders</h3>
        <select value={shownYear} onChange={e => setShownYear(e.target.value)} aria-label="Year">
          {[0, 1, 2].map(i => String(Number(year) - i)).map(y => <option key={y} value={y}>{y}</option>)}
          <option value="all">All years</option>
        </select>
      </div>
      <ErrorBanner error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? <Loading /> : (
        <>
          {list.data?.hidden_people > 0 && (
            <p className="field-hint">{list.data.hidden_people} {list.data.hidden_people === 1 ? "person is" : "people are"} not sharing orders.</p>
          )}
          <div className="chips">
            <button className={`chip ${person === "all" ? "on" : ""}`} onClick={() => setPerson("all")}>Everyone</button>
            {people.map(p => <button key={p} className={`chip ${person === p ? "on" : ""}`} onClick={() => setPerson(p)}>{p}</button>)}
          </div>

          <div className="team-counts">
            <CountTable title="By khata" orders={byPerson} keyOf={o => o.khata} />
            <CountTable title="By eBay account" orders={byPerson} keyOf={o => o.account} />
            {person === "all" && <CountTable title="By person" orders={byPerson} keyOf={o => o.person} />}
          </div>

          <div className="chips">
            {[["all", "All"], ["open", "Not delivered"], ...STATUSES.map(s => [s.key, s.short]), ["cancelled", "Cancelled"]].map(([key, label]) => (
              <button key={key} className={`chip ${status === key ? "on" : ""}`} onClick={() => setStatus(key)}>{label}</button>
            ))}
          </div>

          {shown.length ? (
            <ul className="team-order-list">
              {shown.map(o => (
                <li key={o.id}>
                  <div>
                    <strong>{o.product_name}{o.quantity > 1 ? ` × ${o.quantity}` : ""}</strong>
                    <span>{shortDate(o.order_date)} · {o.person} · {o.account} · Khata: {o.khata}</span>
                  </div>
                  <StatusBadge status={o.status} />
                </li>
              ))}
            </ul>
          ) : <Empty icon={Users} title="No orders here" text="Change the filters, or wait for the team to add orders." />}
          {list.data?.truncated && <p className="field-hint">Showing the latest 1000 orders.</p>}
        </>
      )}
    </section>
  );
}

function CountTable({ title, orders, keyOf }) {
  const rows = useMemo(() => {
    const map = new Map();
    for (const o of orders) {
      const row = map.get(keyOf(o)) || { name: keyOf(o), total: 0, open: 0, cancelled: 0 };
      row.total += 1;
      if (isOpen(o)) row.open += 1;
      if (o.status === "cancelled") row.cancelled += 1;
      map.set(row.name, row);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [orders, keyOf]);
  if (!rows.length) return null;
  return (
    <table className="table team-count">
      <caption>{title}</caption>
      <thead><tr><th scope="col">Name</th><th scope="col" className="num">Orders</th><th scope="col" className="num">Not delivered</th></tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.name}>
            <td>{r.name}{r.cancelled ? <span className="muted"> · {r.cancelled} cancelled</span> : null}</td>
            <td className="num">{r.total}</td>
            <td className="num">{r.open}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}


