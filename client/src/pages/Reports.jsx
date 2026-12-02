// Reports (optional feature): a year month by month, by account and by manufacturer.
import { useMemo, useState } from "react";
import { Download, Printer, RefreshCw } from "lucide-react";
import { api } from "../lib/api";
import { usd, inr, monthLabel } from "../lib/format";
import { PageHeader, Loading, ErrorBanner, Empty, Stat, useLoad, useSubmit } from "../components/ui";

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// A "nice" axis top: 1, 2, 2.5 or 5 × 10^n at or above the value.
function niceMax(value) {
  if (value <= 0) return 0;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 2.5, 5, 10].map(m => m * power).find(m => m >= value);
}
const compactInr = value => {
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 1e7) return `${sign}₹${+(abs / 1e7).toFixed(1)}Cr`;
  if (abs >= 1e5) return `${sign}₹${+(abs / 1e5).toFixed(1)}L`;
  if (abs >= 1e3) return `${sign}₹${+(abs / 1e3).toFixed(0)}k`;
  return `${sign}₹${Math.round(abs)}`;
};

// Profit per month: one series, bars from a zero line (losses go below it).
function ProfitChart({ months }) {
  const [hover, setHover] = useState(null);
  const W = 720, H = 240, left = 52, right = 8, top = 12, bottom = 26;
  const values = months.map(m => m.profit_inr);
  const hi = niceMax(Math.max(0, ...values));
  const lo = -niceMax(Math.max(0, ...values.map(v => -v)));
  const span = hi - lo || 1;
  const y = v => top + ((hi - v) / span) * (H - top - bottom);
  const slot = (W - left - right) / 12;
  const barW = Math.min(30, slot - 10);
  const ticks = lo < 0 ? [hi, 0, lo] : [hi, hi / 2, 0];

  // Bar with 4px rounded corners on the data end only.
  const bar = (x, v) => {
    const y0 = y(0), y1 = y(v), r = Math.min(4, Math.abs(y1 - y0), barW / 2);
    if (Math.abs(y1 - y0) < 0.5) return "";
    const dir = v >= 0 ? 1 : -1;
    return `M${x},${y0} V${y1 + dir * r} Q${x},${y1} ${x + r},${y1} H${x + barW - r} Q${x + barW},${y1} ${x + barW},${y1 + dir * r} V${y0} Z`;
  };

  return (
    <div className="chart-wrap" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Profit by month">
        {ticks.map(t => (
          <g key={t}>
            <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} className={t === 0 ? "axis-zero" : "grid"} />
            <text x={left - 8} y={y(t) + 4} className="tick" textAnchor="end">{compactInr(t)}</text>
          </g>
        ))}
        {months.map((m, i) => {
          const x = left + i * slot + (slot - barW) / 2;
          return (
            <g key={m.month}>
              <path d={bar(x, m.profit_inr)} className={`bar ${hover === i ? "on" : ""} ${hover != null && hover !== i ? "dim" : ""}`} />
              <text x={x + barW / 2} y={H - 8} className="tick" textAnchor="middle">{MONTH_SHORT[i]}</text>
              {/* Hit target: the whole column, bigger than the bar */}
              <rect x={left + i * slot} y={top} width={slot} height={H - top - bottom} fill="transparent"
                onMouseEnter={() => setHover(i)} onClick={() => setHover(h => (h === i ? null : i))} />
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <div className="chart-tip" style={{ left: `${((left + hover * slot + slot / 2) / W) * 100}%` }}>
          <strong>{monthLabel(months[hover].month)}</strong>
          <span>Profit <b>{inr(months[hover].profit_inr)}</b></span>
          <span>{months[hover].orders} order{months[hover].orders === 1 ? "" : "s"} · payout {usd(months[hover].net_usd)}</span>
        </div>
      )}
    </div>
  );
}

function MoneyTable({ rows, firstLabel, total, nameOf, showMaking }) {
  return (
    <div className="table-wrap">
      <table className="table compact">
        <thead>
          <tr>
            <th>{firstLabel}</th><th className="num">Orders</th><th className="num">Payout ($)</th>
            <th className="num">Payout (₹)</th>{showMaking && <th className="num">Making (₹)</th>}
            <th className="num">Costs (₹)</th><th className="num">Profit (₹)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={nameOf(r)} className={r.orders ? "" : "faint-row"}>
              <td>{nameOf(r)}</td><td className="num">{r.orders}</td><td className="num">{usd(r.net_usd)}</td>
              <td className="num">{inr(r.net_inr)}</td>{showMaking && <td className="num">{inr(r.making_inr)}</td>}
              <td className="num">{inr(r.cost_inr)}</td>
              <td className={`num ${r.profit_inr < 0 ? "neg" : r.orders ? "pos" : ""}`}>{inr(r.profit_inr)}</td>
            </tr>
          ))}
        </tbody>
        {total && (
          <tfoot>
            <tr>
              <td>Total</td><td className="num">{total.orders}</td><td className="num">{usd(total.net_usd)}</td>
              <td className="num">{inr(total.net_inr)}</td>{showMaking && <td className="num">{inr(total.making_inr)}</td>}
              <td className="num">{inr(total.cost_inr)}</td>
              <td className={`num ${total.profit_inr < 0 ? "neg" : "pos"}`}>{inr(total.profit_inr)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

// Spreadsheet of every order in the year (opens in Excel / Google Sheets).
const CSV_COLUMNS = [
  ["Order date", o => o.order_date], ["eBay order no", o => o.ebay_order_no], ["Product", o => o.product_name],
  ["eBay account", o => o.ebay_accounts?.name], ["Manufacturer", o => o.manufacturers?.name], ["Status", o => o.status],
  ["Order total $", o => o.order_total_usd], ["Sales tax $", o => o.tax_usd], ["Retail delivery fees $", o => o.delivery_fee_usd],
  ["Transaction fees $", o => o.transaction_fee_usd], ["Ad fee $", o => o.ad_fee_usd], ["Other eBay fees $", o => o.other_fee_usd],
  ["Refund $", o => o.refund_usd], ["Order earnings $", o => o.net_usd],
  ["Rate", o => o.usd_inr_rate], ["Payout Rs", o => o.net_inr], ["Making Rs", o => o.making_inr],
  ["Shipping Rs", o => o.shipping_inr], ["Packing Rs", o => o.packing_inr], ["Return Rs", o => o.return_inr],
  ["Other Rs", o => o.other_inr], ["Total costs Rs", o => o.cost_inr], ["Profit Rs", o => o.profit_inr]
];
const csvCell = value => {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export default function Reports() {
  const [year, setYear] = useState(new Date().getFullYear());
  const report = useLoad(() => api.reports(year), [year]);
  const download = useSubmit();
  const data = report.data;
  const hasOrders = data?.totals.orders > 0;
  const bestMonth = useMemo(() => {
    if (!hasOrders) return null;
    return data.months.reduce((best, m) => (m.profit_inr > best.profit_inr ? m : best), data.months[0]);
  }, [data, hasOrders]);

  async function downloadCsv() {
    const orders = await download.run(() => api.orders({ from: `${year}-01-01`, to: `${year}-12-31` }));
    if (!orders) return;
    const lines = [CSV_COLUMNS.map(c => c[0]).join(","), ...orders.slice().reverse().map(o => CSV_COLUMNS.map(c => csvCell(c[1](o))).join(","))];
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `orders-${year}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return (
    <>
      <PageHeader eyebrow="REPORTS" title={`Report ${year}`}>
        <select className="year-select" value={year} onChange={e => setYear(Number(e.target.value))} aria-label="Year">
          {(data?.years || [year]).map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <button className="refresh-btn no-print" onClick={report.reload} disabled={report.loading} aria-label="Refresh">
          <RefreshCw size={16} className={report.loading ? "spin" : ""} />
        </button>
      </PageHeader>

      <ErrorBanner error={report.error || download.error} onRetry={report.reload} />
      {!data ? <Loading /> : !hasOrders ? (
        <section className="panel"><Empty title={`No orders in ${year}`} text="Pick another year." /></section>
      ) : (
        <>
          <div className="row-gap wrap no-print report-actions">
            <button className="ghost-btn" onClick={downloadCsv} disabled={download.busy}>
              <Download size={15} /> {download.busy ? "Preparing…" : "Download Excel (CSV)"}
            </button>
            <button className="ghost-btn" onClick={() => window.print()}><Printer size={15} /> Print / save PDF</button>
          </div>

          <section className="stats-grid">
            <Stat label="Orders" value={data.totals.orders} detail={data.cancelled ? `${data.cancelled} cancelled, not counted` : "Cancelled orders not counted"} />
            <Stat label="Payout ($)" value={usd(data.totals.net_usd)} detail={`Sales ${usd(data.totals.sale_usd)} · fees ${usd(data.totals.fee_usd)}${data.totals.refund_usd ? ` · refunds ${usd(data.totals.refund_usd)}` : ""}${data.totals.charges_usd ? ` · statement charges ${usd(data.totals.charges_usd)}` : ""}`} />
            <Stat label="Costs (₹)" value={inr(data.totals.cost_inr)} detail={`Making ${inr(data.totals.making_inr)} · shipping ${inr(data.totals.shipping_inr)}`} />
            <Stat label="Profit (₹)" value={inr(data.totals.profit_inr)} detail={bestMonth ? `Best month: ${monthLabel(bestMonth.month)}` : ""} />
          </section>

          <section className="panel">
            <div className="panel-heading"><div><h3>Profit by month</h3><p className="muted">₹, after eBay fees and all costs</p></div></div>
            <ProfitChart months={data.months} />
          </section>

          <section className="panel report-table">
            <div className="panel-heading padded"><div><h3>Month by month</h3></div></div>
            <MoneyTable rows={data.months} firstLabel="Month" total={data.totals} nameOf={r => monthLabel(r.month)} />
          </section>

          <section className="content-grid">
            <article className="panel report-table">
              <div className="panel-heading padded"><div><h3>By eBay account</h3></div></div>
              <MoneyTable rows={data.accounts} firstLabel="Account" nameOf={r => r.name} />
            </article>
            <article className="panel report-table">
              <div className="panel-heading padded"><div><h3>By manufacturer</h3></div></div>
              <MoneyTable rows={data.manufacturers} firstLabel="Manufacturer" nameOf={r => r.name} showMaking />
            </article>
          </section>
        </>
      )}
    </>
  );
}
