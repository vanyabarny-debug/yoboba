'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import ContentBoard from '@/components/content/content-board';
import ContentIdeas, { ideas_tab, useIdeasNudge } from '@/components/content/content-ideas';
import ContentPool from '@/components/content/content-pool';
import ContentStats from '@/components/content/content-stats';
import DesignEditor from '@/components/design/design-editor';
import DesignHome from '@/components/design/design-home';
import ClearCacheButton from '@/components/clear-cache-button';
import { clear_session } from '@/lib/demo-auth';
import { EXTRA_FONTS_HREF, FONTS_HREF } from '@/lib/design/model';
import StudioEditor from '@/components/studio/studio-editor';
import type { seller_access } from '@/lib/seller-access';

type pane = 'content' | 'ideas' | 'pool' | 'layouts' | 'menu' | 'brandbook' | 'stats';

export default function SellerContentPage() {
  const router = useRouter();
  const [name, set_name] = useState('');
  const [rights, set_rights] = useState<seller_access | null>(null);
  const [pane, set_pane] = useState<pane>('content');
  const [doc_id, set_doc_id] = useState<string | null>(null);
  const [settings_open, set_settings_open] = useState(false);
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
        if (want === 'ideas' || want === 'pool' || want === 'layouts' || want === 'menu' || want === 'brandbook' || want === 'stats') set_pane(want);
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
      <link rel="stylesheet" href={FONTS_HREF} precedence="default" />
      <link rel="stylesheet" href={EXTRA_FONTS_HREF} precedence="default" />
      {doc_id ? null : (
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
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="настройки"
              title="настройки"
              onClick={() => set_settings_open(true)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-neutral-800"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
              </svg>
            </button>
            <button type="button" onClick={() => void logout()} className="text-sm text-neutral-400 hover:text-neutral-800">
              выйти
            </button>
          </div>
        </div>
        {rights ? (
          <nav className="mx-auto mt-2 flex max-w-5xl gap-1 overflow-x-auto [scrollbar-width:none]">
            {tab('content', 'контент')}
            {tab('ideas', 'идеи')}
            {tab('pool', 'гора')}
            {tab('layouts', 'макеты')}
            {tab('menu', 'меню')}
            {tab('brandbook', 'брендбук')}
            {tab('stats', 'аналитика')}
          </nav>
        ) : null}
      </header>
      )}
      {settings_open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4" onClick={() => set_settings_open(false)}>
          <div
            role="dialog"
            aria-label="настройки"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-neutral-900">настройки</h2>
              <button type="button" onClick={() => set_settings_open(false)} className="text-sm text-neutral-400 hover:text-neutral-800">
                закрыть
              </button>
            </div>
            <p className="mt-3 text-xs text-neutral-500">если что-то залипло после обновления — очисти кеш приложения</p>
            <div className="mt-4">
              <ClearCacheButton />
            </div>
          </div>
        </div>
      ) : null}
      {doc_id ? (
        <DesignEditor key={doc_id} id={doc_id} on_back={() => set_doc_id(null)} />
      ) : pane === 'layouts' ? (
        <DesignHome on_open={(id) => set_doc_id(id)} />
      ) : pane === 'menu' ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <StudioEditor embedded />
        </div>
      ) : pane === 'brandbook' ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <iframe
            src="/admin/designer/index.html"
            title="брендбук"
            className="h-full w-full border-0 bg-white"
            onLoad={(e) => {
              const doc = e.currentTarget.contentDocument;
              if (!doc || doc.getElementById('yo-embed')) return;
              const style = doc.createElement('style');
              style.id = 'yo-embed';
              style.textContent = 'a[href="/admin"]{display:none!important}#root>div{padding-top:0!important}';
              doc.head.appendChild(style);
            }}
          />
        </div>
      ) : (
      <main
        className={`min-h-0 flex-1 ${
          pane === 'ideas' ? 'flex flex-col px-3 pb-2 sm:px-4' : 'overflow-y-auto px-3 sm:px-4'
        }`}
      >
        {!rights ? null : pane === 'stats' ? (
          <ContentStats />
        ) : pane === 'ideas' ? (
          <ContentIdeas />
        ) : pane === 'pool' ? (
          <ContentPool />
        ) : (
          <ContentBoard />
        )}
      </main>
      )}
    </div>
  );
}
