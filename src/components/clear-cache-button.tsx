'use client';

import { useState } from 'react';

export async function clear_app_cache() {
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    /* ignore */
  }
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {
    /* ignore */
  }
  window.location.reload();
}

export const CLEAR_CACHE_CONFIRM = 'вы уверены? кеш приложения очистится и страница перезагрузится';

export default function ClearCacheButton({ compact = false }: { compact?: boolean }) {
  const [busy, set_busy] = useState(false);

  async function run() {
    if (busy) return;
    if (!window.confirm(CLEAR_CACHE_CONFIRM)) return;
    set_busy(true);
    await clear_app_cache();
  }

  if (compact) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => void run()}
        className="text-sm text-neutral-400 hover:text-neutral-800 disabled:opacity-50"
        title="очистить кеш приложения и перезагрузить"
      >
        {busy ? 'очищаю…' : 'очистить кеш'}
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void run()}
      className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2 text-sm font-medium text-neutral-800 transition hover:bg-neutral-100 active:scale-[0.99] disabled:opacity-50"
    >
      {busy ? 'очищаю…' : 'очистить кеш'}
    </button>
  );
}
