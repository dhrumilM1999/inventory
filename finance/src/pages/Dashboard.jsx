import { useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardList, DollarSign, IndianRupee, RefreshCw, TrendingUp } from "lucide-react";
import { api } from "../lib/api";
import { usd, inr, thisMonth, monthLabel, shiftMonth } from "../lib/format";
import { PageHeader, Stat, Loading, ErrorBanner, Empty, useLoad } from "../components/ui";

export default function Dashboard({ go }) {
  const [month, setMonth] = useState(thisMonth());
  const dash = useLoad(() => api.dashboard(month), [month]);
  const data = dash.data;
  const t = data?.totals;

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
            <Stat label="Orders this month" value={t.orders} detail={`Sales ${usd(t.sale_usd)}${data.cancelled ? ` · ${data.cancelled} cancelled` : ""}`} icon={ClipboardList} tone="blue" />
            <Stat label="Payout ($)" value={usd(t.net_usd)} detail={`After eBay fees ${usd(t.fee_usd)}${t.refund_usd ? `, refunds ${usd(t.refund_usd)}` : ""}${t.charges_usd ? `, statement charges ${usd(t.charges_usd)}` : ""} · ≈ ${inr(t.net_inr)}`} icon={DollarSign} tone="violet" />
            <Stat label="Costs (₹)" value={inr(t.cost_inr)} detail={`Making ${inr(t.making_inr)} · Shipping ${inr(t.shipping_inr)}`} icon={IndianRupee} tone="amber" />
            <Stat label="Profit (₹)" value={inr(t.profit_inr)} detail="Payout in ₹ minus all costs" icon={TrendingUp} tone={t.profit_inr < 0 ? "red" : "green"} />
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div><h3>Still to come</h3><p className="muted">Payout not yet received in your bank (all months)</p></div>
              <button className="link-btn" onClick={() => go("accounts")}>Payouts →</button>
            </div>
            <div className={`big-number ${data.holderDue > 0 ? "due" : ""}`}>{inr(data.holderDue)}</div>
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div><h3>By eBay account</h3><p className="muted">{monthLabel(data.month)}</p></div>
              <button className="link-btn" onClick={() => go("reports")}>Reports →</button>
            </div>
            {data.accounts.length ? (
              <ul className="ledger-list">
                {data.accounts.map(a => (
                  <li key={a.id}>
                    <div><strong>{a.name}</strong><span>{a.orders} order{a.orders === 1 ? "" : "s"} · payout {usd(a.net_usd)} · still to come {inr(a.due_inr)}</span></div>
                    <b className={a.profit_inr < 0 ? "neg" : ""}>{inr(a.profit_inr)}</b>
                  </li>
                ))}
              </ul>
            ) : <Empty title="No orders this month" text="Orders you add in the Orders app show up here." />}
          </section>
        </>
      )}
    </>
  );
}
