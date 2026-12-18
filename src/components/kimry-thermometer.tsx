'use client';

import { useEffect, useState } from 'react';
import BrandWordmark from '@/components/brand-wordmark';

type weather_data = {
  ok: boolean;
  city: string;
  temp: number | null;
  discount: number;
};

/** углы крупных делений на фото циферблата (по часовой от «12 часов»), шкала слегка неравномерная */
const SCALE: [number, number][] = [
  [-50, -144.6],
  [-40, -115.8],
  [-30, -88.8],
  [-20, -59.8],
  [-10, -29.3],
  [0, -1.4],
  [10, 26.9],
  [20, 58.4],
  [30, 88.8],
  [40, 117.3],
  [50, 145],
];

/** центр оси стрелки и её длина в долях картинки 655×655 */
const HUB_X = 332.3 / 655;
const HUB_Y = 351.3 / 655;
const NEEDLE_LEN = 168 / 655;

function temp_to_angle(temp: number) {
  const t = Math.min(50, Math.max(-50, temp));
  for (let i = 1; i < SCALE.length; i++) {
    const [t1, a1] = SCALE[i];
    if (t <= t1) {
      const [t0, a0] = SCALE[i - 1];
      return a0 + ((t - t0) / (t1 - t0)) * (a1 - a0);
    }
  }
  return SCALE[SCALE.length - 1][1];
}

function format_temp(temp: number) {
  const r = Math.round(temp);
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r)}°`;
}

/** детерминированные снежинки для фулскрин-мороза */
const FROST_FLAKES = Array.from({ length: 24 }, (_, idx) => ({
  id: idx,
  left: ((idx * 37 + 11) % 96) + 2,
  size: 3 + (idx % 5) * 2,
  duration: 5.5 + (idx % 6) * 1.4,
  delay: -((idx * 1.37) % 8),
  opacity: 0.25 + (idx % 4) * 0.16,
  drift: (idx % 2 === 0 ? 1 : -1) * (12 + (idx % 4) * 8),
}));

function ThermometerDial({
  uid,
  angle,
  discount,
  loading,
  hero = false,
}: {
  uid: string;
  angle: number;
  discount: number;
  loading: boolean;
  hero?: boolean;
}) {
  return (
    <span
      className={
        hero
          ? 'relative block w-[310px] sm:w-[390px] aspect-square drop-shadow-[0_20px_48px_rgba(8,24,52,0.55)]'
          : 'relative block w-[120px] min-[1024px]:w-[168px] aspect-square drop-shadow-[0_8px_18px_rgba(20,45,80,0.28)] transition-transform duration-200 group-hover:scale-[1.04]'
      }
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/weather/thermometer-dial.webp"
        alt=""
        draggable={false}
        className="absolute inset-0 size-full select-none"
      />

      {/* скидка посередине над осью */}
      <span
        className={
          hero
            ? 'absolute z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full px-[0.42em] py-[0.14em] text-[17px] sm:text-[21px] font-black leading-none tabular-nums'
            : 'absolute z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full px-[0.45em] py-[0.15em] text-[12px] min-[1024px]:text-[16px] font-black leading-none tabular-nums'
        }
        style={{
          left: `${HUB_X * 100}%`,
          top: '41%',
          background: discount > 0 ? '#ff6b6b' : 'rgba(255,255,255,0.88)',
          color: discount > 0 ? '#fff' : '#4a5868',
          boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
        }}
      >
        {loading ? '…' : discount > 0 ? `−${discount}%` : '0%'}
      </span>

      {/* логотип под осью, вплавлен в циферблат */}
      <span
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 opacity-65"
        style={{ left: `${HUB_X * 100}%`, top: '61%', mixBlendMode: 'multiply' }}
        aria-hidden
      >
        <BrandWordmark
          className={
            hero
              ? 'text-[16px] sm:text-[19px]'
              : 'text-[7.5px] min-[1024px]:text-[10px]'
          }
        />
      </span>

      {/* стрелка: svg в координатах исходной картинки, крутится вокруг оси */}
      <svg viewBox="0 0 655 655" className="absolute inset-0 size-full overflow-visible" aria-hidden>
        <defs>
          <linearGradient id={`${uid}-needle`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#1d5fd0" />
            <stop offset="55%" stopColor="#2f7bf0" />
            <stop offset="100%" stopColor="#0f3f99" />
          </linearGradient>
          <radialGradient id={`${uid}-hub`} cx="38%" cy="34%" r="70%">
            <stop offset="0%" stopColor="#6ea4ff" />
            <stop offset="55%" stopColor="#1f58c4" />
            <stop offset="100%" stopColor="#0c2f78" />
          </radialGradient>
          <filter id={`${uid}-shadow`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>
        <g
          style={{
            transform: `rotate(${angle}deg)`,
            transformOrigin: `${HUB_X * 655}px ${HUB_Y * 655}px`,
            transition: 'transform 1.6s cubic-bezier(0.34, 1.45, 0.5, 1)',
          }}
        >
          <g transform="translate(-6 9)" opacity="0.32" filter={`url(#${uid}-shadow)`}>
            <path
              d={`M ${HUB_X * 655} ${HUB_Y * 655 - NEEDLE_LEN * 655} L ${HUB_X * 655 + 9} ${HUB_Y * 655} L ${HUB_X * 655} ${HUB_Y * 655 + 22} L ${HUB_X * 655 - 9} ${HUB_Y * 655} Z`}
              fill="#0b1d3a"
            />
          </g>
          <path
            d={`M ${HUB_X * 655} ${HUB_Y * 655 - NEEDLE_LEN * 655} L ${HUB_X * 655 + 9} ${HUB_Y * 655} L ${HUB_X * 655} ${HUB_Y * 655 + 22} L ${HUB_X * 655 - 9} ${HUB_Y * 655} Z`}
            fill={`url(#${uid}-needle)`}
            stroke="#0a2a66"
            strokeWidth="1.5"
          />
        </g>
        <circle
          cx={HUB_X * 655 - 4}
          cy={HUB_Y * 655 + 6}
          r="22"
          fill="#0b1d3a"
          opacity="0.25"
          filter={`url(#${uid}-shadow)`}
        />
        <circle
          cx={HUB_X * 655}
          cy={HUB_Y * 655}
          r="20"
          fill={`url(#${uid}-hub)`}
          stroke="#0a2a66"
          strokeWidth="1.5"
        />
        <ellipse cx={HUB_X * 655 - 6} cy={HUB_Y * 655 - 7} rx="7" ry="4.5" fill="#fff" opacity="0.45" />
      </svg>
    </span>
  );
}

