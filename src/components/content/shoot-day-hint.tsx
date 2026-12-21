'use client';

import { useEffect, useState } from 'react';
import { long_fmt, utc, weekday_fmt } from '@/components/content/content-ui';

type props = {
  day: string;
  on_close: () => void;
  on_make: () => void;
};

/** простая зацикленная подсказка: нажми на дату — появится иконка съёмки */
export default function ShootDayHint({ day, on_close, on_make }: props) {
  const [step, set_step] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    const on_key = (e: KeyboardEvent) => e.key === 'Escape' && on_close();
    window.addEventListener('keydown', on_key);
    const id = window.setInterval(() => set_step((s) => ((s + 1) % 3) as 0 | 1 | 2), 1100);
    return () => {
      window.removeEventListener('keydown', on_key);
      window.clearInterval(id);
    };
  }, [on_close]);

  const date = utc(day);
  const tapping = step === 1;
  const active = step === 2;

  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center p-4 sm:items-center">
      <button type="button" aria-label="закрыть" onClick={on_close} className="absolute inset-0 bg-black/25" />
      <div className="relative w-full max-w-[340px] rounded-3xl bg-white p-5 shadow-2xl">
        <p className="text-[15px] font-semibold text-neutral-900">сначала выбери день съёмок</p>
        <p className="mt-1 text-[13px] leading-snug text-neutral-500">
          нажми на дату слева — она станет днём съёмок, и туда можно будет переносить ролики
        </p>

        {/* анимированная мини-строка календаря */}
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-page px-4 py-3.5">
          <div className="relative flex w-14 flex-col items-start gap-1 tabular-nums">
            <span
              className={`flex items-baseline gap-1 transition-transform duration-200 ${tapping ? 'scale-90' : 'scale-100'} ${
                active ? 'text-neutral-900' : 'text-neutral-600'
              }`}
            >
              <span className="text-[15px] font-semibold leading-none">{date.getUTCDate()}</span>
              <span className="text-[11px] leading-none">{weekday_fmt.format(date)}</span>
            </span>
            <span
              className={`flex items-center gap-1 text-[10px] leading-none text-accent transition-all duration-300 ${
                active ? 'translate-y-0 opacity-100' : '-translate-y-1 opacity-0'
              }`}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <circle cx="12" cy="12.5" r="3.5" />
              </svg>
              съёмка
            </span>

            {/* анимированный тап по дате */}
            <span
              className={`pointer-events-none absolute -top-1 left-2 h-7 w-7 rounded-full border-2 border-accent bg-accent/15 transition-all duration-300 ${
                tapping ? 'scale-100 opacity-100' : 'scale-50 opacity-0'
              }`}
            />
          </div>
          <div className="grid flex-1 grid-cols-3 gap-2">
            <span className="h-9 rounded-xl bg-black/[0.04]" />
            <span
              className={`h-9 rounded-xl transition-colors duration-300 ${
                active ? 'bg-accent/15 ring-1 ring-accent/40' : 'bg-black/[0.04]'
              }`}
            />
            <span className="h-9 rounded-xl bg-black/[0.04]" />
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={on_make}
            className="w-full rounded-2xl bg-neutral-900 py-2.5 text-[13px] font-medium text-white transition-opacity hover:opacity-90"
          >
            сделать {long_fmt.format(date)} днём съёмок
          </button>
          <button
            type="button"
            onClick={on_close}
            className="w-full rounded-2xl py-2 text-[13px] text-neutral-400 hover:text-neutral-700"
          >
            понятно
          </button>
        </div>
      </div>
    </div>
  );
}
