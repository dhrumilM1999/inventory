import { useId } from "react";

// Brand mark: a parcel with a green "done" check on a blue tile.
export function LogoMark({ size = 36, title }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true} aria-label={title}>
      <defs>
        <linearGradient id={`lg${id}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop stopColor="#9E77ED" /><stop offset="1" stopColor="#6941C6" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#lg${id})`} />
      <path d="M32 13 49 21.5 32 30 15 21.5Z" fill="#fff" />
      <path d="M15 21.5 32 30v19L15 40.5Z" fill="#fff" fillOpacity=".78" />
      <path d="M49 21.5 32 30v19l17-8.5Z" fill="#fff" fillOpacity=".55" />
      <path d="M23.5 17.2 40.5 25.8" stroke="#D6BBFB" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="46" cy="45" r="10" fill="#17B26A" stroke="#6941C6" strokeWidth="3" />
      <path d="m41.6 45.2 3 3 6-6.3" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ size = 34, href = "#dashboard" }) {
  return (
    <a className="logo" href={href} aria-label="OrderDekho home">
      <LogoMark size={size} />
      <span className="logo-word">Order<b>Dekho</b></span>
    </a>
  );
}

// Hero illustration: an order card moving through the pipeline.
export function PipelineArt() {
  const steps = ["Order", "Making", "Ready", "Shipped", "Delivered"];
  return (
    <svg className="auth-art" viewBox="0 0 540 250" role="img" aria-label="An order moving from order to delivery, with profit and khata summary">
      <rect x="0.5" y="0.5" width="539" height="249" rx="16" fill="#fff" stroke="#E9EAEB" />
      {/* Order card */}
      <rect x="24.5" y="22.5" width="300" height="92" rx="12" fill="#fff" stroke="#E9EAEB" />
      <rect x="42.5" y="40.5" width="44" height="44" rx="8" fill="#F5F5F5" stroke="#E9EAEB" />
      <path d="M64 49 76 55 64 61 52 55Z" fill="#7F56D9" />
      <path d="M52 55 64 61v13l-12-6Z" fill="#7F56D9" fillOpacity=".7" />
      <path d="M76 55 64 61v13l12-6Z" fill="#53389E" fillOpacity=".8" />
      <rect x="100" y="44" width="124" height="9" rx="4.5" fill="#181D27" />
      <rect x="100" y="61" width="86" height="7" rx="3.5" fill="#D4D4D4" />
      <rect x="236" y="42" width="72" height="22" rx="11" fill="#F9F5FF" />
      <text x="272" y="57" textAnchor="middle" fontFamily="Geist, Inter, sans-serif" fontSize="11" fontWeight="500" fill="#6941C6">Shipped</text>
      <text x="100" y="98" fontFamily="Geist, Inter, sans-serif" fontSize="13" fontWeight="500" fill="#067647">Profit ₹20,000</text>
      {/* Khata card */}
      <rect x="340.5" y="22.5" width="176" height="92" rx="12" fill="#fff" stroke="#E9EAEB" />
      <text x="358" y="46" fontFamily="Geist, Inter, sans-serif" fontSize="11" fontWeight="500" fill="#535862">Khata balance</text>
      <text x="358" y="76" fontFamily="Geist, Inter, sans-serif" fontSize="24" fontWeight="600" fill="#181D27" letterSpacing="-0.5">₹23,000</text>
      <rect x="358" y="88" width="78" height="16" rx="8" fill="#ECFDF3" />
      <text x="397" y="99.5" textAnchor="middle" fontFamily="Geist, Inter, sans-serif" fontSize="9" fontWeight="500" fill="#067647">WhatsApp</text>
      {/* Pipeline */}
      {steps.map((label, i) => {
        const x = 58 + i * 106;
        const done = i < 4;
        return (
          <g key={label}>
            {i < steps.length - 1 && (
              <rect x={x + 14} y="168.5" width="92" height="3" rx="1.5" fill={i < 3 ? "#7F56D9" : "#E9EAEB"} />
            )}
            <circle cx={x} cy="170" r="14" fill={done ? "#7F56D9" : "#fff"} stroke={done ? "#7F56D9" : "#D5D7DA"} />
            {done
              ? <path d={`m${x - 5} 170 3.5 3.5 7-8`} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              : <circle cx={x} cy="170" r="4" fill="#A3A3A3" />}
            <text x={x} y="206" textAnchor="middle" fontFamily="Geist, Inter, sans-serif" fontSize="12" fontWeight="500" fill={done ? "#181D27" : "#535862"}>{label}</text>
          </g>
        );
      })}
    </svg>
  );
}
