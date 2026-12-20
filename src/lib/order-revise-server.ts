import { forget_cash_for_order, retitle_cash_for_order, set_cash_method_for_order } from '@/lib/cash-server';
import { delete_demo_order, get_demo_orders, update_demo_order } from '@/lib/demo-orders-server';
import {
  assert_order_stock,
  release_order_stock,
  replace_order_stock,
} from '@/lib/finance/order-stock';
import type { stock_actor } from '@/lib/finance/model';
import { forget_handed_order, replace_handed_snapshot } from '@/lib/handed-orders-server';
import { parse_combo_order_fields } from '@/lib/combo';
import { parse_prep_grams } from '@/lib/prep-grams';
import { parse_cheese_cap } from '@/lib/cheese-cap';
import { normalize_order_item_fields } from '@/lib/order-item-name';
import { format_order_number } from '@/lib/order-number';
import { record_order_audit } from '@/lib/order-audit-server';
import { forget_order_activity } from '@/lib/prep-stats-server';
import { clear_order_prep_alert } from '@/lib/order-prep-alerts-server';
import { clear_order_prep } from '@/lib/seller-prep-server';
import { is_supabase_configured } from '@/lib/supabase/config';
import { create_service_client } from '@/lib/supabase/service';
import type { order, order_item } from '@/lib/types';

const statuses = new Set<order['status']>(['new', 'preparing', 'ready', 'completed', 'cancelled']);

export function order_id_ok(id: string) {
  return /^[0-9a-f-]{36}$/i.test(id) || id.startsWith('demo-order');
}

export function parse_order_items(raw: unknown): { ok: true; items: order_item[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 40) {
    return { ok: false, error: 'в заказе нужна хотя бы одна позиция' };
  }
  const items: order_item[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') return { ok: false, error: 'неверная позиция' };
    const rec = row as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    if (!name || name.length > 120) return { ok: false, error: 'укажите название позиции' };
    const quantity = Number(rec.quantity);
    const price = Number(rec.price);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) {
      return { ok: false, error: 'количество — целое от 1 до 500' };
    }
    if (!Number.isInteger(price) || price < 0 || price > 100_000) {
      return { ok: false, error: 'цена — целое число от 0 до 100000' };
    }
    const menu_id = typeof rec.menu_id === 'string' ? rec.menu_id.trim() : '';
    const volume = typeof rec.volume === 'string' && /^\d+$/.test(rec.volume) ? rec.volume : undefined;
    const temp = rec.temp === 'cold' || rec.temp === 'hot' ? rec.temp : undefined;
    const kind = rec.kind === 'staff' || rec.kind === 'sale' ? rec.kind : undefined;
    const normalized = normalize_order_item_fields({ name, volume });
    const combo = parse_combo_order_fields(rec);
    const prep_grams = parse_prep_grams(rec.prep_grams);
    const cheese_cap = parse_cheese_cap(rec.cheese_cap);
    const list_raw = Math.round(Number(rec.list_price));
    const list_price = Number.isFinite(list_raw) && list_raw > price && list_raw <= 100_000 ? list_raw : 0;
    items.push({
      menu_id,
      name: normalized.name,
      price,
      ...(list_price ? { list_price } : {}),
      quantity,
      ...(normalized.volume ? { volume: normalized.volume } : {}),
      ...(temp ? { temp } : {}),
      ...(kind ? { kind } : {}),
      ...(prep_grams ? { prep_grams } : {}),
      ...(cheese_cap ? { cheese_cap } : {}),
      ...combo,
    });
  }
  return { ok: true, items };
}

function items_text(items: order_item[]) {
  return items
    .map((item) => {
      const vol = item.volume ? ` ${item.volume}мл` : '';
      const picks = item.combo_picks?.length
        ? ` (${item.combo_picks.join(', ')})`
        : '';
      const unit = `${item.price}₽`;
      return `${item.name}${vol}${picks} ×${item.quantity} по ${unit}`;
    })
    .join(', ');
}

