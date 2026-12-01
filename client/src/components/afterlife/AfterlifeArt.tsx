import type { CSSProperties } from 'react';

export type SecuBotState = 'idle' | 'thinking' | 'success' | 'error' | 'unavailable';

/** Original pixel SecuBot mascot. Decorative artwork: callers mark it aria-hidden. */
export function SecuBot({ state = 'idle', size = 96, className = '' }: { state?: SecuBotState; size?: number; className?: string }) {
  return (
    <svg className={`secubot secubot--${state} ${className}`.trim()} width={size} height={size * 1.06}
      viewBox="0 0 32 34" role="presentation" focusable="false" aria-hidden="true" shapeRendering="crispEdges">
      <defs>
        <linearGradient id="secubot-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e5d9fa" /><stop offset="0.55" stopColor="#c4b5fd" /><stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
        <linearGradient id="secubot-chrome" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f2edf8" /><stop offset="0.5" stopColor="#777185" /><stop offset="1" stopColor="#d9d4e5" />
        </linearGradient>
      </defs>
      <ellipse className="secubot-halo" cx="16" cy="31" rx="10" ry="2.2" fill="#8b5cf6" opacity="0.35" />
      <path d="M6 9h20v16l-3.4-2.6L19.2 25l-3.2-2.6L12.8 25l-3.4-2.6L6 25Z" fill="url(#secubot-body)" />
      <rect x="5" y="8" width="22" height="3" fill="#f2edf8" />
      <rect x="5" y="8" width="22" height="1" fill="#ffffff" opacity="0.8" />
      {/* headphones */}
      <path d="M4 13a12 12 0 0 1 24 0" fill="none" stroke="url(#secubot-chrome)" strokeWidth="2.4" />
      <rect x="1.5" y="12" width="4" height="7" rx="1.6" fill="#57338c" stroke="#d9d4e5" strokeWidth="1" />
      <rect x="26.5" y="12" width="4" height="7" rx="1.6" fill="#57338c" stroke="#d9d4e5" strokeWidth="1" />
      <rect className="secubot-eye" x="11" y="15" width="3" height="4" fill="#15131c" />
      <rect className="secubot-eye" x="18" y="15" width="3" height="4" fill="#15131c" />
      <rect className="secubot-cheek" x="8" y="19" width="2" height="1" fill="#8b5cf6" />
      <rect className="secubot-cheek" x="22" y="19" width="2" height="1" fill="#8b5cf6" />
      <rect className="secubot-mouth" x="14" y="20" width="4" height="1.4" fill="#15131c" />
      <g className="secubot-thinking"><rect x="12" y="22.5" width="1.6" height="1.6" fill="#15131c" /><rect x="15.2" y="22.5" width="1.6" height="1.6" fill="#15131c" /><rect x="18.4" y="22.5" width="1.6" height="1.6" fill="#15131c" /></g>
      <g className="secubot-success"><path d="M11 18l2 2 4-4" fill="none" stroke="#43d9a3" strokeWidth="1.6" /></g>
      <g className="secubot-error"><path d="M11 16l4 4M15 16l-4 4" stroke="#e06a7a" strokeWidth="1.6" /></g>
    </svg>
  );
}

/** Liquid-chrome SECUBUZZ wordmark with a restrained secondary line. */
export function ChromeWordmark({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={`afterlife-wordmark ${compact ? 'afterlife-wordmark--compact' : ''} ${className}`.trim()}>
      <span className="afterlife-wordmark__top" data-text="SECUBUZZ">SECUBUZZ</span>
      <span className="afterlife-wordmark__sub">SECURE MESSENGER</span>
    </span>
  );
}

