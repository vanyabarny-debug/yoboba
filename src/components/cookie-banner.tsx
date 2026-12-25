'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { COOKIE_CONSENT_KEY } from '@/lib/legal';

export default function CookieBanner() {
  const [visible, set_visible] = useState(false);

  useEffect(() => {
    try {
      set_visible(!localStorage.getItem(COOKIE_CONSENT_KEY));
    } catch {
      set_visible(true);
    }
  }, []);

  function choose(value: 'accepted' | 'necessary') {
    try {
      localStorage.setItem(COOKIE_CONSENT_KEY, value);
    } catch {
      /* если хранилище недоступно, баннер просто закроется до перезагрузки */
    }
    set_visible(false);
  }

  if (!visible) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-[80] border-t border-neutral-200 bg-white/95 p-4 shadow-[0_-8px_30px_rgba(0,0,0,0.08)] backdrop-blur-md">
      <div className="page-shell flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm leading-relaxed text-neutral-700">
          сайт использует cookie и локальное хранилище браузера: без них не работают вход, корзина и заказ. подробнее — в{' '}
          <Link href="/cookies" className="underline">
            политике cookie
          </Link>{' '}
          и{' '}
          <Link href="/privacy" className="underline">
            политике конфиденциальности
          </Link>
          .
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => choose('necessary')}
            className="rounded-full border border-neutral-300 px-4 py-2 text-sm text-neutral-700"
          >
            только необходимые
          </button>
          <button
            type="button"
            onClick={() => choose('accepted')}
            className="rounded-full bg-neutral-900 px-4 py-2 text-sm text-white"
          >
            принять
          </button>
        </div>
      </div>
    </div>
  );
}
