'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { inspo_image, type inspo_item } from '@/lib/content-plan';

const SUGGESTIONS = ['бабл ти', 'матча латте', 'кофейня эстетика', 'bubble tea aesthetic'];
const SPEEDS = [4000, 7000, 12000];
const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
const font = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", Arial, sans-serif';

const icon_btn =
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap p-1.5 text-xs text-[#a3a3a3] transition-colors duration-150 hover:text-white focus-visible:text-white focus-visible:outline-none';
const text_btn = 'whitespace-nowrap px-0.5 py-1 transition-colors duration-150 hover:text-white focus-visible:text-white focus-visible:outline-none';

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function Layer({ pin, on }: { pin: inspo_item | undefined; on: boolean }) {
  return (
    <div
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
      style={{
        opacity: on ? 1 : 0,
        transform: on ? 'scale(1)' : 'scale(1.02)',
        transition: `opacity 1.25s ${ease}, transform 1.4s ${ease}`,
      }}
    >
      {pin ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={pin.id}
          src={inspo_image(pin.image)}
          alt={pin.title}
          draggable={false}
          referrerPolicy="no-referrer"
          className="block h-full w-full object-contain"
          style={{ padding: 'clamp(0px, 2vw, 24px)' }}
        />
      ) : null}
    </div>
  );
}

