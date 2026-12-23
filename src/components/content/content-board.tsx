'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  content_seen_event,
  content_stage_label,
  content_stages,
  iso_day,
  item_unseen,
  link_label,
  next_shoot_day,
  shift_day,
  shoot_hint,
  shoot_state,
  type content_author,
  type content_item,
  type content_outlet,
  type content_stage,
  type inspo_item,
} from '@/lib/content-plan';
import { PoolGrid } from '@/components/content/content-pool';
import { CheckDot, PlatformGlyph, Thumb, call, month_fmt, utc, weekday_fmt } from '@/components/content/content-ui';
import ContentSettings, { type board_patch } from '@/components/content/content-settings';
import ContentViewer from '@/components/content/content-viewer';
import ContentSheet from '@/components/content/content-sheet';
import ShootDayHint from '@/components/content/shoot-day-hint';
import { upload_file } from '@/components/content/upload';
import { subscribe_to_push } from '@/components/pwa-register';
import {
  call_offline,
  flush_queue,
  load_board_cache,
  read_queue,
  save_board_cache,
} from '@/lib/content-offline';

const bank = '';

function scroller_of(el: HTMLElement | null) {
  let box: HTMLElement | null = el?.parentElement ?? null;
  while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
  return box ?? (document.scrollingElement as HTMLElement | null);
}

async function register_device() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.getRegistration();
  let sub = await reg?.pushManager.getSubscription();
  if (!sub) sub = await subscribe_to_push();
  const json = sub?.toJSON();
  if (!json?.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false;
  await call({ action: 'device', endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth });
  return true;
}

function Card({
  item,
  today,
  fresh,
  dragging,
  on_open,
  on_edit,
  on_shot,
  on_touch,
}: {
  item: content_item;
  today: string;
  fresh: boolean;
  dragging: boolean;
  on_open: () => void;
  on_edit: () => void;
  on_shot: () => void;
  on_touch: (e: React.PointerEvent) => void;
}) {
  const state = item.stage === 'shoot' ? shoot_state(item, today) : null;
  const hint = item.stage === 'shoot' ? shoot_hint(item, today) : '';
  const late = state === 'late';
  const platforms = item.stage === 'done' && item.posts.some((p) => p.url) ? item.posts.filter((p) => p.url).map((p) => p.platform) : item.targets;
  const idea = item.platform === 'idea';

  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/x-content-id', item.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onPointerDown={on_touch}
      onContextMenu={(e) => e.preventDefault()}
      onClick={on_open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          on_open();
        }
      }}
      className={`group relative flex w-full min-w-0 cursor-pointer select-none items-center gap-2 rounded-xl bg-white p-1.5 text-left transition-[box-shadow,opacity] [-webkit-touch-callout:none] hover:shadow-[0_2px_12px_rgba(0,0,0,0.06)] max-sm:flex-col max-sm:items-stretch max-sm:gap-1 max-sm:p-1 ${
        dragging ? 'opacity-30' : ''
      }`}
    >
      <span className="relative shrink-0 max-sm:w-full">
        {idea ? (
          <span className="hidden h-14 w-full overflow-hidden rounded-lg bg-[#fff3c4] p-1.5 text-[10px] leading-tight text-amber-900 max-sm:block">
            <span className="line-clamp-4">{item.title}</span>
          </span>
        ) : null}
        <Thumb item={item} className={`block h-12 w-9 rounded-lg max-sm:h-14 max-sm:w-full ${idea ? 'max-sm:hidden' : ''}`} />
        {hint ? (
          <span
            className={`absolute inset-x-0.5 bottom-0.5 truncate rounded-md px-1 py-px text-center text-[9px] font-medium sm:hidden ${
              late ? 'bg-accent text-white' : 'bg-black/55 text-white'
            }`}
          >
            {hint}
          </span>
        ) : null}
        <button
          type="button"
          aria-label="настройки"
          onClick={(e) => {
            e.stopPropagation();
            on_edit();
          }}
          className="absolute top-0.5 right-0.5 hidden h-5 w-5 place-items-center rounded-full bg-black/45 text-white max-sm:grid"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <circle cx="5" cy="12" r="2.2" />
            <circle cx="12" cy="12" r="2.2" />
            <circle cx="19" cy="12" r="2.2" />
          </svg>
        </button>
      </span>

      {/* мобильные галки в «снять» прямо под превью */}
      {item.stage === 'shoot' ? (
        <span className="hidden items-center justify-center gap-1.5 pb-0.5 max-sm:flex">
          <CheckDot on={item.shot} onClick={on_shot} label="исходники сняты" />
          <CheckDot on={Boolean(item.edited || item.edited_gone)} onClick={on_edit} label="монтаж готов" />
        </span>
      ) : null}

      <span className="min-w-0 flex-1 max-sm:hidden">
        <span className="line-clamp-2 text-[13px] leading-snug text-neutral-800">{idea ? item.title : link_label(item)}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-neutral-400">
          {hint ? <span className={late ? 'font-medium text-accent' : state === 'ready' ? 'text-emerald-600' : ''}>{hint}</span> : null}
          {platforms.map((id) => (
            <span key={id} className="text-neutral-500">
              <PlatformGlyph platform={id} size={11} />
            </span>
          ))}
          {item.tags.slice(0, 2).map((t) => (
            <span key={t} className="truncate text-neutral-400">
              #{t}
            </span>
          ))}
          {item.comments.length ? (
            <span className="flex items-center gap-0.5">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M4 5h16v11H8l-4 4z" />
              </svg>
              {item.comments.length}
            </span>
          ) : null}
        </span>
      </span>

      <span className="flex items-center gap-1 max-sm:hidden">
        {item.stage === 'shoot' ? (
          <span className="flex flex-col gap-1">
            <CheckDot on={item.shot} onClick={on_shot} label="исходники сняты" />
            <CheckDot on={Boolean(item.edited || item.edited_gone)} onClick={on_edit} label="монтаж готов" />
          </span>
        ) : null}
        <button
          type="button"
          aria-label="настройки"
          onClick={(e) => {
            e.stopPropagation();
            on_edit();
          }}
          className="grid h-6 w-6 place-items-center rounded-full text-neutral-300 opacity-0 transition-opacity hover:bg-neutral-100 hover:text-neutral-700 group-hover:opacity-100"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <circle cx="5" cy="12" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="19" cy="12" r="2" />
          </svg>
        </button>
      </span>

      {fresh ? <span className="absolute -left-0.5 -top-0.5 h-2 w-2 rounded-full bg-accent" aria-label="новое" /> : null}
    </div>
  );
}

