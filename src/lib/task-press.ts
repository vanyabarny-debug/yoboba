/** три нажатия карточки открытия и закрытия: задача → таймер → вопрос */

export type task_press_phase = 'new' | 'seen' | 'timing' | 'ask';

export type task_press = {
  phase: task_press_phase;
  started_at: number | null;
};

export const blank_task_press: task_press = { phase: 'new', started_at: null };

function storage_key(id: string) {
  return `yoboba:task-press:${id}`;
}

export function read_task_press(id: string): task_press {
  if (typeof window === 'undefined') return blank_task_press;
  try {
    const raw = sessionStorage.getItem(storage_key(id));
    if (!raw) return blank_task_press;
    const parsed = JSON.parse(raw) as Partial<task_press>;
    const phase = parsed.phase;
    if (phase !== 'new' && phase !== 'seen' && phase !== 'timing' && phase !== 'ask') return blank_task_press;
    return {
      phase,
      started_at: typeof parsed.started_at === 'number' ? parsed.started_at : null,
    };
  } catch {
    return blank_task_press;
  }
}

export function write_task_press(id: string, press: task_press) {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(storage_key(id), JSON.stringify(press));
}

export function advance_task_press(current: task_press, now = Date.now()): task_press {
  if (current.phase === 'new') return { phase: 'seen', started_at: null };
  if (current.phase === 'seen') return { phase: 'timing', started_at: current.started_at ?? now };
  if (current.phase === 'timing') return { phase: 'ask', started_at: current.started_at ?? now };
  return current;
}

export function decline_task_press(current: task_press): task_press {
  if (current.phase !== 'ask') return current;
  return { phase: 'timing', started_at: current.started_at };
}

export function format_press_ms(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export function press_elapsed_ms(press: task_press, now = Date.now()) {
  if ((press.phase !== 'timing' && press.phase !== 'ask') || !press.started_at) return 0;
  return Math.max(0, now - press.started_at);
}
