import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { X, Loader2, Inbox, AlertTriangle, Clock } from "lucide-react";
import { errorMessage } from "../lib/api";
import { statusInfo, usd, inr, getRate, subscribeRate } from "../lib/format";

// Money: $ first, the ₹ amount in small text. Amounts are stored in ₹.
export function Money({ inr: value, inline }) {
  const { rate } = useSyncExternalStore(subscribeRate, getRate);
  const n = Number(value || 0);
  return (
    <span className={`money${inline ? " inline" : ""}`}>
      <span className="money-usd">{usd(n / rate)}</span>
      <small className="money-inr">{inr(n)}</small>
    </span>
  );
}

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

export function PageHeader({ eyebrow, title, children }) {
  return (
    <header className="topbar">
      <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></div>
      <div className="topbar-actions">{children}</div>
    </header>
  );
}

// Open modals, top-most last; Escape closes only the top one.
const modalStack = [];

export function Modal({ title, onClose, children, wide }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const entry = {};
    modalStack.push(entry);
    document.body.style.overflow = "hidden"; // stop the page scrolling behind the sheet
    const onKey = e => {
      if (e.key === "Escape" && modalStack[modalStack.length - 1] === entry) closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      modalStack.splice(modalStack.indexOf(entry), 1);
      if (!modalStack.length) document.body.style.overflow = "";
    };
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <section className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="modal-body">{children}</div>
      </section>
    </div>
  );
}

export function Field({ label, hint, children, span }) {
  return (
    <label className={`field ${span ? `span-${span}` : ""}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function StatusBadge({ status }) {
  const info = statusInfo(status);
  return <span className={`status-badge s-${status}`}>{info.short}</span>;
}

// Late-order tag (optional feature). `info` comes from lateInfo().
export function LateTag({ info, long }) {
  if (!info) return null;
  const Icon = info.level === "soon" ? Clock : AlertTriangle;
  return (
    <span className={`late-tag ${info.level}`} title={info.text}>
      <Icon size={12} /> {long ? info.text : info.short}
    </span>
  );
}

// On/off switch.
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
    <div className="empty-state">
      <div className="empty-icon"><Icon size={22} /></div>
      <strong>{title}</strong>
      {text && <span>{text}</span>}
      {children}
    </div>
  );
}

export function Loading({ text = "Loading..." }) {
  return <div className="empty-state"><Loader2 size={20} className="spin" /><span>{text}</span></div>;
}

export function ErrorBanner({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="error-banner">
      {error}
      {onRetry && <button className="link-btn" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Stat({ label, value, detail, tone = "blue", icon: Icon }) {
  return (
    <article className="stat-card">
      {Icon && <div className={`stat-icon ${tone}`}><Icon size={19} /></div>}
      <p className="stat-title">{label}</p>
      <div className="stat-value">{value}</div>
      {detail && <p className="stat-detail">{detail}</p>}
    </article>
  );
}

// Props that make a non-button element (e.g. a card) clickable and keyboard-accessible.
export function pressable(onPress, label) {
  return {
    role: "button",
    tabIndex: 0,
    "aria-label": label,
    onClick: onPress,
    onKeyDown: event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onPress(); }
    }
  };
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