type drag_state = { id: string; x: number; y: number; timer: number; active: boolean };

export default function ContentBoard() {
  const [items, set_items] = useState<content_item[] | null>(null);
  const [outlets, set_outlets] = useState<content_outlet[]>([]);
  const [shoot_days, set_shoot_days] = useState<string[]>([]);
  const [me, set_me] = useState<content_author | null>(null);
  const [seen_at, set_seen_at] = useState('');
  const [error, set_error] = useState('');
  const [open_id, set_open_id] = useState<string | null>(null);
  const [edit_id, set_edit_id] = useState<string | null>(null);
  const [shoot_hint_for, set_shoot_hint_for] = useState<{ id: string; day: string } | null>(null);
  const [draft, set_draft] = useState('');
  const [adding, set_adding] = useState<number | boolean>(false);
  const [over, set_over] = useState('');
  const [month, set_month] = useState(() => month_fmt.format(utc(iso_day(new Date()))));
  const [ghost, set_ghost] = useState<{ id: string; x: number; y: number } | null>(null);
  const [bell, set_bell] = useState(false);
  const [pool, set_pool] = useState<inspo_item[]>([]);
  const [pool_open, set_pool_open] = useState(false);
  const [sheet_mode, set_sheet_mode] = useState(false);
  const [offline, set_offline] = useState(false);
  const [pending, set_pending] = useState(0);
  const today_ref = useRef<HTMLDivElement>(null);
  const head_ref = useRef<HTMLDivElement>(null);
  const file_ref = useRef<HTMLInputElement>(null);
  const scrolled = useRef(false);
  const drag = useRef<drag_state | null>(null);
  const over_ref = useRef('');
  const swallow_click = useRef(false);
  const today = iso_day(new Date());

  const load = useCallback((first = false) => {
    return fetch('/api/content-plan', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as {
          items?: content_item[];
          outlets?: content_outlet[];
          shoot_days?: string[];
          pool?: inspo_item[];
          me?: content_author;
          seen_at?: string;
          error?: string;
        };
        if (!res.ok) {
          set_error(body.error || 'нет доступа');
          return;
        }
        set_items(body.items ?? []);
        set_pool(body.pool ?? []);
        set_outlets(body.outlets ?? []);
        set_shoot_days(body.shoot_days ?? []);
        if (body.me) set_me(body.me);
        save_board_cache({
          items: body.items ?? [],
          outlets: body.outlets ?? [],
          shoot_days: body.shoot_days ?? [],
          pool: body.pool ?? [],
          me: body.me ?? null,
          seen_at: body.seen_at || '',
        });
        if (!first) return;
        set_seen_at(body.seen_at || '');
        void call({ action: 'seen' })
          .then(() => window.dispatchEvent(new Event(content_seen_event)))
          .catch(() => {});
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const on_online = () => {
      set_offline(false);
      void flush_queue().then(({ left }) => {
        set_pending(left);
        void load();
      });
    };
    const on_offline = () => set_offline(true);
    window.addEventListener('online', on_online);
    window.addEventListener('offline', on_offline);

    const first = window.setTimeout(() => {
      const cached = load_board_cache();
      if (cached) {
        set_items(cached.items);
        set_pool(cached.pool);
        set_outlets(cached.outlets);
        set_shoot_days(cached.shoot_days);
        if (cached.me) set_me(cached.me);
        if (cached.seen_at) set_seen_at(cached.seen_at);
      }
      set_offline(!navigator.onLine);
      set_pending(read_queue().length);
      void flush_queue().then(({ left }) => {
        set_pending(left);
        void load(true);
      });
      if ('Notification' in window) {
        if (Notification.permission === 'default') {
          let asked = false;
          try {
            asked = localStorage.getItem('yo-content-bell') === '1';
          } catch {}
          if (!asked) set_bell(true);
        } else void register_device().catch(() => {});
      }
    }, 0);
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !drag.current?.active && navigator.onLine) void load();
    }, 20_000);
    return () => {
      window.removeEventListener('online', on_online);
      window.removeEventListener('offline', on_offline);
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [load]);

  useEffect(() => {
    if (!items) return;
    save_board_cache({ items, outlets, shoot_days, pool, me, seen_at });
  }, [items, outlets, shoot_days, pool, me, seen_at]);

  useEffect(() => {
    if (!items || scrolled.current) return;
    scrolled.current = true;
    const row = today_ref.current;
    const head = head_ref.current;
    const scroller = scroller_of(row);
    if (!row || !head || !scroller) return;
    const delta = row.getBoundingClientRect().top - head.getBoundingClientRect().bottom - 4;
    if (delta > 0) scroller.scrollTop += delta;
  }, [items]);

  /** месяц в шапке — по верхней видимой строке */
  useEffect(() => {
    if (!items) return;
    const scroller = scroller_of(head_ref.current);
    if (!scroller) return;
    const update = () => {
      const edge = head_ref.current?.getBoundingClientRect().bottom ?? 0;
      const rows = scroller.querySelectorAll<HTMLElement>('[data-month]');
      for (const row of rows) {
        if (row.getBoundingClientRect().bottom > edge + 8) {
          const next = row.dataset.month || '';
          set_month((prev) => (prev === next ? prev : next));
          return;
        }
      }
    };
    update();
    scroller.addEventListener('scroll', update, { passive: true });
    return () => scroller.removeEventListener('scroll', update);
  }, [items]);

  const replace = useCallback((item: content_item) => {
    set_items((prev) => {
      const list = prev ?? [];
      return list.some((row) => row.id === item.id) ? list.map((row) => (row.id === item.id ? item : row)) : [...list, item];
    });
  }, []);

  const add_files = useCallback(
    async (files: FileList | File[], day = today) => {
      const list = [...files].filter((f) => /^(image|video)\//.test(f.type));
      if (!list.length) return;
      set_error('');
      try {
        for (const file of list) {
          set_adding(0);
          const item = await upload_file({ file, kind: 'media', day, on_progress: (s) => set_adding(s) });
          replace(item);
        }
      } catch (e) {
        set_error(e instanceof Error ? e.message : 'не загрузилось');
      } finally {
        set_adding(false);
      }
    },
    [replace, today]
  );

  const add = useCallback(
    async (raw: string, day = today) => {
      const text = raw.trim();
      if (!text || adding !== false) return;
      set_adding(true);
      set_error('');
      try {
        const res = await call_offline<{ item?: content_item }>({ action: 'add', url: text, day });
        if (res.queued) {
          set_pending(res.count);
          const now_iso = new Date().toISOString();
          const author = me ?? { id: 'me', name: 'я', role: 'admin' as const };
          const tmp: content_item = {
            id: `tmp-${Date.now()}`,
            url: /^https?:\/\//i.test(text) ? text : '',
            platform: 'idea',
            title: text,
            thumb: '',
            media: null,
            day,
            stage: 'ref',
            shot: false,
            sources: [],
            edited: null,
            edited_gone: false,
            approved: null,
            posts: [],
            script: '',
            caption: '',
            tags: [],
            targets: [],
            comments: [],
            created_at: now_iso,
            updated_at: now_iso,
            planned_at: '',
            shot_at: '',
            edited_at: '',
            published_at: '',
            touched: { at: now_iso, by: author },
            by: author,
          };
          replace(tmp);
        } else if (res.data.item) {
          replace(res.data.item);
        }
        set_draft('');
      } catch (e) {
        set_error(e instanceof Error ? e.message : 'не сохранилось');
      } finally {
        set_adding(false);
      }
    },
    [adding, me, replace, today]
  );

  useEffect(() => {
    function on_paste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null;
      if (open_id || edit_id || target?.closest('input, textarea, [contenteditable="true"]')) return;
      const files = e.clipboardData?.files;
      if (files?.length) {
        e.preventDefault();
        void add_files(files);
        return;
      }
      const text = e.clipboardData?.getData('text') || '';
      if (/https?:\/\//i.test(text)) {
        e.preventDefault();
        void add(text);
      }
    }
    window.addEventListener('paste', on_paste);
    return () => window.removeEventListener('paste', on_paste);
  }, [add, add_files, open_id, edit_id]);

  const patch = useCallback(
    async (id: string, p: board_patch) => {
      const prev = items?.find((row) => row.id === id);
      if (!prev) return;
      replace({ ...prev, ...p });
      try {
        const res = await call_offline<{ item?: content_item }>({ action: 'update', id, ...p });
        if (res.queued) set_pending(res.count);
        else if (res.data.item) replace(res.data.item);
      } catch (e) {
        replace(prev);
        set_error(e instanceof Error ? e.message : 'не сохранилось');
      }
    },
    [items, replace]
  );

  const move = useCallback(
    (id: string, stage: content_stage, day: string) => {
      const row = items?.find((x) => x.id === id);
      if (!row) return;
      const target_stage = day === bank ? 'ref' : stage;
      if (row.stage === target_stage && row.day === day) return;
      if (target_stage === 'shoot' && !shoot_days.includes(day)) {
        set_shoot_hint_for({ id, day });
        return;
      }
      void patch(id, { stage: target_stage, day });
      if (target_stage === 'done' && !row.posts.some((p) => p.url)) set_edit_id(id);
    },
    [items, patch, shoot_days]
  );

  /** палец: долгое нажатие поднимает карточку, дальше она едет за пальцем */
  useEffect(() => {
    let raf = 0;
    let last_y = 0;
    const finish = (commit: boolean) => {
      const st = drag.current;
      if (!st) return;
      window.clearTimeout(st.timer);
      cancelAnimationFrame(raf);
      drag.current = null;
      if (st.active) {
        swallow_click.current = true;
        window.setTimeout(() => (swallow_click.current = false), 350);
        const key = over_ref.current;
        if (commit && key) {
          const [day, stage] = key.split('|');
          move(st.id, stage as content_stage, day);
        }
      }
      over_ref.current = '';
      set_over('');
      set_ghost(null);
    };
    const scroll_loop = () => {
      const st = drag.current;
      if (!st?.active) return;
      const scroller = scroller_of(head_ref.current);
      const head_bottom = head_ref.current?.getBoundingClientRect().bottom ?? 0;
      if (scroller) {
        if (last_y < head_bottom + 40) scroller.scrollTop -= 10;
        else if (last_y > window.innerHeight - 60) scroller.scrollTop += 10;
      }
      raf = requestAnimationFrame(scroll_loop);
    };
    const on_move = (e: PointerEvent) => {
      const st = drag.current;
      if (!st) return;
      if (!st.active) {
        if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10) finish(false);
        return;
      }
      last_y = e.clientY;
      set_ghost({ id: st.id, x: e.clientX, y: e.clientY });
      const cell = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-cell]');
      const key = cell?.dataset.cell ?? '';
      if (key !== over_ref.current) {
        over_ref.current = key;
        set_over(key);
      }
    };
    const on_touch_move = (e: TouchEvent) => {
      if (drag.current?.active) e.preventDefault();
    };
    const start_scroll = () => {
      last_y = drag.current?.y ?? 0;
      raf = requestAnimationFrame(scroll_loop);
    };
    const on_up = () => finish(true);
    const on_cancel = () => finish(false);
    window.addEventListener('content-drag-start', start_scroll);
    document.addEventListener('pointermove', on_move);
    document.addEventListener('pointerup', on_up);
    document.addEventListener('pointercancel', on_cancel);
    document.addEventListener('touchmove', on_touch_move, { passive: false });
    return () => {
      window.removeEventListener('content-drag-start', start_scroll);
      document.removeEventListener('pointermove', on_move);
      document.removeEventListener('pointerup', on_up);
      document.removeEventListener('pointercancel', on_cancel);
      document.removeEventListener('touchmove', on_touch_move);
      cancelAnimationFrame(raf);
    };
  }, [move]);

  function touch_start(e: React.PointerEvent, id: string) {
    if (e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement | null)?.closest('button, [role="checkbox"]')) return;
    const st: drag_state = { id, x: e.clientX, y: e.clientY, timer: 0, active: false };
    st.timer = window.setTimeout(() => {
      st.active = true;
      navigator.vibrate?.(12);
      set_ghost({ id, x: st.x, y: st.y });
      window.dispatchEvent(new Event('content-drag-start'));
    }, 380);
    drag.current = st;
  }

  async function act(id: string, body: Record<string, unknown>) {
    try {
      const res = await call_offline<{ item?: content_item }>({ ...body, id });
      if (res.queued) set_pending(res.count);
      else if (res.data.item) replace(res.data.item);
    } catch (e) {
      set_error(e instanceof Error ? e.message : 'не сохранилось');
    }
  }

  async function remove(id: string) {
    set_open_id(null);
    set_edit_id(null);
    set_items((prev) => (prev ?? []).filter((row) => row.id !== id));
    const res = await call_offline({ action: 'delete', id }).catch(() => null);
    if (res?.queued) set_pending(res.count);
    else if (!res) void load();
  }

  async function toggle_shoot_day(day: string) {
    const on = !shoot_days.includes(day);
    set_shoot_days((prev) => (on ? [...prev, day].sort() : prev.filter((d) => d !== day)));
    try {
      const res = await call_offline<{ shoot_days?: string[] }>({ action: 'shoot_day', day, on });
      if (res.queued) set_pending(res.count);
      else if (res.data.shoot_days) set_shoot_days(res.data.shoot_days);
    } catch {
      void load();
    }
  }

  async function add_outlet(name: string) {
    const out = await call<{ outlets?: content_outlet[] }>({ action: 'outlet', name }).catch(() => null);
    if (out?.outlets) set_outlets(out.outlets);
  }

  async function enable_push() {
    set_bell(false);
    try {
      localStorage.setItem('yo-content-bell', '1');
    } catch {}
    const perm = await Notification.requestPermission().catch(() => 'denied' as NotificationPermission);
    if (perm === 'granted') await register_device().catch(() => {});
  }

  const all_tags = useMemo(() => {
    const set = new Set<string>();
    for (const row of items ?? []) for (const t of row.tags) set.add(t);
    return [...set];
  }, [items]);

  const days = useMemo(() => {
    const list = items ?? [];
    let start = shift_day(today, -3);
    let end = shift_day(today, 14);
    for (const row of list) {
      if (!row.day) continue;
      const pending = row.stage === 'ref' || (row.stage === 'shoot' && !row.edited);
      if (pending && row.day < start) start = row.day;
      if (row.day > end) end = row.day;
    }
    for (const d of shoot_days) if (d > end) end = d;
    const out: string[] = [];
    for (let d = start; d <= end && out.length < 400; d = shift_day(d, 1)) out.push(d);
    return out;
  }, [items, today, shoot_days]);

  const by_cell = useMemo(() => {
    const map = new Map<string, content_item[]>();
    for (const row of items ?? []) {
      const key = `${row.day}|${row.day === bank ? 'ref' : row.stage}`;
      const list = map.get(key) ?? [];
      list.push(row);
      map.set(key, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.created_at.localeCompare(b.created_at));
    return map;
  }, [items]);

  const ordered = useMemo(() => {
    const out: string[] = (by_cell.get(`${bank}|ref`) ?? []).map((i) => i.id);
    for (const day of days) for (const stage of content_stages) for (const i of by_cell.get(`${day}|${stage}`) ?? []) out.push(i.id);
    return out;
  }, [by_cell, days]);

  const opened = items?.find((row) => row.id === open_id) ?? null;
  const edited_item = items?.find((row) => row.id === edit_id) ?? null;
  const open_index = opened ? ordered.indexOf(opened.id) : -1;
  const dragging_any = Boolean(ghost);
  const ghost_item = ghost ? items?.find((i) => i.id === ghost.id) : null;
  const next_shoot = next_shoot_day(shoot_days, today);

  if (!items) {
    return <p className="py-16 text-center text-sm text-neutral-400">{error || ' '}</p>;
  }

  const cell_props = (key: string, day: string, stage: content_stage) => ({
    'data-cell': key,
    onDragOver: (e: React.DragEvent) => {
      const types = e.dataTransfer.types;
      if (!types.includes('text/x-content-id') && !types.includes('Files')) return;
      e.preventDefault();
      if (over !== key) set_over(key);
    },
    onDragLeave: () => set_over((v) => (v === key ? '' : v)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      set_over('');
      const id = e.dataTransfer.getData('text/x-content-id');
      if (id) move(id, stage, day);
      else if (e.dataTransfer.files.length) void add_files(e.dataTransfer.files, day);
    },
  });

  const cards = (list: content_item[]) =>
    list.map((row) => (
      <Card
        key={row.id}
        item={row}
        today={today}
        dragging={ghost?.id === row.id}
        fresh={Boolean(me) && item_unseen(row, me!, seen_at)}
        on_open={() => {
          if (!swallow_click.current) set_open_id(row.id);
        }}
        on_edit={() => set_edit_id(row.id)}
        on_shot={() => void patch(row.id, { shot: !row.shot })}
        on_touch={(e) => touch_start(e, row.id)}
      />
    ));

  const bank_items = by_cell.get(`${bank}|ref`) ?? [];
  const grid = 'grid grid-cols-[2.75rem_repeat(3,minmax(0,1fr))] gap-x-2 sm:grid-cols-[4rem_repeat(3,minmax(0,1fr))] sm:gap-x-3';

  return (
    <div className="mx-auto w-full max-w-5xl">
      <div ref={head_ref} className="sticky top-0 z-10 bg-page pt-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void add(draft);
          }}
          className="relative flex items-center gap-3 overflow-hidden rounded-2xl bg-white px-4 py-3"
        >
          <button
            type="submit"
            disabled={!draft.trim() || adding !== false}
            aria-label="добавить"
            className={`transition-colors ${adding === true ? 'animate-spin text-neutral-400' : draft.trim() ? 'text-neutral-900' : 'text-neutral-300'}`}
          >
            {adding === true ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M12 3a9 9 0 1 0 9 9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            )}
          </button>
          <input
            value={draft}
            onChange={(e) => set_draft(e.target.value)}
            placeholder="ссылка или идея"
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-neutral-400"
          />
          <button
            type="button"
            onClick={() => set_sheet_mode((v) => !v)}
            aria-label={sheet_mode ? 'доска' : 'таблица как Excel'}
            title={sheet_mode ? 'доска' : 'таблица как Excel'}
            className={`rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
              sheet_mode ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-600 hover:text-neutral-900'
            }`}
          >
            {sheet_mode ? 'доска' : 'таблица'}
          </button>
          <button
            type="button"
            onClick={() => file_ref.current?.click()}
            aria-label="скрин или видео"
            className="text-neutral-300 transition-colors hover:text-neutral-600"
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3" y="4" width="18" height="16" rx="3" />
              <circle cx="9" cy="10" r="1.6" />
              <path d="M21 16l-5-5-8 9" />
            </svg>
          </button>
          {pool.length ? (
            <button
              type="button"
              onClick={() => set_pool_open(true)}
              aria-label="из горы рефов"
              title="из горы рефов"
              className="flex items-center gap-1 text-neutral-300 transition-colors hover:text-neutral-600"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
                <path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" />
              </svg>
              <span className="text-xs tabular-nums">{pool.length}</span>
            </button>
          ) : null}
          {bell ? (
            <button
              type="button"
              onClick={() => void enable_push()}
              aria-label="уведомления"
              title="уведомления"
              className="text-accent"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0" />
              </svg>
            </button>
          ) : null}
          {typeof adding === 'number' ? (
            <span className="absolute inset-x-0 bottom-0 h-0.5 bg-neutral-100">
              <span className="block h-full bg-accent transition-[width]" style={{ width: `${Math.round(adding * 100)}%` }} />
            </span>
          ) : null}
        </form>
        <input
          ref={file_ref}
          type="file"
          hidden
          multiple
          accept="image/*,video/*"
          onChange={(e) => {
            if (e.target.files) void add_files(e.target.files);
            e.target.value = '';
          }}
        />
        {offline || pending > 0 ? (
          <p className="mt-2 text-center text-xs text-neutral-500">
            {offline
              ? `офлайн-режим${pending > 0 ? ` · правок в очереди: ${pending}` : ''} — сохранится при появлении сети`
              : `синхронизация правок (${pending})…`}
          </p>
        ) : null}
        {error ? <p className="mt-2 text-center text-xs text-accent">{error}</p> : null}

        {sheet_mode ? null : (
          <div className={`${grid} mt-3 pb-2 text-xs text-neutral-400`}>
            <span className="pl-0.5 font-medium text-neutral-500">
              <span className="sm:hidden">{month.slice(0, 3)}</span>
              <span className="max-sm:hidden">{month}</span>
            </span>
            {content_stages.map((stage) => (
              <span key={stage} className="px-1.5">
                {content_stage_label[stage]}
              </span>
            ))}
          </div>
        )}
      </div>

      {sheet_mode ? (
        <div className="pb-24">
          <ContentSheet
            items={items ?? []}
            on_patch={(id, p, body) => {
              const prev = items?.find((row) => row.id === id);
              if (prev) replace({ ...prev, ...p });
              void act(id, body);
            }}
            on_add={(text, day) => void add(text, day)}
            on_remove={(id) => void remove(id)}
            on_open={(id) => set_open_id(id)}
          />
        </div>
      ) : (
        <div className="pb-24">
        {bank_items.length || dragging_any ? (
          <div className={`${grid} mb-2`}>
            <div className="pt-2.5 pl-0.5 text-[11px] leading-tight text-neutral-400">без даты</div>
            <div
              {...cell_props(`${bank}|ref`, bank, 'ref')}
              className={`col-span-3 min-h-[3.25rem] rounded-2xl p-1 transition-colors ${over === `${bank}|ref` ? 'bg-neutral-200/70' : ''}`}
            >
              <div className="grid grid-cols-3 gap-1 sm:grid-cols-3 max-sm:grid-cols-4">{cards(bank_items)}</div>
            </div>
          </div>
        ) : null}

        {days.map((day, index) => {
          const date = utc(day);
          const is_today = day === today;
          const new_month = index === 0 || date.getUTCDate() === 1;
          const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
          const shoot = shoot_days.includes(day);
          return (
            <div key={day} data-month={month_fmt.format(date)}>
              {new_month && index > 0 ? (
                <p className="pt-4 pb-1 pl-0.5 text-xs font-medium text-neutral-400">{month_fmt.format(date)}</p>
              ) : null}
              <div ref={is_today ? today_ref : undefined} className={grid}>
                <button
                  type="button"
                  onClick={() => void toggle_shoot_day(day)}
                  title={shoot ? 'день съёмок' : 'сделать днём съёмок'}
                  className={`flex flex-col items-start gap-1 pt-2.5 pl-0.5 text-left tabular-nums ${
                    is_today ? 'text-accent' : weekend ? 'text-neutral-900' : 'text-neutral-400'
                  }`}
                >
                  <span className="flex items-baseline gap-1">
                    <span className="text-[15px] font-semibold leading-none">{date.getUTCDate()}</span>
                    <span className="text-[11px] leading-none">{weekday_fmt.format(date)}</span>
                  </span>
                  {shoot ? (
                    <span className={`flex items-center gap-1 text-[10px] leading-none ${day < today ? 'text-neutral-400' : 'text-accent'}`}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                        <circle cx="12" cy="12.5" r="3.5" />
                      </svg>
                      <span className="max-sm:hidden">съёмка</span>
                    </span>
                  ) : null}
                </button>
                <div className="col-span-3 grid grid-cols-3 gap-1.5 py-0.5 sm:gap-2.5">
                  {content_stages.map((stage) => {
                    const key = `${day}|${stage}`;
                    return (
                      <div
                        key={stage}
                        {...cell_props(key, day, stage)}
                        className={`min-h-[3.25rem] rounded-2xl p-1 transition-colors ${
                          over === key
                            ? 'bg-neutral-200/80'
                            : index % 2 === 1
                              ? 'bg-black/[0.05]'
                              : 'bg-black/[0.02]'
                        }`}
                      >
                        <div className="grid gap-1 max-sm:grid-cols-2">{cards(by_cell.get(key) ?? [])}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
        </div>
      )}

      {ghost && ghost_item ? (
        <div
          className="pointer-events-none fixed z-[90] w-24 -translate-x-1/2 -translate-y-1/2 rotate-2 overflow-hidden rounded-xl shadow-2xl"
          style={{ left: ghost.x, top: ghost.y }}
        >
          <Thumb item={ghost_item} className="block h-28 w-24" />
        </div>
      ) : null}

      {opened && me ? (
        <ContentViewer
          key={opened.id}
          item={opened}
          me={me}
          outlets={outlets}
          has_prev={open_index > 0}
          has_next={open_index >= 0 && open_index < ordered.length - 1}
          on_prev={() => open_index > 0 && set_open_id(ordered[open_index - 1])}
          on_next={() => open_index < ordered.length - 1 && set_open_id(ordered[open_index + 1])}
          on_close={() => set_open_id(null)}
          on_act={(body) => act(opened.id, body)}
          on_delete={() => void remove(opened.id)}
        />
      ) : null}

      {edited_item && me ? (
        <ContentSettings
          key={edited_item.id}
          item={edited_item}
          me={me}
          today={today}
          outlets={outlets}
          all_tags={all_tags}
          shoot_days={shoot_days}
          on_close={() => set_edit_id(null)}
          on_patch={(p) => {
            const q = { ...p };
            const target_stage = q.stage ?? edited_item.stage;
            if (q.stage === 'shoot' && edited_item.stage !== 'shoot' && !q.day) {
              if (next_shoot) q.day = next_shoot;
            }
            const target_day = q.day ?? (edited_item.day || today);
            if (target_stage === 'shoot' && (q.stage === 'shoot' || q.day !== undefined) && !shoot_days.includes(target_day)) {
              set_shoot_hint_for({ id: edited_item.id, day: target_day });
              return;
            }
            void patch(edited_item.id, q);
          }}
          on_act={(body) => act(edited_item.id, body)}
          on_item={replace}
          on_outlet={add_outlet}
          on_delete={() => void remove(edited_item.id)}
        />
      ) : null}

      {shoot_hint_for ? (
        <ShootDayHint
          day={shoot_hint_for.day}
          on_close={() => set_shoot_hint_for(null)}
          on_make={() => {
            const target = shoot_hint_for;
            set_shoot_hint_for(null);
            void toggle_shoot_day(target.day).then(() => patch(target.id, { stage: 'shoot', day: target.day }));
          }}
        />
      ) : null}

      {pool_open ? (
        <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6">
          <button type="button" aria-label="закрыть" onClick={() => set_pool_open(false)} className="absolute inset-0 bg-black/25" />
          <div className="relative flex max-h-[85dvh] w-full max-w-3xl flex-col rounded-t-3xl bg-white sm:rounded-3xl">
            <div className="flex shrink-0 items-baseline justify-between px-5 pt-4 pb-3">
              <p className="text-[15px] font-semibold text-neutral-900">гора рефов</p>
              <button type="button" onClick={() => set_pool_open(false)} className="text-sm text-neutral-400 hover:text-neutral-800">
                готово
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-[calc(1rem+var(--safe-bottom,0px))]">
              <PoolGrid
                pool={pool}
                empty="гора пустая — сохраняй рефы из «идей»"
                on_use={(entry) => {
                  set_pool((prev) => prev.filter((p) => p.id !== entry.id));
                  void call<{ item: content_item; pool: inspo_item[] }>({ action: 'pool_use', id: entry.id })
                    .then((body) => {
                      replace(body.item);
                      set_pool(body.pool);
                    })
                    .catch((e) => set_error(e instanceof Error ? e.message : 'не вышло'));
                }}
                on_delete={(entry) => {
                  set_pool((prev) => prev.filter((p) => p.id !== entry.id));
                  void call({ action: 'pool_delete', id: entry.id }).catch(() => {});
                }}
                on_pool={set_pool}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
