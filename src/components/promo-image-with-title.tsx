'use client';

import { createElement, useState, type CSSProperties, type RefObject } from 'react';
import type { promo_banner } from '@/lib/types';
import { resolve_promo_title_layout } from '@/lib/promo-title-layout';
import PromoTitleOnImage from '@/components/promo-title-on-image';
import SkeletonImg from '@/components/skeleton-img';
import promo_image_vignette_layer from '@/components/promo-image-vignette';
import type { promo_title_layout } from '@/lib/promo-title-layout';

type props = {
  promo: promo_banner;
  className?: string;
  interactive?: boolean;
  on_layout_change?: (layout: promo_title_layout) => void;
  /** preview — гифка-превью в ленте; player — полноценное видео в сторис */
  mode?: 'preview' | 'player';
  /** скрыть текстовый заголовок поверх кадра (например, в полноэкранном видео) */
  hide_title?: boolean;
  video_ref?: RefObject<HTMLVideoElement | null>;
  muted?: boolean;
  on_video_time?: (current: number, duration: number) => void;
  on_video_ended?: () => void;
};

export function is_promo_video_url(url: string | null | undefined) {
  if (!url) return false;
  if (url.startsWith('data:video/')) return true;
  return /\.(mp4|webm|mov)(\?|#|$)/i.test(url);
}

/** для загруженных видео /api/promo-media/<base>.mp4 → /api/promo-media/<base>.gif */
export function promo_video_preview_gif(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = /^(\/api\/promo-media\/[a-zA-Z0-9_-]+)\.(mp4|webm|mov)(\?.*)?$/i.exec(url);
  return m ? `${m[1]}.gif${m[3] ?? ''}` : null;
}

/** постер-кадр /api/promo-media/<base>.jpg */
export function promo_video_poster(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const m = /^(\/api\/promo-media\/[a-zA-Z0-9_-]+)\.(mp4|webm|mov)(\?.*)?$/i.exec(url);
  return m ? `${m[1]}.jpg${m[3] ?? ''}` : undefined;
}

/** гифка весит мегабайты: lazy не даёт React поставить её в preload, а до загрузки виден лёгкий постер */
function LazyGif({ src, style }: { src: string; style?: CSSProperties }) {
  const [loaded_src, set_loaded_src] = useState('');
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={() => set_loaded_src(src)}
      className={`absolute inset-0 size-full object-cover object-center select-none transition-opacity duration-300 ${
        loaded_src === src ? 'opacity-100' : 'opacity-0'
      }`}
      style={style}
    />
  );
}

/** картинка или видео акции на весь кадр + опциональный заголовок (без правки файлов) */
export default function promo_image_with_title({
  promo,
  className = '',
  interactive = false,
  on_layout_change,
  mode = 'preview',
  hide_title = false,
  video_ref,
  muted = true,
  on_video_time,
  on_video_ended,
}: props) {
  const layout = resolve_promo_title_layout(promo.title_layout);
  const crop = promo.image_crop;
  const img_style = crop
    ? {
        objectPosition: `${crop.x}% ${crop.y}%`,
        transform: crop.scale && crop.scale !== 1 ? `scale(${crop.scale})` : undefined,
        transformOrigin: `${crop.x}% ${crop.y}%`,
      }
    : undefined;
  const is_video = is_promo_video_url(promo.image_url);
  const preview_gif = is_video && mode === 'preview' ? promo_video_preview_gif(promo.image_url) : null;
  const poster = is_video ? promo_video_poster(promo.image_url) : undefined;
  const img_sizes = mode === 'preview' ? '(max-width: 640px) 40vw, 200px' : '(max-width: 640px) 100vw, 640px';

  return (
    <div className={`relative size-full overflow-hidden ${className}`}>
      {is_video && mode === 'player' ? (
        <video
          ref={video_ref}
          src={promo.image_url}
          poster={poster}
          autoPlay
          muted={muted}
          playsInline
          preload="auto"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration) && v.duration > 0) {
              on_video_time?.(v.currentTime, v.duration);
            }
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration) && v.duration > 0) {
              on_video_time?.(v.currentTime, v.duration);
            }
          }}
          onEnded={on_video_ended}
          className="absolute inset-0 size-full object-cover object-center select-none"
          style={img_style}
        />
      ) : preview_gif ? (
        <>
          {poster ? (
            <SkeletonImg
              src={poster}
              sizes={img_sizes}
              className="absolute inset-0 size-full object-cover object-center select-none"
              style={img_style}
            />
          ) : null}
          {createElement(LazyGif, { src: preview_gif, style: img_style })}
        </>
      ) : is_video ? (
        <video
          src={promo.image_url}
          poster={poster}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          className="absolute inset-0 size-full object-cover object-center select-none"
          style={img_style}
        />
      ) : (
        <SkeletonImg
          src={promo.image_url}
          sizes={img_sizes}
          className="absolute inset-0 size-full object-cover object-center select-none"
          style={img_style}
        />
      )}
      {createElement(promo_image_vignette_layer, { vignette: promo.image_vignette })}
      {!hide_title && !promo.title_in_image &&
        createElement(PromoTitleOnImage, {
          title: promo.title,
          layout,
          interactive,
          on_layout_change,
        })}
    </div>
  );
}
