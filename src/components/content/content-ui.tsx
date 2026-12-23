'use client';

import { useState } from 'react';
import { inspo_image, media_url, type content_item, type content_platform } from '@/lib/content-plan';

export const weekday_fmt = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', timeZone: 'UTC' });
export const month_fmt = new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'UTC' });
export const long_fmt = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export function utc(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function ago(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return '';
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'только что';
  if (min < 60) return `${min} мин`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} ч`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} д`;
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' });
}

export async function call<T = { item?: content_item }>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch('/api/content-plan', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || 'не сохранилось');
  return data;
}

export const platform_tint: Record<content_platform, string> = {
  instagram: 'bg-[linear-gradient(135deg,#7b3fe4_0%,#e1306c_55%,#ffb347_100%)]',
  tiktok: 'bg-neutral-950',
  youtube: 'bg-[#ff0033]',
  vk: 'bg-[#0077ff]',
  link: 'bg-neutral-200',
  idea: 'bg-[#fff3c4]',
  file: 'bg-neutral-800',
};

export function PlatformGlyph({ platform, size = 16 }: { platform: content_platform | string; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true } as const;
  if (platform === 'instagram') {
    return (
      <svg {...common} fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" />
      </svg>
    );
  }
  if (platform === 'tiktok') {
    return (
      <svg {...common} fill="currentColor">
        <path d="M15.6 3c.3 2.1 1.7 3.7 3.9 3.9v3a7 7 0 0 1-3.9-1.2v6.1a5.8 5.8 0 1 1-5.8-5.8c.3 0 .6 0 .9.1v3.1a2.8 2.8 0 1 0 1.9 2.6V3h3z" />
      </svg>
    );
  }
  if (platform === 'youtube' || platform === 'file') {
    return (
      <svg {...common} fill="currentColor">
        <path d="M9 7.5v9l7.5-4.5z" />
      </svg>
    );
  }
  if (platform === 'vk') {
    return (
      <svg {...common} fill="currentColor">
        <path d="M12.8 17.5c-5.6 0-8.8-3.9-9-10.3h2.8c.1 4.7 2.2 6.7 3.8 7.1V7.2h2.7v4.1c1.6-.2 3.2-2 3.8-4.1h2.6c-.4 2.5-2.3 4.3-3.6 5.1 1.3.6 3.4 2.3 4.2 5.2h-2.9c-.6-1.9-2.1-3.4-4.1-3.6v3.6h-.3z" />
      </svg>
    );
  }
  if (platform === 'idea') {
    return (
      <svg {...common} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
      </svg>
    );
  }
  return (
    <svg {...common} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  );
}

export function Thumb({ item, className = '' }: { item: content_item; className?: string }) {
  const [broken, set_broken] = useState(false);
  const image = item.media?.type.startsWith('image/') ? media_url(item.media) : item.thumb ? inspo_image(item.thumb) : '';
  if (image && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={image}
        alt=""
        loading="lazy"
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => set_broken(true)}
        className={`object-cover ${className}`}
      />
    );
  }
  if (item.media?.type.startsWith('video/')) {
    return (
      <video
        src={`${media_url(item.media)}#t=0.5`}
        muted
        playsInline
        preload="metadata"
        className={`object-cover bg-neutral-900 ${className}`}
      />
    );
  }
  return (
    <span
      className={`grid place-items-center ${platform_tint[item.platform]} ${
        item.platform === 'link' ? 'text-neutral-500' : item.platform === 'idea' ? 'text-amber-600' : 'text-white'
      } ${className}`}
    >
      <PlatformGlyph platform={item.platform} />
    </span>
  );
}

export function CheckDot({
  on,
  onClick,
  dark = false,
  label,
}: {
  on: boolean;
  onClick?: () => void;
  dark?: boolean;
  label?: string;
}) {
  return (
    <span
      role={onClick ? 'checkbox' : undefined}
      aria-checked={onClick ? on : undefined}
      aria-label={label}
      title={label}
      onClick={(e) => {
        if (!onClick) return;
        e.stopPropagation();
        onClick();
      }}
      className={`grid h-5 w-5 shrink-0 place-items-center rounded-full transition-colors ${
        on
          ? 'bg-emerald-500 text-white'
          : dark
            ? 'text-transparent ring-1 ring-inset ring-white/30'
            : 'bg-white/90 text-transparent ring-1 ring-inset ring-neutral-300'
      } ${onClick ? 'cursor-pointer' : ''}`}
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export function Avatar({ name, admin }: { name: string; admin?: boolean }) {
  return (
    <span
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold text-white ring-1 ring-white/30 ${
        admin ? 'bg-gradient-to-br from-[#FF424E] to-[#BE1224]' : 'bg-gradient-to-br from-[#7b3fe4] to-[#e1306c]'
      }`}
    >
      {(name.trim()[0] || '?').toUpperCase()}
    </span>
  );
}
