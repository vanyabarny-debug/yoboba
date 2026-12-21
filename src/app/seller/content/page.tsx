'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import ContentBoard from '@/components/content/content-board';
import ContentIdeas, { ideas_tab, useIdeasNudge } from '@/components/content/content-ideas';
import ContentMoodboard from '@/components/content/content-moodboard';
import ContentPool from '@/components/content/content-pool';
import ContentStats from '@/components/content/content-stats';
import { clear_session } from '@/lib/demo-auth';
import type { seller_access } from '@/lib/seller-access';

type pane = 'content' | 'ideas' | 'pool' | 'moodboard' | 'stats';

export default function SellerContentPage() {
  const router = useRouter();
  const [name, set_name] = useState('');
  const [rights, set_rights] = useState<seller_access | null>(null);
  const [pane, set_pane] = useState<pane>('content');
  const nudge = useIdeasNudge(pane === 'ideas');

  useEffect(() => {
    void fetch('/api/auth/session', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { name?: string | null } | null) => set_name(body?.name || ''))
      .catch(() => {});
    void fetch('/api/seller/access', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { access?: seller_access } | null) => {
        if (!body?.access) return;
        if (!body.access.content) {
          router.replace('/seller');
          return;
        }
        set_rights(body.access);
        const want = new URLSearchParams(window.location.search).get('pane');
        if (want === 'ideas' || want === 'pool' || want === 'moodboard' || want === 'stats') set_pane(want);
      })
      .catch(() => {});
  }, [router]);

  async function logout() {
    await clear_session();
    router.push('/profile');
  }

  const tab = (id: pane, label: string) => (
    <button
      type="button"
      onClick={() => set_pane(id)}
      className={`text-sm ${
        id === 'ideas'
          ? ideas_tab(pane === id, nudge)
          : `rounded-full px-3 py-1.5 transition-colors ${pane === id ? 'bg-neutral-900 text-white' : 'text-neutral-500 hover:text-neutral-800'}`
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex h-[calc(100dvh-var(--safe-top)-var(--safe-bottom))] min-h-0 flex-col bg-page">
      <header className="shrink-0 px-4 pt-3 pb-1">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-baseline gap-2">
            <span
              className="text-sm font-bold tracking-tight text-accent"
              style={{ fontFamily: 'Fredoka, var(--font-sans), system-ui, sans-serif' }}
            >
              yoSquad
            </span>
            <span className="truncate text-sm text-neutral-500">{name}</span>
          </div>
          <button type="button" onClick={() => void logout()} className="text-sm text-neutral-400 hover:text-neutral-800">
            выйти
          </button>
        </div>
        {rights ? (
          <nav className="mx-auto mt-2 flex max-w-5xl gap-1">
            {tab('content', 'контент')}
            {tab('ideas', 'идеи')}
            {tab('pool', 'гора')}
            {tab('moodboard', 'мудборд')}
            {tab('stats', 'аналитика')}
          </nav>
        ) : null}
      </header>
      <main
        className={`min-h-0 flex-1 ${
          pane === 'moodboard' ? 'flex flex-col' : pane === 'ideas' ? 'flex flex-col px-3 pb-2 sm:px-4' : 'overflow-y-auto px-3 sm:px-4'
        }`}
      >
        {!rights ? null : pane === 'stats' ? (
          <ContentStats />
        ) : pane === 'ideas' ? (
          <ContentIdeas />
        ) : pane === 'moodboard' ? (
          <ContentMoodboard />
        ) : pane === 'pool' ? (
          <ContentPool />
        ) : (
          <ContentBoard />
        )}
      </main>
    </div>
  );
}
