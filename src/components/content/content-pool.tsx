'use client';

import { useCallback, useEffect, useState } from 'react';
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
  empty = 'пока пусто — сохраняй из идей',
}: {
  pool: inspo_item[];
  on_use: (item: inspo_item) => void;
  on_delete?: (item: inspo_item) => void;
  empty?: string;
}) {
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
              onClick={() => on_delete(item)}
              aria-label="убрать"
              className="absolute top-1.5 right-1.5 grid h-6 w-6 place-items-center rounded-full bg-black/40 text-white sm:opacity-0 sm:group-hover:opacity-100"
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

/** «поделиться → в гору» из инсты/тиктока: Android сам видит приложение, iPhone — через Быструю команду */
function ShareHelp({ flash }: { flash: (text: string) => void }) {
  const [open, set_open] = useState(false);
  const [key, set_key] = useState('');

  async function load(fresh = false) {
    try {
      const body = await call<{ key: string }>({ action: 'share_key', on: fresh });
      set_key(body.key);
      if (fresh) flash('старая команда больше не работает');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'не вышло');
    }
  }

  const link = key ? `${window.location.origin}/api/content-plan/share?key=${key}` : '';

  return (
    <div className="mb-3 rounded-2xl bg-white px-4 py-2.5 text-sm text-neutral-600">
      <button
        type="button"
        onClick={() => {
          set_open(!open);
          if (!key) void load();
        }}
        className="flex w-full items-center justify-between gap-2 font-medium text-neutral-900"
      >
        <span className="flex items-center gap-2">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M12 3v12M8 7l4-4 4 4M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          делиться в гору из инсты, тиктока, ютуба
        </span>
        <span className="text-xs text-neutral-400">{open ? 'скрыть' : 'настроить'}</span>
      </button>
      {open ? (
        <div className="mt-3 space-y-3 leading-relaxed">
          <p>
            <b className="text-neutral-900">Android:</b> «Поделиться» → yoSquad. Если yoSquad нет в списке — переустанови его с
            главного экрана.
          </p>
          <div>
            <b className="text-neutral-900">iPhone</b> — один раз собрать в приложении «Быстрые команды»:
            <ol className="mt-1 list-decimal space-y-1 pl-5">
              <li>Нажми «+» → «Добавить действие» → найди и добавь <b>«Получить URL адреса из входных данных»</b>.</li>
              <li>
                Добавь второе действие: <b>«Получить содержимое URL»</b>. Нажми на поле «URL адреса» и вставь ссылку ниже.
              </li>
              <li>
                Нажми на стрелочку <b>˅</b> (или «Ещё») под этим блоком: Метод → <b>POST</b>, Тело запроса оставь <b>JSON</b>,
                нажми «Добавить новое поле» → <b>Текст</b> → ключ <code>url</code>, а в значение выбери над клавиатурой переменную{' '}
                <b>«URL адреса»</b>.
              </li>
              <li>Добавь третье действие: <b>«Показать уведомление»</b> (текст можно оставить как есть).</li>
              <li>
                Переименуй команду в «в гору». Открой настройки команды (кнопка <b>ⓘ</b> внизу или долгое нажатие на команду →
                «Подробнее») и включи <b>«На странице экспорта»</b>.
              </li>
            </ol>
            <p className="mt-1">Дальше в инсте/тиктоке: Поделиться → «в гору».</p>
          </div>
          {link ? (
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg bg-neutral-100 px-2 py-1.5 text-xs">{link}</code>
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(link).then(() => flash('скопировано'))}
                className="shrink-0 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs text-white"
              >
                копировать
              </button>
            </div>
          ) : null}
          <p className="text-xs text-neutral-400">
            ссылка личная — не пересылай.{' '}
            <button type="button" onClick={() => void load(true)} className="underline">
              выдать новую
            </button>
          </p>
        </div>
      ) : null}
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

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const url = link.trim();
    if (!url) return;
    set_link('');
    try {
      const body = await call<{ pool: inspo_item[] }>({ action: 'pool_add', url });
      set_pool(body.pool);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'не вышло');
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl pt-2 pb-24">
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
      <ShareHelp flash={flash} />
      {pool ? <PoolGrid pool={pool} on_use={(item) => void use(item)} on_delete={(item) => void drop(item)} /> : null}
      {note ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center">
          <span className="rounded-full bg-neutral-900/90 px-4 py-2 text-sm text-white">{note}</span>
        </div>
      ) : null}
    </div>
  );
}
