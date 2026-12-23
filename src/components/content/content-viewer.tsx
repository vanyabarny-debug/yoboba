'use client';

import { useEffect, useRef, useState } from 'react';
import {
  content_embed,
  inspo_image,
  is_published,
  is_video_file,
  link_label,
  media_url,
  type content_author,
  type content_item,
  type content_outlet,
} from '@/lib/content-plan';
import { Avatar, PlatformGlyph, ago } from '@/components/content/content-ui';

type view = 'ref' | 'edit' | 'post';

function Stage({ item, view }: { item: content_item; view: view }) {
  if (view === 'edit' && item.edited) {
    return (
      <video
        key={item.edited.file}
        src={media_url(item.edited)}
        controls
        playsInline
        autoPlay
        className="h-full w-full bg-black object-contain"
      />
    );
  }
  const url = view === 'post' ? item.posts.find((p) => p.url)?.url || '' : item.url;
  if (view === 'ref' && item.media) {
    return is_video_file(item.media) ? (
      <video key={item.media.file} src={media_url(item.media)} controls playsInline autoPlay className="h-full w-full object-contain" />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={media_url(item.media)} alt="" className="h-full w-full object-contain" />
    );
  }
  if (!url) {
    return (
      <div className="flex h-full items-center justify-center bg-[radial-gradient(circle_at_30%_20%,#3a2a12,transparent_60%),radial-gradient(circle_at_70%_80%,#2a1240,transparent_60%)] px-8">
        <p className="whitespace-pre-wrap text-center text-xl font-semibold leading-snug text-white">{item.title}</p>
      </div>
    );
  }
  const embed = content_embed(url);
  if (!embed) {
    if (view === 'ref' && item.thumb) {
      return (
        <a href={url} target="_blank" rel="noreferrer" className="flex h-full items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={inspo_image(item.thumb)} alt="" referrerPolicy="no-referrer" className="h-full w-full object-contain" />
        </a>
      );
    }
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="flex h-full items-center justify-center px-8 text-center text-sm break-all text-white/70 underline-offset-4 hover:underline"
      >
        {url}
      </a>
    );
  }
  return (
    <div className="flex h-full items-center justify-center">
      <iframe
        key={embed.src}
        src={embed.src}
        title="видео"
        className={embed.vertical ? 'h-full w-full' : 'aspect-video w-full'}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
        allowFullScreen
      />
    </div>
  );
}

type props = {
  item: content_item;
  me: content_author;
  outlets: content_outlet[];
  has_prev: boolean;
  has_next: boolean;
  on_prev: () => void;
  on_next: () => void;
  on_close: () => void;
  on_act: (body: Record<string, unknown>) => Promise<void>;
  on_delete?: () => void;
};

