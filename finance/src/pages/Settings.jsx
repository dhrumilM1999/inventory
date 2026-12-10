// Settings: default $→₹ rate, automatic market rate, eBay status, and your sign-in.
import { useEffect, useState } from "react";
import { DollarSign, LogOut, Percent, Store, TrendingUp, UserRound } from "lucide-react";
import { api } from "../lib/api";
import { Page, Group, Row, FormRow, Loading, ErrorBanner, Switch, useLoad, useSubmit } from "../components/ui";

export default function Settings({ settings, onSettings, session, onLogout, go }) {
  const save = useSubmit();
  const ebay = useLoad(() => api.ebayStatus());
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

  if (!settings) return <Page title="Settings"><Loading /></Page>;
  const updated = settings.rate_fetched_at
    ? new Date(settings.rate_fetched_at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <Page title="Settings">
      <Group header="Dollar rate"
        footer={settings.auto_rate
          ? `Fetched from the market twice a day${updated ? ` · updated ${updated}` : ""}.${settings.rate_error ? " Couldn't fetch just now; using the last rate." : ""}`
          : "Used for new $ lines. Each line keeps its own rate."}>
        <Row icon={TrendingUp} color="green" title="Automatic rate">
          <Switch checked={settings.auto_rate} label="Automatic rate" disabled={save.busy} onChange={value => apply({ auto_rate: value })} />
        </Row>
        <form onSubmit={e => { e.preventDefault(); apply({ usd_inr_rate: rate }); }}>
          <FormRow label={<span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}><span className="row-icon ic-blue"><DollarSign /></span>1 USD in ₹</span>}>
            <input type="number" step="0.0001" min="0.0001" value={rate} onChange={e => setRate(e.target.value)}
              onBlur={() => !settings.auto_rate && Number(rate) !== settings.usd_inr_rate && rate && apply({ usd_inr_rate: rate })}
              disabled={settings.auto_rate} required inputMode="decimal" />
          </FormRow>
        </form>
        {settings.auto_rate && (
          <FormRow label={<span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}><span className="row-icon ic-orange"><Percent /></span>Bank cut %</span>}>
            <input type="number" min="0" max="20" step="0.1" value={cut} onChange={e => setCut(e.target.value)} inputMode="decimal"
              onBlur={() => Number(cut) !== settings.rate_cut_pct && apply({ rate_cut_pct: cut })} />
          </FormRow>
        )}
      </Group>
      <ErrorBanner error={save.error} />

      <Group header="eBay" footer="Connect each account on the Accounts tab. Hisab gets new money from eBay by itself when you open it.">
        <Row icon={Store} color="blue" title="eBay connection" value={ebay.data ? (ebay.data.configured ? "Ready" : "Keys not set") : "…"}
          onPress={() => go("accounts")} />
      </Group>

      <Group header="Signed in as">
        <Row icon={UserRound} color="gray" title={session?.user?.email || "You"} />
      </Group>
      <Group>
        <button type="button" className="row action danger" onClick={onLogout}><LogOut size={18} /> Sign Out</button>
      </Group>
    </Page>
  );
}
