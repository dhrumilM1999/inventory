import { useEffect, useMemo, useState } from "react";
import {
  LogIn, LogOut, Plus, Pencil, Trash2, ArrowRightLeft, Wallet, RefreshCw, Link2, Unlink, Monitor, Smartphone, History
} from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { LogoMark } from "../components/Logo";
import { Empty, Loading } from "../components/ui";

const ACTIONS = {
  login: { label: "Signed in", icon: LogIn, tone: "blue" },
  logout: { label: "Signed out", icon: LogOut, tone: "grey" },
  create: { label: "Added", icon: Plus, tone: "green" },
  update: { label: "Edited", icon: Pencil, tone: "amber" },
  status: { label: "Status", icon: ArrowRightLeft, tone: "violet" },
  delete: { label: "Deleted", icon: Trash2, tone: "red" },
  payment: { label: "Payment", icon: Wallet, tone: "green" },
  sync: { label: "eBay sync", icon: RefreshCw, tone: "blue" },
  connect: { label: "eBay connected", icon: Link2, tone: "blue" },
  disconnect: { label: "eBay disconnected", icon: Unlink, tone: "grey" }
};

const FILTERS = [
  { key: "all", label: "All" },
  { key: "access", label: "Sign-ins" },
  { key: "changes", label: "Changes" }
];

// "Chrome on Windows" style device text from a user-agent string.
export function deviceFrom(ua = "") {
  if (!ua) return null;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android"
    : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Unknown OS";
  const browser = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /OPR\//.test(ua) ? "Opera"
    : /Firefox\//.test(ua) ? "Firefox" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return { text: `${browser} on ${os}`, mobile: /iPhone|Android|iPad|Mobile/.test(ua) };
}

const dayKey = iso => new Date(iso).toLocaleDateString("en-CA");
const dayLabel = iso => {
  const key = dayKey(iso);
  const today = new Date().toLocaleDateString("en-CA");
  const yesterday = new Date(Date.now() - 864e5).toLocaleDateString("en-CA");
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
};
const timeLabel = iso => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
const show = value => (value === null || value === undefined || value === "" ? "—" : String(value));

export default function SharedActivityLog({ token }) {
  const [entries, setEntries] = useState([]);
  const [owner, setOwner] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");

  async function load(before) {
    setLoading(true);
    setError("");
    try {
      const data = await api.sharedActivity(token, before);
      setOwner(data.owner);
      setEntries(current => (before ? [...current, ...data.entries] : data.entries));
      setHasMore(data.hasMore);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    document.title = "Activity log · OrderDekho";
    // Keep this private page out of search engines.
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    load();
    return () => meta.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const visible = useMemo(() => entries.filter(e =>
    filter === "all" ? true : filter === "access" ? ["login", "logout"].includes(e.action) : !["login", "logout"].includes(e.action)
  ), [entries, filter]);

  const groups = useMemo(() => {
    const map = new Map();
    for (const entry of visible) {
      const key = dayKey(entry.created_at);
      if (!map.has(key)) map.set(key, { label: dayLabel(entry.created_at), items: [] });
      map.get(key).items.push(entry);
    }
    return [...map.values()];
  }, [visible]);

  return (
    <div className="log-page">
      <header className="log-head">
        <div className="logo"><LogoMark size={32} /><span className="logo-word">Order<b>Dekho</b></span></div>
        <span className="subtle-tag">PRIVATE LINK</span>
      </header>

      <main className="log-main">
        <h1>Activity log</h1>
        <p className="muted">
          Who signed in and what was added, changed or deleted{owner ? ` in ${owner}'s workspace` : ""}. Newest first.
        </p>

        <div className="chips log-filters">
          {FILTERS.map(f => (
            <button key={f.key} className={`chip ${filter === f.key ? "on" : ""}`} onClick={() => setFilter(f.key)}>{f.label}</button>
          ))}
        </div>

        {error && <div className="error-banner">{error}</div>}
        {!error && loading && !entries.length && <section className="panel"><Loading /></section>}
        {!loading && !error && !visible.length && (
          <section className="panel"><Empty icon={History} title="Nothing here yet" text="Sign-ins and changes will appear here." /></section>
        )}

        {groups.map(group => (
          <section key={group.label} className="log-day">
            <h2 className="log-day-title">{group.label}</h2>
            <ol className="log-list">
              {group.items.map(entry => {
                const meta = ACTIONS[entry.action] || { label: entry.action, icon: History, tone: "grey" };
                const Icon = meta.icon;
                const device = deviceFrom(entry.user_agent);
                return (
                  <li key={entry.id} className="log-item">
                    <span className={`log-ico t-${meta.tone}`}><Icon size={16} /></span>
                    <div className="log-body">
                      <div className="log-top">
                        <strong>{entry.summary}</strong>
                        <time dateTime={entry.created_at}>{timeLabel(entry.created_at)}</time>
                      </div>
                      <div className="log-meta">
                        <span className={`log-tag t-${meta.tone}`}>{meta.label}</span>
                        <span>{entry.actor_email || "eBay (automatic)"}</span>
                        {device && <span className="log-device">{device.mobile ? <Smartphone size={12} /> : <Monitor size={12} />} {device.text}</span>}
                        {entry.ip && <span>IP {entry.ip}</span>}
                      </div>
                      {entry.changes?.length > 0 && (
                        <ul className="log-changes">
                          {entry.changes.map(c => (
                            <li key={c.field}>
                              <span className="lc-label">{c.label}</span>
                              <span className="lc-from">{show(c.from)}</span>
                              <span className="lc-arrow" aria-label="changed to">→</span>
                              <span className="lc-to">{show(c.to)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}

        {hasMore && (
          <div className="log-more">
            <button className="ghost-btn" onClick={() => load(entries[entries.length - 1].id)} disabled={loading}>
              {loading ? "Loading…" : "Load older"}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
