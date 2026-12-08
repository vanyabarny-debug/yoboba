'use client';

import { useEffect, useState } from 'react';
import { format_press_ms, press_elapsed_ms, type task_press } from '@/lib/task-press';

export default function TaskPressBar({
  press,
  busy,
  on_advance,
  on_decline,
  on_yes,
}: {
  press: task_press;
  busy: boolean;
  on_advance: () => void;
  on_decline: () => void;
  on_yes: () => void;
}) {
  const [now, set_now] = useState(() => Date.now());
  const timing = press.phase === 'timing' || press.phase === 'ask';

  useEffect(() => {
    if (!timing) return;
    const id = window.setInterval(() => set_now(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [timing]);

  if (press.phase === 'ask') {
    return (
      <div className="shrink-0 border-t border-neutral-100 px-6 pb-8 pt-4">
        <p className="text-center text-lg font-semibold">вы закончили?</p>
        <div className="mx-auto mt-4 flex w-full max-w-sm gap-3">
          <button
            type="button"
            onClick={on_decline}
            disabled={busy}
            className="h-14 flex-1 rounded-full border border-neutral-300 text-base disabled:opacity-50"
          >
            нет
          </button>
          <button
            type="button"
            onClick={on_yes}
            disabled={busy}
            className="h-14 flex-1 rounded-full bg-neutral-900 text-base text-white disabled:opacity-50"
          >
            {busy ? 'сохраняю…' : 'да'}
          </button>
        </div>
      </div>
    );
  }

  if (press.phase === 'timing') {
    return (
      <div className="flex shrink-0 justify-center px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={on_advance}
          aria-label="спросить, закончена ли задача"
          className="flex h-36 w-36 flex-col items-center justify-center rounded-full border-[6px] border-neutral-900 bg-white"
        >
          <span className="text-3xl font-semibold tabular-nums">{format_press_ms(press_elapsed_ms(press, now))}</span>
          <span className="mt-1 text-xs text-neutral-400">ещё раз</span>
        </button>
      </div>
    );
  }

  return (
    <div className="shrink-0 px-6 pb-8 pt-4">
      <button
        type="button"
        onClick={on_advance}
        className="mx-auto block h-14 w-full max-w-sm rounded-full bg-neutral-900 text-base text-white"
      >
        таймер
      </button>
    </div>
  );
}
