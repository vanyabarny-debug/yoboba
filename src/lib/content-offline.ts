import type { content_author, content_item, content_outlet, inspo_item } from '@/lib/content-plan';
import { call } from '@/components/content/content-ui';

const CACHE_KEY = 'yo-content-board-v1';
const QUEUE_KEY = 'yo-content-queue-v1';

export type board_snapshot = {
  items: content_item[];
  outlets: content_outlet[];
  shoot_days: string[];
  pool: inspo_item[];
  me?: content_author | null;
  seen_at?: string;
};

export function load_board_cache(): board_snapshot | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as board_snapshot;
    if (!Array.isArray(parsed?.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function save_board_cache(data: board_snapshot) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    /* quota / private mode */
  }
}

export function read_queue(): Record<string, unknown>[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write_queue(list: Record<string, unknown>[]) {
  try {
    if (list.length === 0) localStorage.removeItem(QUEUE_KEY);
    else localStorage.setItem(QUEUE_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export function enqueue_mutation(body: Record<string, unknown>) {
  const list = read_queue();
  list.push(body);
  write_queue(list);
  return list.length;
}

function is_network_error(err: unknown) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  return err instanceof TypeError;
}

/** отправляет на сервер, а при отсутствии сети кладёт в локальную очередь */
export async function call_offline<T = Record<string, unknown>>(
  body: Record<string, unknown>
): Promise<{ queued: true; count: number } | { queued: false; data: T }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { queued: true, count: enqueue_mutation(body) };
  }
  try {
    const data = await call<T>(body);
    return { queued: false, data };
  } catch (err) {
    if (is_network_error(err)) {
      return { queued: true, count: enqueue_mutation(body) };
    }
    throw err;
  }
}

/** досылает накопленные офлайн-правки по порядку */
export async function flush_queue(): Promise<{ sent: number; left: number }> {
  const list = read_queue();
  if (!list.length) return { sent: 0, left: 0 };
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { sent: 0, left: list.length };

  let sent = 0;
  const rest: Record<string, unknown>[] = [];
  for (let i = 0; i < list.length; i++) {
    try {
      await call(list[i]);
      sent++;
    } catch (err) {
      if (is_network_error(err)) {
        rest.push(...list.slice(i));
        break;
      }
      /* ошибка валидации/удалённого элемента — пропускаем, чтобы не блокировать очередь */
    }
  }
  write_queue(rest);
  return { sent, left: rest.length };
}
