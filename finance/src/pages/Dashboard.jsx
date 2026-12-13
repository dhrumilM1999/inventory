// Home: what's still to reach your bank, money sitting in eBay right now, and this month.
import { useState } from "react";
import {
  AlertTriangle, Banknote, ChevronLeft, ChevronRight, Clock, Hammer, Hourglass, Lock, ReceiptText,
  RefreshCw, Send, TrendingUp, Wallet
} from "lucide-react";
import { api } from "../lib/api";
import { usd, inr, thisMonth, monthLabel, shiftMonth, kindInfo, shortDate, pct, categoryMoney, totalMoney, receivedMoney } from "../lib/format";
import { lineIcon } from "../components/icons";
import { Page, BarButton, Group, Row, Tile, Loading, ErrorBanner, Empty, Notice, useLoad } from "../components/ui";

const money = a => (!a?.currency || a.currency === "USD" ? usd(a?.value) : `${a.currency} ${a.value}`);

// Money in eBay right now, per connected account (live from eBay, not saved).
function EbayNow({ live, go }) {
  if (!live?.accounts?.length) return null;
  return live.accounts.map(acc => (
    <Group key={acc.id} header={live.accounts.length > 1 ? `In eBay now · ${acc.name}` : "In eBay now"}
      footer={acc.error ? null : acc.last_paid ? `Last payout ${money(acc.last_paid.amount)} on ${shortDate(acc.last_paid.date)}.` : "Live from eBay."}>
      {acc.error ? (
        <Row icon={AlertTriangle} color="orange" title="Couldn't reach eBay" sub={acc.error} wrap onPress={() => go("accounts")} />
      ) : (
        <>
          <Row icon={Wallet} color="green" title="Available" sub="Ready for the next payout" value={money(acc.funds.available)} />
          <Row icon={Hourglass} color="orange" title="Processing" sub="Waiting a few days after the sale" value={money(acc.funds.processing)} />
          {acc.funds.on_hold.value > 0 && <Row icon={Lock} color="red" title="On hold" sub="Held by eBay" value={money(acc.funds.on_hold)} tone="neg" />}
          <Row title="Total in eBay" value={money(acc.funds.total)} />
          {acc.on_the_way.map(p => (
            <Row key={p.id} icon={Send} color="blue" title="On the way to your bank" sub={p.memo || `Started ${shortDate(p.date)}`}
              value={money(p.amount)} tone="in" wrap />
          ))}
          {acc.failed.map(p => (
            <Row key={p.id} icon={AlertTriangle} color="red" title="Payout failed" sub={`${shortDate(p.date)} · ${p.memo || p.status}`}
              value={money(p.amount)} tone="neg" wrap />
          ))}
        </>
      )}
    </Group>
  ));
}

