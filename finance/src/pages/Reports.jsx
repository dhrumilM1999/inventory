// Yearly report from the money book: month by month, by category and by eBay account.
import { useMemo, useState } from "react";
import { Download, Printer, RefreshCw } from "lucide-react";
import { api } from "../lib/api";
import { inr, monthLabel, kindInfo } from "../lib/format";
import { PageHeader, Loading, ErrorBanner, Empty, Stat, useLoad } from "../components/ui";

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
          <span>Earned {inr(months[hover].earned_inr)} · charges {inr(months[hover].charges_inr)}</span>
        </div>
      )}
    </div>
  );
}

function MoneyTable({ rows, firstLabel, total, nameOf }) {
  const cells = r => (
    <>
      <td className="num">{inr(r.earned_inr)}</td><td className="num">{inr(r.charges_inr)}</td>
      <td className="num">{inr(r.investment_inr)}</td>
      <td className={`num ${r.profit_inr < 0 ? "neg" : r.entries ? "pos" : ""}`}>{inr(r.profit_inr)}</td>
      <td className="num">{inr(r.received_inr - r.paid_inr)}</td>
    </>
  );
  return (
    <div className="table-wrap">
      <table className="table compact">
        <thead>
          <tr>
            <th>{firstLabel}</th><th className="num">Earned</th><th className="num">Charges</th>
            <th className="num">Investment</th><th className="num">Profit</th><th className="num">Received</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => <tr key={nameOf(r)} className={r.entries ? "" : "faint-row"}><td>{nameOf(r)}</td>{cells(r)}</tr>)}
        </tbody>
        {total && <tfoot><tr><td>Total</td>{cells(total)}</tr></tfoot>}
      </table>
    </div>
  );
}

// Spreadsheet of every line in the year (opens in Excel / Google Sheets).
const CSV_COLUMNS = [
  ["Date", e => e.on_date], ["Type", e => kindInfo(e.kind).label], ["Category", e => e.category],
  ["eBay account", e => e.fin_accounts?.name], ["Currency", e => e.currency], ["Amount", e => e.amount],
  ["Rate", e => e.usd_inr_rate], ["Amount Rs", e => e.amount_inr], ["Note", e => e.note]
];
const csvCell = value => {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export default function Reports() {
  const [year, setYear] = useState(new Date().getFullYear());
  const report = useLoad(() => api.reports(year), [year]);
  const data = report.data;
  const hasEntries = data?.totals.entries > 0;
  const bestMonth = useMemo(() => {
    if (!hasEntries) return null;
    return data.months.reduce((best, m) => (m.profit_inr > best.profit_inr ? m : best), data.months[0]);
  }, [data, hasEntries]);

  async function downloadCsv() {
    const { entries } = await api.entries({});
    const rows = entries.filter(e => e.on_date.startsWith(String(year))).sort((a, b) => a.on_date.localeCompare(b.on_date));
    const lines = [CSV_COLUMNS.map(c => c[0]).join(","), ...rows.map(e => CSV_COLUMNS.map(c => csvCell(c[1](e))).join(","))];
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `hisab-${year}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return (
    <>
      <PageHeader eyebrow="HISAB" title={`Report ${year}`}>
        <select className="year-select" value={year} onChange={e => setYear(Number(e.target.value))} aria-label="Year">
          {(data?.years || [year]).map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <button className="refresh-btn no-print" onClick={report.reload} disabled={report.loading} aria-label="Refresh">
          <RefreshCw size={16} className={report.loading ? "spin" : ""} />
        </button>
      </PageHeader>

      <ErrorBanner error={report.error} onRetry={report.reload} />
      {!data ? <Loading /> : !hasEntries ? (
        <section className="panel"><Empty title={`Nothing in ${year}`} text="Pick another year." /></section>
      ) : (
        <>
          <div className="row-gap wrap no-print report-actions">
            <button className="ghost-btn" onClick={downloadCsv}>
              <Download size={15} /> Download Excel (CSV)
            </button>
            <button className="ghost-btn" onClick={() => window.print()}><Printer size={15} /> Print / save PDF</button>
          </div>

          <section className="stats-grid">
            <Stat label="Earned" value={inr(data.totals.earned_inr)} detail="All money made" />
            <Stat label="Charges" value={inr(data.totals.charges_inr)} detail="Fees, ads, refunds, bank cut" />
            <Stat label="Investment" value={inr(data.totals.investment_inr)} detail="Making, packing, stock…" />
            <Stat label="Profit" value={inr(data.totals.profit_inr)} detail={bestMonth ? `Best month: ${monthLabel(bestMonth.month)}` : ""} />
          </section>

          <section className="panel">
            <div className="panel-heading"><div><h3>Profit by month</h3><p className="muted">₹, after charges and investment</p></div></div>
            <ProfitChart months={data.months} />
          </section>

          <section className="panel report-table">
            <div className="panel-heading padded"><div><h3>Month by month</h3></div></div>
            <MoneyTable rows={data.months} firstLabel="Month" total={data.totals} nameOf={r => monthLabel(r.month)} />
          </section>

          <section className="panel">
            <div className="panel-heading"><div><h3>By category</h3><p className="muted">Where money came from and went, {year}</p></div></div>
            <ul className="ledger-list">
              {data.categories.map(c => {
                const info = kindInfo(c.kind);
                return (
                  <li key={`${c.kind}|${c.category}`}>
                    <div><strong>{c.category}</strong><span>{info.label} · {c.count} entr{c.count === 1 ? "y" : "ies"}</span></div>
                    <b className={info.tone}>{info.sign > 0 ? "+" : info.sign < 0 ? "−" : ""}{inr(c.amount_inr)}</b>
                  </li>
                );
              })}
            </ul>
          </section>

          {data.accounts.length > 1 && (
            <section className="panel report-table">
              <div className="panel-heading padded"><div><h3>By eBay account</h3></div></div>
              <MoneyTable rows={data.accounts} firstLabel="Account" nameOf={r => r.name} />
            </section>
          )}
        </>
      )}
    </>
  );
}
