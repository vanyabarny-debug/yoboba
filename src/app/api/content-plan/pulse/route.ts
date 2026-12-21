import { NextResponse } from 'next/server';
import { iso_day, shift_day } from '@/lib/content-plan';
import { content_actor } from '@/lib/content-plan-server';
import { is_supabase_configured } from '@/lib/supabase/config';
import { create_service_client } from '@/lib/supabase/service';
import type { order_item } from '@/lib/types';

export const dynamic = 'force-dynamic';

type row = { created_at: string; items: order_item[] | null };

/** гости и напитки без денег — контенту важно, что пьют, а не сколько заработали */
export async function GET() {
  if (!(await content_actor())) return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  const today = iso_day(new Date());
  const from = shift_day(today, -55);
  const rows: row[] = [];
  if (is_supabase_configured()) {
    const supabase = create_service_client();
    for (let at = 0; at < 20_000; at += 1000) {
      const { data, error } = await supabase
        .from('orders')
        .select('created_at, items')
        .gte('created_at', new Date(`${from}T00:00:00+03:00`).toISOString())
        .neq('status', 'cancelled')
        .order('created_at', { ascending: true })
        .range(at, at + 999);
      if (error || !data?.length) break;
      rows.push(...(data as row[]));
      if (data.length < 1000) break;
    }
  }

  const by_day = new Map<string, number>();
  const now_drinks = new Map<string, { id: string; name: string; cups: number }>();
  const prev_drinks = new Map<string, number>();
  const split = shift_day(today, -27);
  for (const order of rows) {
    const items = (order.items || []).filter((i) => i.kind !== 'staff');
    if (!items.length) continue;
    const day = iso_day(new Date(order.created_at));
    by_day.set(day, (by_day.get(day) ?? 0) + 1);
    for (const item of items) {
      const cups = Number(item.quantity) || 1;
      const key = item.menu_id || item.name;
      if (day >= split) {
        const hit = now_drinks.get(key) ?? { id: item.menu_id, name: item.name, cups: 0 };
        hit.cups += cups;
        now_drinks.set(key, hit);
      } else {
        prev_drinks.set(key, (prev_drinks.get(key) ?? 0) + cups);
      }
    }
  }

  const days: { day: string; orders: number }[] = [];
  for (let d = from; d <= today; d = shift_day(d, 1)) days.push({ day: d, orders: by_day.get(d) ?? 0 });

  const drinks = [...now_drinks.entries()]
    .map(([key, d]) => ({ ...d, prev: prev_drinks.get(key) ?? 0 }))
    .sort((a, b) => b.cups - a.cups)
    .slice(0, 10);

  return NextResponse.json({ days, drinks }, { headers: { 'cache-control': 'private, max-age=300' } });
}