export default function Dashboard({ go, syncTick }) {
  const [month, setMonth] = useState(thisMonth());
  const dash = useLoad(() => api.dashboard(month), [month, syncTick]);
  const live = useLoad(() => api.ebayLive().catch(() => null), []);
  const data = dash.data;
  const t = data?.totals;
  const a = data?.allTime;
  const cats = data?.categories || [];

  // Split this month's charges for the "How much eBay took" bar.
  const sumOf = re => cats.filter(c => c.kind === "charge" && re.test(c.category)).reduce((s, c) => s + c.amount_inr, 0);
  const feeParts = t ? [
    { label: "eBay fees", value: sumOf(/ebay fees|other ebay fees/i), color: "var(--red)" },
    { label: "Ads", value: sumOf(/ad fee/i), color: "var(--orange)" },
    { label: "Refunds", value: sumOf(/refund|dispute/i), color: "var(--purple)" }
  ] : [];
  const other = t ? t.charges_inr - feeParts.reduce((s, p) => s + p.value, 0) : 0;
  if (other > 0.5) feeParts.push({ label: "Other", value: other, color: "var(--gray)" });
  const shownParts = feeParts.filter(p => p.value > 0);

  const refresh = () => { dash.reload(); live.reload(); };

  return (
    <Page title="Hisab" subtitle="Your eBay money at a glance"
      right={<BarButton icon={RefreshCw} label="Refresh" circle onClick={refresh} disabled={dash.loading} spin={dash.loading} />}>
      <ErrorBanner error={dash.error} onRetry={dash.reload} />
      {!data ? <Loading text="Loading… the server may take a minute to wake up" /> : (
        <>
          <section className={`hero ${a.pending_inr <= 0 ? "green" : ""}`}>
            <div className="hero-label">Still to reach your bank</div>
            <div className="hero-amount">{inr(Math.max(0, a.pending_inr))}</div>
            <div className="hero-sub">{a.pending_inr > 0 ? "Earned after charges, minus what you received" : "All settled"}</div>
            <div className="hero-row">
              <div><span>Received</span><b>{receivedMoney(a).main}</b>{receivedMoney(a).sub && <small>{receivedMoney(a).sub}</small>}</div>
              <div><span>Total profit</span><b>{inr(a.profit_inr)}</b></div>
            </div>
          </section>

          <EbayNow live={live.data} go={go} />

          <div className="month-pill">
            <BarButton icon={ChevronLeft} label="Previous month" circle onClick={() => setMonth(shiftMonth(month, -1))} />
            <strong>{monthLabel(month)}</strong>
            <BarButton icon={ChevronRight} label="Next month" circle onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= thisMonth()} />
          </div>

          <section className="tiles four">
            <Tile label="Earned" icon={Banknote} color="green" value={totalMoney(t, "earned").main} sub={totalMoney(t, "earned").sub || "—"} />
            <Tile label="Charges" icon={ReceiptText} color="red" value={totalMoney(t, "charges").main} sub={totalMoney(t, "charges").sub || "—"} />
            <Tile label="Investment" icon={Hammer} color="orange" value={inr(t.investment_inr)} sub="Making, packing…" />
            <Tile label="Profit" icon={TrendingUp} color={t.profit_inr < 0 ? "red" : "green"} value={inr(t.profit_inr)}
              tone={t.profit_inr < 0 ? "neg" : ""} sub={t.earned_inr ? `${pct(t.profit_inr, t.earned_inr)} of earned` : "—"} />
          </section>

          {t.earned_inr > 0 && shownParts.length > 0 && (
            <Group header="How much eBay took" footer={`Charges were ${pct(t.charges_inr, t.earned_inr)} of what you earned in ${monthLabel(month)}.`}>
              <div className="card-pad">
                <div className="meter" role="img" aria-label={`Charges ${pct(t.charges_inr, t.earned_inr)} of earned`}>
                  {shownParts.map(p => (
                    <i key={p.label} style={{ width: `${Math.min(100, (p.value / t.earned_inr) * 100)}%`, background: p.color }} />
                  ))}
                </div>
                <div className="meter-legend">
                  {shownParts.map(p => <span key={p.label}><i style={{ background: p.color }} />{p.label} {pct(p.value, t.earned_inr)}</span>)}
                </div>
              </div>
            </Group>
          )}

          <Group header="Where the money went" action={<button onClick={() => go("book")}>See all</button>}>
            {cats.length ? cats.map(c => {
              const info = kindInfo(c.kind);
              const ic = lineIcon(c.kind, c.category);
              return (
                <Row key={`${c.kind}|${c.category}`} icon={ic.icon} color={ic.color} title={c.category}
                  sub={`${info.label}${c.count > 1 ? ` · ${c.count} lines` : ""}`}
                  value={categoryMoney(c)} tone={info.tone} />
              );
            }) : <Empty icon={Clock} title="Nothing this month" text="Add lines in the money book, or get them from eBay." />}
          </Group>

          {data.accounts.length > 1 && (
            <Group header="By eBay account" footer="All months.">
              {data.accounts.map(acc => (
                <Row key={acc.id} title={acc.name} sub={`Profit ${inr(acc.totals.profit_inr)}`}
                  value={inr(acc.totals.pending_inr)} valueSub="to come" onPress={() => go("accounts")} />
              ))}
            </Group>
          )}
          {live.data && !live.data.accounts.length && (
            <Notice>Connect eBay on the Accounts tab to see money in eBay and payouts on the way.</Notice>
          )}
        </>
      )}
    </Page>
  );
}
