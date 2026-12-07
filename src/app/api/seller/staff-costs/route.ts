import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { session_cookie } from '@/lib/session';
import { read_published_menu } from '@/lib/menu-catalog-server';
import { upgrade_menu_store } from '@/lib/menu-store';
import { read_finance_state } from '@/lib/finance/finance-server';
import { staff_unit_costs } from '@/lib/finance/staff-cost';
import type { order_stock_item } from '@/lib/finance/model';

async function is_staff() {
  const store = await cookies();
  const role = store.get(session_cookie)?.value;
  return role === 'admin' || role === 'seller' || role === 'barista';
}

type cost_line = {
  menu_id: string;
  name?: string;
  volume?: string;
  price?: number;
  combo_components?: order_stock_item['combo_components'];
};

export async function POST(request: Request) {
  if (!(await is_staff())) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }

  let body: { items?: cost_line[]; spot_id?: string | null };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'неверные данные' }, { status: 400 });
  }

  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return NextResponse.json({ costs: [] as number[] });

  const spot_id = typeof body.spot_id === 'string' ? body.spot_id.trim() : null;
  try {
    const [finance, menu_store] = await Promise.all([
      read_finance_state(),
      read_published_menu(),
    ]);
    const menu = upgrade_menu_store(menu_store).items;
    const costs = staff_unit_costs(
      finance,
      items.map((row) => ({
        menu_id: String(row.menu_id || ''),
        name: row.name,
        volume: row.volume,
        price: Number(row.price) || 0,
        ...(row.combo_components?.length ? { combo_components: row.combo_components } : {}),
      })),
      menu,
      spot_id
    );
    return NextResponse.json({ costs });
  } catch (e) {
    console.error('staff-costs', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'не удалось посчитать себестоимость' }, { status: 500 });
  }
}