function item_fingerprint(item: order_item) {
  const picks = (item.combo_picks || []).join('|');
  return [
    item.menu_id || '',
    item.name,
    item.volume || '',
    item.temp || '',
    item.kind || '',
    String(item.quantity),
    String(item.price),
    picks,
  ].join('\0');
}

function same_items(a: order_item[], b: order_item[]) {
  if (a.length !== b.length) return false;
  return a.every((item, i) => item_fingerprint(item) === item_fingerprint(b[i] || ({} as order_item)));
}

async function load_order(id: string): Promise<order | null> {
  if (id.startsWith('demo-order')) {
    const all = await get_demo_orders(false);
    return all.find((row) => row.id === id) || null;
  }
  if (!is_supabase_configured()) return null;
  const admin = create_service_client();
  const { data, error } = await admin.from('orders').select('*').eq('id', id).maybeSingle();
  if (error || !data) return null;
  return data as order;
}

/** заново списать заказ по текущим техкартам — после правки рецепта кассиром */
export async function resync_order_stock(
  id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!order_id_ok(id)) return { ok: false, error: 'заказ не найден' };
  const existing = await load_order(id);
  if (!existing) return { ok: false, error: 'заказ не найден' };
  if (existing.status === 'cancelled') return { ok: true };
  const stock_items = existing.items.filter((item) => item.menu_id);
  const result = await replace_order_stock({
    orderId: id,
    items: stock_items,
    keep: stock_items.length > 0,
    date: existing.created_at,
    kind: stock_items.every((item) => item.kind === 'staff') ? 'staff' : 'sale',
    spotId: existing.spot_id,
  });
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

async function sync_stock(
  id: string,
  items: order_item[],
  status: order['status'],
  date?: string,
  spotId?: string | null
) {
  const stock_items = items.filter((item) => item.menu_id);
  const result = await replace_order_stock({
    orderId: id,
    items: stock_items,
    keep: status !== 'cancelled' && stock_items.length > 0,
    date,
    kind: stock_items.every((item) => item.kind === 'staff') ? 'staff' : 'sale',
    spotId,
  });
  if (!result.ok) console.error('sync_stock', id, result.error);
}

export async function revise_order(input: {
  id: string;
  items: order_item[];
  status?: order['status'];
  actor: stock_actor;
}): Promise<
  | { ok: true; order: order }
  | { ok: false; error: string; status: number; shortages?: { materialId: string; name: string; need: number; have: number; stationId: string | null }[] }
> {
  if (!order_id_ok(input.id)) return { ok: false, error: 'заказ не найден', status: 400 };
  if (input.status && !statuses.has(input.status)) {
    return { ok: false, error: 'неверный статус', status: 400 };
  }

  const existing = await load_order(input.id);
  if (!existing) return { ok: false, error: 'заказ не найден', status: 404 };

  const next_status = input.status || existing.status;
  const total_price = input.items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  if (next_status !== 'cancelled' && input.items.some((item) => item.menu_id)) {
    const stock_ok = await assert_order_stock({
      items: input.items.filter((item) => item.menu_id),
      releaseOrderId: input.id,
      spotId: existing.spot_id,
    });
    if (!stock_ok.ok) {
      return {
        ok: false,
        error: stock_ok.error,
        status: 409,
        shortages: stock_ok.shortages,
      };
    }
  }

  const patch: Partial<order> = {
    items: input.items,
    total_price,
    status: next_status,
  };

  let updated: order | null = null;
  if (input.id.startsWith('demo-order')) {
    updated = await update_demo_order(input.id, patch);
  } else {
    if (!is_supabase_configured()) return { ok: false, error: 'supabase не настроен', status: 500 };
    const admin = create_service_client();
    const { data, error } = await admin
      .from('orders')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', input.id)
      .select('*')
      .single();
    if (error || !data) {
      return { ok: false, error: error?.message || 'не удалось сохранить заказ', status: 500 };
    }
    updated = data as order;
  }
  if (!updated) return { ok: false, error: 'заказ не найден', status: 404 };

  await sync_stock(input.id, input.items, updated.status, existing.created_at, existing.spot_id);
  await replace_handed_snapshot(updated);
  await retitle_cash_for_order(input.id, total_price, items_text(input.items));

  if (!same_items(existing.items || [], input.items) || existing.status !== next_status) {
    await record_order_audit({
      action: 'update',
      actor_id: input.actor.id,
      actor_name: input.actor.name,
      order_id: input.id,
      order_label: `№${format_order_number(existing)}`,
      before: items_text(existing.items || []),
      after: items_text(input.items),
      before_total: Number(existing.total_price) || 0,
      after_total: total_price,
    });
  }

  return { ok: true, order: updated };
}

