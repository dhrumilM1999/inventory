// Stockwise Hisab: a separate, private money book (earned, charges, investment, payouts).
// It has its own data and its own sign-in, apart from the Orders + Khata app.
import { useEffect, useState } from "react";
import { BarChart3, BookOpen, House, LockKeyhole, Settings as SettingsIcon, Store } from "lucide-react";
import { supabase, supabaseConfigured } from "./lib/supabase";
import { LogoMark } from "./components/Logo";
import { FormRow, Group } from "./components/ui";
import Dashboard from "./pages/Dashboard";
import Book from "./pages/Book";
import Accounts from "./pages/Accounts";
import Reports from "./pages/Reports";
import Settings from "./pages/Settings";
import { api } from "./lib/api";

const PAGES = [
  { key: "dashboard", label: "Home", icon: House, component: Dashboard },
  { key: "book", label: "Money book", short: "Book", icon: BookOpen, component: Book },
  { key: "accounts", label: "eBay accounts", short: "Accounts", icon: Store, component: Accounts },
  { key: "reports", label: "Reports", icon: BarChart3, component: Reports },
  { key: "settings", label: "Settings", icon: SettingsIcon, component: Settings }
];
const BASE_TITLE = "Hisab";

function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { document.title = `Sign in · ${BASE_TITLE}`; }, []);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      onLogin(data.session);
    } catch (error) {
      setMessage(error.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <section className="auth-card" aria-labelledby="auth-title">
        <LogoMark size={76} />
        <h1 id="auth-title">Hisab</h1>
        <p>Your private eBay money book: earnings, charges, investment and payouts.</p>
        <form onSubmit={submit}>
          <Group>
            <FormRow label="Email">
              <input type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={email}
                onChange={e => setEmail(e.target.value)} required />
            </FormRow>
            <FormRow label="Password">
              <input type="password" autoComplete="current-password" placeholder="Required" value={password}
                onChange={e => setPassword(e.target.value)} minLength={6} required />
            </FormRow>
          </Group>
          {message && <div className="banner error" role="alert">{message}</div>}
          <button className="btn" disabled={busy}>{busy ? "Signing in…" : "Sign In"}</button>
        </form>
        <div className="auth-foot"><LockKeyhole size={14} /> Separate from the Orders app</div>
      </section>
    </main>
  );
}

const pageFromHash = () => {
  const key = window.location.hash.replace("#", "");
  return PAGES.some(p => p.key === key) ? key : "dashboard";
};

function Shell({ session, onLogout }) {
  const [page, setPage] = useState(pageFromHash);
  const [settings, setSettings] = useState(null);
  const [syncTick, setSyncTick] = useState(0);

  useEffect(() => {
    const onHash = () => { setPage(pageFromHash()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => { api.settings().then(setSettings).catch(() => {}); }, []);
  // Quietly get new money from eBay when the app opens (only accounts not got in the last few hours).
  useEffect(() => {
    api.ebaySyncAll(true)
      .then(r => { if (r.results?.some(x => x.added || x.updated || x.removed)) setSyncTick(t => t + 1); })
      .catch(() => {});
  }, []);

  const current = PAGES.find(p => p.key === page) || PAGES[0];
  useEffect(() => { document.title = `${current.label} · ${BASE_TITLE}`; }, [current]);
  const go = key => { window.location.hash = key; };
  const Current = current.component;

  return (
    <div className="app">
      <aside className="sidebar" aria-label="Main navigation">
        <a className="brand" href="#dashboard"><LogoMark size={30} /> Hisab</a>
        {PAGES.map(({ key, label, icon: Icon }) => (
          <a key={key} href={`#${key}`} className={`side ${current.key === key ? "on" : ""}`}
            aria-current={current.key === key ? "page" : undefined}>
            <Icon /> {label}
          </a>
        ))}
        <div className="side-foot" title={session.user.email}>{session.user.email}</div>
      </aside>
      <main className="content" id="main">
        <Current key={current.key} go={go} settings={settings} onSettings={setSettings}
          syncTick={syncTick} onSynced={() => setSyncTick(t => t + 1)} session={session} onLogout={onLogout} />
      </main>
      <nav className="tabbar" aria-label="Main navigation">
        {PAGES.map(({ key, label, short, icon: Icon }) => (
          <a key={key} href={`#${key}`} className={current.key === key ? "on" : ""}
            aria-current={current.key === key ? "page" : undefined}>
            <Icon /><span>{short || label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (!supabaseConfigured) { setChecking(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setChecking(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  async function logout() {
    await supabase.auth.signOut();
    setSession(null);
  }

  if (!supabaseConfigured) {
    return <main className="boot"><LogoMark size={60} /><h1>Connect your database</h1><p>Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to finance/.env.</p></main>;
  }
  if (checking) return <main className="boot"><LogoMark size={60} /></main>;
  return session ? <Shell session={session} onLogout={logout} /> : <Login onLogin={setSession} />;
}