export default function ContentViewer({ item, me, outlets, has_prev, has_next, on_prev, on_next, on_close, on_act, on_delete }: props) {
  const [view, set_view] = useState<view>(is_published(item) ? 'post' : item.edited ? 'edit' : 'ref');
  const [comments_open, set_comments_open] = useState(false);
  const [draft, set_draft] = useState('');
  const [sending, set_sending] = useState(false);
  const notes_end = useRef<HTMLDivElement>(null);
  const refreshed = useRef(false);

  useEffect(() => {
    if (refreshed.current || item.thumb || item.media || !item.url || content_embed(item.url)) return;
    refreshed.current = true;
    void on_act({ action: 'refresh_thumb', id: item.id });
  }, [item.id, item.thumb, item.media, item.url, on_act]);

  useEffect(() => {
    function on_key(e: KeyboardEvent) {
      if ((e.target as HTMLElement | null)?.closest('input, textarea')) {
        if (e.key === 'Escape') set_comments_open(false);
        return;
      }
      if (e.key === 'Escape') {
        if (comments_open) set_comments_open(false);
        else on_close();
      }
      if (!comments_open && e.key === 'ArrowLeft' && has_prev) on_prev();
      if (!comments_open && e.key === 'ArrowRight' && has_next) on_next();
    }
    window.addEventListener('keydown', on_key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', on_key);
      document.body.style.overflow = overflow;
    };
  }, [comments_open, on_close, on_prev, on_next, has_prev, has_next]);

  useEffect(() => {
    if (comments_open) notes_end.current?.scrollIntoView({ block: 'nearest' });
  }, [comments_open, item.comments.length]);

  const views: view[] = [
    'ref' as const,
    ...(item.edited ? ['edit' as const] : []),
    ...(is_published(item) ? ['post' as const] : []),
  ];
  const shown: view = views.includes(view) ? view : views[views.length - 1];
  const original = shown === 'post' ? item.posts.find((p) => p.url)?.url : shown === 'edit' ? '' : item.url;
  const outlet_name = new Map(outlets.map((o) => [o.id, o.name]));
  const active_platforms = item.posts.some((p) => p.url) ? item.posts.filter((p) => p.url).map((p) => p.platform) : item.targets;

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    set_sending(true);
    try {
      await on_act({ action: 'comment', id: item.id, text });
      set_draft('');
    } finally {
      set_sending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center gap-5 bg-black/95 px-0 backdrop-blur-md sm:px-6">
      <button type="button" aria-label="закрыть" onClick={on_close} className="absolute inset-0 hidden cursor-default sm:block" />

      <button
        type="button"
        onClick={on_prev}
        disabled={!has_prev}
        aria-label="предыдущая"
        className="relative z-10 hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition hover:bg-white/22 disabled:opacity-20 sm:flex"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {/* вертикальный бокс 9:16 как в новостях / Instagram Reels */}
      <div className="relative z-10 flex h-dvh w-full flex-col overflow-hidden bg-black sm:h-[min(94dvh,880px)] sm:w-auto sm:aspect-[9/16] sm:rounded-[26px] sm:shadow-2xl sm:ring-1 sm:ring-white/10">
        {/* медиа */}
        <div className="absolute inset-0 bg-black">
          <Stage item={item} view={shown} />
        </div>

        {/* верхняя панель */}
        <div className="pointer-events-none relative z-20 flex shrink-0 items-center justify-between gap-2 bg-gradient-to-b from-black/70 via-black/25 to-transparent px-3.5 pt-[calc(0.75rem+var(--safe-top))] pb-6 sm:pt-3.5">
          {views.length > 1 ? (
            <div className="pointer-events-auto flex rounded-full bg-black/45 p-0.5 text-[12px] backdrop-blur-sm">
              {views.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => set_view(v)}
                  className={`rounded-full px-2.5 py-1 transition-colors ${shown === v ? 'bg-white text-neutral-900' : 'text-white/75'}`}
                >
                  {v === 'ref' ? 'реф' : v === 'edit' ? 'монтаж' : 'пост'}
                </button>
              ))}
            </div>
          ) : (
            <span />
          )}
          <div className="pointer-events-auto flex items-center gap-1.5">
            {original ? (
              <a
                href={original}
                target="_blank"
                rel="noreferrer"
                aria-label="открыть оригинал"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path d="M14 5h5v5M19 5l-8 8M10 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
            ) : null}
            {on_delete ? (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('удалить карточку из плана?')) on_delete();
                }}
                aria-label="удалить"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm hover:bg-red-500/80"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            ) : null}
            <button
              type="button"
              onClick={on_close}
              aria-label="закрыть"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        {/* правая колонка в стиле Reels — только комментарии (заметки) */}
        <div className="pointer-events-none relative flex-1 min-h-0">
          <div className="pointer-events-auto absolute right-3 bottom-4 z-20 flex flex-col items-center gap-4 text-white">
            <button
              type="button"
              onClick={() => set_comments_open(true)}
              aria-label="заметки"
              className="flex flex-col items-center gap-1 transition-transform active:scale-90"
            >
              <svg
                width="30"
                height="30"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)]"
                aria-hidden
              >
                <path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z" />
              </svg>
              <span className="text-[12px] font-semibold tabular-nums drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)]">
                {item.comments.length}
              </span>
            </button>
          </div>
        </div>

        {/* нижний блок как в Instagram Reels: кто скинул реф + описание + площадки и теги */}
        <div className="pointer-events-none relative z-20 shrink-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pt-8 pb-[calc(1rem+var(--safe-bottom))] pr-16">
          <div className="mb-1.5 flex items-center gap-2">
            <Avatar name={item.by.name} admin={item.by.role === 'admin'} />
            <span className="text-[13px] font-bold tracking-tight text-white drop-shadow">
              {item.by.name || 'кто-то'}
            </span>
            <span className="text-[12px] text-white/60 drop-shadow">{ago(item.created_at)}</span>
          </div>
          {item.title && item.platform !== 'idea' ? (
            <p className="mb-2 line-clamp-2 text-[13px] leading-snug text-white/90 drop-shadow">{link_label(item)}</p>
          ) : null}
          {active_platforms.length || item.tags.length ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-white/80">
              {active_platforms.map((id) => (
                <span key={id} className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 backdrop-blur-sm">
                  <PlatformGlyph platform={id} size={11} />
                  {outlet_name.get(id) || id}
                </span>
              ))}
              {item.tags.map((t) => (
                <span key={t} className="rounded-full bg-white/12 px-2 py-0.5 backdrop-blur-sm">
                  #{t}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {/* шторка комментариев (заметок) — точно как в PromoStoryViewer */}
        {comments_open ? (
          <div className="absolute inset-0 z-30 flex flex-col justify-end bg-black/50 backdrop-blur-[2px]">
            <button type="button" aria-label="закрыть заметки" className="flex-1" onClick={() => set_comments_open(false)} />
            <div className="flex max-h-[72%] flex-col rounded-t-3xl border-t border-white/10 bg-neutral-950 text-white">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
                <p className="text-sm font-semibold">заметки ({item.comments.length})</p>
                <button
                  type="button"
                  onClick={() => set_comments_open(false)}
                  aria-label="закрыть"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto px-5 py-3">
                {item.comments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-white/45">пока нет заметок</p>
                ) : (
                  item.comments.map((c) => {
                    const mine = c.by.id === me.id;
                    return (
                      <div key={c.id} className="group flex gap-2.5">
                        <Avatar name={c.by.name} admin={c.by.role === 'admin'} />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-baseline gap-2">
                            <span className="text-xs font-semibold text-white/90">{c.by.name}</span>
                            <span className="text-[10px] text-white/40">{ago(c.at)}</span>
                            {mine || me.role === 'admin' ? (
                              <button
                                type="button"
                                onClick={() => void on_act({ action: 'uncomment', id: item.id, comment_id: c.id })}
                                className="text-[10px] text-white/35 opacity-0 transition-opacity hover:text-accent group-hover:opacity-100"
                              >
                                удалить
                              </button>
                            ) : null}
                          </div>
                          <p className="whitespace-pre-wrap break-words text-sm text-white/85">{c.text}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={notes_end} />
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
                className="flex items-center gap-2 border-t border-white/10 px-4 py-3 pb-[calc(0.75rem+var(--safe-bottom))]"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => set_draft(e.target.value)}
                  placeholder="написать заметку…"
                  className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2 text-sm text-white outline-none placeholder:text-white/40 focus:ring-1 focus:ring-white/30"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="shrink-0 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-neutral-900 disabled:opacity-40"
                >
                  отправить
                </button>
              </form>
            </div>
          </div>
        ) : null}
      </div>

      <button
        type="button"
        onClick={on_next}
        disabled={!has_next}
        aria-label="следующая"
        className="relative z-10 hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition hover:bg-white/22 disabled:opacity-20 sm:flex"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}