export default function KimryThermometer() {
  const [data, set_data] = useState<weather_data | null>(null);
  const [open, set_open] = useState(false);
  // стрелка стартует с нуля и доезжает до реальной температуры
  const [angle, set_angle] = useState(SCALE[5][1]);

  useEffect(() => {
    let alive = true;
    function load() {
      fetch('/api/weather/kimry')
        .then((r) => r.json())
        .then((json: weather_data) => {
          if (!alive) return;
          set_data(json);
          if (typeof json.temp === 'number') {
            const target = temp_to_angle(json.temp);
            window.setTimeout(() => alive && set_angle(target), 250);
          }
        })
        .catch(() => {
          if (alive) set_data({ ok: false, city: 'Кимры', temp: null, discount: 0 });
        });
    }
    load();
    const id = window.setInterval(load, 10 * 60 * 1000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev_overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function on_key(e: KeyboardEvent) {
      if (e.key === 'Escape') set_open(false);
    }
    window.addEventListener('keydown', on_key);
    return () => {
      document.body.style.overflow = prev_overflow;
      window.removeEventListener('keydown', on_key);
    };
  }, [open]);

  const temp = data?.temp ?? null;
  const discount = data?.discount ?? 0;

  return (
    <>
      {/* Мобильная версия: крупный термометр без заливки сразу после новостей */}
      <div className="px-1 pb-4 pt-1 flex justify-center min-[1024px]:hidden">
        <button
          type="button"
          onClick={() => set_open(true)}
          aria-expanded={open}
          aria-label={
            temp === null
              ? 'погода в Кимрах'
              : `в Кимрах ${format_temp(temp)}, морозная скидка ${discount}%`
          }
          className="group flex w-full flex-col items-center gap-1.5 bg-transparent p-0 transition-transform active:scale-[0.98]"
        >
          <span className="relative block w-[min(calc(100vw-0.5rem),440px)] aspect-square drop-shadow-[0_12px_26px_rgba(20,45,80,0.22)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/weather/thermometer-dial.webp"
              alt=""
              draggable={false}
              className="absolute inset-0 size-full select-none"
            />
            <span
              className="absolute z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full px-[0.45em] py-[0.15em] text-[15px] font-black leading-none tabular-nums"
              style={{
                left: `${HUB_X * 100}%`,
                top: '41%',
                background: discount > 0 ? '#ff6b6b' : 'rgba(255,255,255,0.88)',
                color: discount > 0 ? '#fff' : '#4a5868',
                boxShadow: '0 2px 5px rgba(0,0,0,0.18)',
              }}
            >
              {data === null ? '…' : discount > 0 ? `−${discount}%` : '0%'}
            </span>
            <span
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 opacity-65"
              style={{ left: `${HUB_X * 100}%`, top: '61%', mixBlendMode: 'multiply' }}
              aria-hidden
            >
              <BrandWordmark className="text-[11px]" />
            </span>
            <svg viewBox="0 0 655 655" className="absolute inset-0 size-full overflow-visible" aria-hidden>
              <defs>
                <linearGradient id="kimry-mob-needle" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#1d5fd0" />
                  <stop offset="55%" stopColor="#2f7bf0" />
                  <stop offset="100%" stopColor="#0f3f99" />
                </linearGradient>
                <radialGradient id="kimry-mob-hub" cx="38%" cy="34%" r="70%">
                  <stop offset="0%" stopColor="#6ea4ff" />
                  <stop offset="55%" stopColor="#1f58c4" />
                  <stop offset="100%" stopColor="#0c2f78" />
                </radialGradient>
                <filter id="kimry-mob-shadow" x="-50%" y="-50%" width="200%" height="200%">
                  <feGaussianBlur stdDeviation="5" />
                </filter>
              </defs>
              <g
                style={{
                  transform: `rotate(${angle}deg)`,
                  transformOrigin: `${HUB_X * 655}px ${HUB_Y * 655}px`,
                  transition: 'transform 1.6s cubic-bezier(0.34, 1.45, 0.5, 1)',
                }}
              >
                <g transform="translate(-6 9)" opacity="0.32" filter="url(#kimry-mob-shadow)">
                  <path
                    d={`M ${HUB_X * 655} ${HUB_Y * 655 - NEEDLE_LEN * 655} L ${HUB_X * 655 + 9} ${HUB_Y * 655} L ${HUB_X * 655} ${HUB_Y * 655 + 22} L ${HUB_X * 655 - 9} ${HUB_Y * 655} Z`}
                    fill="#0b1d3a"
                  />
                </g>
                <path
                  d={`M ${HUB_X * 655} ${HUB_Y * 655 - NEEDLE_LEN * 655} L ${HUB_X * 655 + 9} ${HUB_Y * 655} L ${HUB_X * 655} ${HUB_Y * 655 + 22} L ${HUB_X * 655 - 9} ${HUB_Y * 655} Z`}
                  fill="url(#kimry-mob-needle)"
                  stroke="#0a2a66"
                  strokeWidth="1.5"
                />
              </g>
              <circle cx={HUB_X * 655 - 4} cy={HUB_Y * 655 + 6} r="22" fill="#0b1d3a" opacity="0.25" filter="url(#kimry-mob-shadow)" />
              <circle cx={HUB_X * 655} cy={HUB_Y * 655} r="20" fill="url(#kimry-mob-hub)" stroke="#0a2a66" strokeWidth="1.5" />
              <ellipse cx={HUB_X * 655 - 6} cy={HUB_Y * 655 - 7} rx="7" ry="4.5" fill="#fff" opacity="0.45" />
            </svg>
          </span>
          <span className="text-xs font-bold text-neutral-600">
            погода в кимрах{temp !== null ? ` · ${format_temp(temp)}` : ''}
          </span>
        </button>
      </div>

      {/* Десктоп: плавающий термометр внизу слева */}
      <div className="fixed z-40 hidden min-[1024px]:block left-6 bottom-6">
        <button
          type="button"
          onClick={() => set_open(true)}
          aria-expanded={open}
          aria-label={
            temp === null
              ? 'погода в Кимрах'
              : `в Кимрах ${format_temp(temp)}, морозная скидка ${discount}%`
          }
          className="group flex flex-col items-center gap-0.5 bg-transparent p-0"
        >
          <ThermometerDial
            uid="kimry-mini"
            angle={angle}
            discount={discount}
            loading={data === null}
          />
          <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[13px] font-bold text-neutral-700 shadow-sm backdrop-blur">
            погода в кимрах
          </span>
        </button>
      </div>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="погода в Кимрах и морозная скидка"
          className="fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-hidden px-6 py-8 text-center animate-in fade-in duration-200"
        >
          <style>{`
            @keyframes kimry-snow-fall {
              0% { transform: translate3d(0, -10vh, 0) rotate(0deg); }
              50% { transform: translate3d(var(--drift, 16px), 50vh, 0) rotate(180deg); }
              100% { transform: translate3d(0, 110vh, 0) rotate(360deg); }
            }
            @keyframes kimry-frost-pulse {
              0%, 100% { opacity: 0.55; transform: scale(1); }
              50% { opacity: 0.85; transform: scale(1.06); }
            }
          `}</style>

          <button
            type="button"
            aria-label="закрыть"
            onClick={() => set_open(false)}
            className="absolute inset-0 bg-gradient-to-b from-[#09182b]/85 via-[#0f2744]/82 to-[#091526]/90 backdrop-blur-md"
          />

          {/* морозный иней по краям экрана */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              boxShadow:
                discount > 0
                  ? 'inset 0 0 90px 18px rgba(173, 224, 255, 0.34), inset 0 0 28px 4px rgba(255, 255, 255, 0.25)'
                  : 'inset 0 0 60px 10px rgba(173, 224, 255, 0.16)',
            }}
          />

          {/* падающие снежинки и ледяные искры */}
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            {FROST_FLAKES.map((f) => (
              <span
                key={f.id}
                className="absolute top-0 rounded-full bg-white"
                style={{
                  left: `${f.left}%`,
                  width: `${f.size}px`,
                  height: `${f.size}px`,
                  opacity: discount > 0 ? f.opacity : f.opacity * 0.55,
                  boxShadow: '0 0 8px rgba(186, 230, 253, 0.85)',
                  ['--drift' as string]: `${f.drift}px`,
                  animation: `kimry-snow-fall ${f.duration}s linear ${f.delay}s infinite`,
                }}
              />
            ))}
          </div>

          <button
            type="button"
            aria-label="закрыть"
            onClick={() => set_open(false)}
            className="absolute right-5 top-[calc(1.25rem+var(--safe-top))] z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-2xl leading-none text-white backdrop-blur transition-colors hover:bg-white/25"
          >
            ×
          </button>

          <div className="relative z-10 flex w-full max-w-sm flex-col items-center animate-in zoom-in-95 duration-200">
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-sky-200/80">
              морозная скидка · кимры
            </p>

            <div className="relative mt-5">
              {/* пульсирующее ледяное сияние за циферблатом */}
              <div
                aria-hidden
                className="pointer-events-none absolute -inset-8 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle, rgba(125,211,252,0.42) 0%, rgba(56,189,248,0.12) 48%, rgba(14,165,233,0) 72%)',
                  animation: 'kimry-frost-pulse 4s ease-in-out infinite',
                }}
              />
              <ThermometerDial
                uid="kimry-hero"
                angle={angle}
                discount={discount}
                loading={data === null}
                hero
              />
            </div>

            <p className="mt-6 text-3xl sm:text-4xl font-extrabold leading-tight text-white tabular-nums">
              {temp === null ? (
                data === null ? (
                  '…'
                ) : (
                  'погода недоступна'
                )
              ) : (
                <>
                  {format_temp(temp)}
                  {discount > 0 ? (
                    <span className="ml-2 text-[#ff6b6b]">−{discount}%</span>
                  ) : null}
                </>
              )}
            </p>

            <p className="mt-3 max-w-xs text-sm leading-relaxed text-white/80">
              каждый градус мороза — 1% скидки, до −30°. ниже −30° — сразу{' '}
              <b className="text-white">50%</b>.
            </p>
            <p className="mt-2 text-xs text-white/45">обновляется каждые 10 минут</p>

            <button
              type="button"
              onClick={() => set_open(false)}
              className="mt-7 rounded-pill bg-white px-8 py-3 text-sm font-bold text-neutral-900 shadow-lg transition-transform active:scale-95"
            >
              понятно
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
