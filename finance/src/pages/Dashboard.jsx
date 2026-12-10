// Dashboard: this month's money, where it went, and what is still to reach your bank.
import { useState } from "react";
import { ChevronLeft, ChevronRight, DollarSign, IndianRupee, Receipt, RefreshCw, TrendingUp } from "lucide-react";
import { api } from "../lib/api";
import { usd, inr, thisMonth, monthLabel, shiftMonth, kindInfo } from "../lib/format";
import { PageHeader, Stat, Loading, ErrorBanner, Empty, useLoad } from "../components/ui";

export default function Dashboard({ go }) {
  const [month, setMonth] = useState(thisMonth());
  const dash = useLoad(() => api.dashboard(month), [month]);
  const data = dash.data;
  const t = data?.totals;
  const a = data?.allTime;
  const spent = data?.categories.filter(c => kindInfo(c.kind).sign !== 0) || [];

  return (
    <>
      <PageHeader eyebrow="HISAB" title="Dashboard">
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
      {!data ? <Loading text="Loading… (the server may take up to a minute to wake up)" /> : (
        <>
          <section className="stats-grid">
            <Stat label="Earned" value={inr(t.earned_inr)} detail={t.earned_usd ? `${usd(t.earned_usd)} from eBay` : "Nothing this month"} icon={DollarSign} tone="green" />
            <Stat label="Charges" value={inr(t.charges_inr)} detail={t.charges_usd ? `${usd(t.charges_usd)} taken off` : "Fees, ads, refunds"} icon={Receipt} tone="red" />
            <Stat label="Investment" value={inr(t.investment_inr)} detail="Making, packing, stock…" icon={IndianRupee} tone="amber" />
            <Stat label="Profit" value={inr(t.profit_inr)} detail="Earned − charges − investment" icon={TrendingUp} tone={t.profit_inr < 0 ? "red" : "green"} />
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div><h3>Still to reach your bank</h3><p className="muted">All months: earned − charges − received</p></div>
              <button className="link-btn" onClick={() => go("book")}>Money book →</button>
            </div>
            <div className={`big-number ${a.pending_inr > 0 ? "due" : ""}`}>{inr(a.pending_inr)}</div>
            <p className="muted small-gap">Received so far {inr(a.received_inr - a.paid_inr)} · total profit {inr(a.profit_inr)}</p>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div><h3>Where the money went</h3><p className="muted">{monthLabel(data.month)}</p></div>
              <button className="link-btn" onClick={() => go("reports")}>Reports →</button>
            </div>
            {spent.length ? (
              <ul className="ledger-list">
                {spent.map(c => {
                  const info = kindInfo(c.kind);
                  return (
                    <li key={`${c.kind}|${c.category}`}>
                      <div><strong>{c.category}</strong><span>{info.label}{c.count > 1 ? ` · ${c.count} entries` : ""}</span></div>
                      <b className={info.tone}>{info.sign > 0 ? "+" : "−"}{inr(c.amount_inr)}</b>
                    </li>
                  );
                })}
              </ul>
            ) : <Empty title="Nothing this month" text="Add entries in the money book." />}
          </section>

          {data.accounts.length > 1 && (
            <section className="panel">
              <div className="panel-heading"><div><h3>By eBay account</h3><p className="muted">All months</p></div></div>
              <ul className="ledger-list">
                {data.accounts.map(acc => (
                  <li key={acc.id}>
                    <div><strong>{acc.name}</strong><span>profit {inr(acc.totals.profit_inr)}</span></div>
                    <b>{inr(acc.totals.pending_inr)} to come</b>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
