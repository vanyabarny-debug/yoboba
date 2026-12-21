'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, createElement } from 'react';
import type { promo_banner } from '@/lib/types';
import promo_image_with_title, { is_promo_video_url } from '@/components/promo-image-with-title';

type props = {
  promos: promo_banner[];
  start_index: number;
  open: boolean;
  on_close: () => void;
  on_action: (promo: promo_banner) => void;
  on_view?: (promo: promo_banner) => void;
};

type promo_comment = {
  id: string;
  author: string;
  text: string;
  created_at: string;
};

type engagement_state = {
  views: number;
  unique_views?: number;
  likes_count: number;
  liked: boolean;
  comments: promo_comment[];
};

const STORY_DURATION_MS = 6000;
const TAP_MAX_MS = 220;
const SWIPE_THRESHOLD_PX = 55;

export function promo_has_target(promo: promo_banner): boolean {
  return Boolean(promo.menu_id || promo.category || (promo.link_url && promo.link_url !== '/'));
}

function get_visitor_id(): string {
  if (typeof window === 'undefined') return '';
  try {
    let id = localStorage.getItem('yoboba_visitor_id');
    if (!id) {
      id = `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem('yoboba_visitor_id', id);
    }
    return id;
  } catch {
    return '';
  }
}

function get_saved_author(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem('yoboba_comment_author') || '';
  } catch {
    return '';
  }
}

function format_time(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function format_count(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

export default function PromoStoryViewer({
  promos,
  start_index,
  open,
  on_close,
  on_action,
  on_view,
}: props) {
  const [index, set_index] = useState(start_index);
  const [progress, set_progress] = useState(0);
  const [paused, set_paused] = useState(false);
  const [muted, set_muted] = useState(false);
  const [video_time, set_video_time] = useState(0);
  const [video_duration, set_video_duration] = useState(0);
  const [comments_open, set_comments_open] = useState(false);
  const [comment_text, set_comment_text] = useState('');
  const [comment_author, set_comment_author] = useState(get_saved_author);
  const [comment_busy, set_comment_busy] = useState(false);
  const [engagement, set_engagement] = useState<Record<string, engagement_state>>({});

  const video_ref = useRef<HTMLVideoElement | null>(null);
  const raf_ref = useRef<number>(0);
  const start_ts_ref = useRef<number>(0);
  const elapsed_ref = useRef<number>(0);
  const pointer_ts_ref = useRef<number>(0);
  const touch_start_y_ref = useRef<number | null>(null);
  const watch_ref = useRef<{ promo_id: string; max_sec: number; duration: number }>({
    promo_id: '',
    max_sec: 0,
    duration: 6,
  });
  const on_view_ref = useRef(on_view);
  useLayoutEffect(() => {
    on_view_ref.current = on_view;
  });

  const count = promos.length;
  const current = promos[index];
  const is_video = Boolean(current && is_promo_video_url(current.image_url));
  const effective_paused = paused || comments_open;

  const flush_watch = useCallback(() => {
    const w = watch_ref.current;
    if (!w.promo_id || w.duration <= 0) return;
    const payload = {
      action: 'watch',
      visitor_id: get_visitor_id(),
      watched_sec: Math.round(w.max_sec * 10) / 10,
      duration_sec: Math.round(w.duration * 10) / 10,
    };
    watch_ref.current = { promo_id: '', max_sec: 0, duration: 6 };
    void fetch(`/api/promos/${encodeURIComponent(w.promo_id)}/engagement`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (open && promos[index]) on_view_ref.current?.(promos[index]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, index]);

  // Фиксируем просмотр для текущего объявления (и видео, и фото — для аналитики)
  useEffect(() => {
    if (!open || !current) return;
    let cancelled = false;
    watch_ref.current = { promo_id: current.id, max_sec: 0, duration: is_video ? 10 : 6 };
    const visitor_id = get_visitor_id();
    void fetch(`/api/promos/${encodeURIComponent(current.id)}/engagement`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'view', visitor_id }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: engagement_state | null) => {
        if (!cancelled && data) {
          set_engagement((prev) => ({ ...prev, [current.id]: data }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      flush_watch();
    };
  }, [open, current, is_video, flush_watch]);

  const [index_for, set_index_for] = useState({ open: false, start_index });
  if (index_for.open !== open || index_for.start_index !== start_index) {
    set_index_for({ open, start_index });
    if (open) {
      set_index(start_index);
      set_progress(0);
      set_paused(false);
      set_video_time(0);
      set_video_duration(0);
      set_comments_open(false);
    }
  }

  useEffect(() => {
    if (open) elapsed_ref.current = 0;
  }, [open, start_index]);

  const go_to = useCallback((next: number) => {
    elapsed_ref.current = 0;
    set_progress(0);
    set_paused(false);
    set_video_time(0);
    set_video_duration(0);
    set_comments_open(false);
    set_index(next);
  }, []);

  const go_next = useCallback(() => {
    if (index >= count - 1) {
      on_close();
      return;
    }
    go_to(index + 1);
  }, [index, count, go_to, on_close]);

  const go_prev = useCallback(() => {
    if (index <= 0) {
      go_to(0);
      return;
    }
    go_to(index - 1);
  }, [index, go_to]);

  // Синхронизация play/pause у <video>, звук включён по умолчанию (с мягким фолбэком, если браузер заблокировал)
  useEffect(() => {
    if (!open || !is_video) return;
    const v = video_ref.current;
    if (!v) return;
    v.muted = muted;
    if (effective_paused) {
      v.pause();
    } else {
      const p = v.play();
      if (p) {
        p.catch(() => {
          // браузер запретил автоплей со звуком — включаем без звука, чтобы видео не зависло
          v.muted = true;
          set_muted(true);
          void v.play().catch(() => {});
        });
      }
    }
  }, [open, is_video, effective_paused, muted, index]);

  // Таймер 6 сек — только для картинок (видео играет до конца!)
  useEffect(() => {
    if (!open || count === 0 || is_video) return;

    function tick(ts: number) {
      if (start_ts_ref.current === 0) start_ts_ref.current = ts;
      const delta = ts - start_ts_ref.current;
      start_ts_ref.current = ts;

      if (!effective_paused) {
        elapsed_ref.current += delta;
        watch_ref.current.max_sec = Math.max(watch_ref.current.max_sec, elapsed_ref.current / 1000);
        const p = Math.min(elapsed_ref.current / STORY_DURATION_MS, 1);
        set_progress(p);
        if (p >= 1) {
          go_next();
          return;
        }
      }
      raf_ref.current = requestAnimationFrame(tick);
    }

    start_ts_ref.current = 0;
    raf_ref.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf_ref.current);
  }, [open, effective_paused, index, count, is_video, go_next]);

  useEffect(() => {
    if (!open) return;
    const prev_overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function on_key(e: KeyboardEvent) {
      if (comments_open) {
        if (e.key === 'Escape') set_comments_open(false);
        return;
      }
      if (e.key === 'Escape') on_close();
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') go_next();
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') go_prev();
      else if (e.key === ' ' && is_video) {
        e.preventDefault();
        set_paused((p) => !p);
      }
    }
    window.addEventListener('keydown', on_key);
    return () => {
      document.body.style.overflow = prev_overflow;
      window.removeEventListener('keydown', on_key);
    };
  }, [open, on_close, go_next, go_prev, is_video, comments_open]);

  if (!open || !current) return null;

  const has_target = promo_has_target(current);
  const cta_label = current.cta_label?.trim() || 'перейти';
  const handle = (current.author_handle || 'yomoyo Кимры').trim();
  const stats = engagement[current.id] ?? { views: 0, likes_count: 0, liked: false, comments: [] };

  function handle_pointer_down() {
    pointer_ts_ref.current = performance.now();
    set_paused(true);
  }

  function handle_pointer_up(
    _e: React.PointerEvent<HTMLButtonElement>,
    zone: 'left' | 'right'
  ) {
    const held = performance.now() - pointer_ts_ref.current;
    set_paused(false);
    if (held <= TAP_MAX_MS) {
      if (zone === 'left') go_prev();
      else go_next();
    }
  }

  function handle_touch_start(e: React.TouchEvent) {
    if (comments_open) return;
    touch_start_y_ref.current = e.touches[0]?.clientY ?? null;
  }

  function handle_touch_end(e: React.TouchEvent) {
    if (comments_open || touch_start_y_ref.current === null) return;
    const end_y = e.changedTouches[0]?.clientY ?? touch_start_y_ref.current;
    const dy = touch_start_y_ref.current - end_y;
    touch_start_y_ref.current = null;
    if (dy > SWIPE_THRESHOLD_PX) {
      go_next();
    } else if (dy < -SWIPE_THRESHOLD_PX) {
      go_prev();
    }
  }

  function handle_seek(next_sec: number) {
    const v = video_ref.current;
    if (!v || !Number.isFinite(video_duration) || video_duration <= 0) return;
    const clamped = Math.max(0, Math.min(video_duration, next_sec));
    v.currentTime = clamped;
    set_video_time(clamped);
    set_progress(clamped / video_duration);
  }

  async function handle_like() {
    if (!current) return;
    const visitor_id = get_visitor_id();
    set_engagement((prev) => {
      const cur = prev[current.id] ?? { views: 0, likes_count: 0, liked: false, comments: [] };
      const liked = !cur.liked;
      return {
        ...prev,
        [current.id]: {
          ...cur,
          liked,
          likes_count: Math.max(0, cur.likes_count + (liked ? 1 : -1)),
        },
      };
    });
    try {
      const res = await fetch(`/api/promos/${encodeURIComponent(current.id)}/engagement`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'like', visitor_id }),
      });
      if (res.ok) {
        const data = (await res.json()) as engagement_state;
        set_engagement((prev) => ({ ...prev, [current.id]: data }));
      }
    } catch {
      /* игнор */
    }
  }

  async function handle_comment_submit(e: React.FormEvent) {
    e.preventDefault();
    if (!current || comment_busy) return;
    const text = comment_text.trim();
    if (!text) return;
    const author = comment_author.trim() || 'гость';
    try {
      localStorage.setItem('yoboba_comment_author', author);
    } catch {
      /* игнор */
    }
    set_comment_busy(true);
    try {
      const res = await fetch(`/api/promos/${encodeURIComponent(current.id)}/engagement`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'comment',
          visitor_id: get_visitor_id(),
          author,
          text,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as engagement_state;
        set_engagement((prev) => ({ ...prev, [current.id]: data }));
        set_comment_text('');
      }
    } finally {
      set_comment_busy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-md flex items-center justify-center gap-5 px-0 sm:px-6">
      {/* десктопная стрелка слева — снаружи бокса видео */}
      <button
        type="button"
        onClick={go_prev}
        disabled={index <= 0}
        aria-label="предыдущая новость"
        className="hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition hover:bg-white/22 disabled:opacity-20"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {/* основной вертикальный бокс 9:16 как в Instagram Reels / TikTok */}
      <div
        onTouchStart={handle_touch_start}
        onTouchEnd={handle_touch_end}
        className="relative flex h-dvh w-full flex-col overflow-hidden bg-black sm:h-[min(94dvh,880px)] sm:w-auto sm:aspect-[9/16] sm:rounded-[26px] sm:shadow-2xl sm:ring-1 sm:ring-white/10"
      >
        {/* медиа-слой на весь 9:16 кадр (для видео — без текстового заголовка) */}
        <div className="absolute inset-0 bg-black">
          {createElement(promo_image_with_title, {
            key: current.id,
            promo: current,
            mode: 'player',
            hide_title: is_video,
            video_ref,
            muted,
            on_video_time: (cur, dur) => {
              set_video_time(cur);
              set_video_duration(dur);
              watch_ref.current.duration = dur;
              watch_ref.current.max_sec = Math.max(watch_ref.current.max_sec, cur);
              if (dur > 0) set_progress(Math.min(1, cur / dur));
            },
            on_video_ended: go_next,
          })}
        </div>

        {/* верхний градиент + полоски + закрыть */}
        <div className="relative z-20 shrink-0 bg-gradient-to-b from-black/70 via-black/25 to-transparent px-3.5 pt-[calc(0.75rem+var(--safe-top))] pb-6">
          <div className="flex items-center gap-2.5">
            <div className="flex min-w-0 flex-1 gap-1">
              {promos.map((p, i) => (
                <div
                  key={p.id}
                  className="h-[2.5px] flex-1 overflow-hidden rounded-full bg-white/30"
                >
                  <div
                    className="h-full rounded-full bg-white"
                    style={{
                      width:
                        i < index ? '100%' : i === index ? `${progress * 100}%` : '0%',
                      transition: i === index ? 'none' : undefined,
                    }}
                  />
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={on_close}
              aria-label="закрыть"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M6 6l12 12M18 6L6 18"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        </div>

        {/* интерактивная зона по центру */}
        <div className="relative flex-1 min-h-0">
          {is_video ? (
            <button
              type="button"
              aria-label={paused ? 'продолжить' : 'пауза'}
              onClick={() => set_paused((p) => !p)}
              className="absolute inset-0 z-10 flex items-center justify-center"
            >
              {paused && !comments_open && (
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </span>
              )}
            </button>
          ) : (
            <div className="absolute inset-0 z-10 flex">
              <button
                type="button"
                aria-label="предыдущая акция"
                className="h-full w-1/3"
                onPointerDown={handle_pointer_down}
                onPointerUp={(e) => handle_pointer_up(e, 'left')}
                onPointerLeave={() => set_paused(false)}
              />
              <button
                type="button"
                aria-label="следующая акция"
                className="h-full flex-1"
                onPointerDown={handle_pointer_down}
                onPointerUp={(e) => handle_pointer_up(e, 'right')}
                onPointerLeave={() => set_paused(false)}
              />
            </div>
          )}

          {/* правая колонка в стиле TikTok / Instagram Reels */}
          {is_video && (
            <div className="absolute bottom-4 right-3 z-20 flex flex-col items-center gap-5 text-white">
              <button
                type="button"
                onClick={() => void handle_like()}
                aria-label="лайк"
                className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
              >
                <svg
                  width="30"
                  height="30"
                  viewBox="0 0 24 24"
                  fill={stats.liked ? '#FF2C55' : 'none'}
                  stroke={stats.liked ? '#FF2C55' : '#FFFFFF'}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)]"
                  aria-hidden="true"
                >
                  <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
                </svg>
                <span className="text-[12px] font-semibold tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)]">
                  {format_count(stats.likes_count)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => set_comments_open(true)}
                aria-label="комментарии"
                className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
              >
                <svg
                  width="29"
                  height="29"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)]"
                  aria-hidden="true"
                >
                  <path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z" />
                </svg>
                <span className="text-[12px] font-semibold tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)]">
                  {format_count(stats.comments.length)}
                </span>
              </button>

              <div className="flex flex-col items-center gap-1">
                <svg
                  width="27"
                  height="27"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)]"
                  aria-hidden="true"
                >
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <span className="text-[12px] font-semibold tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)]">
                  {format_count(stats.views)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => set_muted((m) => !m)}
                aria-label={muted ? 'включить звук' : 'выключить звук'}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm active:scale-90 transition-transform"
              >
                {muted ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07M19.07 4.93a10 10 0 010 14.14"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>
            </div>
          )}
        </div>

        {/* нижний блок как в Instagram Reels: аккаунт точки + описание + кнопка + таймлайн */}
        <div className="relative z-20 shrink-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-4 pt-8 pb-[calc(0.9rem+var(--safe-bottom))]">
          <div className={is_video ? 'pr-12' : ''}>
            {/* подпись аккаунта / точки */}
            <div className="mb-2 flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF424E] to-[#BE1224] text-xs font-extrabold text-white ring-1 ring-white/40">
                y
              </span>
              <span className="text-[13px] font-bold tracking-tight text-white drop-shadow">
                {handle}
              </span>
            </div>

            {current.subtitle && (
              <p className="mb-3 text-[13.5px] font-normal leading-snug text-white/90 drop-shadow line-clamp-3">
                {current.subtitle}
              </p>
            )}
          </div>

          {has_target && (
            <button
              type="button"
              onClick={() => on_action(current)}
              className="mb-3 flex w-full items-center justify-center gap-1.5 rounded-pill bg-white py-3 text-sm font-semibold text-neutral-900 active:scale-[0.99] transition-transform"
            >
              {cta_label}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M5 12h14M13 6l6 6-6 6"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          )}

          {/* таймлайн перемотки в самом низу как в TikTok */}
          {is_video && (
            <div className="flex items-center gap-2 pt-1">
              <input
                type="range"
                min={0}
                max={video_duration > 0 ? video_duration : 1}
                step={0.05}
                value={Math.min(video_time, video_duration || 1)}
                onChange={(e) => handle_seek(Number(e.target.value))}
                aria-label="перемотка видео"
                className="h-1 flex-1 cursor-pointer accent-white"
              />
              <span className="shrink-0 text-[10.5px] font-medium tabular-nums text-white/75">
                {format_time(video_time)} / {format_time(video_duration)}
              </span>
            </div>
          )}
        </div>

        {/* шторка комментариев */}
        {comments_open && (
          <div className="absolute inset-0 z-30 flex flex-col justify-end bg-black/50 backdrop-blur-[2px]">
            <button
              type="button"
              aria-label="закрыть комментарии"
              className="flex-1"
              onClick={() => set_comments_open(false)}
            />
            <div className="flex max-h-[70%] flex-col rounded-t-3xl bg-neutral-950 text-white border-t border-white/10">
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
                <p className="text-sm font-semibold">
                  комментарии ({stats.comments.length})
                </p>
                <button
                  type="button"
                  onClick={() => set_comments_open(false)}
                  aria-label="закрыть"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-5 py-3 space-y-3">
                {stats.comments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-white/45">
                    пока нет комментариев — будь первым
                  </p>
                ) : (
                  stats.comments.map((c) => (
                    <div key={c.id} className="space-y-0.5">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs font-semibold text-white/90">{c.author}</span>
                        <span className="text-[10px] text-white/40">
                          {new Date(c.created_at).toLocaleDateString('ru-RU', {
                            day: 'numeric',
                            month: 'short',
                          })}
                        </span>
                      </div>
                      <p className="text-sm text-white/80 break-words">{c.text}</p>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={(e) => void handle_comment_submit(e)}
                className="border-t border-white/10 px-4 py-3 pb-[calc(0.75rem+var(--safe-bottom))] space-y-2"
              >
                <input
                  type="text"
                  value={comment_author}
                  onChange={(e) => set_comment_author(e.target.value)}
                  placeholder="твоё имя (необязательно)"
                  maxLength={40}
                  className="w-full rounded-xl bg-white/10 px-3 py-1.5 text-xs text-white placeholder:text-white/40 outline-none focus:ring-1 focus:ring-white/30"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={comment_text}
                    onChange={(e) => set_comment_text(e.target.value)}
                    placeholder="написать комментарий…"
                    maxLength={300}
                    className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2 text-sm text-white placeholder:text-white/40 outline-none focus:ring-1 focus:ring-white/30"
                  />
                  <button
                    type="submit"
                    disabled={comment_busy || !comment_text.trim()}
                    className="shrink-0 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-neutral-900 disabled:opacity-40"
                  >
                    отправить
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* десктопная стрелка справа — снаружи бокса видео */}
      <button
        type="button"
        onClick={go_next}
        disabled={index >= count - 1}
        aria-label="следующая новость"
        className="hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition hover:bg-white/22 disabled:opacity-20"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}
