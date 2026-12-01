import { useEffect, useState } from "react";
import { ExternalLink, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import { PageHeader, Field, Loading, ErrorBanner, useLoad, useSubmit } from "../components/ui";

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
