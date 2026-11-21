import { default_menu_items } from '@/lib/menu-store';
import { get_demo_orders } from '@/lib/demo-orders-server';
import { orders_revision } from '@/lib/order-revision';
import { get_order_prep_alerts } from '@/lib/order-prep-alerts-server';
import { is_supabase_configured } from '@/lib/supabase/config';
import { create_service_client } from '@/lib/supabase/service';
import { read_published_menu } from '@/lib/menu-catalog-server';
import { DEFAULT_PREP_MINUTES } from '@/lib/kitchen-queue';
import type { menu_item, order } from '@/lib/types';

async function with_prep_alerts(rows: order[]): Promise<order[]> {
  if (!rows.length) return rows;
  const alerts = await get_order_prep_alerts(rows.map((o) => o.id));
  if (!Object.keys(alerts).length) return rows;
  return rows.map((o) => (alerts[o.id]?.length ? { ...o, prep_alerts: alerts[o.id] } : o));
}

let menu_map_cache: { at: number; map: Map<string, menu_item> } | null = null;
let active_cache: { rev: string; rows: order[] } | null = null;

export async function load_menu_map(): Promise<Map<string, menu_item>> {
  if (menu_map_cache && Date.now() - menu_map_cache.at < 15_000) {
    return menu_map_cache.map;
  }

  const map = new Map<string, menu_item>();
  const published = await read_published_menu();
  const source = published?.items?.length ? published.items : default_menu_items;

  for (const item of source) {
    map.set(item.id, {
      ...item,
      prep_minutes:
        typeof item.prep_minutes === 'number' && item.prep_minutes > 0
          ? item.prep_minutes
          : DEFAULT_PREP_MINUTES,
    });
  }

  menu_map_cache = { at: Date.now(), map };
  return map;
}

export async function load_active_orders(): Promise<order[]> {
  const merged: order[] = [];
  const seen = new Set<string>();

  for (const o of await get_demo_orders(true)) {
    if (!seen.has(o.id)) {
      seen.add(o.id);
      merged.push({
        ...o,
        is_paid:
          Boolean(o.is_paid) ||
          o.payment_type === 'bonus' ||
          (o.payment_type === 'online' && Number(o.total_price) === 0),
      });
    }
  }

  if (is_supabase_configured()) {
    const rev = await orders_revision();
    let rows = rev && active_cache?.rev === rev ? active_cache.rows : null;
    if (!rows) {
      const supabase = create_service_client();
      const { data } = await supabase
        .from('orders')
        .select('*')
        .in('status', ['new', 'preparing', 'ready'])
        .order('pickup_time', { ascending: true });
      const fetched = (data as order[]) || [];
      const profile_map = new Map<string, { name?: string | null; phone?: string | null }>();
      const ids = [...new Set(fetched.map((o) => o.user_id).filter(Boolean))];
      if (ids.length) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, name, phone')
          .in('id', ids);
        for (const p of profiles || []) profile_map.set(p.id, p);
      }
      rows = fetched.map((o) => {
        const profile = profile_map.get(o.user_id);
        return {
          ...o,
          is_paid:
            Boolean(o.is_paid) ||
            o.payment_type === 'bonus' ||
            (o.payment_type === 'online' && Number(o.total_price) === 0),
          customer_name: (o.customer_name || profile?.name || '').trim() || 'гость',
          customer_phone: o.customer_phone || profile?.phone || null,
        };
      });
      if (rev) active_cache = { rev, rows };
    }

    for (const o of rows) {
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      merged.push(o);
    }
  }

  // для кухни — по времени выдачи; доска бариста пересортирует «новые сверху»
  const sorted = merged.sort(
    (a, b) => new Date(a.pickup_time).getTime() - new Date(b.pickup_time).getTime()
  );
  return with_prep_alerts(sorted);
}

