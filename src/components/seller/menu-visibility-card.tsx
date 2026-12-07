'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apply_published_menu_store } from '@/lib/menu-store';
import {
  menu_hide_reasons,
  type cashier_menu_row,
  type menu_hide_reason_id,
} from '@/lib/menu-visibility';

function format_hidden_at(iso: string | null) {
  if (!iso) return '';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return at.toLocaleString('ru-RU', {
    timeZone: 'Europe/Moscow',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function MenuVisibilityCard({
  query = '',
  on_open_change,
}: {
  query?: string;
  on_open_change?: (open: boolean) => void;
}) {
  const [items, set_items] = useState<cashier_menu_row[]>([]);
  const [categories, set_categories] = useState<string[]>([]);
  const [error, set_error] = useState('');
  const [loading, set_loading] = useState(true);
  const [busy_id, set_busy_id] = useState<string | null>(null);
  const [hiding, set_hiding] = useState<cashier_menu_row | null>(null);
  const [reason, set_reason] = useState<menu_hide_reason_id>('ended');
  const [note, set_note] = useState('');
  const [open, set_open] = useState(false);

  const apply_body = useCallback(
    (body: { items?: cashier_menu_row[]; categories?: string[]; store?: Parameters<typeof apply_published_menu_store>[0] }) => {
      if (body.items) set_items(body.items);
      if (body.categories) set_categories(body.categories);
      if (body.store?.items?.length) apply_published_menu_store(body.store);
    },
    []
  );

  const load = useCallback(
    () =>
      fetch('/api/seller/menu-visibility', { credentials: 'same-origin', cache: 'no-store' }).then(
        async (res) => {
          const body = (await res.json().catch(() => null)) as {
            error?: string;
            items?: cashier_menu_row[];
            categories?: string[];
            store?: Parameters<typeof apply_published_menu_store>[0];
          } | null;
          if (!res.ok) throw new Error(body?.error || 'не удалось загрузить меню');
          apply_body(body ?? {});
          set_error('');
        }
      ),
    [apply_body]
  );

  useEffect(() => {
    let cancelled = false;
    load()
      .catch((err) => {
        if (!cancelled) set_error(err instanceof Error ? err.message : 'ошибка меню');
      })
      .finally(() => {
        if (!cancelled) set_loading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    on_open_change?.(Boolean(hiding) || open);
    return () => on_open_change?.(false);
  }, [hiding, open, on_open_change]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = q
      ? items.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q) ||
            (item.reason_label ?? '').includes(q)
        )
      : items;
    const order = new Map(categories.map((cat, i) => [cat, i]));
    return [...rows].sort((a, b) => {
      const ia = order.get(a.category) ?? 999;
      const ib = order.get(b.category) ?? 999;
      if (ia !== ib) return ia - ib;
      if (a.visible !== b.visible) return a.visible ? -1 : 1;
      return a.name.localeCompare(b.name, 'ru');
    });
  }, [items, categories, query]);

  const hidden_count = items.filter((item) => !item.visible).length;

  async function save(id: string, next_visible: boolean, next_reason?: menu_hide_reason_id, next_note?: string) {
    set_busy_id(id);
    set_error('');
    try {
      const res = await fetch('/api/seller/menu-visibility', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id,
          visible: next_visible,
          reason: next_reason,
          note: next_note,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        items?: cashier_menu_row[];
        categories?: string[];
        store?: Parameters<typeof apply_published_menu_store>[0];
      } | null;
      if (!res.ok) throw new Error(body?.error || 'не удалось сохранить');
      apply_body(body ?? {});
      set_hiding(null);
      set_note('');
    } catch (err) {
      set_error(err instanceof Error ? err.message : 'ошибка');
    } finally {
      set_busy_id(null);
    }
  }

  return (
    <div className="shrink-0 rounded-2xl border border-neutral-200 bg-white">
      <button
        type="button"
        onClick={() => set_open((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-neutral-900">меню на сайте</span>
          <span className="block truncate text-[11px] text-neutral-400">
            {hidden_count ? `скрыто ${hidden_count}` : 'убрать позицию, если закончилась'}
          </span>
        </span>
        <span className="shrink-0 text-xs text-neutral-400">{open ? 'свернуть' : 'открыть'}</span>
      </button>

      {open ? (
        <div className="border-t border-neutral-100 px-3 pb-3 pt-2">
          {loading ? <p className="text-sm text-neutral-400">загрузка меню…</p> : null}
          {error ? <p className="text-sm text-red-500">{error}</p> : null}
          <ul className="max-h-48 divide-y divide-neutral-100 overflow-y-auto overscroll-contain">
            {!loading && visible.length === 0 ? (
              <li className="py-4 text-center text-sm text-neutral-400">пусто</li>
            ) : (
              visible.map((item) => (
                <li key={item.id} className="flex items-center gap-2 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-neutral-900">{item.name}</span>
                    <span className="block truncate text-[11px] text-neutral-400">
                      {item.category}
                      {!item.visible
                        ? ` · ${item.reason_label ?? 'скрыт'}${
                            item.hidden_by ? ` · ${item.hidden_by}` : ''
                          }${item.hidden_at ? ` · ${format_hidden_at(item.hidden_at)}` : ''}`
                        : ''}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={busy_id === item.id}
                    onClick={() => {
                      if (item.visible) {
                        set_hiding(item);
                        set_reason('ended');
                        set_note('');
                        set_error('');
                        return;
                      }
                      void save(item.id, true);
                    }}
                    className={`shrink-0 rounded-lg px-2 py-1 text-xs font-medium disabled:opacity-40 ${
                      item.visible ? 'bg-neutral-50 text-neutral-700' : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {busy_id === item.id ? '…' : item.visible ? 'на сайте' : 'вернуть'}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}

      {hiding ? (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/30 p-4 sm:items-center"
          onClick={() => {
            if (busy_id) return;
            set_hiding(null);
          }}
        >
          <form
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (busy_id) return;
              void save(hiding.id, false, reason, note);
            }}
          >
            <p className="text-xs uppercase tracking-[0.14em] text-amber-700">убрать с сайта</p>
            <h3 className="mt-1 text-lg font-semibold text-neutral-900">{hiding.name}</h3>
            <p className="mt-1 text-sm text-neutral-400">гости и касса перестанут его видеть</p>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {menu_hide_reasons.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => set_reason(row.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                    reason === row.id
                      ? 'bg-neutral-900 text-white'
                      : 'bg-neutral-100 text-neutral-700'
                  }`}
                >
                  {row.label}
                </button>
              ))}
            </div>
            {reason === 'other' ? (
              <textarea
                autoFocus
                value={note}
                onChange={(e) => set_note(e.target.value)}
                placeholder="что случилось"
                rows={2}
                className="mt-3 w-full resize-none rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-neutral-900"
              />
            ) : null}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-xl px-3 py-2 text-sm text-neutral-500"
                disabled={Boolean(busy_id)}
                onClick={() => set_hiding(null)}
              >
                отмена
              </button>
              <button
                type="submit"
                disabled={Boolean(busy_id)}
                className="rounded-xl bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-40"
              >
                {busy_id ? 'убираю…' : 'убрать'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
