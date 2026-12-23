'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { inspo_image, type content_item, type inspo_item } from '@/lib/content-plan';
import { PlatformGlyph, call } from '@/components/content/content-ui';

export function Picture({ item, className = '', style }: { item: inspo_item; className?: string; style?: React.CSSProperties }) {
  const [broken, set_broken] = useState(false);
  if (!item.image || broken) {
    return (
      <span style={style} className={`grid place-items-center bg-neutral-200 text-neutral-500 ${className}`}>
        <PlatformGlyph platform={item.source} />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={inspo_image(item.image)}
      alt=""
      loading="lazy"
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => set_broken(true)}
      style={style}
      className={`object-cover ${className}`}
    />
  );
}

/** гора — сохранённые рефы плиткой */
export function PoolGrid({
  pool,
  on_use,
  on_delete,
  on_pool,
  empty = 'пока пусто — сохраняй из идей',
}: {
  pool: inspo_item[];
  on_use: (item: inspo_item) => void;
  on_delete?: (item: inspo_item) => void;
  /** подтянуть превью ссылкам, у которых их ещё нет */
  on_pool?: (pool: inspo_item[]) => void;
  empty?: string;
}) {
  const tried = useRef(new Set<string>());
  useEffect(() => {
    if (!on_pool) return;
    const missing = pool.filter((p) => !p.image && p.url && !tried.current.has(p.id)).slice(0, 6);
    if (!missing.length) return;
    missing.forEach((p) => tried.current.add(p.id));
    let cancelled = false;
    void (async () => {
      for (const p of missing) {
        const body = await call<{ pool: inspo_item[] }>({ action: 'pool_refresh', id: p.id }).catch(() => null);
        if (cancelled) return;
        if (body?.pool) on_pool(body.pool);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pool, on_pool]);

  if (!pool.length) return <p className="py-16 text-center text-sm text-neutral-400">{empty}</p>;
  return (
    <div className="columns-2 gap-2 sm:columns-4 lg:columns-5">
      {pool.map((item) => (
        <div key={item.id} className="group relative mb-2 break-inside-avoid overflow-hidden rounded-xl bg-white">
          <button type="button" onClick={() => on_use(item)} className="relative block w-full text-left" title="в план">
            <Picture
              item={item}
              className="w-full"
              style={{ aspectRatio: item.w && item.h ? `${item.w} / ${Math.min(item.h, item.w * 2)}` : '3 / 4' }}
            />
            <span className="absolute bottom-1.5 left-1.5 grid h-6 w-6 place-items-center rounded-full bg-white/90 text-neutral-900">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
          </button>
          {item.title ? <p className="line-clamp-2 px-2 py-1.5 text-[11px] leading-snug text-neutral-500">{item.title}</p> : null}
          {on_delete ? (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('удалить из горы?')) on_delete(item);
              }}
              aria-label="удалить"
              title="удалить"
              className="absolute top-1.5 right-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/55 text-white hover:bg-red-500"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export default function ContentPool() {
  const [pool, set_pool] = useState<inspo_item[] | null>(null);
  const [link, set_link] = useState('');
  const [note, set_note] = useState('');

  const flash = useCallback((text: string) => {
    set_note(text);
    window.setTimeout(() => set_note(''), 1800);
  }, []);

  useEffect(() => {
    void fetch('/api/content-plan', { credentials: 'same-origin', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { pool?: inspo_item[] } | null) => set_pool(body?.pool ?? []))
      .catch(() => set_pool([]));
  }, []);

  async function use(item: inspo_item) {
    set_pool((prev) => (prev ?? []).filter((p) => p.id !== item.id));
    try {
      const body = await call<{ item: content_item; pool: inspo_item[] }>({ action: 'pool_use', id: item.id });
      set_pool(body.pool);
      flash('в плане · без даты');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'не вышло');
    }
  }

  async function drop(item: inspo_item) {
    set_pool((prev) => (prev ?? []).filter((p) => p.id !== item.id));
    await call({ action: 'pool_delete', id: item.id }).catch(() => {});
  }

  async function add_url(url: string) {
    try {
      const body = await call<{ pool: inspo_item[] }>({ action: 'pool_add', url });
      set_pool(body.pool);
      flash('в горе ✓');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'не вышло');
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const url = link.trim();
    if (!url) return;
    set_link('');
    await add_url(url);
  }

  async function paste() {
    let text = '';
    try {
      text = (await navigator.clipboard.readText()).trim();
    } catch {
      flash('не дал доступ к буферу — вставь в поле руками');
      return;
    }
    const url = text.match(/https?:\/\/\S+/)?.[0];
    if (!url) {
      flash('в буфере нет ссылки');
      return;
    }
    await add_url(url);
  }

  return (
    <div className="mx-auto w-full max-w-5xl pt-2 pb-24">
      <button
        type="button"
        onClick={() => void paste()}
        className="mb-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-neutral-900 px-4 py-3.5 text-[15px] font-semibold text-white active:scale-[0.99]"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
          <rect x="6" y="4" width="12" height="17" rx="2.5" stroke="currentColor" strokeWidth="2" />
          <path d="M9.5 4V3h5v1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        вставить скопированную ссылку
      </button>
      <p className="mb-3 px-1 text-xs leading-relaxed text-neutral-400">
        в инсте, тиктоке или ютубе: «Поделиться» → «Копировать ссылку», потом сюда и жми кнопку. На Android можно сразу
        «Поделиться» → yoSquad.
      </p>
      <form onSubmit={add} className="mb-3 flex items-center gap-3 rounded-2xl bg-white px-4 py-3">
        <button type="submit" disabled={!link.trim()} aria-label="в гору" className={link.trim() ? 'text-neutral-900' : 'text-neutral-300'}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </button>
        <input
          value={link}
          onChange={(e) => set_link(e.target.value)}
          placeholder="ссылка в гору"
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-neutral-400"
        />
        {pool?.length ? <span className="text-xs tabular-nums text-neutral-400">{pool.length}</span> : null}
      </form>
      {pool ? <PoolGrid pool={pool} on_use={(item) => void use(item)} on_delete={(item) => void drop(item)} on_pool={set_pool} /> : null}
      {note ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center">
          <span className="rounded-full bg-neutral-900/90 px-4 py-2 text-sm text-white">{note}</span>
        </div>
      ) : null}
    </div>
  );
}
