// Stockwise Hisab: a separate, private money app (payouts, eBay fees, costs, profit).
// It has its own data and its own sign-in, apart from the Orders + Khata app.
import { useEffect, useState } from "react";
import { BarChart3, ClipboardList, LayoutDashboard, LockKeyhole, LogOut, Settings as SettingsIcon, Store } from "lucide-react";
import { supabase, supabaseConfigured } from "./lib/supabase";
import { Logo, LogoMark } from "./components/Logo";
import Dashboard from "./pages/Dashboard";
import Orders from "./pages/Orders";
import Accounts from "./pages/Accounts";
import Reports from "./pages/Reports";
import Settings from "./pages/Settings";
import { api } from "./lib/api";

const PAGES = [
  { key: "dashboard", label: "Dashboard", short: "Home", icon: LayoutDashboard, component: Dashboard },
  { key: "orders", label: "Orders", short: "Orders", icon: ClipboardList, component: Orders },
  { key: "accounts", label: "eBay accounts", short: "Accounts", icon: Store, component: Accounts },
  { key: "reports", label: "Reports", short: "Reports", icon: BarChart3, component: Reports },
  { key: "settings", label: "Settings", short: "Settings", icon: SettingsIcon, component: Settings }
];
const BASE_TITLE = "Stockwise Hisab";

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
    <div className="auth-shell single">
      <main className="auth-main">
        <section className="auth-card" aria-labelledby="auth-title">
          <Logo size={36} href="/" />
          <h2 id="auth-title">Private money book</h2>
          <p className="muted">Payouts, eBay fees, costs and profit. Only you can see this.</p>
          <form onSubmit={submit} className="auth-form">
            <label htmlFor="email">Email address</label>
            <input id="email" type="email" autoComplete="email" inputMode="email" value={email}
              onChange={e => setEmail(e.target.value)} required />
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete="current-password" value={password}
              onChange={e => setPassword(e.target.value)} minLength={6} required />
            {message && <div className="notice" role="status">{message}</div>}
            <button className="primary-btn" disabled={busy}>{busy ? "Please wait..." : "Sign in"}</button>
          </form>
          <div className="secure-note"><LockKeyhole size={15} /> Separate from the Orders app — signing in here doesn't open it</div>
        </section>
      </main>
    </div>
  );
}

const pageFromHash = () => {
  const key = window.location.hash.replace("#", "");
  return PAGES.some(p => p.key === key) ? key : "dashboard";
};

function Shell({ session, onLogout }) {
  const [page, setPage] = useState(pageFromHash);
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    const onHash = () => { setPage(pageFromHash()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => { api.settings().then(setSettings).catch(() => {}); }, []);

  const current = PAGES.find(p => p.key === page) || PAGES[0];
  useEffect(() => { document.title = `${current.label} · ${BASE_TITLE}`; }, [current]);
  const go = key => { window.location.hash = key; };
  const Current = current.component;
  const email = session.user.email || "";

  return (
    <div className="app-shell">
      <header className="app-bar">
        <Logo size={30} />
        <button className="icon-btn" onClick={onLogout} aria-label="Sign out" title="Sign out"><LogOut size={19} /></button>
      </header>
      <aside className="sidebar" aria-label="Main navigation">
        <Logo />
        <div className="nav-label">HISAB</div>
        <nav>
          {PAGES.map(({ key, label, icon: Icon }) => (
            <a key={key} href={`#${key}`} className={`nav-item ${current.key === key ? "active" : ""}`}
              aria-current={current.key === key ? "page" : undefined}>
              <Icon size={18} /> <span>{label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="user-mini">
            <div className="avatar" aria-hidden="true">{(email || "U")[0].toUpperCase()}</div>
            <div className="user-info"><strong title={email}>{email}</strong><span>Signed in</span></div>
          </div>
          <button className="logout-btn" onClick={onLogout}><LogOut size={17} /> <span>Sign out</span></button>
        </div>
      </aside>
      <main className="main-area" id="main">
        <Current key={current.key} go={go} settings={settings} onSettings={setSettings} />
      </main>
      <nav className="bottom-nav" aria-label="Main navigation">
        {PAGES.map(({ key, label, short, icon: Icon }) => (
          <a key={key} href={`#${key}`} className={current.key === key ? "active" : ""}
            aria-current={current.key === key ? "page" : undefined} aria-label={label}>
            <span className="nav-ico"><Icon size={20} /></span>
            <span>{short}</span>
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
    return <main className="boot"><LogoMark size={52} /><h1>Connect your database</h1><p className="muted">Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to finance/.env.</p></main>;
  }
  if (checking) return <main className="boot"><LogoMark size={52} /><span>Loading…</span></main>;
  return session ? <Shell session={session} onLogout={logout} /> : <Login onLogin={setSession} />;
}
