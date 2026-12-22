'use client';

import { createElement, useEffect, useState } from 'react';
import edit_pencil from '@/components/admin/edit-pencil';
import {
  default_news_ticker,
  get_news_ticker_settings,
  hydrate_news_ticker_from_server,
  subscribe_news_ticker_store,
  type news_ticker_settings,
} from '@/lib/news-ticker-store';

const ticker_repeat = 12;

type props = {
  edit_mode?: boolean;
  on_edit?: () => void;
  /** без page-shell — когда рядом второй блок на главной */
  embedded?: boolean;
};

function ticker_chunk(text: string) {
  return Array.from({ length: ticker_repeat }, (_, i) => (
    <span
      key={i}
      className="inline-flex shrink-0 items-center gap-4 pr-4 sm:gap-5 sm:pr-5"
    >
      <span>{text}</span>
      <span className="text-[11px] opacity-70" aria-hidden>
        ●
      </span>
    </span>
  ));
}

function ticker_copy({ text, hidden }: { text: string; hidden?: boolean }) {
  return (
    <span
      className="flex shrink-0 items-center whitespace-nowrap px-3 text-[13px] font-extrabold leading-9 sm:text-sm sm:leading-10"
      aria-hidden={hidden ? true : undefined}
    >
      {ticker_chunk(text)}
    </span>
  );
}

/** бегущая строка как у фарфора — над меню */
export default function NewsTicker({ edit_mode = false, on_edit, embedded = false }: props) {
  const [settings, set_settings] = useState<news_ticker_settings>(default_news_ticker);

  useEffect(() => {
    function reload() {
      set_settings(get_news_ticker_settings());
    }
    reload();
    void hydrate_news_ticker_from_server().then((next) => {
      set_settings(next);
    });
    return subscribe_news_ticker_store(reload);
  }, []);

  if (!settings.visible && !edit_mode) return null;

  const bar = (
    <div
      data-news-ticker
      className={`relative h-9 overflow-hidden rounded-[10px] sm:h-10 ${!settings.visible ? 'opacity-45' : ''}`}
      style={{ backgroundColor: settings.bg_color, color: settings.text_color }}
    >
      <div className="flex w-max flex-nowrap motion-reduce:animate-none animate-news-ticker hover:[animation-play-state:paused]">
        {ticker_copy({ text: settings.text })}
        {ticker_copy({ text: settings.text, hidden: true })}
      </div>
      {edit_mode && !settings.visible ? (
        <span className="pointer-events-none absolute left-2 top-1/2 z-20 -translate-y-1/2 rounded-full bg-neutral-900/80 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
          скрыто
        </span>
      ) : null}
      {edit_mode && on_edit
        ? createElement(edit_pencil, {
            label: 'править бегущую строку',
            onClick: on_edit,
            className: embedded
              ? 'absolute top-1 right-1 z-20'
              : 'absolute top-1 right-[calc(var(--page-gutter)+4px)] z-20',
          })
        : null}
    </div>
  );

  if (embedded) return bar;

  return <div className="page-shell relative pb-3 min-[1024px]:pb-4">{bar}</div>;
}
