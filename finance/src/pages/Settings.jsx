// Settings: default $→₹ rate for new orders, optional automatic market rate.
import { useEffect, useState } from "react";
import { ListChecks, TrendingUp } from "lucide-react";
import { api } from "../lib/api";
import { PageHeader, Field, Loading, ErrorBanner, Switch, useSubmit } from "../components/ui";

export default function Settings({ settings, onSettings }) {
  const save = useSubmit();
  const [rate, setRate] = useState("");
  const [cut, setCut] = useState("");
  useEffect(() => {
    if (!settings) return;
    setRate(settings.usd_inr_rate);
    setCut(settings.rate_cut_pct);
  }, [settings]);

  async function apply(body) {
    const result = await save.run(() => api.saveSettings(body));
    if (result) onSettings(result);
  }

  if (!settings) return <><PageHeader eyebrow="HISAB" title="Settings" /><Loading /></>;
  const updated = settings.rate_fetched_at
    ? new Date(settings.rate_fetched_at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <>
      <PageHeader eyebrow="HISAB" title="Settings" />
      <section className="panel narrow">
        <h3>New orders</h3>
        <div className="feature-row">
          <span className="feature-icon"><ListChecks size={16} /></span>
          <div className="feature-text">
            <strong>Only order earnings</strong>
            <span>New orders ask for one amount: the order earnings eBay shows. Off: enter eBay's full breakdown (order total, sales tax, delivery fees, transaction fees, ad fee, other fees, refund).</span>
          </div>
          <Switch checked={settings.simple_entry} label="Only order earnings" disabled={save.busy} onChange={value => apply({ simple_entry: value })} />
        </div>
      </section>

      <section className="panel narrow">
        <h3>$ → ₹ rate</h3>
        <p className="muted">Used as the default for new orders and payouts. Each order keeps its own rate.</p>
        <form className="form" onSubmit={e => { e.preventDefault(); apply({ usd_inr_rate: rate }); }}>
          <Field label="1 USD in ₹" hint={settings.auto_rate ? `Set automatically${updated ? ` · updated ${updated}` : ""}` : ""}>
            <input type="number" step="0.0001" min="0.0001" value={rate} onChange={e => setRate(e.target.value)} disabled={settings.auto_rate} required />
          </Field>
          {!settings.auto_rate && <button className="primary-btn small" disabled={save.busy}>Save rate</button>}
        </form>

        <div className="feature-row">
          <span className="feature-icon"><TrendingUp size={16} /></span>
          <div className="feature-text">
            <strong>Automatic rate</strong>
            <span>Fetches the market rate twice a day. You can take off a few % for bank / Payoneer charges.</span>
          </div>
          <Switch checked={settings.auto_rate} label="Automatic rate" disabled={save.busy} onChange={value => apply({ auto_rate: value })} />
        </div>
        {settings.auto_rate && (
          <Field label="Take off for bank charges (%)">
            <input type="number" min="0" max="20" step="0.1" value={cut} onChange={e => setCut(e.target.value)}
              onBlur={() => Number(cut) !== settings.rate_cut_pct && apply({ rate_cut_pct: cut })} />
          </Field>
        )}
        {settings.rate_error && <p className="field-hint neg">Could not fetch the rate just now; using the last one.</p>}
        <ErrorBanner error={save.error} />
      </section>
    </>
  );
}
