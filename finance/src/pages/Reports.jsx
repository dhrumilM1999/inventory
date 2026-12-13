// Yearly report from the money book: profit chart, month by month, by category and by eBay account.
import { useMemo, useState } from "react";
import { Banknote, Download, Hammer, Printer, ReceiptText, TrendingUp } from "lucide-react";
import { api } from "../lib/api";
import { inr, monthLabel, kindInfo, pct, categoryMoney, totalMoney, receivedMoney } from "../lib/format";
import { lineIcon } from "../components/icons";
import { Page, Group, Row, Tile, Loading, ErrorBanner, Empty, useLoad } from "../components/ui";

const MONTH_SHORT = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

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

// Profit per month: bars from a zero line (losses go below it, in red).
function ProfitChart({ months }) {
  const [hover, setHover] = useState(null);
  const W = 360, H = 190, left = 40, right = 4, top = 12, bottom = 22;
  const values = months.map(m => m.profit_inr);
  const hi = niceMax(Math.max(0, ...values));
  const lo = -niceMax(Math.max(0, ...values.map(v => -v)));
  const span = hi - lo || 1;
  const y = v => top + ((hi - v) / span) * (H - top - bottom);
  const slot = (W - left - right) / 12;
  const barW = Math.min(16, slot - 6);
  const ticks = lo < 0 ? [hi, 0, lo] : [hi, hi / 2, 0];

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
            <text x={left - 6} y={y(t) + 4} className="tick" textAnchor="end">{compactInr(t)}</text>
          </g>
        ))}
        {months.map((m, i) => {
          const x = left + i * slot + (slot - barW) / 2;
          return (
            <g key={m.month}>
              <path d={bar(x, m.profit_inr)} className={`bar ${m.profit_inr < 0 ? "loss" : ""} ${hover != null && hover !== i ? "dim" : ""}`} />
              <text x={x + barW / 2} y={H - 6} className="tick" textAnchor="middle">{MONTH_SHORT[i]}</text>
              <rect x={left + i * slot} y={top} width={slot} height={H - top - bottom} fill="transparent"
                onMouseEnter={() => setHover(i)} onClick={() => setHover(h => (h === i ? null : i))} />
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <div className="chart-tip" style={{ left: `${Math.min(80, Math.max(20, ((left + hover * slot + slot / 2) / W) * 100))}%` }}>
          <strong>{monthLabel(months[hover].month)}</strong>
          <span>Profit <b>{inr(months[hover].profit_inr)}</b></span>
          <span>Earned {totalMoney(months[hover], "earned").main} · charges {totalMoney(months[hover], "charges").main}</span>
        </div>
      )}
    </div>
  );
}

// Spreadsheet of every line in the year (opens in Excel / Google Sheets).
const CSV_COLUMNS = [
  ["Date", e => e.on_date], ["Type", e => kindInfo(e.kind).label], ["Category", e => e.category],
  ["eBay account", e => e.fin_accounts?.name], ["Currency", e => e.currency], ["Amount", e => e.amount],
  ["Rate", e => e.usd_inr_rate], ["Amount Rs", e => e.amount_inr], ["From", e => (e.source === "ebay" ? "eBay" : "Typed")], ["Note", e => e.note]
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
  const t = data?.totals;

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
    <Page title="Reports" subtitle={String(year)}
      right={
        <select className="pill-select no-print" value={year} onChange={e => setYear(Number(e.target.value))} aria-label="Year">
          {(data?.years || [year]).map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      }>
      <ErrorBanner error={report.error} onRetry={report.reload} />
      {!data ? <Loading /> : !hasEntries ? (
        <Empty title={`Nothing in ${year}`} text="Pick another year." />
      ) : (
        <>
          <section className="tiles four">
            <Tile label="Earned" icon={Banknote} color="green" value={totalMoney(t, "earned").main} sub={totalMoney(t, "earned").sub || "All money made"} />
            <Tile label="Charges" icon={ReceiptText} color="red" value={totalMoney(t, "charges").main} sub={`${totalMoney(t, "charges").sub ? `${totalMoney(t, "charges").sub} · ` : ""}${pct(t.charges_inr, t.earned_inr)} of earned`} />
            <Tile label="Investment" icon={Hammer} color="orange" value={inr(t.investment_inr)} sub="Making, packing…" />
            <Tile label="Profit" icon={TrendingUp} color={t.profit_inr < 0 ? "red" : "green"} value={inr(t.profit_inr)}
              tone={t.profit_inr < 0 ? "neg" : ""} sub={bestMonth ? `Best: ${monthLabel(bestMonth.month)}` : ""} />
          </section>

          <Group header="Profit by month" footer="Tap a bar for details. ₹, after charges and investment.">
            <div className="card-pad"><ProfitChart months={data.months} /></div>
          </Group>

          <Group header="Month by month">
            {data.months.filter(m => m.entries > 0).reverse().map(m => (
              <Row key={m.month} title={monthLabel(m.month)}
                sub={`Earned ${totalMoney(m, "earned").main} · eBay took ${pct(m.charges_inr, m.earned_inr)} · received ${receivedMoney(m).main}`}
                value={inr(m.profit_inr)} tone={m.profit_inr < 0 ? "neg" : "pos"} valueSub="profit" />
            ))}
          </Group>

          <Group header="By category">
            {data.categories.map(c => {
              const info = kindInfo(c.kind);
              const ic = lineIcon(c.kind, c.category);
              return (
                <Row key={`${c.kind}|${c.category}`} icon={ic.icon} color={ic.color} title={c.category}
                  sub={`${info.label} · ${c.count} line${c.count === 1 ? "" : "s"}${c.kind === "charge" ? ` · ${pct(c.amount_inr, t.earned_inr)} of earned` : ""}`}
                  value={categoryMoney(c)} tone={info.tone} />
              );
            })}
          </Group>

          {data.accounts.length > 1 && (
            <Group header="By eBay account">
              {data.accounts.map(acc => (
                <Row key={acc.id} title={acc.name} sub={`Earned ${totalMoney(acc, "earned").main} · charges ${totalMoney(acc, "charges").main}`}
                  value={inr(acc.profit_inr)} tone={acc.profit_inr < 0 ? "neg" : "pos"} valueSub="profit" />
              ))}
            </Group>
          )}

          <Group header="Export" footer="The spreadsheet has every line of the year and opens in Excel or Google Sheets.">
            <Row icon={Download} color="green" title="Download spreadsheet (CSV)" onPress={downloadCsv} />
            <Row icon={Printer} color="gray" title="Print or save as PDF" onPress={() => window.print()} />
          </Group>
        </>
      )}
    </Page>
  );
}
