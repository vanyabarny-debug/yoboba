'use client';

import { useEffect, useMemo, useState } from 'react';
import { format_phone_display } from '@/lib/phone';

type account = {
  id: string;
  name: string;
  phone: string | null;
  via: string;
  avatar_url: string | null;
};

let cache: Promise<account[]> | null = null;

function load_accounts() {
  cache ??= fetch('/api/admin/customers', { credentials: 'same-origin' })
    .then((res) => (res.ok ? res.json() : { customers: [] }))
    .then((body: { customers?: account[] }) => body.customers ?? [])
    .catch(() => {
      cache = null;
      return [];
    });
  return cache;
}

function fold(value: string) {
  return value.toLowerCase().replace(/ё/g, 'е').trim();
}

/** аккаунт гостя сотрудника: через него он входит в рабочую по VK и узнаётся на кассе */
export default function AccountLinkField({
  value,
  on_change,
}: {
  value: string;
  on_change: (id: string) => void;
}) {
  const [accounts, set_accounts] = useState<account[] | null>(null);
  const [query, set_query] = useState('');
  const [focused, set_focused] = useState(false);

  useEffect(() => {
    if (!value && !focused) return;
    let alive = true;
    void load_accounts().then((rows) => {
      if (alive) set_accounts(rows);
    });
    return () => {
      alive = false;
    };
  }, [value, focused]);

  const linked = accounts?.find((row) => row.id === value) ?? null;

  const hits = useMemo(() => {
    const q = fold(query);
    const digits = query.replace(/\D/g, '');
    if (!accounts || (q.length < 2 && digits.length < 3)) return [];
    return accounts
      .filter(
        (row) =>
          fold(row.name || '').includes(q) || (digits.length >= 3 && (row.phone || '').replace(/\D/g, '').includes(digits))
      )
      .slice(0, 6);
  }, [accounts, query]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl bg-neutral-50 px-4 py-2.5 text-sm">
        <span className="min-w-0 truncate">
          {linked ? linked.name : 'аккаунт привязан'}
          {linked ? <span className="text-neutral-400"> · {linked.phone ? format_phone_display(linked.phone) : linked.via}</span> : null}
        </span>
        <button type="button" onClick={() => on_change('')} className="shrink-0 text-neutral-400 hover:text-accent">
          отвязать
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        value={query}
        onChange={(e) => set_query(e.target.value)}
        onFocus={() => set_focused(true)}
        onBlur={() => window.setTimeout(() => set_focused(false), 150)}
        placeholder="имя или телефон гостя"
        className="w-full rounded-xl border border-surface px-4 py-2.5 text-sm"
      />
      {focused && hits.length ? (
        <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl bg-white p-1 shadow-soft">
          {hits.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  on_change(row.id);
                  set_query('');
                }}
                className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-50"
              >
                <span className="truncate">{row.name}</span>
                <span className="shrink-0 text-xs text-neutral-400">
                  {row.phone ? format_phone_display(row.phone) : row.via}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
