'use client';

import { useLayoutEffect, useRef } from 'react';

type props = {
  text: string;
  max?: number;
  min?: number;
  className?: string;
};

/** одна строка; размер шрифта подбирается под ширину родителя, лишнее — многоточием */
export default function FitText({ text, max = 15, min = 10, className = '' }: props) {
  const ref = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const fit = () => {
      let size = max;
      el.style.fontSize = `${size}px`;
      while (size > min && el.scrollWidth > el.clientWidth) {
        size -= 0.5;
        el.style.fontSize = `${size}px`;
      }
    };

    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, max, min]);

  return (
    <p
      ref={ref}
      title={text}
      className={`whitespace-nowrap overflow-hidden text-ellipsis leading-snug ${className}`}
    >
      {text}
    </p>
  );
}
