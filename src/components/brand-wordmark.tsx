'use client';

import { useEffect, useId, useState } from 'react';
import { get_brand_settings, get_default_brand_settings, subscribe_brand_settings } from '@/lib/brand-store';
import { brand_font_stacks } from '@/lib/brand-font-catalog';

type props = {
  className?: string;
  /** новогодний дудл: шары вместо «o», гирлянда и звезда */
  ornament?: boolean;
};

const baubles = [
  { glass: '#ff5c5c', shade: '#8d1520', kind: 'glitter' as const },
  { glass: '#2fbe68', shade: '#0c5c30', kind: 'rib' as const },
  { glass: '#4d86ff', shade: '#173e9c', kind: 'stars' as const },
];

const VB_H = 22;
const WIRE_ENDS = 14;
const WIRE_SAG = 6;

function wire_y(t: number) {
  return WIRE_ENDS + WIRE_SAG * t * (1 - t);
}

const lights = [0.06, 0.13, 0.4, 0.48, 0.74, 0.81].map((t, index) => ({
  t,
  color: ['#ffd76a', '#ff4d42', '#7dff9a', '#fff6c8', '#5aa2ff', '#ff4d42'][index],
  delay: `${index * 0.22}s`,
}));

const sprigs = [
  { t: 0.01, rot: -14, dy: 0.03, scale: 0.84, flip: false },
  { t: 0.1, rot: 9, dy: -0.06, scale: 1.08, flip: true },
  { t: 0.18, rot: -6, dy: 0.05, scale: 0.92, flip: false },
  { t: 0.27, rot: 17, dy: -0.02, scale: 1.14, flip: true },
  { t: 0.36, rot: -18, dy: 0.07, scale: 0.86, flip: false },
  { t: 0.45, rot: 5, dy: -0.08, scale: 1.1, flip: true },
  { t: 0.54, rot: -11, dy: 0.04, scale: 0.95, flip: false },
  { t: 0.63, rot: 15, dy: -0.03, scale: 1.16, flip: true },
  { t: 0.72, rot: -8, dy: 0.08, scale: 0.88, flip: false },
  { t: 0.81, rot: 12, dy: -0.05, scale: 1.06, flip: true },
  { t: 0.9, rot: -16, dy: 0.02, scale: 0.9, flip: false },
  { t: 0.99, rot: 7, dy: -0.04, scale: 1.02, flip: true },
];

const berries = [0.33, 0.7];

function PineSprig({ flip }: { flip: boolean }) {
  return (
    <svg viewBox="0 0 32 22" className="block h-[0.58em] w-[0.84em] overflow-visible" aria-hidden>
      <g transform={flip ? 'translate(32 0) scale(-1 1)' : undefined}>
        <path d="M16 11 L4 4 L8.5 11 Z" fill="#145c2c" />
        <path d="M16 11 L2 9 L8 13 Z" fill="#1c7a3c" />
        <path d="M16 11 L6 18 L10 12 Z" fill="#0e4520" />
        <path d="M16 11 L11 2 L14.5 10.5 Z" fill="#228848" />
        <path d="M16 11 L13 20 L16.5 12 Z" fill="#186838" />
        <path d="M16 11 L24 3 L20 11 Z" fill="#1a7340" />
        <path d="M16 11 L29 8 L21 13 Z" fill="#2f9a54" />
        <path d="M16 11 L23 19 L18 12 Z" fill="#124e26" />
        <path d="M16 11 L18 1.5 L16.2 10 Z" fill="#3aaa5c" />
        <path d="M15.2 10.2 L10 5.5" stroke="#d8f5df" strokeWidth="0.6" strokeLinecap="round" opacity="0.7" />
        <path d="M16.4 10.4 L22 5" stroke="#d8f5df" strokeWidth="0.55" strokeLinecap="round" opacity="0.55" />
      </g>
    </svg>
  );
}

