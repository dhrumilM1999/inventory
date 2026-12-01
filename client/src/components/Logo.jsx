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
    <a className="logo" href={href} aria-label="Stockwise home">
      <LogoMark size={size} />
      <span className="logo-word">Stockwise</span>
    </a>
  );
}

// Hero illustration: an order card moving through the pipeline.
export function PipelineArt() {
  const steps = ["Order", "Making", "Ready", "Shipped", "Delivered"];
  return (
    <svg className="auth-art" viewBox="0 0 540 250" role="img" aria-label="An order moving from order to delivery, with profit and khata summary">
      <rect x="0" y="0" width="540" height="250" rx="22" fill="#fff" fillOpacity=".1" />
      {/* Order card */}
      <rect x="24" y="22" width="300" height="92" rx="14" fill="#fff" />
      <rect x="42" y="40" width="44" height="44" rx="11" fill="#EDF2FF" />
      <path d="M64 49 76 55 64 61 52 55Z" fill="#5B8BFF" />
      <path d="M52 55 64 61v13l-12-6Z" fill="#5B8BFF" fillOpacity=".7" />
      <path d="M76 55 64 61v13l12-6Z" fill="#3347C8" fillOpacity=".7" />
      <rect x="100" y="44" width="130" height="10" rx="5" fill="#172033" fillOpacity=".85" />
      <rect x="100" y="62" width="90" height="8" rx="4" fill="#A0A9B8" />
      <rect x="236" y="42" width="72" height="22" rx="7" fill="#E9F8F1" />
      <text x="272" y="57" textAnchor="middle" fontFamily="DM Sans, sans-serif" fontSize="11" fontWeight="800" fill="#2A8F66">Shipped</text>
      <text x="100" y="98" fontFamily="DM Sans, sans-serif" fontSize="13" fontWeight="700" fill="#1F9A6A">Profit ₹20,000</text>
      {/* Khata card */}
      <rect x="340" y="22" width="176" height="92" rx="14" fill="#fff" />
      <text x="358" y="48" fontFamily="DM Sans, sans-serif" fontSize="11" fontWeight="700" fill="#8290A8">KHATA BALANCE</text>
      <text x="358" y="78" fontFamily="Manrope, sans-serif" fontSize="24" fontWeight="800" fill="#C27D17">₹23,000</text>
      <rect x="358" y="90" width="80" height="14" rx="7" fill="#1FA855" />
      <text x="398" y="101" textAnchor="middle" fontFamily="DM Sans, sans-serif" fontSize="9" fontWeight="800" fill="#fff">WhatsApp</text>
      {/* Pipeline */}
      {steps.map((label, i) => {
        const x = 58 + i * 106;
        const done = i < 4;
        return (
          <g key={label}>
            {i < steps.length - 1 && (
              <rect x={x + 16} y="167" width="90" height="5" rx="2.5" fill={i < 3 ? "#22C55E" : "#fff"} fillOpacity={i < 3 ? 1 : 0.3} />
            )}
            <circle cx={x} cy="170" r="16" fill={done ? "#22C55E" : "#fff"} fillOpacity={done ? 1 : 0.3} />
            {done
              ? <path d={`m${x - 6} 170 4 4 8-9`} fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
              : <circle cx={x} cy="170" r="5" fill="#fff" />}
            <text x={x} y="210" textAnchor="middle" fontFamily="DM Sans, sans-serif" fontSize="13" fontWeight="600" fill="#fff" fillOpacity=".9">{label}</text>
          </g>
        );
      })}
    </svg>
  );
}
