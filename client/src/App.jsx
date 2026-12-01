import { useEffect, useState } from "react";
import {
  Boxes, ClipboardList, Factory, LayoutDashboard, LogOut, Settings as SettingsIcon, ShieldCheck, Store
} from "lucide-react";
import { supabase, supabaseConfigured } from "./lib/supabase";
import Dashboard from "./pages/Dashboard";
import Orders from "./pages/Orders";
import Manufacturers from "./pages/Manufacturers";
import Accounts from "./pages/Accounts";
import Settings from "./pages/Settings";

const PAGES = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard, component: Dashboard },
  { key: "orders", label: "Orders", icon: ClipboardList, component: Orders },
  { key: "manufacturers", label: "Manufacturers", icon: Factory, component: Manufacturers },
  { key: "accounts", label: "eBay accounts", icon: Store, component: Accounts },
  { key: "settings", label: "Settings", icon: SettingsIcon, component: Settings }
];

function Login({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (data.session) onLogin(data.session);
        else setMessage("Account created. Check your email to confirm, then log in.");
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        onLogin(data.session);
      }
    } catch (error) {
      setMessage(error.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="brand-mark"><Boxes size={25} /></div>
        <p className="eyebrow">ORDER & KHATA MANAGEMENT</p>
        <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="muted">Track eBay orders, manufacturing, profit and payments in one place.</p>
        <form onSubmit={submit} className="auth-form">
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" required />
          <label htmlFor="password">Password</label>
          <input id="password" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters" minLength={6} required />
          {message && <div className="notice">{message}</div>}
          <button className="primary-btn" disabled={busy}>
            {busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        <p className="switch-mode">
          {mode === "login" ? "New here?" : "Already have an account?"}{" "}
          <button onClick={() => { setMode(mode === "login" ? "signup" : "login"); setMessage(""); }}>
            {mode === "login" ? "Create an account" : "Sign in"}
          </button>
        </p>
        <div className="secure-note"><ShieldCheck size={15} /> Secure email authentication</div>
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

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = key => { window.location.hash = key; };
  const Current = PAGES.find(p => p.key === page).component;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="side-brand"><div className="brand-mark small"><Boxes size={20} /></div><span>Stockwise</span></div>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {PAGES.map(({ key, label, icon: Icon }) => (
            <a key={key} href={`#${key}`} className={`nav-item ${page === key ? "active" : ""}`} title={label}>
              <Icon size={18} /> <span>{label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="user-mini">
            <div className="avatar">{(session.user.email || "U")[0].toUpperCase()}</div>
            <div className="user-info"><strong>{session.user.email}</strong><span>Signed in</span></div>
          </div>
          <button className="logout-btn" onClick={onLogout} title="Sign out"><LogOut size={17} /> <span>Sign out</span></button>
        </div>
      </aside>
      <main className="main-area">
        <Current key={page} go={go} />
      </main>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);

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
    await supabase.auth.signOut();
    setSession(null);
  }

  if (!supabaseConfigured) {
    return <main className="auth-shell"><section className="auth-card"><div className="brand-mark"><Boxes /></div><h1>Connect your database</h1><p className="muted">Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to client/.env, then restart the frontend.</p></section></main>;
  }
  if (checking) return <main className="auth-shell"><div className="loading-text">Loading your workspace...</div></main>;
  return session ? <Shell session={session} onLogout={logout} /> : <Login onLogin={setSession} />;
}