function Garland() {
  const d = `M 0 ${wire_y(0)} Q 50 ${WIRE_ENDS + WIRE_SAG / 2} 100 ${wire_y(1)}`;
  return (
    <span aria-hidden className="pointer-events-none absolute inset-x-0 top-[0.5em] h-[0.62em] overflow-visible">
      <svg viewBox={`0 0 100 ${VB_H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        <path d={d} fill="none" stroke="#0f3d1e" strokeWidth="0.8" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
      </svg>
      {sprigs.map((sprig) => (
        <span
          key={sprig.t}
          className="absolute"
          style={{
            left: `${sprig.t * 100}%`,
            top: `calc(${(wire_y(sprig.t) / VB_H) * 100}% + ${sprig.dy}em)`,
            transform: `translate(-50%, -50%) rotate(${sprig.rot}deg) scale(${sprig.scale})`,
          }}
        >
          <PineSprig flip={sprig.flip} />
        </span>
      ))}
      {berries.map((t) => (
        <span
          key={t}
          className="absolute h-[0.13em] w-[0.13em] -translate-x-1/2 -translate-y-[20%] rounded-full"
          style={{
            left: `${t * 100}%`,
            top: `${(wire_y(t) / VB_H) * 100}%`,
            background: 'radial-gradient(circle at 35% 30%, #ffb0b0, #e02323 58%, #7a1212)',
            boxShadow: '0 1px 1px rgba(32,24,27,0.28)',
          }}
        />
      ))}
      {lights.map((light) => (
        <span
          key={light.t}
          className="absolute"
          style={{
            left: `${light.t * 100}%`,
            top: `${(wire_y(light.t) / VB_H) * 100}%`,
          }}
        >
          <span className="absolute left-1/2 top-[-0.04em] h-[0.12em] w-[0.1em] -translate-x-1/2 rounded-b-[2px] bg-gradient-to-b from-[#8a6a32] to-[#2c2114]" />
          <span
            className="yoboba-glow absolute left-1/2 top-[0.04em] h-[0.28em] w-[0.28em] -translate-x-1/2 rounded-full"
            style={{
              background: light.color,
              filter: 'blur(1.5px)',
              animation: `yoboba-bulb 1.5s ease-in-out ${light.delay} infinite`,
            }}
          />
          <span
            className="absolute left-1/2 top-[0.06em] h-[0.18em] w-[0.16em] -translate-x-1/2 rounded-[42%_42%_48%_48%]"
            style={{
              background: `radial-gradient(circle at 36% 28%, #fff 0 16%, ${light.color} 42%, rgba(0,0,0,0.35) 100%)`,
              boxShadow: `0 0 0.16em ${light.color}`,
            }}
          />
          <span className="absolute left-[0.02em] top-[0.1em] h-[0.06em] w-[0.045em] rounded-full bg-white/80" />
        </span>
      ))}
      <span
        aria-hidden
        className="yoboba-ornament absolute h-[0.4em] w-[0.4em] -translate-x-1/2 -translate-y-[70%]"
        style={{
          left: '104%',
          top: `${(wire_y(1) / VB_H) * 100}%`,
          background: 'linear-gradient(#fff8d4, #e2a51a)',
          clipPath: 'polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)',
          filter: 'drop-shadow(0 1px 1px rgba(32,24,27,0.28))',
        }}
      />
    </span>
  );
}

