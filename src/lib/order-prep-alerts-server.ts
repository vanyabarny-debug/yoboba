import { read_durable_json, write_durable_json } from '@/lib/durable-json';

const store_key = 'order-prep-alerts';
const keep_ms = 7 * 24 * 60 * 60 * 1000;

export type order_prep_alert = {
  order_id: string;
  at: string;
  messages: string[];
};

async function read_all(): Promise<order_prep_alert[]> {
  const raw = await read_durable_json<unknown>(store_key, []);
  if (!Array.isArray(raw)) return [];
  const now = Date.now();
  return raw.filter((row): row is order_prep_alert => {
    if (!row || typeof row !== 'object') return false;
    const r = row as Partial<order_prep_alert>;
    if (typeof r.order_id !== 'string' || typeof r.at !== 'string' || !Array.isArray(r.messages)) return false;
    const t = new Date(r.at).getTime();
    return Number.isFinite(t) && now - t <= keep_ms;
  });
}

export async function save_order_prep_alert(order_id: string, messages: string[]) {
  const clean = messages.map((m) => m.trim()).filter(Boolean).slice(0, 8);
  if (!order_id || !clean.length) return;
  const rows = (await read_all()).filter((row) => row.order_id !== order_id);
  rows.unshift({ order_id, at: new Date().toISOString(), messages: clean });
  await write_durable_json(store_key, rows.slice(0, 400));
}

export async function get_order_prep_alerts(order_ids: string[]): Promise<Record<string, string[]>> {
  if (!order_ids.length) return {};
  const want = new Set(order_ids);
  const out: Record<string, string[]> = {};
  for (const row of await read_all()) {
    if (!want.has(row.order_id)) continue;
    out[row.order_id] = row.messages;
  }
  return out;
}

export async function clear_order_prep_alert(order_id: string) {
  if (!order_id) return;
  const rows = (await read_all()).filter((row) => row.order_id !== order_id);
  await write_durable_json(store_key, rows);
}
