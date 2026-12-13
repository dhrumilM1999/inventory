// iOS-style building blocks: page with large title, grouped lists, rows, sheets, controls.
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ChevronRight, Inbox, Info, Loader2 } from "lucide-react";
import { errorMessage } from "../lib/api";

// Load data from an async function; reload() re-runs it.
export function useLoad(loader, deps = []) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await loader());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => { reload(); }, [reload]);
  return { data, loading, error, reload, setData };
}

// A screen: sticky nav bar (small title appears once the large title scrolls away) + large title.
export function Page({ title, subtitle, left, right, children }) {
  const sentinel = useRef(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !("IntersectionObserver" in window)) return undefined;
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting), { rootMargin: "-44px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <header className={`navbar ${stuck ? "stuck" : ""}`}>
        <div className="navbar-inner">
          <div className="navbar-left">{left}</div>
          <div className="navbar-title" aria-hidden={!stuck}>{title}</div>
          <div className="navbar-right">{right}</div>
        </div>
      </header>
      <div className="large-title">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div ref={sentinel} aria-hidden="true" />
      <div className="page">{children}</div>
    </>
  );
}

export function BarButton({ icon: Icon, label, onClick, circle, disabled, spin, children, className = "" }) {
  return (
    <button type="button" className={`bar-btn ${circle ? "circle" : ""} ${className}`} onClick={onClick}
      disabled={disabled} aria-label={label} title={label}>
      {Icon && <Icon className={spin ? "spin" : ""} />}{children}
    </button>
  );
}

export function Group({ header, action, footer, big, children }) {
  return (
    <section className="group">
      {(header || action) && <h2 className={`group-head ${big ? "big" : ""}`}><span>{header}</span>{action}</h2>}
      <div className="list">{children}</div>
      {footer && <p className="group-foot">{footer}</p>}
    </section>
  );
}

// One list row. Pass onPress to make it tappable (shows a chevron unless chevron={false}).
export function Row({ icon: Icon, color = "blue", title, sub, value, valueSub, tone, onPress, chevron, children, className = "", wrap }) {
  const tappable = Boolean(onPress);
  const inner = (
    <>
      {Icon && <span className={`row-icon ic-${color}`}><Icon /></span>}
      <span className="row-main">
        <span className={`row-title ${wrap ? "wrap" : ""}`}>{title}</span>
        {sub && <span className={`row-sub ${wrap ? "wrap" : ""}`}>{sub}</span>}
      </span>
      {(value != null || valueSub) && (
        <span className="row-value">
          {value != null && <b className={tone || ""}>{value}</b>}
          {valueSub && <small>{valueSub}</small>}
        </span>
      )}
      {children}
      {tappable && chevron !== false && <ChevronRight className="chev" aria-hidden="true" />}
    </>
  );
  const cls = `row ${Icon ? "has-icon" : ""} ${tappable ? "tap" : ""} ${className}`;
  return tappable
    ? <button type="button" className={cls} onClick={onPress}>{inner}</button>
    : <div className={cls}>{inner}</div>;
}

// iOS segmented control.
export function Segmented({ options, value, onChange, scroll, className = "", label }) {
  return (
    <div className={`segmented ${scroll ? "scroll" : ""} ${className}`} role="radiogroup" aria-label={label}>
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value}
          className={`${value === o.value ? "on" : ""} ${o.className || ""}`} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tile({ label, value, sub, icon: Icon, color = "blue", tone }) {
  return (
    <article className={`tile tile-${color}`}>
      <div className="tile-head">{Icon && <span className={`dot ic-${color}`}><Icon /></span>}{label}</div>
      <div className={`tile-value ${tone || ""}`}>{value}</div>
      {sub && <div className="tile-sub">{sub}</div>}
    </article>
  );
}

// Bottom sheet on phones, centred card on wide screens. Escape closes the top-most one.
const sheetStack = [];
export function Sheet({ title, onClose, action, children }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const entry = {};
    sheetStack.push(entry);
    document.body.style.overflow = "hidden";
    const onKey = e => {
      if (e.key === "Escape" && sheetStack[sheetStack.length - 1] === entry) closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      sheetStack.splice(sheetStack.indexOf(entry), 1);
      if (!sheetStack.length) document.body.style.overflow = "";
    };
  }, []);
  return (
    <div className="sheet-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grabber" aria-hidden="true" />
        <header className="sheet-head">
          <div><button type="button" className="bar-btn" onClick={onClose}>Cancel</button></div>
          <h3>{title}</h3>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>{action}</div>
        </header>
        <div className="sheet-body">{children}</div>
      </section>
    </div>
  );
}

// A form row inside a Group: label on the left, input on the right.
export function FormRow({ label, children, stack }) {
  return (
    <label className={`frow ${stack ? "stack" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Switch({ checked, onChange, disabled, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label}
      className={`switch ${checked ? "on" : ""}`} disabled={disabled} onClick={() => onChange(!checked)}>
      <span className="switch-knob" />
    </button>
  );
}

export function Empty({ icon: Icon = Inbox, title, text, children }) {
  return (
    <div className="empty">
      <div className="empty-ic"><Icon size={26} /></div>
      <strong>{title}</strong>
      {text && <span>{text}</span>}
      {children}
    </div>
  );
}

export function Loading({ text = "Loading…" }) {
  return <div className="loading"><Loader2 size={24} className="spin" /><span>{text}</span></div>;
}

export function ErrorBanner({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="banner error" role="alert">
      <AlertCircle /><span>{error}</span>
      {onRetry && <button className="link" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Notice({ children, tone = "info", icon }) {
  const Icon = icon || (tone === "info" ? Info : AlertCircle);
  return <div className={`banner ${tone}`} role="status"><Icon /><span>{children}</span></div>;
}

// Form state helper: values + set(name)(event|value).
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const set = name => eventOrValue => {
    const value = eventOrValue?.target ? eventOrValue.target.value : eventOrValue;
    setValues(current => ({ ...current, [name]: value }));
  };
  return { values, set, setValues };
}

// Run an async save, tracking busy/error state.
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(action) {
    setBusy(true);
    setError("");
    try {
      return await action();
    } catch (err) {
      setError(errorMessage(err));
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}