function Bauble({
  glass,
  shade,
  kind,
  delay,
}: {
  glass: string;
  shade: string;
  kind: 'glitter' | 'rib' | 'stars';
  delay: string;
}) {
  const raw = useId().replace(/:/g, '');
  const glass_id = `${raw}-glass`;
  const cap_id = `${raw}-cap`;
  const clip_id = `${raw}-clip`;
  return (
    <span
      className="yoboba-ornament relative inline-block h-[0.84em] w-[0.74em] align-[-0.08em]"
      style={{
        animation: `yoboba-bauble 3.6s ease-in-out ${delay} infinite`,
        transformOrigin: '50% -0.2em',
      }}
    >
      <svg viewBox="0 0 40 56" className="absolute left-1/2 top-[-0.26em] h-[1.28em] w-[0.92em] -translate-x-1/2 overflow-visible">
        <defs>
          <radialGradient id={glass_id} cx="32%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="14%" stopColor={glass} stopOpacity="0.45" />
            <stop offset="48%" stopColor={glass} />
            <stop offset="100%" stopColor={shade} />
          </radialGradient>
          <linearGradient id={cap_id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fff6d2" />
            <stop offset="38%" stopColor="#e4b44a" />
            <stop offset="100%" stopColor="#7a5814" />
          </linearGradient>
          <clipPath id={clip_id}>
            <circle cx="20" cy="34" r="16.2" />
          </clipPath>
        </defs>
        <ellipse cx="20" cy="5.2" rx="4.2" ry="3.3" fill="none" stroke="#e2b34a" strokeWidth="1.7" />
        <path d="M18.2 8.2 h3.6 v3.2 h-3.6 z" fill={`url(#${cap_id})`} />
        <path d="M12.4 11 h15.2 l-1.6 6.2 h-12 z" fill={`url(#${cap_id})`} stroke="#8a6418" strokeWidth="0.4" />
        <path d="M13.2 13 h13.4" stroke="#fff1c2" strokeWidth="0.55" opacity="0.9" />
        <path d="M12.8 14.8 h14.2" stroke="#6d4e12" strokeWidth="0.4" opacity="0.5" />
        <path d="M13.4 16.4 h13" stroke="#fff1c2" strokeWidth="0.4" opacity="0.55" />
        <circle cx="20" cy="34" r="16.4" fill={`url(#${glass_id})`} />
        <g clipPath={`url(#${clip_id})`}>
          {kind === 'glitter'
            ? [4, 9, 14, 19, 25, 31, 36].flatMap((x) =>
                [20, 26, 33, 40, 47].map((y) => (
                  <circle
                    key={`${x}-${y}`}
                    cx={x + ((y / 3) % 2)}
                    cy={y}
                    r={y % 2 === 0 ? 0.45 : 0.28}
                    fill="#fff"
                    opacity={0.35 + ((x + y) % 5) * 0.08}
                  />
                )),
              )
            : null}
          {kind === 'rib'
            ? [8, 12, 16, 20, 24, 28, 32].map((x) => (
                <path
                  key={x}
                  d={`M ${x} 18 Q ${x + (x < 20 ? -1.4 : 1.4)} 34 ${x} 50`}
                  fill="none"
                  stroke="rgba(255,255,255,0.38)"
                  strokeWidth="0.7"
                />
              ))
            : null}
          {kind === 'stars'
            ? [
                [12, 26],
                [20, 32],
                [28, 27],
                [16, 40],
                [26, 42],
              ].map(([x, y]) => (
                <path
                  key={`${x}-${y}`}
                  d={`M ${x} ${y - 1.6} L ${x + 0.45} ${y - 0.35} L ${x + 1.7} ${y - 0.2} L ${x + 0.7} ${y + 0.55} L ${x + 1} ${y + 1.8} L ${x} ${y + 1} L ${x - 1} ${y + 1.8} L ${x - 0.7} ${y + 0.55} L ${x - 1.7} ${y - 0.2} L ${x - 0.45} ${y - 0.35} Z`}
                  fill="#fff"
                  opacity="0.72"
                />
              ))
            : null}
        </g>
        <ellipse cx="13.2" cy="26" rx="3.6" ry="6.2" fill="#fff" opacity="0.78" transform="rotate(-28 13.2 26)" />
        <ellipse cx="25.5" cy="43" rx="6.5" ry="2.1" fill="#fff" opacity="0.22" />
        <circle cx="20" cy="34" r="16.4" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.7" />
      </svg>
    </span>
  );
}

function ornament_word(word: string) {
  let ball = 0;
  return [...word].map((char, index) => {
    if (char.toLowerCase() === 'o' || char === 'о' || char === 'О') {
      const ornament = baubles[ball % baubles.length];
      const delay = `${ball * 0.35}s`;
      ball += 1;
      return <Bauble key={index} {...ornament} delay={delay} />;
    }
    return (
      <span key={index} className="inline-block">
        {char}
      </span>
    );
  });
}

export default function BrandWordmark({ className = '', ornament = false }: props) {
  const [brand, set_brand] = useState(() => get_default_brand_settings());

  useEffect(() => {
    function reload() {
      set_brand(get_brand_settings());
    }
    reload();
    return subscribe_brand_settings(reload);
  }, []);

  const word = `${brand.brand_word}${brand.brand_suffix}`;
  const face = {
    fontFamily: brand_font_stacks[brand.font_logo],
    fontWeight: brand.logo_weight,
    letterSpacing: `${brand.logo_tracking}em`,
    fontSynthesis: 'none' as const,
  };

  if (!ornament) {
    return (
      <span className={`block text-left leading-none text-accent ${className}`} style={face}>
        {word}
      </span>
    );
  }

  return (
    <span className={`relative block overflow-visible pt-[0.95em] text-left leading-none text-accent ${className}`} style={face}>
      <style>{`
        @keyframes yoboba-bauble {
          0%, 100% { transform: rotate(-5deg); }
          50% { transform: rotate(5deg); }
        }
        @keyframes yoboba-bulb {
          0%, 100% { opacity: 0.55; }
          50% { opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .yoboba-ornament { animation: none !important; opacity: 1 !important; }
        }
      `}</style>
      <span className="sr-only">{word}</span>
      <Garland />
      <span aria-hidden className="relative block whitespace-nowrap">
        {ornament_word(word)}
      </span>
    </span>
  );
}
