import { useEffect, useState } from "react";
import { AlertTriangle, BarChart3, Ban, Camera, FileText, Users, Copy, ExternalLink, Gem, HandCoins, Link2, MessageCircle, RefreshCw, RotateCcw, ShieldCheck, TrendingUp } from "lucide-react";
import { api } from "../lib/api";
import { PageHeader, Field, Loading, ErrorBanner, Switch, useLoad, useSubmit } from "../components/ui";

// Optional features. Off = hidden everywhere; nothing is required and saved data stays.
const FEATURES = [
  { group: "Orders", key: "late_alerts", icon: AlertTriangle, title: "Late order alerts",
    text: "Marks orders that passed eBay's ship-by date or sit at one step too long. Adds a \"Late\" filter, a dashboard list and a ship-by date on orders." },
  { group: "Orders", key: "photos", icon: Camera, title: "Order photos",
    text: "Add the reference design and the final product photo to an order, and share them on WhatsApp." },
  { group: "Orders", key: "jewelry", icon: Gem, title: "Jewelry details",
    text: "Metal, carat, shape, ring size and stone on each order, plus a button that sends these details to the manufacturer on WhatsApp." },
  { group: "Hisab & paisa", key: "settlement", icon: HandCoins, title: "Account holder settlement",
    text: "A khata for each eBay account holder: payout that reached them, money they sent you, their share, and the balance. Sends a WhatsApp summary." },
  { group: "Hisab & paisa", key: "refunds", icon: RotateCcw, title: "Refunds & returns",
    text: "Refund to the buyer ($) and return costs (₹) on an order. Profit takes them off automatically." },
  { group: "Hisab & paisa", key: "reports", icon: BarChart3, title: "Reports",
    text: "A Reports page: profit by month with a chart, totals by eBay account and manufacturer, and Excel / PDF download." },
  { group: "Hisab & paisa", key: "statements", icon: FileText, title: "Monthly eBay charges",
    text: "Add charges from eBay's monthly financial statement that are not on one order (other fees, shipping labels, claims, disputes…). They come off that month's payout and profit." },
  { group: "Hisab & paisa", key: "auto_rate", icon: TrendingUp, title: "Automatic $→₹ rate",
    text: "Fetches the market rate twice a day and uses it as the default for new orders. You can take off a few % for bank / Payoneer charges." },
  { group: "Team", key: "team", icon: Users, title: "Team",
    text: "Make or join a team with an invite code. Everyone keeps their own login and data; the team sees each other's orders (product, status, eBay account, khata) but never any money." }
];
const GROUPS = [...new Set(FEATURES.map(f => f.group))];

