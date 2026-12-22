'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { can_optimize_image, optimized_image_url, optimized_src_set } from '@/lib/optimized-image';

const widths = [256, 384, 640, 828, 1080] as const;

type props = {
  src: string;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  draggable?: boolean;
  /** ширина на экране, чтобы браузер взял подходящий размер из srcset */
  sizes?: string;
};

/** картинка на весь контейнер: пока грузится — серый мерцающий скелетон */
export default function SkeletonImg({
  src,
  alt = '',
  className = '',
  style,
  draggable = false,
  sizes = '(max-width: 640px) 100vw, 640px',
}: props) {
  const ref = useRef<HTMLImageElement>(null);
  const [loaded_src, set_loaded_src] = useState('');
  /** оптимизатор не отдал картинку — грузим исходный файл */
  const [raw_src, set_raw_src] = useState('');
  const loaded = loaded_src === src;
  const optimize = raw_src !== src && can_optimize_image(src);
  const display_src = optimize ? optimized_image_url(src, widths[widths.length - 1]) : src;
  const src_set = optimize ? optimized_src_set(src, widths) : undefined;

  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth > 0) set_loaded_src(src);
  }, [src, display_src]);

  return (
    <>
      {loaded ? null : <span className="skeleton absolute inset-0 z-0 block" aria-hidden />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={ref}
        src={display_src}
        srcSet={src_set}
        sizes={src_set ? sizes : undefined}
        alt={alt}
        draggable={draggable}
        decoding="async"
        onLoad={() => set_loaded_src(src)}
        onError={() => {
          if (optimize) {
            set_raw_src(src);
            return;
          }
          set_loaded_src(src);
        }}
        className={`${className} transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        style={style}
      />
    </>
  );
}
