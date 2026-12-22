'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { menu_item } from '@/lib/types';
import { is_custom_menu_photo } from '@/lib/menu-photo';
import {
  can_optimize_image,
  IMAGE_WIDTHS,
  optimized_image_url,
  optimized_src_set,
} from '@/lib/optimized-image';
import {
  resolve_menu_item_fallback_image_url,
  resolve_menu_item_image_url,
} from '@/lib/menu-store';

type props = {
  item: menu_item;
  className?: string;
  variant?: 'card' | 'thumb' | 'fill';
  /** cover обрезает; contain — целиком влезает */
  fit?: 'cover' | 'contain';
};

function is_unusable_src(src: string | null | undefined) {
  if (!src) return true;
  if (src.endsWith('.svg')) return true;
  return false;
}

const variant_widths = {
  thumb: IMAGE_WIDTHS.thumb,
  card: IMAGE_WIDTHS.card,
  fill: IMAGE_WIDTHS.wide,
} as const;

const variant_sizes = {
  thumb: '96px',
  card: '(max-width: 640px) 50vw, 240px',
  fill: '(max-width: 640px) 100vw, 640px',
} as const;

function skeleton({ className = '', fill = false }: { className?: string; fill?: boolean }) {
  return (
    <div
      className={`${fill ? 'h-full w-full' : 'aspect-square'} skeleton ${className}`}
      aria-hidden
    />
  );
}

function MenuImageInner({
  item,
  className = '',
  variant = 'card',
  fit = 'cover',
}: props) {
  const primary = useMemo(
    () => resolve_menu_item_image_url(item),
    [item.id, item.name, item.image_url]
  );
  const fallback = useMemo(
    () => resolve_menu_item_fallback_image_url(item),
    [item.id, item.name, item.image_url]
  );
  const [src, set_src] = useState(() => (is_unusable_src(primary) ? fallback : primary));
  const [failed, set_failed] = useState(() => is_unusable_src(src));
  const [loaded, set_loaded] = useState(false);
  /** оптимизатор не отдал картинку — грузим исходный файл */
  const [raw, set_raw] = useState(false);
  const img_ref = useRef<HTMLImageElement>(null);
  const fill = variant === 'fill';
  const object_fit = fit === 'contain' ? 'object-contain' : 'object-cover';

  const [src_for, set_src_for] = useState({ primary, fallback });
  if (src_for.primary !== primary || src_for.fallback !== fallback) {
    set_src_for({ primary, fallback });
    const next = is_unusable_src(primary) ? fallback : primary;
    set_src(next);
    set_failed(is_unusable_src(next));
    set_loaded(false);
    set_raw(false);
  }

  const widths = variant_widths[variant];
  const optimize = !raw && can_optimize_image(src);
  const display_src = src && optimize ? optimized_image_url(src, widths[widths.length - 1]) : src;
  const src_set = src && optimize ? optimized_src_set(src, widths) : undefined;

  // из кэша браузера load может прийти до onLoad — проверяем complete
  useEffect(() => {
    if (!display_src || failed) return;
    const el = img_ref.current;
    if (el && el.complete && el.naturalWidth > 0) {
      set_loaded(true);
    }
  }, [display_src, failed]);

  if (failed || !src) {
    return skeleton({ className, fill });
  }

  return (
    <div
      className={`relative overflow-hidden ${
        fit === 'contain' ? 'bg-transparent' : 'bg-white'
      } ${fill ? 'h-full w-full' : 'aspect-square'} ${className}`}
    >
      {!loaded && (
        <div className="skeleton absolute inset-0" aria-hidden />
      )}
      <img
        ref={img_ref}
        src={display_src ?? undefined}
        srcSet={src_set}
        sizes={src_set ? variant_sizes[variant] : undefined}
        alt={item.name}
        width={800}
        height={800}
        className={`absolute inset-0 h-full w-full ${object_fit} object-center transition-opacity duration-300 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
        loading={fill ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        onLoad={() => set_loaded(true)}
        onError={() => {
          if (optimize) {
            set_raw(true);
            set_loaded(false);
            return;
          }
          if (fallback && src !== fallback) {
            set_src(fallback);
            set_raw(false);
            set_loaded(false);
            return;
          }
          set_failed(true);
        }}
      />
      {is_custom_menu_photo(src) && variant !== 'thumb' && (
        <span className="sr-only">загруженное фото</span>
      )}
    </div>
  );
}

export default memo(MenuImageInner, (prev, next) => {
  return (
    prev.item.id === next.item.id &&
    prev.item.name === next.item.name &&
    prev.item.image_url === next.item.image_url &&
    prev.className === next.className &&
    prev.variant === next.variant &&
    prev.fit === next.fit
  );
});
