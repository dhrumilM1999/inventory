import { useEffect, useState } from "react";
import { Ban, Copy, ExternalLink, Link2, MessageCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import { PageHeader, Field, Loading, ErrorBanner, useLoad, useSubmit } from "../components/ui";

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

export default function Settings() {
  const settings = useLoad(() => api.settings());
  const [rate, setRate] = useState("");
  const [saved, setSaved] = useState(false);
  const save = useSubmit();

  useEffect(() => { if (settings.data) setRate(settings.data.usd_inr_rate); }, [settings.data]);

  async function submit(event) {
    event.preventDefault();
    setSaved(false);
    const result = await save.run(() => api.saveSettings({ usd_inr_rate: rate }));
    if (result) { settings.setData(result); setSaved(true); }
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
            <Field label="1 USD = ₹">
              <input type="number" step="0.0001" min="0.0001" value={rate} onChange={e => { setRate(e.target.value); setSaved(false); }} required />
            </Field>
            <ErrorBanner error={save.error} />
            <div className="form-actions">
              {saved && <span className="saved-note">Saved</span>}
              <button className="primary-btn small" disabled={save.busy}>{save.busy ? "Saving..." : "Save"}</button>
            </div>
          </form>
        </section>
      )}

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
