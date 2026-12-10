import { useState } from "react";
import {
  CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Factory, PackageOpen, Wallet, RefreshCw, XCircle
} from "lucide-react";
import { api } from "../lib/api";
import { inr, shortDate, thisMonth, monthLabel, shiftMonth, STATUSES, lateInfo } from "../lib/format";
import { Money, PageHeader, Stat, Loading, ErrorBanner, Empty, StatusBadge, LateTag, useLoad } from "../components/ui";

export default function Dashboard({ go }) {
  const [month, setMonth] = useState(thisMonth());
  const dash = useLoad(() => api.dashboard(month), [month]);
  const data = dash.data;
  const t = data?.totals;
  // Optional feature: open orders that are late or stuck, most urgent first.
  const RANK = { late: 0, soon: 1, stuck: 2 };
  const late = !data?.settings?.features?.late_alerts ? [] : (data.open || [])
    .map(o => ({ ...o, late: lateInfo(o, data.settings.late_after_days) }))
    .filter(o => o.late)
    .sort((a, b) => RANK[a.late.level] - RANK[b.late.level]);

  return (
    <>
      <PageHeader eyebrow="OVERVIEW" title="Dashboard">
        <div className="month-switch">
          <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
          <strong>{monthLabel(month)}</strong>
          <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month"><ChevronRight size={18} /></button>
        </div>
        <button className="refresh-btn" onClick={dash.reload} disabled={dash.loading} aria-label="Refresh">
          <RefreshCw size={16} className={dash.loading ? "spin" : ""} /> <span className="label">Refresh</span>
        </button>
      </PageHeader>

      <ErrorBanner error={dash.error} onRetry={dash.reload} />
      {!data ? <Loading text="Loading dashboard… (the server may take up to a minute to wake up)" /> : (
        <>
          {late.length > 0 && (
            <section className="panel attention">
              <div className="panel-heading">
                <div><h3>Needs attention</h3><p className="muted">{late.length} order{late.length === 1 ? "" : "s"} late or waiting too long</p></div>
                <button className="link-btn" onClick={() => go("orders")}>Open orders →</button>
              </div>
              <ul className="ledger-list">
                {late.slice(0, 8).map(o => (
                  <li key={o.id}>
                    <div><strong>{o.product_name}</strong><span>{[o.ebay_accounts?.name, o.ebay_order_no && `#${o.ebay_order_no}`, o.late.text].filter(Boolean).join(" · ")}</span></div>
                    <LateTag info={o.late} />
                  </li>
                ))}
              </ul>
              {late.length > 8 && <p className="muted small-note">…and {late.length - 8} more. Use the "Late" filter on Orders.</p>}
            </section>
          )}

          <section className="stats-grid">
            <Stat label="Orders this month" value={t.orders} detail={t.cancelled ? `${t.cancelled} cancelled, not counted` : "Cancelled not counted"} icon={ClipboardList} tone="blue" />
            <Stat label="Delivered" value={t.delivered} detail={`of ${t.orders} this month`} icon={CheckCircle2} tone="green" />
            <Stat label="Not delivered yet" value={data.activeOrders} detail="All months" icon={PackageOpen} tone="amber" />
            <Stat label="Making" value={<Money inr={t.making_inr} />} detail="This month's orders, for the khata" icon={Factory} tone="violet" />
          </section>

          <section className="content-grid">
            <article className="panel">
              <div className="panel-heading">
                <div><h3>Order pipeline</h3><p className="muted">{data.activeOrders} orders not delivered yet (all months)</p></div>
                <button className="link-btn" onClick={() => go("orders")}>Open orders →</button>
              </div>
              <div className="pipeline">
                {STATUSES.filter(s => s.key !== "delivered").map(s => (
                  <div key={s.key} className={`pipe s-${s.key}`}>
                    <strong>{data.pipeline[s.key]}</strong><span>{s.label}</span>
                  </div>
                ))}
              </div>

              <div className="panel-heading spaced"><div><h3>Recently updated</h3></div></div>
              {data.recent.length ? (
                <ul className="ledger-list">
                  {data.recent.map(o => (
                    <li key={o.id}>
                      <div><strong>{o.product_name}</strong><span>{shortDate(o.order_date)} · {o.ebay_accounts?.name}{o.ebay_order_no ? ` · #${o.ebay_order_no}` : ""}</span></div>
                      <StatusBadge status={o.status} />
                    </li>
                  ))}
                </ul>
              ) : <Empty icon={ClipboardList} title="No orders yet" text="Add your first order from the Orders page." />}
            </article>

            <article className="panel">
              <div className="panel-heading">
                <div><h3>Manufacturer dues</h3><p className="muted">Total balance still to pay</p></div>
                <button className="link-btn" onClick={() => go("manufacturers")}>Khata →</button>
              </div>
              <div className="big-number due"><Wallet size={20} /> <Money inr={data.manufacturerDue} /></div>

              <div className="panel-heading spaced">
                <div><h3>By eBay account</h3><p className="muted">{monthLabel(month)}</p></div>
                <button className="link-btn" onClick={() => go("accounts")}>Accounts →</button>
              </div>
              {data.accounts.length ? (
                <table className="table compact">
                  <thead><tr><th>Account</th><th className="num">Orders</th><th className="num">Delivered</th><th className="num">Cancelled</th></tr></thead>
                  <tbody>
                    {data.accounts.map(a => (
                      <tr key={a.id}>
                        <td>{a.name}</td><td className="num">{a.orders}</td>
                        <td className="num">{a.delivered}</td>
                        <td className="num">{a.cancelled ? <span className="faint">{a.cancelled}</span> : 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="muted">No orders this month.</p>}
            </article>
          </section>
        </>
      )}
    </>
  );
}
