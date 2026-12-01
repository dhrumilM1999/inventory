import { useEffect, useState } from "react";
import {
  Activity, AlertTriangle, Boxes, LayoutDashboard, LogOut,
  Package, RefreshCw, ShieldCheck, TrendingUp
} from "lucide-react";
import { supabase, supabaseConfigured } from "./lib/supabase";
import { getDashboard } from "./lib/api";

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
        <p className="eyebrow">INVENTORY MANAGEMENT</p>
        <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="muted">Sign in to manage your stock in one place.</p>
        <form onSubmit={submit} className="auth-form">
          <label>Email address</label>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com" required />
          <label>Password</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters" minLength={6} required />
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

function StatCard({ title, value, detail, icon: Icon, tone }) {
  return (
    <article className="stat-card">
      <div className={`stat-icon ${tone}`}><Icon size={20} /></div>
      <p className="stat-title">{title}</p>
      <div className="stat-value">{value}</div>
      <p className="stat-detail">{detail}</p>
    </article>
  );
}

function Dashboard({ session, onLogout }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const result = await getDashboard(session.access_token);
      setData(result);
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Could not load dashboard.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const summary = data?.summary || {};
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="side-brand"><div className="brand-mark small"><Boxes size={20}/></div><span>Stockwise</span></div>
        <div className="nav-label">WORKSPACE</div>
        <div className="nav-item active"><LayoutDashboard size={18}/> Dashboard</div>
        <div className="nav-item disabled"><Package size={18}/> Products <span className="soon">Soon</span></div>
        <div className="nav-item disabled"><Activity size={18}/> Stock movement <span className="soon">Soon</span></div>
        <div className="sidebar-bottom">
          <div className="user-mini"><div className="avatar">{(session.user.email || "U")[0].toUpperCase()}</div><div className="user-info"><strong>{session.user.email}</strong><span>Signed in</span></div></div>
          <button className="logout-btn" onClick={onLogout}><LogOut size={17}/> Sign out</button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div><p className="eyebrow">OVERVIEW</p><h1>Dashboard</h1></div>
          <button className="refresh-btn" onClick={load} disabled={loading}><RefreshCw size={16} className={loading ? "spin" : ""}/> Refresh</button>
        </header>

        <section className="welcome-row">
          <div><h2>Good to see you.</h2><p className="muted">Here’s what’s happening with your inventory today.</p></div>
          <div className="date-chip"><span className="live-dot"></span> Inventory overview</div>
        </section>

        {error && <div className="error-banner">{error}<span> Check your API and database configuration.</span></div>}

        <section className="stats-grid">
          <StatCard title="Total products" value={loading ? "—" : (summary.totalProducts ?? 0)} detail="Products in catalogue" icon={Package} tone="blue"/>
          <StatCard title="Total stock units" value={loading ? "—" : (summary.totalStock ?? 0)} detail="Current available quantity" icon={Boxes} tone="violet"/>
          <StatCard title="Low stock items" value={loading ? "—" : (summary.lowStock ?? 0)} detail="At or below reorder level" icon={AlertTriangle} tone="amber"/>
          <StatCard title="Stock movements" value={loading ? "—" : (summary.totalMovements ?? 0)} detail="Recorded transactions" icon={TrendingUp} tone="green"/>
        </section>

        <section className="content-grid">
          <article className="panel">
            <div className="panel-heading"><div><h3>Recent stock activity</h3><p className="muted">Latest inventory movements</p></div><span className="subtle-tag">LATEST 5</span></div>
            {loading ? <div className="empty-state">Loading activity...</div> :
              data?.recentMovements?.length ? (
                <div className="activity-list">
                  {data.recentMovements.map(item => (
                    <div className="activity-row" key={item.id}>
                      <div className={`movement-badge ${item.movement_type.toLowerCase()}`}>{item.movement_type}</div>
                      <div className="activity-name"><strong>{item.products?.name || "Product"}</strong><span>{item.note || "Stock movement"}</span></div>
                      <strong className="activity-qty">{item.movement_type === "OUT" ? "−" : "+"}{item.quantity}</strong>
                    </div>
                  ))}
                </div>
              ) : <div className="empty-state"><div className="empty-icon"><Activity size={22}/></div><strong>No activity yet</strong><span>Your recent stock movements will appear here.</span></div>
            }
          </article>
          <article className="panel quick-panel">
            <div className="panel-heading"><div><h3>Getting started</h3><p className="muted">Your workspace is ready</p></div></div>
            <div className="check-row"><span className="check">✓</span><div><strong>Account connected</strong><p>You're signed in securely.</p></div></div>
            <div className="check-row"><span className="check">✓</span><div><strong>Dashboard connected</strong><p>Live summary from your database.</p></div></div>
            <div className="check-row pending"><span>3</span><div><strong>Add product management</strong><p>Next step: create and manage products.</p></div></div>
            <div className="tip-box"><strong>Tip</strong><p>Add a few products to your Supabase products table to see your inventory summary update.</p></div>
          </article>
        </section>
        <footer className="footer">Stockwise Inventory <span>•</span> Starter dashboard</footer>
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
    return <main className="auth-shell"><section className="auth-card"><div className="brand-mark"><Boxes/></div><h1>Connect your database</h1><p className="muted">Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to client/.env, then restart the frontend.</p></section></main>;
  }
  if (checking) return <main className="auth-shell"><div className="loading-text">Loading your workspace...</div></main>;
  return session ? <Dashboard session={session} onLogout={logout}/> : <Login onLogin={setSession}/>;
}