export async function delete_order(input: {
  id: string;
  actor: stock_actor;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  if (!order_id_ok(input.id)) return { ok: false, error: 'заказ не найден', status: 400 };
  const existing = await load_order(input.id);
  if (!existing) return { ok: false, error: 'заказ не найден', status: 404 };

  await release_order_stock(input.id);
  await clear_order_prep_alert(input.id).catch(() => {});

  if (input.id.startsWith('demo-order')) {
    const removed = await delete_demo_order(input.id);
    if (!removed) return { ok: false, error: 'заказ не найден', status: 404 };
  } else {
    if (!is_supabase_configured()) return { ok: false, error: 'supabase не настроен', status: 500 };
    const admin = create_service_client();
    const { error } = await admin.from('orders').delete().eq('id', input.id);
    if (error) return { ok: false, error: error.message, status: 500 };
  }

  await forget_handed_order(input.id);
  await forget_cash_for_order(input.id);
  await forget_order_activity(input.id);
  await clear_order_prep(input.id).catch(() => {});

  await record_order_audit({
    action: 'delete',
    actor_id: input.actor.id,
    actor_name: input.actor.name,
    order_id: input.id,
    order_label: `№${format_order_number(existing)}`,
    before: items_text(existing.items || []),
    after: null,
    before_total: Number(existing.total_price) || 0,
    after_total: null,
  });

  return { ok: true };
}

const pay_label = { cash: 'наличные', card: 'карта' } as const;

/** смена нал ↔ безнал у продажи: заказ, касса и история правок */
export async function set_sale_payment(input: {
  id: string;
  payment: 'cash' | 'card';
  actor: stock_actor;
}): Promise<{ ok: true; payment: 'cash' | 'card' } | { ok: false; error: string; status: number }> {
  if (!order_id_ok(input.id)) return { ok: false, error: 'заказ не найден', status: 400 };
  const existing = await load_order(input.id);
  if (!existing) return { ok: false, error: 'заказ не найден', status: 404 };
  if (existing.status === 'cancelled') return { ok: false, error: 'заказ отменён', status: 400 };
  if (existing.payment_type === 'bonus') {
    return { ok: false, error: 'оплата бобаллами не меняется', status: 400 };
  }
  const current: 'cash' | 'card' = existing.payment_type === 'cash' ? 'cash' : 'card';
  if (current === input.payment) return { ok: true, payment: current };

  if (input.id.startsWith('demo-order')) {
    const updated = await update_demo_order(input.id, { payment_type: input.payment });
    if (!updated) return { ok: false, error: 'заказ не найден', status: 404 };
  } else {
    if (!is_supabase_configured()) return { ok: false, error: 'supabase не настроен', status: 500 };
    const admin = create_service_client();
    const { error } = await admin.from('orders').update({ payment_type: input.payment }).eq('id', input.id);
    if (error) return { ok: false, error: error.message, status: 500 };
  }

  await set_cash_method_for_order(input.id, input.payment);
  await record_order_audit({
    action: 'update',
    actor_id: input.actor.id,
    actor_name: input.actor.name,
    order_id: input.id,
    order_label: `№${format_order_number(existing)}`,
    before: `оплата: ${pay_label[current]}`,
    after: `оплата: ${pay_label[input.payment]}`,
    before_total: Number(existing.total_price) || 0,
    after_total: Number(existing.total_price) || 0,
  });
  return { ok: true, payment: input.payment };
}
