import { useEffect, useState } from "react";
import {
  BarChart3, CheckCircle2, ClipboardList, Factory, LayoutDashboard, LogOut, Settings as SettingsIcon, ShieldCheck, Store, Users
} from "lucide-react";
import { supabase, supabaseConfigured } from "./lib/supabase";
import { Logo, LogoMark, PipelineArt } from "./components/Logo";
import Dashboard from "./pages/Dashboard";
import Orders from "./pages/Orders";
import Manufacturers from "./pages/Manufacturers";
import Accounts from "./pages/Accounts";
import Settings from "./pages/Settings";
import Reports from "./pages/Reports";
import Team from "./pages/Team";
import SharedActivityLog from "./pages/ActivityLog";
import { api } from "./lib/api";

const PAGES = [
  { key: "dashboard", label: "Dashboard", short: "Home", icon: LayoutDashboard, component: Dashboard },
  { key: "orders", label: "Orders", short: "Orders", icon: ClipboardList, component: Orders },
  { key: "manufacturers", label: "Manufacturers", short: "Khata", icon: Factory, component: Manufacturers },
  { key: "accounts", label: "eBay accounts", short: "Accounts", icon: Store, component: Accounts },
  { key: "reports", label: "Reports", short: "Reports", icon: BarChart3, component: Reports, feature: "reports" },
  { key: "team", label: "Team", short: "Team", icon: Users, component: Team, feature: "team" },
  { key: "settings", label: "Settings", short: "Settings", icon: SettingsIcon, component: Settings }
];

const BASE_TITLE = "Stockwise – eBay Order, Manufacturing & Khata Tracker";

const FEATURES = [
  "Status of every order — from manufacturer to customer delivery",
  "Real profit in ₹ after eBay fees, making, shipping and packing",
  "Manufacturer khata: total work, paid and balance due",
  "One-tap WhatsApp summaries for manufacturers and account holders"
];

function Login({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => { document.title = BASE_TITLE; }, []);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (data.session) {
          api.logSession("signup").catch(() => {});
          onLogin(data.session);
        } else setMessage("Account created. Check your email to confirm, then sign in.");
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        api.logSession("login").catch(() => {}); // activity log; never blocks sign-in
        onLogin(data.session);
      }
    } catch (error) {
      setMessage(error.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <header className="auth-hero">
        <Logo size={40} href="/" />
        <h1>eBay orders, manufacturing &amp; khata — in one simple app.</h1>
        <p className="lead">Track every order until it reaches the customer, see your real profit, and keep manufacturer payments clear.</p>
        <ul className="auth-features">
          {FEATURES.map(text => <li key={text}><CheckCircle2 size={20} /> {text}</li>)}
        </ul>
        <PipelineArt />
      </header>

      <main className="auth-main">
        <section className="auth-card" aria-labelledby="auth-title">
          <h2 id="auth-title">{mode === "login" ? "Welcome back" : "Create your account"}</h2>
          <p className="muted">{mode === "login" ? "Sign in to your workspace." : "Start tracking your orders in minutes."}</p>
          <form onSubmit={submit} className="auth-form">
            <label htmlFor="email">Email address</label>
            <input id="email" type="email" autoComplete="email" inputMode="email" value={email}
              onChange={e => setEmail(e.target.value)} placeholder="you@company.com" required />
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters" minLength={6} required />
            {message && <div className="notice" role="status">{message}</div>}
            <button className="primary-btn" disabled={busy}>
              {busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
            </button>
          </form>
          <p className="switch-mode">
            {mode === "login" ? "New here?" : "Already have an account?"}{" "}
            <button type="button" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setMessage(""); }}>
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </p>
          <div className="secure-note"><ShieldCheck size={15} /> Secure email authentication</div>
          <p className="legal-links"><a href="/privacy.html">Privacy policy</a></p>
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

  useEffect(() => {
    const onHash = () => { setPage(pageFromHash()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Settings decide which optional pages show; Settings page passes changes back.
  const [settings, setSettings] = useState(null);
  useEffect(() => { api.settings().then(setSettings).catch(() => {}); }, []);
  const pages = PAGES.filter(p => !p.feature || settings?.features?.[p.feature]);
  const current = pages.find(p => p.key === page) || (settings ? PAGES[0] : PAGES.find(p => p.key === page));
  useEffect(() => { document.title = `${current.label} · Stockwise`; }, [current]);

  const go = key => { window.location.hash = key; };
  const Current = current.component;
  const email = session.user.email || "";

  return (
    <div className="app-shell">
      {/* Phones & tablets: top app bar */}
      <header className="app-bar">
        <Logo size={30} />
        <button className="icon-btn" onClick={onLogout} aria-label="Sign out" title="Sign out"><LogOut size={19} /></button>
      </header>

      {/* Desktop: sidebar */}
      <aside className="sidebar" aria-label="Main navigation">
        <Logo />
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {pages.map(({ key, label, icon: Icon }) => (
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
          <p className="legal-links"><a href="/privacy.html" target="_blank" rel="noopener">Privacy policy</a></p>
        </div>
      </aside>

      <main className="main-area" id="main">
        <Current key={current.key} go={go} settings={settings} onSettings={setSettings} />
      </main>

      {/* Phones & tablets: bottom navigation */}
      <nav className="bottom-nav" aria-label="Main navigation">
        {pages.map(({ key, label, short, icon: Icon }) => (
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

const sharedTokenFromHash = () => {
  const match = /^#log\/([A-Za-z0-9_-]{20,100})$/.exec(window.location.hash);
  return match ? match[1] : null;
};

export default function App() {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [sharedToken, setSharedToken] = useState(sharedTokenFromHash);

  useEffect(() => {
    const onHash = () => setSharedToken(sharedTokenFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) { setChecking(false); return; }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setChecking(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function logout() {
    await api.logSession("logout").catch(() => {});
    await supabase.auth.signOut();
    setSession(null);
  }

  // Private activity-log link: /#log/<token> works without signing in.
  if (sharedToken) return <SharedActivityLog token={sharedToken} />;

  if (!supabaseConfigured) {
    return (
      <main className="boot">
        <LogoMark size={52} />
        <h1>Connect your database</h1>
        <p className="muted">Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to client/.env, then restart the frontend.</p>
      </main>
    );
  }
  if (checking) return <main className="boot"><LogoMark size={52} /><span>Loading your workspace…</span></main>;
  return session ? <Shell session={session} onLogout={logout} /> : <Login onLogin={setSession} />;
}
