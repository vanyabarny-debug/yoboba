import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { session_cookie } from '@/lib/session';
import { is_supabase_configured } from '@/lib/supabase/config';
import { create_service_client } from '@/lib/supabase/service';
import { get_demo_orders } from '@/lib/demo-orders-server';
import { read_finance_state } from '@/lib/finance/finance-server';
import { read_published_menu } from '@/lib/menu-catalog-server';
import { upgrade_menu_store } from '@/lib/menu-store';
import { compute_store_rhythm } from '@/lib/customer-analytics';
import { retention_report, type retention_report as retention_stats } from '@/lib/guest-rank';
import { normalize_phone } from '@/lib/phone';
import { configured_unit_price } from '@/lib/product-details';
import { count_order_cups } from '@/lib/combo';
import { each_day, menu_price_for_size, writeoffs_money, type sales_cell } from '@/lib/finance/model';
import { get_transactions } from '@/lib/cash-server';
import { read_active_spots, read_spots } from '@/lib/spots-server';
import { spot_display } from '@/lib/spot-store';
import type { menu_item, order, order_item } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function is_admin() {
  const store = await cookies();
  return store.get(session_cookie)?.value === 'admin';
}

function parse_period(url: URL) {
  const from_q = url.searchParams.get('from') ?? '';
  const to_q = url.searchParams.get('to') ?? '';
  const month = url.searchParams.get('month') ?? '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(from_q) && /^\d{4}-\d{2}-\d{2}$/.test(to_q)) {
    const from = from_q <= to_q ? from_q : to_q;
    const to = from_q <= to_q ? to_q : from_q;
    const start = new Date(`${from}T00:00:00+03:00`);
    const end = new Date(`${to}T00:00:00+03:00`);
    end.setDate(end.getDate() + 1);
    return { start, end, from, to, month: to.slice(0, 7) };
  }
  if (/^\d{4}-\d{2}$/.test(month)) {
    const { start, end } = month_range(month);
    const today = moscow_ymd(new Date());
    const days_in = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
    const last = today.startsWith(month)
      ? `${month}-${String(Math.min(days_in, Number(today.slice(8)))).padStart(2, '0')}`
      : `${month}-${String(days_in).padStart(2, '0')}`;
    return { start, end, from: `${month}-01`, to: last, month };
  }
  return null;
}

function month_range(month: string) {
  const [y, m] = month.split('-').map(Number);
  const start = new Date(`${y}-${String(m).padStart(2, '0')}-01T00:00:00+03:00`);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  const end = new Date(`${next}-01T00:00:00+03:00`);
  return { start, end, year: y, month: m };
}

