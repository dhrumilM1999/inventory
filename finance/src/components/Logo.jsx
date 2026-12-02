import { useId } from "react";

// Brand mark: a parcel with a green "done" check on a blue tile.
export function LogoMark({ size = 36, title }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true} aria-label={title}>
      <defs>
        <linearGradient id={`lg${id}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop stopColor="#5B8BFF" /><stop offset="1" stopColor="#3347C8" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#lg${id})`} />
      <path d="M32 13 49 21.5 32 30 15 21.5Z" fill="#fff" />
      <path d="M15 21.5 32 30v19L15 40.5Z" fill="#fff" fillOpacity=".78" />
      <path d="M49 21.5 32 30v19l17-8.5Z" fill="#fff" fillOpacity=".55" />
      <path d="M23.5 17.2 40.5 25.8" stroke="#A9BEFF" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="46" cy="45" r="10" fill="#22C55E" stroke="#3347C8" strokeWidth="3" />
      <path d="m41.6 45.2 3 3 6-6.3" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ size = 34, href = "#dashboard" }) {
  return (
    <a className="logo" href={href} aria-label="Stockwise Hisab home">
      <LogoMark size={size} />
      <span className="logo-word">Stockwise <span className="logo-sub">Hisab</span></span>
    </a>
  );
}

// Hero illustration: an order card moving through the pipeline.
export function PipelineArt() {
  const steps = ["Order", "Making", "Ready", "Shipped", "Delivered"];
  return (
    <svg className="auth-art" viewBox="0 0 540 250" role="img" aria-label="An order moving from order to delivery, with profit and khata summary">
      <rect x="0.5" y="0.5" width="539" height="249" rx="16" fill="#fff" stroke="#E5E5E5" />
      {/* Order card */}
      <rect x="24.5" y="22.5" width="300" height="92" rx="12" fill="#fff" stroke="#E5E5E5" />
      <rect x="42.5" y="40.5" width="44" height="44" rx="8" fill="#F5F5F5" stroke="#E5E5E5" />
      <path d="M64 49 76 55 64 61 52 55Z" fill="#2563EB" />
      <path d="M52 55 64 61v13l-12-6Z" fill="#2563EB" fillOpacity=".7" />
      <path d="M76 55 64 61v13l12-6Z" fill="#1E40AF" fillOpacity=".8" />
      <rect x="100" y="44" width="124" height="9" rx="4.5" fill="#171717" />
      <rect x="100" y="61" width="86" height="7" rx="3.5" fill="#D4D4D4" />
      <rect x="236" y="42" width="72" height="22" rx="11" fill="#DBEAFE" />
      <text x="272" y="57" textAnchor="middle" fontFamily="Inter, sans-serif" fontSize="11" fontWeight="500" fill="#1D4ED8">Shipped</text>
      <text x="100" y="98" fontFamily="Inter, sans-serif" fontSize="13" fontWeight="500" fill="#16A34A">Profit ₹20,000</text>
      {/* Khata card */}
      <rect x="340.5" y="22.5" width="176" height="92" rx="12" fill="#fff" stroke="#E5E5E5" />
      <text x="358" y="46" fontFamily="Inter, sans-serif" fontSize="11" fontWeight="500" fill="#737373">Khata balance</text>
      <text x="358" y="76" fontFamily="Inter, sans-serif" fontSize="24" fontWeight="600" fill="#171717" letterSpacing="-0.5">₹23,000</text>
      <rect x="358" y="88" width="78" height="16" rx="8" fill="#DCFCE7" />
      <text x="397" y="99.5" textAnchor="middle" fontFamily="Inter, sans-serif" fontSize="9" fontWeight="500" fill="#15803D">WhatsApp</text>
      {/* Pipeline */}
      {steps.map((label, i) => {
        const x = 58 + i * 106;
        const done = i < 4;
        return (
          <g key={label}>
            {i < steps.length - 1 && (
              <rect x={x + 14} y="168.5" width="92" height="3" rx="1.5" fill={i < 3 ? "#0A0A0A" : "#E5E5E5"} />
            )}
            <circle cx={x} cy="170" r="14" fill={done ? "#0A0A0A" : "#fff"} stroke={done ? "#0A0A0A" : "#D4D4D4"} />
            {done
              ? <path d={`m${x - 5} 170 3.5 3.5 7-8`} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              : <circle cx={x} cy="170" r="4" fill="#A3A3A3" />}
            <text x={x} y="206" textAnchor="middle" fontFamily="Inter, sans-serif" fontSize="12" fontWeight="500" fill={done ? "#171717" : "#737373"}>{label}</text>
          </g>
        );
      })}
    </svg>
  );
}
