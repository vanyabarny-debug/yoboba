'use client';

import { createElement, useEffect, useState } from 'react';
import { type opening_task } from '@/lib/opening-checklist';
import circular_timer from '@/components/seller/circular-timer';
import { format_press_ms, press_elapsed_ms, type task_press } from '@/lib/task-press';

type props = {
  task: opening_task;
  press: task_press;
  on_open: () => void;
  /** смена кончилась, карточку не пробили — та же история, другой статус */
  missed?: boolean;
};

/** Цвет задачи открытия */
const opening_color = {
  bg: '#E8F5E9',
  fg: '#2E7D32',
  border: '#A5D6A7',
} as const;

function circle_wrap({ children, under }: { children?: React.ReactNode; under?: string | null }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-2 pb-2 pt-3">
      <div className="aspect-square w-[min(100%,68cqh)] shrink-0">{children}</div>
      <p
        className={`mt-1.5 max-w-[92%] truncate text-center text-[clamp(0.65rem,2.8cqw,0.82rem)] font-semibold leading-snug opacity-90 ${
          under ? '' : 'invisible'
        }`}
      >
        {under || '·'}
      </p>
    </div>
  );
}

function info_button({
  on_toggle,
  color,
}: {
  on_toggle: () => void;
  color: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        on_toggle();
      }}
      className="absolute right-1.5 top-1.5 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-white/80 text-base font-semibold leading-none backdrop-blur-sm active:scale-95"
      style={{ color }}
      aria-label="задача"
    >
      ?
    </button>
  );
}

export default function opening_task_card({ task, press, on_open, missed = false }: props) {
  const is_complete = task.completed_at != null || missed;
  const timing = !is_complete && (press.phase === 'timing' || press.phase === 'ask');
  const [now, set_now] = useState(() => Date.now());
  useEffect(() => {
    if (!timing) return;
    const id = window.setInterval(() => set_now(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [timing]);
  const elapsed = press_elapsed_ms(press, now);
  const timer_colors = {
    fill: '#ffffff',
    ring: opening_color.fg,
    text: opening_color.fg,
    track: opening_color.border,
  };
  const face = is_complete
    ? createElement(circular_timer, {
        progress: 1,
        label: missed ? '—' : '✓',
        tone: 'handout',
        colors: timer_colors,
        fill: true,
        disabled: true,
        on_click: on_open,
      })
    : timing
      ? createElement(circular_timer, {
          progress: Math.min(1, elapsed / (20 * 60_000)),
          label: format_press_ms(elapsed),
          sublabel: press.phase === 'ask' ? 'закончили?' : undefined,
          active: press.phase === 'timing',
          tone: 'handout',
          colors: timer_colors,
          fill: true,
          hero: true,
          on_click: on_open,
        })
      : (
          <button
            type="button"
            onClick={on_open}
            aria-label="задача"
            className="flex h-full w-full items-center justify-center rounded-full border-[5px] bg-white text-[2.6rem] font-semibold leading-none"
            style={{ borderColor: opening_color.fg, color: opening_color.fg }}
          >
            ?
          </button>
        );

  return (
    <article
      className={`relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border ${
        is_complete ? 'opacity-85' : ''
      }`}
      style={{
        backgroundColor: opening_color.bg,
        borderColor: opening_color.border,
        color: opening_color.fg,
        containerType: 'size',
      }}
    >
      {createElement(info_button, {
        on_toggle: on_open,
        color: opening_color.fg,
      })}
      {createElement(
        circle_wrap,
        { under: missed ? 'не пробил' : is_complete ? 'открытие ✓' : 'открытие' },
        face
      )}
    </article>
  );
}
