'use client';

import { createElement } from 'react';
import type { promo_banner } from '@/lib/types';
import { resolve_promo_title_layout } from '@/lib/promo-title-layout';
import PromoTitleOnImage from '@/components/promo-title-on-image';
import SkeletonImg from '@/components/skeleton-img';
import promo_image_vignette_layer from '@/components/promo-image-vignette';
import type { promo_title_layout } from '@/lib/promo-title-layout';
import type { promo_image_vignette } from '@/lib/promo-image-vignette';

type props = {
  promo: promo_banner;
  className?: string;
  interactive?: boolean;
  on_layout_change?: (layout: promo_title_layout) => void;
};

export function is_promo_video_url(url: string | null | undefined) {
  if (!url) return false;
  if (url.startsWith('data:video/')) return true;
  return /\.(mp4|webm|mov)(\?|#|$)/i.test(url);
}

/** картинка или видео акции на весь кадр + опциональный заголовок (без правки файлов) */
export default function promo_image_with_title({
  promo,
  className = '',
  interactive = false,
  on_layout_change,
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

  return (
    <div className={`relative size-full overflow-hidden ${className}`}>
      {is_video ? (
        <video
          src={promo.image_url}
          autoPlay
          muted
          loop
          playsInline
          className="absolute inset-0 size-full object-cover object-center select-none"
          style={img_style}
        />
      ) : (
        <SkeletonImg
          src={promo.image_url}
          className="absolute inset-0 size-full object-cover object-center select-none"
          style={img_style}
        />
      )}
      {createElement(promo_image_vignette_layer, { vignette: promo.image_vignette })}
      {!promo.title_in_image &&
        createElement(PromoTitleOnImage, {
          title: promo.title,
          layout,
          interactive,
          on_layout_change,
        })}
    </div>
  );
}