function moscow_ymd(d: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value;
  const mo = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${mo}-${day}`;
}

type unmatched_row = { menu_id: string; name: string; qty: number; revenue: number };

type tagged_order = order & { spot_id?: string | null };

/** карта order_id → spot_id из кассы (для старых заказов без колонки) */
async function cash_spot_by_order(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const txs = await get_transactions({});
    for (const t of txs) {
      if (!t.order_id || !t.spot_id) continue;
      if (!map.has(t.order_id)) map.set(t.order_id, t.spot_id);
    }
  } catch {
    /* касса недоступна — ок */
  }
  return map;
}

type identity_order = tagged_order & {
  user_id?: string | null;
  customer_phone?: string | null;
};

/** все не отменённые заказы: первый напиток может быть вне выбранного периода */
/** номер с профиля, если на самом заказе его нет — иначе гостя с картой не узнать */
async function profile_phones(user_ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const unique = [...new Set(user_ids.filter(Boolean))];
  if (!unique.length || !is_supabase_configured()) return map;
  const supabase = create_service_client();
  for (let i = 0; i < unique.length; i += 80) {
    const chunk = unique.slice(i, i + 80);
    const { data } = await supabase.from('profiles').select('id, phone').in('id', chunk);
    for (const row of data || []) {
      const phone = normalize_phone((row as { phone?: string | null }).phone);
      if (phone && row.id) map.set(row.id as string, phone);
    }
  }
  return map;
}

/** телефоны из карточек гостей. технический аккаунт кассы без номера не контакт */
async function crm_contact_keys(): Promise<string[]> {
  if (!is_supabase_configured()) return [];
  try {
    const supabase = create_service_client();
    const keys = new Set<string>();
    for (let from = 0; from < 8000; from += 500) {
      const { data, error } = await supabase
        .from('profiles')
        .select('phone')
        .range(from, from + 499);
      if (error || !data?.length) break;
      for (const row of data) {
        const phone = normalize_phone((row as { phone?: string | null }).phone);
        if (!phone) continue;
        const digits = phone.replace(/\D/g, '');
        if (digits.length >= 10) keys.add(`p:${digits.slice(-10)}`);
      }
      if (data.length < 500) break;
    }
    return [...keys];
  } catch {
    return [];
  }
}

async function load_identity_orders(): Promise<identity_order[]> {
  const out: identity_order[] = [];
  if (is_supabase_configured()) {
    const supabase = create_service_client();
    const page = 500;
    let columns = 'id, user_id, customer_phone, items, status, created_at, total_price, spot_id';
    let from = 0;
    while (from < 8000) {
      const { data, error } = await supabase
        .from('orders')
        .select(columns)
        .neq('status', 'cancelled')
        .order('created_at', { ascending: true })
        .range(from, from + page - 1);
      if (error) {
        if (from === 0 && /spot_id/i.test(error.message) && columns.includes('spot_id')) {
          columns = columns.replace(', spot_id', '');
          continue;
        }
        if (from === 0 && /total_price/i.test(error.message) && columns.includes('total_price')) {
          columns = columns.replace(', total_price', '');
          continue;
        }
        break;
      }
      const rows = (data as unknown as identity_order[]) || [];
      out.push(...rows);
      if (rows.length < page) break;
      from += page;
    }
  }
  for (const o of await get_demo_orders(false)) {
    if (o.status !== 'cancelled') out.push(o as identity_order);
  }
  return out;
}

function plain_drink_name(name: string) {
  return name
    .replace(/\d+\s*мл/gi, '')
    .replace(/холодн\w+|горяч\w+|со льдом/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function resolve_menu_line(
  item: { menu_id?: string; name?: string },
  by_id: Map<string, menu_item>,
  by_name: Map<string, menu_item[]>
) {
  const by_menu = item.menu_id ? by_id.get(item.menu_id) : undefined;
  if (by_menu) return by_menu;
  const hits = by_name.get(plain_drink_name(item.name || '')) || [];
  if (hits.length === 1) return hits[0];
  if (!hits.length) return undefined;
  const raw = (item.name || '').toLowerCase();
  if (/горяч/.test(raw)) return hits.find((row) => row.category === 'тёплые напитки') || hits[0];
  if (/холодн|лёд|лед/.test(raw)) return hits.find((row) => row.category === 'классика') || hits[0];
  return hits.find((row) => row.category === 'классика') || hits[0];
}

function resolve_order_spot(
  o: tagged_order,
  cash_map: Map<string, string>,
  fallback_spot_id: string | null
): string | null {
  const direct = (o.spot_id || '').trim();
  if (direct) return direct;
  const from_cash = cash_map.get(o.id);
  if (from_cash) return from_cash;
  return fallback_spot_id;
}

type analytics_flavor_row = {
  key: string;
  name: string;
  cups: number;
  revenue: number;
};

type sales_analytics = {
  avg_check: number;
  avg_cups_per_order: number;
  unique_customers: number;
  returned_customers_30d: number;
  returned_customers_30d_rate: number | null;
  flavors: analytics_flavor_row[];
  highlights: {
    taro: number;
    mango_marakuya: number;
    combos: number;
  };
  promo_taro_20: {
    orders: number;
    customers: number;
    customers_with_3_plus_orders: number;
  };
  writeoffs: {
    sum: number;
    count: number;
  };
};

function prev_day(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  const prev = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  prev.setUTCDate(prev.getUTCDate() - 1);
  return prev.toISOString().slice(0, 10);
}

function item_volume_key(item: { volume?: string; name?: string }) {
  return item.volume || /(\d{3})\s*мл/i.exec(item.name || '')?.[1] || null;
}

function item_list_price(item: order_item, menu_item?: menu_item) {
  if (Number(item.list_price) > 0) return Number(item.list_price);
  if (!menu_item) return 0;
  return configured_unit_price(menu_item, item_volume_key(item), 0);
}

function item_is_combo(item: order_item, menu_item?: menu_item) {
  return Boolean(menu_item?.combo) || menu_item?.category === 'комбо' || item.menu_id.startsWith('combo-');
}

function customer_identity_key(order: identity_order, phone_by_user: Map<string, string>) {
  const phone = normalize_phone(order.customer_phone) || (order.user_id ? phone_by_user.get(order.user_id) : null) || null;
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length >= 10) return `p:${digits.slice(-10)}`;
  if (order.user_id) return `u:${order.user_id}`;
  return null;
}

function order_has_sale_items(items: order_item[] = []) {
  return items.some((item) => item.kind !== 'staff' && (Number(item.quantity) || 0) > 0);
}

function build_sales_analytics(input: {
  orders: identity_order[];
  menu_by_id: Map<string, menu_item>;
  phone_by_user: Map<string, string>;
  start_ms: number;
  end_ms: number;
  orders_count: number;
  revenue_total: number;
  cups_total: number;
  writeoffs: { sum: number; count: number };
}): sales_analytics {
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
  const flavor_map = new Map<string, analytics_flavor_row>();
  const visits_by_customer = new Map<string, number[]>();
  const unique_customers = new Set<string>();
  const returned_customers = new Set<string>();
  const promo_customers = new Set<string>();
  let promo_orders = 0;
  let combos = 0;

  const add_flavor = (name: string, cups: number, revenue: number) => {
    const clean = (name || '').trim();
    if (!clean || cups <= 0) return;
    const key = plain_drink_name(clean);
    const row = flavor_map.get(key) || { key, name: clean, cups: 0, revenue: 0 };
    row.cups += cups;
    row.revenue += revenue;
    flavor_map.set(key, row);
  };

  const orders = [...input.orders].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  for (const order of orders) {
    const at = new Date(order.created_at).getTime();
    if (!Number.isFinite(at)) continue;
    const items = ((order.items as order_item[]) || []).filter(
      (item) => item.kind !== 'staff' && (Number(item.quantity) || 0) > 0
    );
    const customer_key = customer_identity_key(order, input.phone_by_user);
    const previous_visits = customer_key ? (visits_by_customer.get(customer_key) || []) : [];
    const in_period = at >= input.start_ms && at < input.end_ms;

    if (in_period && customer_key) {
      unique_customers.add(customer_key);
      if (previous_visits.some((visit_at) => at >= visit_at && at - visit_at <= THIRTY_DAYS_MS)) {
        returned_customers.add(customer_key);
      }
    }

    if (order_has_sale_items(items) && customer_key) {
      previous_visits.push(at);
      visits_by_customer.set(customer_key, previous_visits);
    }

    if (!in_period) continue;

    let taro_20 = false;
    for (const item of items) {
      const qty = Math.max(0, Number(item.quantity) || 0);
      if (!qty) continue;
      const menu_item = input.menu_by_id.get(item.menu_id);
      const line_revenue = Math.max(0, Number(item.price) || 0) * qty;
      const is_combo = item_is_combo(item, menu_item);
      if (is_combo) combos += qty;

      const normalized_name = plain_drink_name(menu_item?.name || item.name);
      const list_price = item_list_price(item, menu_item);
      const sold_price = Math.max(0, Number(item.price) || 0);
      const discount_pct = list_price > 0 ? ((list_price - sold_price) / list_price) * 100 : 0;
      if (normalized_name.includes('таро') && discount_pct >= 18 && discount_pct <= 22.5) {
        taro_20 = true;
      }

      const components = item.combo_components?.length ? item.combo_components : null;
      if (components?.length) {
        const total_component_qty = components.reduce(
          (sum, component) => sum + Math.max(1, Number(component.quantity) || 1),
          0
        );
        for (const component of components) {
          const component_qty = Math.max(1, Number(component.quantity) || 1) * qty;
          const share =
            total_component_qty > 0
              ? line_revenue * (Math.max(1, Number(component.quantity) || 1) / total_component_qty)
              : 0;
          const component_name =
            input.menu_by_id.get(component.menu_id)?.name || component.name || item.name;
          add_flavor(component_name, component_qty, share);
        }
        continue;
      }

      if (is_combo) continue;
      add_flavor(menu_item?.name || item.name, qty, line_revenue);
    }

    if (taro_20) {
      promo_orders += 1;
      if (customer_key) promo_customers.add(customer_key);
    }
  }

  const flavors = [...flavor_map.values()]
    .sort((a, b) => b.cups - a.cups || b.revenue - a.revenue || a.name.localeCompare(b.name, 'ru'))
    .map((row) => ({ ...row, revenue: Math.round(row.revenue) }));

  const highlight_count = (match: (key: string) => boolean) =>
    flavors.filter((row) => match(row.key)).reduce((sum, row) => sum + row.cups, 0);

  const promo_customers_with_3_plus_orders = [...promo_customers].filter(
    (key) => (visits_by_customer.get(key)?.length ?? 0) >= 3
  ).length;

  return {
    avg_check: input.orders_count > 0 ? Math.round(input.revenue_total / input.orders_count) : 0,
    avg_cups_per_order:
      input.orders_count > 0 ? Math.round((input.cups_total / input.orders_count) * 10) / 10 : 0,
    unique_customers: unique_customers.size,
    returned_customers_30d: returned_customers.size,
    returned_customers_30d_rate:
      unique_customers.size > 0
        ? Math.round((returned_customers.size / unique_customers.size) * 100)
        : null,
    flavors,
    highlights: {
      taro: highlight_count((key) => key.includes('таро')),
      mango_marakuya: highlight_count((key) => key.includes('манго') && key.includes('маракуй')),
      combos,
    },
    promo_taro_20: {
      orders: promo_orders,
      customers: promo_customers.size,
      customers_with_3_plus_orders: promo_customers_with_3_plus_orders,
    },
    writeoffs: input.writeoffs,
  };
}

/**
 * фактические продажи за период из заказов (сайт + касса),
 * разложенные по техкартам и размерам.
 * ?spot_id=xxx — одна точка; без параметра / all — все (сумма + среднее).
 */
export async function GET(request: Request) {
  if (!(await is_admin())) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }
  const url = new URL(request.url);
  const period = parse_period(url);
  if (!period) {
    return NextResponse.json({ error: 'укажите from и to (YYYY-MM-DD) или месяц YYYY-MM' }, { status: 400 });
  }
  const { start, end, from, to, month } = period;
  const spot_q = (url.searchParams.get('spot_id') || '').trim();
  const spot_filter = spot_q && spot_q !== 'all' ? spot_q : '';

  const [spots, active_spots, cash_map] = await Promise.all([
    read_spots(),
    read_active_spots(),
    cash_spot_by_order(),
  ]);
  /** одна активная точка → старые заказы без тега считаем её */
  const fallback_spot_id = active_spots.length === 1 ? active_spots[0].id : null;
  const spots_count = Math.max(1, active_spots.length);

  let orders: tagged_order[] = [];
  if (is_supabase_configured()) {
    const supabase = create_service_client();
    const query = supabase
      .from('orders')
      .select('id, items, status, created_at, total_price, spot_id, payment_type, is_paid, user_id, customer_phone')
      .gte('created_at', start.toISOString())
      .lt('created_at', end.toISOString())
      .neq('status', 'cancelled');
    const { data, error } = await query;
    if (error) {
      // колонки spot_id ещё нет — откат без неё
      if (/spot_id/i.test(error.message)) {
        const retry = await supabase
          .from('orders')
          .select('id, items, status, created_at, total_price, payment_type, is_paid, user_id, customer_phone')
          .gte('created_at', start.toISOString())
          .lt('created_at', end.toISOString())
          .neq('status', 'cancelled');
        if (retry.error) {
          return NextResponse.json({ error: retry.error.message }, { status: 500 });
        }
        orders = (retry.data as tagged_order[]) || [];
      } else {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    } else {
      orders = (data as tagged_order[]) || [];
    }
  }
  for (const o of await get_demo_orders(false)) {
    const t = new Date(o.created_at);
    if (t >= start && t < end && o.status !== 'cancelled') orders.push(o as tagged_order);
  }

  const tagged = orders.map((o) => ({
    ...o,
    spot_id: resolve_order_spot(o, cash_map, fallback_spot_id),
  }));

  const scoped = spot_filter
    ? tagged.filter((o) => o.spot_id === spot_filter)
    : tagged;

  const [state, stored_menu] = await Promise.all([read_finance_state(), read_published_menu()]);
  const menu: menu_item[] = upgrade_menu_store(stored_menu).items;
  const menu_by_id = new Map(menu.map((m) => [m.id, m]));
  const card_by_menu = new Map(
    state.techCards.filter((c) => c.menu_item_id).map((c) => [c.menu_item_id as string, c])
  );

  const sums: Record<string, Record<string, { revenue: number; qty: number }>> = {};
  const unmatched = new Map<string, unmatched_row>();
  const day_map = new Map<string, { revenue: number; orders: number; cups: number }>();
  const per_spot = new Map<string, { revenue: number; orders: number }>();
  let orders_count = 0;
  let revenue_total = 0;
  let cups_total = 0;
  const money = {
    cash: 0,
    card: 0,
    online: 0,
    bonus_orders: 0,
    /** сколько недобрали к цене меню: скидки кассира, студенческая, «продано за» */
    discount: 0,
    /** напитки себе: сколько стоили бы по меню и сколько заплатили */
    staff_list: 0,
    staff_paid: 0,
    unpaid: 0,
    unpaid_orders: 0,
    paid_orders: 0,
    identified_orders: 0,
  };
  const need_phone = scoped
    .filter((o) => !normalize_phone((o as identity_order).customer_phone) && (o as identity_order).user_id)
    .map((o) => (o as identity_order).user_id as string);
  const phone_by_user = await profile_phones(need_phone).catch(() => new Map<string, string>());

  for (const o of scoped) {
    orders_count += 1;
    const rev = Number(o.total_price) || 0;
    revenue_total += rev;
    const pay = o.payment_type;
    if (pay === 'bonus') money.bonus_orders += 1;
    else if (pay === 'card') money.card += rev;
    else if (pay === 'online') money.online += rev;
    else money.cash += rev;
    if (o.is_paid === false) {
      money.unpaid += rev;
      money.unpaid_orders += 1;
    } else if (rev > 0) {
      money.paid_orders += 1;
    }
    const io = o as identity_order;
    if (normalize_phone(io.customer_phone) || (io.user_id && phone_by_user.has(io.user_id))) {
      money.identified_orders += 1;
    }
    for (const raw of (o.items as order_item[]) ?? []) {
      const qty = Math.max(0, Number(raw.quantity) || 0);
      if (!qty) continue;
      const paid = Math.max(0, Number(raw.price) || 0);
      const item = menu_by_id.get(raw.menu_id);
      const list =
        Number(raw.list_price) > 0
          ? Number(raw.list_price)
          : item
            ? configured_unit_price(item, raw.volume || /(\d{3})\s*мл/i.exec(raw.name)?.[1] || null, 0)
            : paid;
      if (raw.kind === 'staff') {
        money.staff_list += list * qty;
        money.staff_paid += paid * qty;
      } else if (pay !== 'bonus') {
        money.discount += Math.max(0, list - paid) * qty;
      }
    }
    const cups = count_order_cups((o.items as order_item[]) ?? [], menu);
    cups_total += cups;
    const ymd = moscow_ymd(new Date(o.created_at));
    const bucket = day_map.get(ymd) ?? { revenue: 0, orders: 0, cups: 0 };
    bucket.revenue += rev;
    bucket.orders += 1;
    bucket.cups += cups;
    day_map.set(ymd, bucket);

    const sid = o.spot_id || '_unknown';
    const spot_bucket = per_spot.get(sid) ?? { revenue: 0, orders: 0 };
    spot_bucket.revenue += rev;
    spot_bucket.orders += 1;
    per_spot.set(sid, spot_bucket);

    for (const raw of (o.items as order_item[]) ?? []) {
      const qty = Number(raw.quantity) || 0;
      if (qty <= 0) continue;
      const price = Number(raw.price) || 0;
      const card = card_by_menu.get(raw.menu_id);
      if (!card) {
        const key = raw.menu_id || raw.name;
        const prev = unmatched.get(key) ?? { menu_id: raw.menu_id, name: raw.name, qty: 0, revenue: 0 };
        prev.qty += qty;
        prev.revenue += price * qty;
        unmatched.set(key, prev);
        continue;
      }
      const size_keys = Object.keys(card.sizes);
      let size = size_keys[0] ?? '1';
      const vol =
        (typeof (raw as { volume?: string }).volume === 'string' && (raw as { volume: string }).volume) ||
        /(\d{3})\s*мл/i.exec(raw.name)?.[1];
      if (vol && card.sizes[vol]) {
        size = vol;
      } else if (size_keys.length > 1) {
        const item = menu_by_id.get(raw.menu_id);
        if (item) {
          let best = size;
          let best_diff = Infinity;
          for (const k of size_keys) {
            const menu_price = menu_price_for_size(item, k);
            // себе раньше было −50%, сейчас себестоимость; размер всё равно из меню
            const diff = Math.min(Math.abs(menu_price - price), Math.abs(menu_price - price * 2));
            if (diff < best_diff) {
              best = k;
              best_diff = diff;
            }
          }
          size = best;
        }
      }
      if (!sums[card.id]) sums[card.id] = {};
      const cell = sums[card.id][size] ?? { revenue: 0, qty: 0 };
      cell.revenue += price * qty;
      cell.qty += qty;
      sums[card.id][size] = cell;
    }
  }

  const sales: Record<string, Record<string, sales_cell>> = {};
  for (const [tc, by_size] of Object.entries(sums)) {
    sales[tc] = {};
    for (const [size, cell] of Object.entries(by_size)) {
      sales[tc][size] = { qty: cell.qty, price: cell.qty ? Math.round(cell.revenue / cell.qty) : 0 };
    }
  }

  const by_day = each_day(from, to).map((d) => {
    const row = day_map.get(d);
    return {
      day: d,
      revenue: Math.round(row?.revenue ?? 0),
      orders: row?.orders ?? 0,
      cups: row?.cups ?? 0,
    };
  });

  const rhythm = compute_store_rhythm(
    scoped.map((o) => ({ created_at: o.created_at, total_price: Number(o.total_price) || 0 })),
    from,
    to
  );

  const spot_meta = spots.map((s) => ({
    id: s.id,
    label: spot_display(s) || s.id,
    city: s.city,
    address: s.address,
    is_active: s.is_active !== false,
  }));

  const by_spot = [...per_spot.entries()]
    .map(([id, row]) => {
      const meta = spot_meta.find((s) => s.id === id);
      return {
        spot_id: id === '_unknown' ? null : id,
        label: meta?.label || (id === '_unknown' ? 'без точки' : id),
        revenue: Math.round(row.revenue),
        orders: row.orders,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const avg_divisor = spot_filter ? 1 : spots_count;
  const avg_revenue = Math.round(revenue_total / avg_divisor);
  const avg_orders = Math.round((orders_count / avg_divisor) * 10) / 10;

  const selected = spot_filter ? spot_meta.find((s) => s.id === spot_filter) : null;
  const writeoffs_to = writeoffs_money(state, to);
  const writeoffs_before = from > '0000-00-00' ? writeoffs_money(state, prev_day(from)) : { sum: 0, count: 0 };
  const period_writeoffs = {
    sum: Math.max(0, writeoffs_to.sum - writeoffs_before.sum),
    count: Math.max(0, writeoffs_to.count - writeoffs_before.count),
  };

  let returns: retention_stats | null = null;
  let analytics: sales_analytics | null = null;
  try {
    const [identity, contacts] = await Promise.all([load_identity_orders(), crm_contact_keys()]);
    const phones = await profile_phones(
      identity
        .filter((o) => !normalize_phone(o.customer_phone) && o.user_id)
        .map((o) => o.user_id as string)
    );
    const as_of = new Date(Math.min(Date.now(), end.getTime() - 1));
    const scoped_identity = (spot_filter
      ? identity
          .map((o) => ({ ...o, spot_id: resolve_order_spot(o, cash_map, fallback_spot_id) }))
          .filter((o) => o.spot_id === spot_filter)
      : identity
    ).filter((o) => {
      const at = new Date(o.created_at).getTime();
      return Number.isFinite(at) && at <= as_of.getTime();
    });
    const menu_by_plain = new Map<string, menu_item[]>();
    for (const row of menu) {
      const key = plain_drink_name(row.name);
      const list = menu_by_plain.get(key) || [];
      list.push(row);
      menu_by_plain.set(key, list);
    }
    returns = retention_report(
      scoped_identity.map((o) => {
        const items = ((o.items as {
          quantity?: number;
          kind?: string;
          name?: string;
          menu_id?: string;
          price?: number;
          volume?: string;
        }[]) || []);
        let catalog = 0;
        let sold = 0;
        let known = false;
        const lines = items.map((item) => {
          const menu_item = resolve_menu_line(item, menu_by_id, menu_by_plain);
          const qty = Math.max(0, Number(item.quantity) || 0);
          const unit = Math.max(0, Number(item.price) || 0);
          if (item.kind !== 'staff' && qty > 0) {
            sold += unit * qty;
            if (menu_item) {
              known = true;
              const volume = item.volume || /(\d{3})\s*мл/i.exec(item.name || '')?.[1] || null;
              catalog += configured_unit_price(menu_item, volume, 0) * qty;
            }
          }
          return {
            quantity: item.quantity,
            kind: item.kind,
            name: item.name,
            category: menu_item?.category,
          };
        });
        const total_price = o.total_price == null ? null : Number(o.total_price) || 0;
        const gap = known ? Math.max(0, catalog - sold) : 0;
        const comp = total_price === 0 && sold > 0 ? Math.max(catalog, sold) : 0;
        return {
          created_at: o.created_at,
          status: o.status,
          items: lines,
          user_id: o.user_id ?? null,
          customer_phone:
            normalize_phone(o.customer_phone) ||
            (o.user_id ? phones.get(o.user_id) : null) ||
            null,
          total_price,
          discount_rub: Math.max(gap, comp),
        };
      }),
      as_of,
      contacts
    );
    analytics = build_sales_analytics({
      orders: scoped_identity,
      menu_by_id,
      phone_by_user: phones,
      start_ms: start.getTime(),
      end_ms: end.getTime(),
      orders_count,
      revenue_total,
      cups_total,
      writeoffs: period_writeoffs,
    });
  } catch {
    returns = null;
    analytics = null;
  }

  return NextResponse.json(
    {
      month,
      from,
      to,
      spot_id: spot_filter || null,
      spot_label: selected?.label || (spot_filter ? spot_filter : 'все точки'),
      spots_count,
      spots: spot_meta,
      orders: orders_count,
      revenue: Math.round(revenue_total),
      /** стаканы с разворотом комбо (не «1 комбо = 1 шт») */
      cups: cups_total,
      /** при «все» — среднее на точку; при одной — то же что revenue */
      avg_revenue_per_spot: avg_revenue,
      avg_orders_per_spot: avg_orders,
      by_spot,
      sales,
      by_day,
      rhythm,
      returns,
      analytics,
      money: Object.fromEntries(Object.entries(money).map(([k, v]) => [k, Math.round(v)])),
      unmatched: [...unmatched.values()].sort((a, b) => b.qty - a.qty),
    },
    { headers: { 'cache-control': 'private, no-store, max-age=0' } }
  );
}
