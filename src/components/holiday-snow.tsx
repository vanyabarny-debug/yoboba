'use client';

import { useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { holiday_offer_live } from '@/lib/holiday-offer';

const flakes = [
  { left: '4%', delay: '0s', duration: '13s', size: 26, drift: '18px', kind: 0 },
  { left: '14%', delay: '1.6s', duration: '15s', size: 20, drift: '-16px', kind: 1 },
  { left: '25%', delay: '3.1s', duration: '11s', size: 30, drift: '22px', kind: 2 },
  { left: '37%', delay: '0.7s', duration: '16s', size: 18, drift: '-12px', kind: 3 },
  { left: '48%', delay: '2.4s', duration: '14s', size: 24, drift: '14px', kind: 0 },
  { left: '59%', delay: '4.2s', duration: '12s', size: 28, drift: '-20px', kind: 1 },
  { left: '71%', delay: '1.1s', duration: '15s', size: 22, drift: '12px', kind: 2 },
  { left: '83%', delay: '2.9s', duration: '13s', size: 32, drift: '-18px', kind: 3 },
  { left: '93%', delay: '0.4s', duration: '11.5s', size: 20, drift: '16px', kind: 1 },
];

function snow_line() {
  const header = document.querySelector('[data-site-header]');
  const ticker = document.querySelector('[data-news-ticker]');
  const header_bottom = header?.getBoundingClientRect().bottom ?? 0;
  const ticker_bottom = ticker?.getBoundingClientRect().bottom ?? 0;
  return Math.max(0, Math.round(Math.max(header_bottom, ticker_bottom)));
}

function FlakeIcon({ kind, size }: { kind: number; size: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'currentColor',
    'aria-hidden': true as const,
  };
  if (kind % 4 === 0) {
    return (
      <svg {...common} viewBox="0 0 256 256">
        <path d="M223.77 150.09a8 8 0 0 1-5.86 9.68l-24.64 6 6.46 24.11a8 8 0 0 1-5.66 9.8 8.3 8.3 0 0 1-2.07.32 8 8 0 0 1-7.72-5.93l-7.72-28.8L136 141.86v46.83l21.66 21.65a8 8 0 0 1-11.32 11.32L128 203.31l-18.34 18.35a8 8 0 0 1-11.32-11.32L120 188.69v-46.83l-40.55 23.41-7.72 28.8A8 8 0 0 1 64 200a8.3 8.3 0 0 1-2.08-.27 8 8 0 0 1-5.66-9.8l6.46-24.11-24.64-6a8 8 0 0 1 3.82-15.54l29.45 7.23L112 128l-40.64-23.46-29.45 7.23A8 8 0 0 1 40 112a8 8 0 0 1-1.91-15.77l24.64-6-6.46-24.16a8 8 0 0 1 15.46-4.14l7.72 28.8L120 114.14V67.31L98.34 45.66a8 8 0 0 1 11.32-11.32L128 52.69l18.34-18.35a8 8 0 0 1 11.32 11.32L136 67.31v46.83l40.55-23.41 7.72-28.8a8 8 0 0 1 15.46 4.14l-6.46 24.11 24.64 6A8 8 0 0 1 216 112a8 8 0 0 1-1.91-.23l-29.45-7.23L144 128l40.64 23.46 29.45-7.23a8 8 0 0 1 9.68 5.86" />
      </svg>
    );
  }
  if (kind % 4 === 1) {
    return (
      <svg {...common}>
        <path d="m20.79 13.95-2.33.62-2-1.13v-2.88l2-1.13 2.33.62.52-1.93-1.77-.47.46-1.77-1.93-.52-.62 2.33-2 1.13L13 7.38V5.12l1.71-1.71L13.29 2 12 3.29 10.71 2 9.29 3.41 11 5.12v2.26L8.5 8.82l-2-1.13-.58-2.33L4 5.88l.47 1.77-1.77.47.52 1.93 2.33-.62 2 1.13v2.89l-2 1.13-2.33-.62-.52 1.93 1.77.47L4 18.12l1.93.52.62-2.33 2-1.13L11 16.62v2.26l-1.71 1.71L10.71 22 12 20.71 13.29 22l1.41-1.41-1.7-1.71v-2.26l2.5-1.45 2 1.13.62 2.33 1.88-.51-.47-1.77 1.77-.47zM9.5 10.56 12 9.11l2.5 1.45v2.88L12 14.89l-2.5-1.45z" />
      </svg>
    );
  }
  if (kind % 4 === 2) {
    return (
      <svg {...common}>
        <path d="M12 2a1 1 0 0 1 1 1v2.551l1.707-1.706a1 1 0 1 1 1.414 1.414L13 8.379V11h2.62l3.121-3.12a1 1 0 1 1 1.414 1.413L18.45 11H21a1 1 0 1 1 0 2h-2.551l1.706 1.707a1 1 0 0 1-1.414 1.414L15.621 13H13v2.62l3.12 3.121a1 1 0 0 1-1.413 1.414L13 18.45V21a1 1 0 1 1-2 0v-2.551l-1.707 1.706a1 1 0 0 1-1.414-1.414L11 15.621V13H8.38l-3.121 3.12a1 1 0 0 1-1.414-1.413L5.55 13H3a1 1 0 1 1 0-2h2.551L3.845 9.293A1 1 0 1 1 5.259 7.88L8.379 11H11V8.38L7.88 5.259a1 1 0 0 1 1.413-1.414L11 5.55V3a1 1 0 0 1 1-1" />
      </svg>
    );
  }
  return (
    <svg {...common} viewBox="0 0 32 32">
      <path d="M21.415 12H28v-2h-4.585L28 5.415 26.586 4 22 8.587V4h-2v6.587L18.587 12H17V8h-2v4h-1.587L12 10.587V4h-2v4.587L5.414 4 4 5.415 8.585 10H4v2h6.585L12 13.415V15H8v2h4v1.587L10.587 20H4v2h4.587L4 26.586l1.414 1.415L10 23.415V28h2v-6.585L13.415 20H15v4h2v-4h1.585L20 21.415V28h2v-4.585l4.585 4.586L28 26.586 23.413 22H28v-2h-6.587L20 18.587V17h4v-2h-4v-1.585ZM18 18h-4v-4h4Z" />
    </svg>
  );
}

export default function HolidaySnow() {
  const path = usePathname() || '';
  const layer_ref = useRef<HTMLDivElement>(null);
  const hidden =
    !holiday_offer_live() ||
    path.startsWith('/seller') ||
    path.startsWith('/admin') ||
    path.startsWith('/studio');

  useLayoutEffect(() => {
    if (hidden) return;
    const layer = layer_ref.current;
    if (!layer) return;
    let frame = 0;
    function place() {
      frame = 0;
      layer?.style.setProperty('--snow-top', `${snow_line()}px`);
    }
    function on_scroll() {
      if (frame) return;
      frame = requestAnimationFrame(place);
    }
    place();
    window.addEventListener('scroll', on_scroll, { passive: true });
    window.addEventListener('resize', on_scroll);
    const watcher = new ResizeObserver(on_scroll);
    document.querySelectorAll('[data-site-header], [data-news-ticker]').forEach((node) => {
      watcher.observe(node);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', on_scroll);
      window.removeEventListener('resize', on_scroll);
      watcher.disconnect();
    };
  }, [hidden, path]);

  if (hidden) return null;

  return (
    <div
      ref={layer_ref}
      className="pointer-events-none fixed inset-0 z-30 hidden overflow-hidden min-[1024px]:block"
      aria-hidden
      style={{
        ['--snow-top' as string]: '220px',
        maskImage: 'linear-gradient(to bottom, transparent 0, transparent var(--snow-top), #000 var(--snow-top))',
        WebkitMaskImage:
          'linear-gradient(to bottom, transparent 0, transparent var(--snow-top), #000 var(--snow-top))',
      }}
    >
      <style>{`
        @keyframes yoboba-snow {
          0% { transform: translate3d(0, -12vh, 0) rotate(0deg); opacity: 0; }
          12% { opacity: 0.9; }
          100% { transform: translate3d(var(--drift), 110vh, 0) rotate(220deg); opacity: 0.45; }
        }
      `}</style>
      {flakes.map((flake) => (
        <span
          key={flake.left}
          className="absolute top-0"
          style={{
            left: flake.left,
            animation: `yoboba-snow ${flake.duration} linear ${flake.delay} infinite`,
            ['--drift' as string]: flake.drift,
          }}
        >
          <span className="block text-[#2f6bff]" style={{ width: flake.size, height: flake.size }}>
            <FlakeIcon kind={flake.kind} size={flake.size} />
          </span>
        </span>
      ))}
    </div>
  );
}
