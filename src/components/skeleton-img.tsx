'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';

type props = {
  src: string;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  draggable?: boolean;
};

/** картинка на весь контейнер: пока грузится — серый мерцающий скелетон */
export default function SkeletonImg({ src, alt = '', className = '', style, draggable = false }: props) {
  const ref = useRef<HTMLImageElement>(null);
  const [loaded_src, set_loaded_src] = useState('');
  const loaded = loaded_src === src;

  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth > 0) set_loaded_src(src);
  }, [src]);

  return (
    <>
      {loaded ? null : <span className="skeleton absolute inset-0 z-0 block" aria-hidden />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={ref}
        src={src}
        alt={alt}
        draggable={draggable}
        decoding="async"
        onLoad={() => set_loaded_src(src)}
        onError={() => set_loaded_src(src)}
        className={`${className} transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        style={style}
      />
    </>
  );
}
