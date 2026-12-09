import { read_json_store, write_json_store } from '@/lib/data-store';
import {
  merge_progress_rows,
  parse_remote_rows,
  type day_task_remote,
} from '@/lib/day-task-progress';

const store_key = 'day-task-progress';

type book = Record<string, Record<string, day_task_remote[]>>;

function day_ok(day: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day);
}

function spot_ok(spot_id: string) {
  return /^[a-zA-Z0-9_-]{1,80}$/.test(spot_id);
}

async function load(): Promise<book> {
  const raw = await read_json_store<book>(store_key, {});
  return raw && typeof raw === 'object' ? raw : {};
}

function prune(book: book, today: string) {
  const keep_from = new Date(`${today}T12:00:00+03:00`).getTime() - 21 * 86_400_000;
  for (const spot_id of Object.keys(book)) {
    const days = book[spot_id];
    if (!days || typeof days !== 'object') {
      delete book[spot_id];
      continue;
    }
    for (const day of Object.keys(days)) {
      const at = new Date(`${day}T12:00:00+03:00`).getTime();
      if (!day_ok(day) || !Number.isFinite(at) || at < keep_from) delete days[day];
    }
    if (!Object.keys(days).length) delete book[spot_id];
  }
}

export async function read_day_task_progress(spot_id: string, day: string): Promise<day_task_remote[]> {
  if (!spot_ok(spot_id) || !day_ok(day)) return [];
  const book = await load();
  return parse_remote_rows(book[spot_id]?.[day]);
}

export async function save_day_task_progress(spot_id: string, day: string, incoming: unknown) {
  if (!spot_ok(spot_id) || !day_ok(day)) return [] as day_task_remote[];
  const book = await load();
  const current = parse_remote_rows(book[spot_id]?.[day]);
  const merged = merge_progress_rows(current, parse_remote_rows(incoming));
  const spot = book[spot_id] && typeof book[spot_id] === 'object' ? book[spot_id] : {};
  spot[day] = merged;
  book[spot_id] = spot;
  prune(book, day);
  await write_json_store(store_key, book);
  return merged;
}