/** Atmospheric layered night scene. Decorative only. */
export function AfterlifeBackdrop({ variant = 'auth', className = '' }: { variant?: 'auth' | 'app'; className?: string }) {
  const style: CSSProperties = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%' };
  return (
    <div className={`afterlife-backdrop afterlife-backdrop--${variant} ${className}`.trim()} aria-hidden="true">
      <svg className="afterlife-backdrop__art" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" style={style} role="presentation" focusable="false">
        <defs>
          <linearGradient id="al-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0b0b10" /><stop offset="0.55" stopColor="#241d33" /><stop offset="1" stopColor="#3a2c52" />
          </linearGradient>
          <radialGradient id="al-moon" cx="0.4" cy="0.35" r="0.7">
            <stop offset="0" stopColor="#f2edf8" /><stop offset="0.7" stopColor="#d9d4e5" /><stop offset="1" stopColor="#a78bfa" />
          </radialGradient>
          <linearGradient id="al-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1b1728" /><stop offset="1" stopColor="#0b0b10" />
          </linearGradient>
          <linearGradient id="al-chrome" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f2edf8" /><stop offset="0.45" stopColor="#777185" /><stop offset="0.7" stopColor="#d9d4e5" /><stop offset="1" stopColor="#8b5cf6" />
          </linearGradient>
        </defs>
        <rect width="1600" height="900" fill="url(#al-sky)" />
        <g className="al-stars" fill="#e5d9fa">
          <rect x="120" y="90" width="3" height="3" /><rect x="260" y="160" width="2" height="2" /><rect x="420" y="70" width="3" height="3" />
          <rect x="610" y="140" width="2" height="2" /><rect x="900" y="90" width="3" height="3" /><rect x="1120" y="180" width="2" height="2" />
          <rect x="1320" y="80" width="3" height="3" /><rect x="1480" y="150" width="2" height="2" /><rect x="760" y="230" width="2" height="2" />
          <rect x="180" y="260" width="2" height="2" /><rect x="1020" y="300" width="2" height="2" /><rect x="1400" y="280" width="2" height="2" />
        </g>
        <circle cx="1180" cy="220" r="110" fill="url(#al-moon)" className="al-moon" />
        <circle cx="1140" cy="190" r="18" fill="#c4b5fd" opacity="0.35" /><circle cx="1215" cy="255" r="26" fill="#c4b5fd" opacity="0.28" /><circle cx="1200" cy="170" r="10" fill="#c4b5fd" opacity="0.3" />
        <g className="al-cloud al-cloud--one" fill="#332a42" opacity="0.85">
          <rect x="880" y="300" width="220" height="18" rx="8" /><rect x="920" y="286" width="140" height="18" rx="8" /><rect x="980" y="272" width="80" height="16" rx="8" />
        </g>
        <g className="al-cloud al-cloud--two" fill="#332a42" opacity="0.7">
          <rect x="180" y="360" width="260" height="16" rx="8" /><rect x="240" y="346" width="150" height="16" rx="8" />
        </g>
        {/* castle silhouette */}
        <g fill="#15131c">
          <rect x="420" y="470" width="420" height="170" />
          <rect x="470" y="420" width="60" height="220" /><rect x="600" y="380" width="80" height="260" /><rect x="760" y="430" width="60" height="210" />
          <path d="M470 420l30-70 30 70Z" /><path d="M600 380l40-86 40 86Z" /><path d="M760 430l30-58 30 58Z" />
          <rect x="636" y="520" width="10" height="14" fill="#8b5cf6" opacity="0.55" /><rect x="664" y="480" width="8" height="10" fill="#a78bfa" opacity="0.4" />
          <rect x="500" y="500" width="8" height="10" fill="#a78bfa" opacity="0.35" /><rect x="790" y="490" width="8" height="10" fill="#8b5cf6" opacity="0.4" />
        </g>
        {/* water */}
        <rect y="640" width="1600" height="260" fill="url(#al-water)" />
        <g opacity="0.18" fill="#a78bfa">
          <rect x="560" y="690" width="90" height="3" /><rect x="540" y="720" width="140" height="2" /><rect x="600" y="760" width="70" height="2" />
          <rect x="1150" y="700" width="120" height="3" /><rect x="1120" y="740" width="90" height="2" />
        </g>
        {/* pixel cat + CRT */}
        <g className="al-cat" fill="#0b0b10" stroke="#57338c" strokeWidth="1">
          <rect x="250" y="612" width="28" height="16" /><rect x="256" y="596" width="16" height="16" />
          <rect x="256" y="590" width="5" height="7" /><rect x="267" y="590" width="5" height="7" />
          <rect x="277" y="606" width="12" height="4" /><rect x="261" y="600" width="2" height="2" fill="#a78bfa" stroke="none" /><rect x="268" y="600" width="2" height="2" fill="#a78bfa" stroke="none" />
        </g>
        <g className="al-crt" transform="translate(1300,540)">
          <rect x="0" y="0" width="120" height="92" rx="6" fill="#24212d" stroke="url(#al-chrome)" strokeWidth="2" />
          <rect x="12" y="12" width="96" height="58" fill="#0b0b10" stroke="#57338c" strokeWidth="1" />
          <g fill="#43d9a3" opacity="0.8"><rect x="20" y="22" width="40" height="2" /><rect x="20" y="30" width="58" height="2" /><rect x="20" y="38" width="30" height="2" /></g>
          <rect x="34" y="78" width="52" height="6" rx="2" fill="#57338c" />
        </g>
        <path className="al-ribbon" d="M-80 780C180 700 320 860 560 760s360-120 620-40 300 40 560-30" fill="none" stroke="url(#al-chrome)" strokeWidth="3" opacity="0.5" />
      </svg>
      <div className="afterlife-fog afterlife-fog--one" /><div className="afterlife-fog afterlife-fog--two" />
    </div>
  );
}

