'use client';

import { useSyncExternalStore } from 'react';
import { frost_discount } from '@/lib/frost-discount';

export type frost_state = {
  /** null — ещё грузим или погода недоступна */
  temp: number | null;
  discount: number;
  loading: boolean;
  /** имитация через ?frost=-15 (только для просмотра оформления) */
  preview: boolean;
};

const PREVIEW_KEY = 'yoboba_frost_preview';
const POLL_MS = 10 * 60_000;

let state: frost_state = { temp: null, discount: 0, loading: true, preview: false };
const listeners = new Set<() => void>();
let started = false;

function emit(next: frost_state) {
  state = next;
  for (const cb of listeners) cb();
}

function read_preview(): number | null {
  try {
    const param = new URLSearchParams(window.location.search).get('frost');
    if (param === 'off') {
      sessionStorage.removeItem(PREVIEW_KEY);
      return null;
    }
    if (param != null && param.trim() !== '' && Number.isFinite(Number(param))) {
      sessionStorage.setItem(PREVIEW_KEY, param);
      return Number(param);
    }
    const saved = sessionStorage.getItem(PREVIEW_KEY);
    return saved != null && Number.isFinite(Number(saved)) ? Number(saved) : null;
  } catch {
    return null;
  }
}

function load() {
  const preview = read_preview();
  if (preview != null) {
    emit({ temp: preview, discount: frost_discount(preview), loading: false, preview: true });
    return;
  }
  fetch('/api/weather/kimry')
    .then((r) => r.json())
    .then((json: { temp?: number | null; discount?: number }) => {
      const temp = typeof json.temp === 'number' ? json.temp : null;
      emit({ temp, discount: Math.max(0, Number(json.discount) || 0), loading: false, preview: false });
    })
    .catch(() => emit({ temp: null, discount: 0, loading: false, preview: false }));
}

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  load();
  window.setInterval(load, POLL_MS);
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  start();
  return () => listeners.delete(cb);
}

const server_state: frost_state = { temp: null, discount: 0, loading: true, preview: false };

export function useFrost(): frost_state {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => server_state
  );
}

/** текущая морозная скидка в % (0 — не мороз) */
export function useFrostDiscount(): number {
  return useFrost().discount;
}

/** голубой морозных плашек (как цвет «холодный» — sky-500) */
export const FROST_BLUE = '#0ea5e9';
