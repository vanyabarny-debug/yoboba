'use client';

import { useEffect, useState } from 'react';

type weather_data = {
  ok: boolean;
  city: string;
  temp: number | null;
  discount: number;
};

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arc_path(cx: number, cy: number, r: number, start_deg: number, end_deg: number) {
  const s = polar(cx, cy, r, start_deg);
  const e = polar(cx, cy, r, end_deg);
  const large = Math.abs(end_deg - start_deg) > 180 ? 1 : 0;
  return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
}

const MAJOR_VALUES = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50];
const MINOR_VALUES = Array.from({ length: 51 }, (_, i) => -50 + i * 2).filter(
  (v) => v % 10 !== 0
);

export default function KimryThermometer() {
  const [data, set_data] = useState<weather_data | null>(null);
  const [angle, set_angle] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch('/api/weather/kimry')
      .then((r) => r.json())
      .then((json: weather_data) => {
        if (!alive) return;
        set_data(json);
        if (typeof json.temp === 'number') {
          const target = clamp(json.temp, -50, 50) * 2.7;
          requestAnimationFrame(() => {
            if (alive) set_angle(target);
          });
        }
      })
      .catch(() => {
        if (alive) set_data({ ok: false, city: 'Кимры', temp: null, discount: 0 });
      });
    return () => {
      alive = false;
    };
  }, []);

  const temp = data?.temp ?? null;
  const discount = data?.discount ?? 0;
  const temp_label =
    temp === null ? '—' : `${temp > 0 ? '+' : ''}${Math.round(temp)}°C`;

  return (
    <section aria-label="морозная скидка по погоде в Кимрах" className="mb-5 sm:mb-7">
      <div className="page-shell">
        <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6 rounded-card bg-white p-4 sm:p-5 shadow-[0_2px_16px_rgba(0,0,0,0.05)] border border-black/[0.04]">
          {/* квадратный уличный термометр */}
          <div className="relative w-[176px] sm:w-[192px] flex-shrink-0 select-none">
            <svg viewBox="0 0 220 236" className="block w-full h-auto drop-shadow-[0_6px_14px_rgba(15,35,65,0.16)]">
              <defs>
                <linearGradient id="thermo-frame" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#e8f1fa" />
                  <stop offset="50%" stopColor="#cfdbe8" />
                  <stop offset="100%" stopColor="#9fb3c8" />
                </linearGradient>
                <radialGradient id="thermo-dial" cx="50%" cy="44%" r="58%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="72%" stopColor="#eef3f8" />
                  <stop offset="100%" stopColor="#d7e3ef" />
                </radialGradient>
                <radialGradient id="thermo-frost" cx="50%" cy="50%" r="55%">
                  <stop offset="65%" stopColor="rgba(255,255,255,0)" />
                  <stop offset="100%" stopColor="rgba(210,232,255,0.75)" />
                </radialGradient>
                <linearGradient id="thermo-needle" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2a73e8" />
                  <stop offset="100%" stopColor="#0f3c8a" />
                </linearGradient>
              </defs>

              {/* ушко сверху */}
              <path
                d="M 94 20 Q 110 -2 126 20 Z"
                fill="#cdd6e0"
                stroke="#9aa8b8"
                strokeWidth="1.5"
              />
              <circle cx="110" cy="12" r="4" fill="#f4f5f6" stroke="#9aa8b8" strokeWidth="1" />

              {/* корпус */}
              <rect
                x="14"
                y="20"
                width="192"
                height="198"
                rx="22"
                fill="url(#thermo-frame)"
                stroke="#ffffff"
                strokeWidth="2.5"
              />
              {/* циферблат */}
              <rect
                x="23"
                y="29"
                width="174"
                height="180"
                rx="15"
                fill="url(#thermo-dial)"
                stroke="#b7c6d6"
                strokeWidth="1.5"
              />
              {/* иней по краям */}
              <rect
                x="23"
                y="29"
                width="174"
                height="180"
                rx="15"
                fill="url(#thermo-frost)"
              />

              {/* синяя и красная дуги шкалы */}
              <path
                d={arc_path(110, 124, 68, -135, 0)}
                fill="none"
                stroke="#2c7be5"
                strokeWidth="7"
                strokeLinecap="butt"
              />
              <path
                d={arc_path(110, 124, 68, 0, 135)}
                fill="none"
                stroke="#e04f4f"
                strokeWidth="7"
                strokeLinecap="butt"
              />

              {/* мелкие деления */}
              {MINOR_VALUES.map((v) => {
                const deg = v * 2.7;
                const p1 = polar(110, 124, 72, deg);
                const p2 = polar(110, 124, 78, deg);
                return (
                  <line
                    key={v}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke="#2a3441"
                    strokeWidth="1.2"
                  />
                );
              })}

              {/* крупные деления и подписи */}
              {MAJOR_VALUES.map((v) => {
                const deg = v * 2.7;
                const p1 = polar(110, 124, 63, deg);
                const p2 = polar(110, 124, 80, deg);
                const t = polar(110, 124, 51, deg);
                return (
                  <g key={v}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke="#151d26"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <text
                      x={t.x}
                      y={t.y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="11.5"
                      fontWeight="800"
                      fill="#18202a"
                    >
                      {v}
                    </text>
                  </g>
                );
              })}

              {/* °C снизу */}
              <text
                x="110"
                y="194"
                textAnchor="middle"
                fontSize="15"
                fontWeight="800"
                fill="#1c2530"
              >
                °C
              </text>

              {/* скидка посередке над стрелочкой */}
              <g>
                <rect
                  x="76"
                  y="92"
                  width="68"
                  height="22"
                  rx="11"
                  fill={discount > 0 ? '#ff6b6b' : '#e8edf3'}
                />
                <text
                  x="110"
                  y="103.5"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="12.5"
                  fontWeight="900"
                  fill={discount > 0 ? '#ffffff' : '#536273'}
                >
                  {data ? (discount > 0 ? `−${discount}%` : '0%') : '…'}
                </text>
              </g>

              {/* логотип yomoyo чуть ниже центра стрелочки с эффектом overlay */}
              <text
                x="110"
                y="156"
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="18"
                fontWeight="800"
                letterSpacing="-0.03em"
                fill="#1d3557"
                opacity="0.55"
                style={{ mixBlendMode: 'overlay', fontFamily: 'var(--font-heading, sans-serif)' }}
              >
                yomoyo
              </text>

              {/* вращающаяся стрелка */}
              <g
                style={{
                  transform: `rotate(${angle}deg)`,
                  transformOrigin: '110px 124px',
                  transition: 'transform 950ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <polygon
                  points="110,60 114.5,124 110,136 105.5,124"
                  fill="url(#thermo-needle)"
                  stroke="#0b285c"
                  strokeWidth="0.9"
                />
                <circle cx="110" cy="124" r="7.5" fill="#174ea6" stroke="#8ab4f8" strokeWidth="1.5" />
                <circle cx="110" cy="124" r="2.5" fill="#dbeafe" />
              </g>
            </svg>
          </div>

          {/* пояснение справа */}
          <div className="flex-1 text-center sm:text-left">
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-400">
              погода в кимрах · морозная скидка
            </p>
            <h3 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight text-neutral-900">
              {data === null ? (
                <span className="skeleton inline-block h-7 w-48 rounded-lg align-middle" />
              ) : discount > 0 ? (
                <>
                  сейчас {temp_label} — скидка{' '}
                  <span className="text-accent">{discount}%</span>
                </>
              ) : (
                <>сейчас в кимрах {temp_label}</>
              )}
            </h3>
            <p className="mt-1.5 text-sm text-neutral-600 leading-relaxed">
              до −30°C каждый градус мороза даёт 1% скидки, а ниже −30°C — сразу{' '}
              <span className="font-bold text-neutral-900">50%</span>.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