/** мудборд: поиск по Pinterest и слайдшоу */
export default function ContentMoodboard() {
  const app = useRef<HTMLDivElement>(null);
  const hud_input = useRef<HTMLInputElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const hud_timer = useRef(0);
  const toast_timer = useRef(0);
  const debounce = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const loading_more = useRef(false);

  const [pins, set_pins] = useState<inspo_item[]>([]);
  const [bookmark, set_bookmark] = useState<string | null>(null);
  const [query, set_query] = useState('');
  const [index, set_index] = useState(0);
  const [slots, set_slots] = useState<{ idx: [number, number]; front: 0 | 1 }>({ idx: [0, -1], front: 0 });
  const [playing, set_playing] = useState(true);
  const [ms, set_ms] = useState(7000);
  const [hud_hidden, set_hud_hidden] = useState(false);
  const [status, set_status] = useState('');
  const [toast, set_toast] = useState('');
  const [landing_q, set_landing_q] = useState('');
  const [hud_q, set_hud_q] = useState('');

  const live = useRef<{ pins: inspo_item[]; index: number; playing: boolean; ms: number; go: (i: number) => void }>({
    pins,
    index,
    playing,
    ms,
    go: () => {},
  });

  const show_toast = useCallback((msg: string) => {
    set_toast(msg);
    window.clearTimeout(toast_timer.current);
    toast_timer.current = window.setTimeout(() => set_toast(''), 3600);
  }, []);

  const go = useCallback((i: number) => {
    const total = live.current.pins.length;
    if (!total) return;
    const n = ((i % total) + total) % total;
    set_index(n);
    live.current.index = n;
    set_slots((s) => {
      const back: 0 | 1 = s.front === 0 ? 1 : 0;
      const idx: [number, number] = [...s.idx];
      idx[back] = n;
      return { idx, front: back };
    });
  }, []);

  useEffect(() => {
    live.current = { pins, index, playing, ms, go };
  });

  const schedule_hud = useCallback(() => {
    set_hud_hidden(false);
    window.clearTimeout(hud_timer.current);
    if (live.current.pins.length > 0 && live.current.playing && document.activeElement !== hud_input.current) {
      hud_timer.current = window.setTimeout(() => set_hud_hidden(true), 2600);
    }
  }, []);

  const search = useCallback(
    async (raw: string) => {
      const q = raw.trim();
      if (!q) return;
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      if (!live.current.pins.length) set_status('Поиск подборки…');
      try {
        const res = await fetch(`/api/content-plan/inspo?pin=${encodeURIComponent(q)}`, {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { pins?: inspo_item[]; bookmark?: string | null };
        const list = data.pins ?? [];
        if (!list.length) {
          if (!live.current.pins.length) set_status(`По запросу «${q}» ничего не найдено`);
          else show_toast(`Ничего не найдено по запросу «${q}»`);
          return;
        }
        set_query(q);
        set_hud_q(q);
        set_pins(list);
        live.current.pins = list;
        set_bookmark(data.bookmark || null);
        set_index(0);
        set_slots({ idx: [0, -1], front: 0 });
        set_playing(true);
        set_status('');
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        if (!live.current.pins.length) set_status('Нет связи с сервером поиска');
        else show_toast('Не удалось загрузить подборку (проверьте сеть)');
      }
    },
    [show_toast]
  );

  useEffect(() => {
    if (!bookmark || !query || loading_more.current || index < pins.length - 4) return;
    loading_more.current = true;
    const bm = bookmark;
    set_bookmark(null);
    void fetch(`/api/content-plan/inspo?pin=${encodeURIComponent(query)}&bookmark=${encodeURIComponent(bm)}`, {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { pins?: inspo_item[]; bookmark?: string | null } | null) => {
        if (!data) return;
        set_pins((prev) => {
          const have = new Set(prev.map((p) => p.id));
          return [...prev, ...(data.pins ?? []).filter((p) => !have.has(p.id) && have.add(p.id))];
        });
        set_bookmark(data.bookmark || null);
      })
      .catch(() => {})
      .finally(() => {
        loading_more.current = false;
      });
  }, [index, pins.length, bookmark, query]);

  useEffect(() => {
    if (!playing || pins.length < 2) return;
    const t = window.setTimeout(() => go(index + 1), ms);
    return () => window.clearTimeout(t);
  }, [index, playing, ms, pins.length, go]);

  useEffect(() => {
    const bar = progress.current;
    if (!bar) return;
    bar.style.transition = 'none';
    bar.style.transform = 'scaleX(0)';
    void bar.offsetWidth;
    if (playing && pins.length > 0) {
      bar.style.transition = `transform ${ms}ms linear`;
      bar.style.transform = 'scaleX(1)';
    }
  }, [index, playing, ms, pins.length]);

  useEffect(() => {
    for (let offset = 1; offset <= 3; offset++) {
      const p = pins[(index + offset) % (pins.length || 1)];
      if (p?.image) {
        const img = new Image();
        img.src = inspo_image(p.image);
      }
    }
  }, [index, pins]);

  useEffect(() => {
    const t = window.setTimeout(schedule_hud, 0);
    return () => window.clearTimeout(t);
  }, [playing, pins.length, schedule_hud]);

  const toggle_play = useCallback(() => {
    set_playing((p) => !p);
    window.setTimeout(schedule_hud, 0);
  }, [schedule_hud]);

  const step = useCallback(
    (d: number) => {
      go(live.current.index + d);
      schedule_hud();
    },
    [go, schedule_hud]
  );

  useEffect(() => {
    const on_key = (e: KeyboardEvent) => {
      if (!app.current?.isConnected) return;
      const active = document.activeElement as HTMLElement | null;
      const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');
      const mine = !active || active === document.body || app.current.contains(active);
      if (e.key === '/' && !typing && live.current.pins.length > 0) {
        e.preventDefault();
        schedule_hud();
        hud_input.current?.focus();
        return;
      }
      if (e.key === 'Escape' && typing) {
        active?.blur();
        return;
      }
      if (typing || !mine || !live.current.pins.length) return;
      if (e.key === ' ') {
        e.preventDefault();
        toggle_play();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        step(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        step(-1);
      }
    };
    window.addEventListener('keydown', on_key);
    return () => window.removeEventListener('keydown', on_key);
  }, [schedule_hud, step, toggle_play]);

  function on_type(value: string, set: (v: string) => void) {
    set(value);
    window.clearTimeout(debounce.current);
    const v = value.trim();
    if (v.length >= 2 && v !== query) debounce.current = window.setTimeout(() => void search(v), 600);
  }

  const pin = pins[index];
  const has = pins.length > 0;
  const hud = `transition-opacity duration-[450ms] ${hud_hidden ? 'pointer-events-none opacity-0' : 'opacity-100'}`;

  return (
    <div
      ref={app}
      onMouseMove={schedule_hud}
      onTouchStart={schedule_hud}
      className={`relative h-full min-h-0 w-full flex-1 overflow-hidden bg-black text-white antialiased [color-scheme:dark] selection:bg-white selection:text-black ${
        hud_hidden ? 'cursor-none' : ''
      }`}
      style={{ fontFamily: font }}
    >
      {!has ? (
        <div className="relative z-10 flex h-full w-full items-center justify-center p-6">
          <div className="w-full max-w-[560px]">
            <p className="mb-5 text-xs tracking-[0.04em] text-[#737373]">Pinterest слайдшоу</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                window.clearTimeout(debounce.current);
                void search(landing_q);
              }}
              className="relative flex items-center border-b border-[#262626] pb-3 transition-colors duration-200 focus-within:border-white"
            >
              <input
                value={landing_q}
                onChange={(e) => on_type(e.target.value, set_landing_q)}
                placeholder="Введите запрос…"
                autoComplete="off"
                autoFocus
                className="w-full border-none bg-transparent font-normal tracking-[-0.02em] text-white outline-none placeholder:text-[#525252]"
                style={{ fontSize: 'clamp(20px, 4vw, 30px)' }}
              />
            </form>
            <div className="mt-[22px] flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-[#737373]">
              {status ||
                SUGGESTIONS.map((term, i) => (
                  <span key={term} className="contents">
                    <button
                      type="button"
                      className={text_btn}
                      onClick={() => {
                        set_landing_q(term);
                        void search(term);
                      }}
                    >
                      {term}
                    </button>
                    {i < SUGGESTIONS.length - 1 ? <span className="select-none text-[#404040]">·</span> : null}
                  </span>
                ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="relative h-full w-full">
          <div className="absolute inset-0 select-none overflow-hidden bg-black">
            <Layer pin={pins[slots.idx[0]]} on={slots.front === 0} />
            <Layer pin={pins[slots.idx[1]]} on={slots.front === 1} />
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-px bg-[#171717]">
            <div ref={progress} className="h-full w-full origin-left bg-white/[0.72]" style={{ transform: 'scaleX(0)' }} />
          </div>

          <header
            className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 ${hud}`}
            style={{
              padding: 'clamp(10px, 2.5vw, 20px) clamp(12px, 3vw, 36px)',
              background: 'linear-gradient(to bottom, rgba(0,0,0,0.8) 0%, rgba(0,0,0,0.35) 60%, transparent 100%)',
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                window.clearTimeout(debounce.current);
                void search(hud_q);
                hud_input.current?.blur();
              }}
              className="flex min-w-[90px] max-w-[320px] flex-1 items-center border-b border-white/[0.22] pb-1 transition-colors duration-200 focus-within:border-white"
            >
              <input
                ref={hud_input}
                value={hud_q}
                onChange={(e) => on_type(e.target.value, set_hud_q)}
                onFocus={schedule_hud}
                placeholder="Новый запрос…"
                autoComplete="off"
                className="w-full min-w-0 border-none bg-transparent text-[13px] text-white outline-none placeholder:text-[#737373]"
              />
            </form>
          </header>

          <button
            type="button"
            aria-label="Предыдущий"
            onClick={() => step(-1)}
            className={`absolute top-1/2 z-20 -translate-y-1/2 p-2.5 text-[#a3a3a3] transition-[opacity,color] duration-[350ms] hover:text-white max-[480px]:hidden ${
              hud_hidden ? 'pointer-events-none opacity-0' : ''
            }`}
            style={{ left: 'clamp(4px, 1.5vw, 20px)' }}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Следующий"
            onClick={() => step(1)}
            className={`absolute top-1/2 z-20 -translate-y-1/2 p-2.5 text-[#a3a3a3] transition-[opacity,color] duration-[350ms] hover:text-white max-[480px]:hidden ${
              hud_hidden ? 'pointer-events-none opacity-0' : ''
            }`}
            style={{ right: 'clamp(4px, 1.5vw, 20px)' }}
          >
            ›
          </button>

          <footer
            className={`absolute inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 ${hud}`}
            style={{
              padding: 'clamp(10px, 2.5vw, 20px) clamp(12px, 3vw, 36px)',
              background: 'linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.38) 60%, transparent 100%)',
            }}
          >
            <p className="min-w-0 flex-1 truncate text-xs text-[#d4d4d4] max-[480px]:hidden">{pin?.title || query}</p>
            <div className="flex shrink-0 items-center" style={{ gap: 'clamp(8px, 1.8vw, 18px)' }}>
              <button type="button" className={icon_btn} aria-label="Назад" onClick={() => step(-1)}>
                ‹
              </button>
              <button type="button" className={`${icon_btn} ${playing ? 'text-white' : ''}`} aria-label={playing ? 'Пауза' : 'Играть'} onClick={toggle_play}>
                {playing ? '❚❚' : '▶'}
              </button>
              <button type="button" className={icon_btn} aria-label="Вперёд" onClick={() => step(1)}>
                ›
              </button>
              <span className="whitespace-nowrap font-mono text-xs tabular-nums text-[#a3a3a3]">
                {pad2(index + 1)} / {pad2(pins.length)}
              </span>
              <div className="flex items-center gap-2 text-xs text-[#737373] max-[480px]:hidden">
                {SPEEDS.map((s, i) => (
                  <span key={s} className="contents">
                    <button
                      type="button"
                      className={text_btn}
                      style={{ color: s === ms ? '#ffffff' : '#737373', fontWeight: s === ms ? 500 : 400 }}
                      onClick={() => set_ms(s)}
                    >
                      {s / 1000}с
                    </button>
                    {i < SPEEDS.length - 1 ? <span className="select-none text-[#404040]">·</span> : null}
                  </span>
                ))}
              </div>
            </div>
          </footer>
        </div>
      )}

      <div
        className={`pointer-events-none absolute z-40 max-w-[min(320px,85vw)] border border-[#262626] bg-[#0a0a0a] px-3 py-2 text-xs text-[#d4d4d4] transition-opacity duration-[250ms] ${
          toast ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ top: 54, right: 'clamp(12px, 3vw, 36px)' }}
      >
        {toast}
      </div>
    </div>
  );
}
