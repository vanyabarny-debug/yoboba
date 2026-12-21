'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { clean_tag, inspo_image, type content_item, type feed_settings, type inspo_item } from '@/lib/content-plan';
import { Picture } from '@/components/content/content-pool';
import { PlatformGlyph, call } from '@/components/content/content-ui';

type feed_item = inspo_item & { saved?: boolean };

const ideas_seen_key = 'yo-ideas-seen';

/** вкладка «идеи» напоминает о себе, если туда давно не заглядывали */
export function useIdeasNudge(active: boolean) {
  const [nudge, set_nudge] = useState(false);
  useEffect(() => {
    const check = () => {
      if (active) {
        localStorage.setItem(ideas_seen_key, String(Date.now()));
        set_nudge(false);
        return;
      }
      const last = Number(localStorage.getItem(ideas_seen_key)) || 0;
      set_nudge(Date.now() - last > 6 * 3600_000);
    };
    const first = window.setTimeout(check, 0);
    const t = window.setInterval(check, 5 * 60_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [active]);
  return nudge;
}

/** плашка «идеи» чуть крупнее соседних, а когда давно не открывали — подсвечивается */
export function ideas_tab(active: boolean, nudge: boolean) {
  return `shrink-0 rounded-full px-4 py-1.5 font-semibold transition-colors ${
    active
      ? 'bg-neutral-900 text-white'
      : nudge
        ? 'bg-accent/10 text-accent'
        : 'text-neutral-800 hover:text-black'
  }`;
}

function youtube_of(item: inspo_item) {
  return item.source === 'youtube' ? item.id.slice('youtube:'.length) : '';
}

function source_label(item: inspo_item) {
  return item.source === 'pinterest' ? 'Pinterest' : item.source === 'youtube' ? 'YouTube' : 'ссылка';
}

function Slide({
  item,
  active,
  on_save,
  on_plan,
}: {
  item: feed_item;
  active: boolean;
  on_save: () => void;
  on_plan: () => void;
}) {
  const [play, set_play] = useState(false);
  const yt = youtube_of(item);
  const tall = !item.w || !item.h || item.h / item.w > 1.3;
  const live = play && active;

  return (
    <div className="relative mx-auto aspect-[9/16] h-full max-w-full overflow-hidden bg-neutral-900 sm:rounded-[26px]">
      {!tall ? <Picture item={item} className="absolute inset-0 h-full w-full scale-110 opacity-50 blur-2xl" /> : null}
      {live && yt ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&playsinline=1&loop=1&playlist=${yt}&rel=0&modestbranding=1`}
          title={item.title || 'видео'}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 h-full w-full border-0"
        />
      ) : item.video && active ? (
        <video src={item.video} poster={inspo_image(item.image)} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <button type="button" onClick={() => set_play(true)} className="absolute inset-0 block h-full w-full" aria-label="смотреть">
          <Picture item={item} className={`absolute inset-0 h-full w-full ${tall ? '' : '!object-contain'}`} />
          {yt ? (
            <span className="absolute top-1/2 left-1/2 grid h-14 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white backdrop-blur-sm">
              <PlatformGlyph platform="youtube" size={26} />
            </span>
          ) : null}
        </button>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/75 to-transparent" />
      <div className="absolute right-2 bottom-24 flex flex-col items-center gap-5 text-white">
        <button type="button" onClick={on_save} className="flex flex-col items-center gap-1 text-[11px] drop-shadow" aria-label="в гору">
          <svg width="26" height="26" viewBox="0 0 24 24" fill={item.saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
            <path d="M6 3h12v18l-6-4-6 4z" />
          </svg>
          {item.saved ? 'в горе' : 'в гору'}
        </button>
        <button type="button" onClick={on_plan} className="flex flex-col items-center gap-1 text-[11px] drop-shadow" aria-label="в план">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          в план
        </button>
        <a href={item.url} target="_blank" rel="noreferrer" className="flex flex-col items-center gap-1 text-[11px] drop-shadow" aria-label="открыть">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
          </svg>
          {source_label(item)}
        </a>
      </div>
      <div className="absolute inset-x-0 bottom-0 p-4 pr-16 text-white">
        {item.author ? <p className="text-sm font-semibold">{item.author}</p> : null}
        {item.title ? <p className="mt-0.5 line-clamp-2 text-[13px] text-white/85">{item.title}</p> : null}
        {item.query ? <p className="mt-1 text-xs text-white/60">#{item.query.replace(/\s+/g, '')}</p> : null}
      </div>
    </div>
  );
}

export default function ContentIdeas() {
  const [items, set_items] = useState<feed_item[]>([]);
  const [cur, set_cur] = useState<string | null>(null);
  const [loading, set_loading] = useState(false);
  const [feed, set_feed] = useState<feed_settings>({ tags: [], from_refs: true });
  const [ref_tags, set_ref_tags] = useState<string[]>([]);
  const [only, set_only] = useState('');
  const [tag_draft, set_tag_draft] = useState<string | null>(null);
  const [active, set_active] = useState(0);
  const [toast, set_toast] = useState('');
  const [version, set_version] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const gen = useRef(0);

  const flash = useCallback((text: string) => {
    set_toast(text);
    window.setTimeout(() => set_toast(''), 1600);
  }, []);

  const more = useCallback(
    async (reset = false) => {
      if (busy.current && !reset) return;
      busy.current = true;
      const mine = reset ? ++gen.current : gen.current;
      set_loading(true);
      try {
        const q = new URLSearchParams();
        if (!reset && cur) q.set('cur', cur);
        if (only) q.set('only', only);
        const res = await fetch(`/api/content-plan/inspo?${q}`, { credentials: 'same-origin', cache: 'no-store' });
        const body = (await res.json().catch(() => ({}))) as {
          items?: feed_item[];
          cur?: string;
          tags?: string[];
          ref_tags?: string[];
          from_refs?: boolean;
        };
        if (mine !== gen.current) return;
        set_ref_tags(body.ref_tags ?? []);
        set_feed({ tags: body.tags ?? [], from_refs: body.from_refs !== false });
        set_cur(body.cur || '');
        set_items((prev) => {
          const base = reset ? [] : prev;
          const have = new Set(base.map((i) => i.id));
          const fresh = (body.items ?? []).filter((i) => !have.has(i.id) && have.add(i.id));
          return [...base, ...fresh];
        });
      } finally {
        if (mine === gen.current) {
          busy.current = false;
          set_loading(false);
        }
      }
    },
    [cur, only]
  );

  useEffect(() => {
    const t = window.setTimeout(() => {
      set_items([]);
      set_active(0);
      if (scroller.current) scroller.current.scrollTop = 0;
      void more(true);
    }, 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [only, version]);

  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const update = () => {
      const h = root.clientHeight;
      if (h > 0) set_active(Math.round(root.scrollTop / h));
    };
    root.addEventListener('scroll', update, { passive: true });
    return () => root.removeEventListener('scroll', update);
  }, []);

  useEffect(() => {
    if (cur && items.length && active >= items.length - 4) void more();
  }, [active, items.length, cur, more]);

  async function save_feed(next: Partial<feed_settings>) {
    const merged = { ...feed, ...next };
    set_feed(merged);
    await call({ action: 'feed', ...merged }).catch(() => {});
    set_version((v) => v + 1);
  }

  async function save(item: feed_item) {
    set_items((prev) => prev.map((i) => (i.id === item.id ? { ...i, saved: !item.saved } : i)));
    try {
      await call(item.saved ? { action: 'pool_delete', id: item.id } : { action: 'pool_add', entry: item });
      if (!item.saved) flash('в горе');
    } catch {
      set_items((prev) => prev.map((i) => (i.id === item.id ? { ...i, saved: item.saved } : i)));
    }
  }

  async function to_plan(item: inspo_item) {
    try {
      await call<{ item: content_item }>({ action: 'pool_use', id: item.id, entry: item });
      set_items((prev) => prev.map((i) => (i.id === item.id ? { ...i, saved: false } : i)));
      flash('в плане · без даты');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'не вышло');
    }
  }

  function add_tag(raw: string) {
    const tag = clean_tag(raw);
    set_tag_draft(null);
    if (!tag || feed.tags.includes(tag)) return;
    void save_feed({ tags: [...feed.tags, tag] });
  }

  const chip = (on: boolean) =>
    `shrink-0 whitespace-nowrap transition-colors ${on ? 'text-neutral-900' : 'text-neutral-400 hover:text-neutral-700'}`;

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col">
      <div className="flex shrink-0 items-baseline gap-3 overflow-x-auto px-1 pt-1 pb-2 text-[13px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button type="button" onClick={() => set_only('')} className={chip(!only)}>
          всё
        </button>
        {feed.tags.map((t) => (
          <span key={t} className="flex shrink-0 items-baseline gap-1">
            <button type="button" onClick={() => set_only(only === t ? '' : t)} className={chip(only === t)}>
              #{t.replace(/\s+/g, '')}
            </button>
            {only === t ? (
              <button
                type="button"
                aria-label="убрать тег"
                onClick={() => {
                  set_only('');
                  void save_feed({ tags: feed.tags.filter((x) => x !== t) });
                }}
                className="text-neutral-300 hover:text-accent"
              >
                ×
              </button>
            ) : null}
          </span>
        ))}
        {feed.from_refs
          ? ref_tags
              .filter((t) => !feed.tags.includes(t))
              .map((t) => (
                <button key={t} type="button" onClick={() => set_only(only === t ? '' : t)} className={`${chip(only === t)} italic`}>
                  #{t.replace(/\s+/g, '')}
                </button>
              ))
          : null}
        {tag_draft === null ? (
          <button type="button" onClick={() => set_tag_draft('')} className="shrink-0 text-neutral-400 hover:text-neutral-800">
            + тег
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              add_tag(tag_draft);
            }}
            className="shrink-0"
          >
            <input
              autoFocus
              value={tag_draft}
              onChange={(e) => set_tag_draft(e.target.value)}
              onBlur={() => add_tag(tag_draft)}
              placeholder="#хэштег"
              className="w-28 bg-transparent text-neutral-900 outline-none placeholder:text-neutral-300"
            />
          </form>
        )}
        <button
          type="button"
          onClick={() => void save_feed({ from_refs: !feed.from_refs })}
          title="подмешивать темы из наших референсов"
          className={`${chip(feed.from_refs)} ml-auto pl-3`}
        >
          {feed.from_refs ? '● из рефов' : '○ из рефов'}
        </button>
      </div>

      <div
        ref={scroller}
        className="min-h-0 flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain max-sm:-mx-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, index) => (
          <div key={item.id} data-index={index} className="h-full snap-start snap-always pb-2 sm:pb-3">
            {Math.abs(index - active) <= 3 ? (
              <Slide item={item} active={index === active} on_save={() => void save(item)} on_plan={() => void to_plan(item)} />
            ) : (
              <div className="mx-auto aspect-[9/16] h-full max-w-full bg-neutral-900 sm:rounded-[26px]" />
            )}
          </div>
        ))}
        {!items.length ? (
          <div className="grid h-full place-items-center text-sm text-neutral-400">
            {loading ? 'ищу…' : 'ничего не нашлось — добавь хэштег'}
          </div>
        ) : !cur && !loading ? (
          <div className="grid h-24 place-items-center text-sm text-neutral-400">дальше пусто</div>
        ) : null}
      </div>

      {toast ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center">
          <span className="rounded-full bg-neutral-900/90 px-4 py-2 text-sm text-white">{toast}</span>
        </div>
      ) : null}
    </div>
  );
}