function FeaturesCard({ settings, onSaved }) {
  const save = useSubmit();
  const [days, setDays] = useState(settings.late_after_days);
  const [cut, setCut] = useState(settings.rate_cut_pct);
  useEffect(() => { setDays(settings.late_after_days); }, [settings.late_after_days]);
  useEffect(() => { setCut(settings.rate_cut_pct); }, [settings.rate_cut_pct]);
  function saveCut() {
    const n = Number(cut || 0);
    if (n === settings.rate_cut_pct) return;
    if (n >= 0 && n <= 20) apply({ rate_cut_pct: n });
    else { setCut(settings.rate_cut_pct); save.setError("Rate cut must be from 0 to 20%."); }
  }

  async function apply(body) {
    const result = await save.run(() => api.saveSettings(body));
    if (result) onSaved(result);
  }
  function saveDays() {
    const n = Number(days);
    if (n === settings.late_after_days) return;
    if (Number.isInteger(n) && n >= 1 && n <= 90) apply({ late_after_days: n });
    else { setDays(settings.late_after_days); save.setError("Days must be a whole number from 1 to 90."); }
  }

  return (
    <section className="panel narrow">
      <h3>Extra features</h3>
      <p className="muted">Switch on only what you need. Turning a feature off just hides it; nothing you saved is deleted.</p>
      {GROUPS.map(group => (
      <div key={group} className="feature-group">
      <h4 className="form-section">{group}</h4>
      <ul className="feature-list">
        {FEATURES.filter(f => f.group === group).map(f => {
          const on = settings.features[f.key];
          return (
            <li key={f.key}>
              <div className="feature-row">
                <span className="feature-icon"><f.icon size={16} /></span>
                <div className="feature-text"><strong>{f.title}</strong><span>{f.text}</span></div>
                <Switch checked={on} label={f.title} disabled={save.busy}
                  onChange={value => apply({ features: { [f.key]: value } })} />
              </div>
              {f.key === "late_alerts" && on && (
                <div className="feature-extra">
                  <Field label="Alert when an order stays at one step for (days)">
                    <input type="number" min="1" max="90" step="1" value={days}
                      onChange={e => setDays(e.target.value)} onBlur={saveDays}
                      onKeyDown={e => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())} />
                  </Field>
                </div>
              )}
              {f.key === "auto_rate" && on && (
                <div className="feature-extra">
                  <Field label="Take off for bank charges (%)" hint={`Market rate minus this %. Now: 1 USD = ₹${settings.usd_inr_rate}${settings.rate_fetched_at ? ` · updated ${new Date(settings.rate_fetched_at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}`}>
                    <input type="number" min="0" max="20" step="0.1" value={cut}
                      onChange={e => setCut(e.target.value)} onBlur={saveCut}
                      onKeyDown={e => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())} />
                  </Field>
                  {settings.rate_error && <p className="field-hint neg">Could not fetch the rate just now; using the last one.</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      </div>
      ))}
      <ErrorBanner error={save.error} />
    </section>
  );
}

// Secret link to the activity log (who signed in, what changed).
function ActivityLinkCard() {
  const link = useLoad(() => api.activityLink());
  const action = useSubmit();
  const [copied, setCopied] = useState(false);
  const token = link.data?.link?.token;
  const url = token ? `${window.location.origin}/#log/${token}` : "";

  async function create(confirmReplace) {
    if (confirmReplace && !window.confirm("Make a new link? The old link will stop working.")) return;
    const res = await action.run(() => api.createActivityLink());
    if (res) { link.setData(res); setCopied(false); }
  }
  async function turnOff() {
    if (!window.confirm("Turn off the link? Anyone who has it will lose access.")) return;
    const ok = await action.run(() => api.revokeActivityLink().then(() => true));
    if (ok) link.setData({ link: null });
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link:", url);
    }
  }

  return (
    <section className="panel narrow">
      <h3>Activity log</h3>
      <p className="muted">
        A private link that shows who signed in, when, from which device, and what was added, changed or deleted.
        Only people you share the link with can open it — no sign-in needed. Keep it secret.
      </p>
      <ErrorBanner error={link.error || action.error} onRetry={link.reload} />
      {link.loading && !link.data ? <Loading /> : token ? (
        <div className="form">
          <Field label="Your private link">
            <input readOnly value={url} onFocus={e => e.target.select()} />
          </Field>
          <div className="row-gap">
            <button className="primary-btn small" onClick={copy}><Copy size={15} /> {copied ? "Copied!" : "Copy link"}</button>
            <a className="ghost-btn" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Open</a>
            <a className="ghost-btn" href={`https://wa.me/?text=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={15} /> WhatsApp</a>
          </div>
          <div className="row-gap">
            <button className="ghost-btn" onClick={() => create(true)} disabled={action.busy}><RefreshCw size={15} /> New link</button>
            <button className="ghost-btn danger" onClick={turnOff} disabled={action.busy}><Ban size={15} /> Turn off</button>
          </div>
        </div>
      ) : (
        <button className="primary-btn small" onClick={() => create(false)} disabled={action.busy}>
          <Link2 size={15} /> Create private link
        </button>
      )}
    </section>
  );
}

export default function Settings({ onSettings }) {
  const settings = useLoad(() => api.settings());
  const [rate, setRate] = useState("");
  const [saved, setSaved] = useState(false);
  const save = useSubmit();

  useEffect(() => { if (settings.data) setRate(settings.data.usd_inr_rate); }, [settings.data]);

  async function submit(event) {
    event.preventDefault();
    setSaved(false);
    const result = await save.run(() => api.saveSettings({ usd_inr_rate: rate }));
    if (result) { settings.setData(result); onSettings?.(result); setSaved(true); }
  }

  return (
    <>
      <PageHeader eyebrow="SETTINGS" title="Settings" />
      <ErrorBanner error={settings.error} onRetry={settings.reload} />
      {!settings.data ? <Loading /> : (
        <section className="panel narrow">
          <form onSubmit={submit} className="form">
            <h3>$ → ₹ rate</h3>
            <p className="muted">Used as the default rate for new orders. Existing orders keep the rate they were saved with; you can change it per order.</p>
            <Field label="1 USD = ₹" hint={settings.data.features.auto_rate ? "Set automatically (see Extra features below)." : undefined}>
              <input type="number" step="0.0001" min="0.0001" value={rate} onChange={e => { setRate(e.target.value); setSaved(false); }}
                required readOnly={settings.data.features.auto_rate} />
            </Field>
            <ErrorBanner error={save.error} />
            <div className="form-actions">
              {saved && <span className="saved-note">Saved</span>}
              {!settings.data.features.auto_rate && <button className="primary-btn small" disabled={save.busy}>{save.busy ? "Saving..." : "Save"}</button>}
            </div>
          </form>
        </section>
      )}

      {settings.data && <FeaturesCard settings={settings.data} onSaved={result => { settings.setData(result); onSettings?.(result); }} />}

      <ActivityLinkCard />

      <section className="panel narrow">
        <h3>Privacy & data</h3>
        <p className="muted">How Stockwise stores your data and data received from eBay, and how it is deleted.</p>
        <a className="ghost-btn" href="/privacy.html" target="_blank" rel="noopener">
          <ShieldCheck size={16} /> Privacy policy <ExternalLink size={14} />
        </a>
      </section>
    </>
  );
}
