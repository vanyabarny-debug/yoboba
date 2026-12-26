import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { session_cookie } from '@/lib/session';
import { calc_order_bonus } from '@/lib/cart-summary';
import { create_fake_order_from_items, update_demo_order } from '@/lib/demo-orders-server';
import { load_menu_map } from '@/lib/kitchen-server';
import { normalize_order_item_fields } from '@/lib/order-item-name';
import { parse_combo_order_fields } from '@/lib/combo';
import { allocate_daily_order_number, moscow_today_iso } from '@/lib/order-number';
import { normalize_phone } from '@/lib/phone';
import { is_supabase_configured } from '@/lib/supabase/config';
import { create_service_client } from '@/lib/supabase/service';
import { clear_order_prep } from '@/lib/seller-prep-server';
import type { order, order_item } from '@/lib/types';
import { parse_prep_grams } from '@/lib/prep-grams';
import { parse_cheese_cap } from '@/lib/cheese-cap';
import { guest_line_price } from '@/lib/student-discount';
import { current_frost_discount } from '@/lib/frost-server';
import { discounted_unit, parse_discount } from '@/lib/pos-pricing';
import {
  assert_order_stock,
  record_order_stock,
  release_order_stock,
} from '@/lib/finance/order-stock';
import { bind_spot } from '@/lib/finance/model';
import { read_finance_state } from '@/lib/finance/finance-server';
import { staff_unit_cost } from '@/lib/finance/staff-cost';
import { read_published_menu } from '@/lib/menu-catalog-server';
import { upgrade_menu_store } from '@/lib/menu-store';
import {
  read_student_status,
  set_student_verified,
  staff_actor_name,
} from '@/lib/student-server';
import { guest_level } from '@/lib/guest-rank';
import { find_staff_for_profile, staff_mark_of } from '@/lib/staff-link-server';
import type { guest_purchases } from '@/lib/types';

function purchases_from_orders(
  rows: {
    created_at: string;
    status: string;
    items: { quantity?: number; kind?: string; menu_id?: string; category?: string }[];
  }[]
): guest_purchases {
  const sale = rows.filter((row) =>
    (row.items || []).some((item) => item.kind !== 'staff')
  );
  const by_menu: Record<string, number> = {};
  const by_category: Record<string, number> = {};
  const cups = sale.reduce(
    (sum, row) =>
      sum +
      (row.items || []).reduce((n, item) => {
        if (item.kind === 'staff') return n;
        const qty = Math.max(0, Number(item.quantity) || 0);
        if (item.menu_id) by_menu[item.menu_id] = (by_menu[item.menu_id] ?? 0) + qty;
        if (item.category) {
          const cat = item.category.trim().toLowerCase();
          if (cat) by_category[cat] = (by_category[cat] ?? 0) + qty;
        }
        return n + qty;
      }, 0),
    0
  );
  const times = sale
    .map((row) => new Date(row.created_at).getTime())
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  const first = times[0] ?? null;
  const last = times[times.length - 1] ?? null;
  const days = (t: number | null) =>
    t == null ? 0 : Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
  return {
    orders: sale.length,
    cups,
    first_at: first ? new Date(first).toISOString() : null,
    last_at: last ? new Date(last).toISOString() : null,
    days_since_first: days(first),
    days_since_last: days(last),
    by_menu,
    by_category,
  };
}

async function is_staff() {
  const store = await cookies();
  const role = store.get(session_cookie)?.value;
  return role === 'admin' || role === 'seller';
}

async function find_profile_by_phone(phone: string) {
  if (!is_supabase_configured()) return null;
  const admin = create_service_client();
  const full = await admin
    .from('profiles')
    .select(
      'id, name, phone, bonus_balance, student_claimed, student_verified, student_verified_at, student_verified_by, student_expires_at'
    )
    .eq('phone', phone)
    .maybeSingle();
  const data = full.error
    ? (
        await admin
          .from('profiles')
          .select('id, name, phone, bonus_balance')
          .eq('phone', phone)
          .maybeSingle()
      ).data
    : full.data;
  return data as {
    id: string;
    name: string | null;
    phone: string | null;
    bonus_balance: number | null;
    student_claimed?: boolean | null;
    student_verified?: boolean | null;
    student_verified_at?: string | null;
    student_verified_by?: string | null;
  } | null;
}

async function orders_for_guest(user_id: string | null, phone: string | null) {
  if (!is_supabase_configured()) return [];
  const admin = create_service_client();
  const select = 'id, created_at, status, items';
  const rows: { id: string; created_at: string; status: string; items: { quantity?: number; kind?: string }[] }[] = [];
  if (user_id) {
    const { data, error } = await admin
      .from('orders')
      .select(select)
      .eq('user_id', user_id)
      .neq('status', 'cancelled')
      .limit(400);
    if (!error && data) rows.push(...(data as typeof rows));
  }
  if (phone) {
    const { data, error } = await admin
      .from('orders')
      .select(select)
      .eq('customer_phone', phone)
      .neq('status', 'cancelled')
      .limit(200);
    if (!error && data) {
      const seen = new Set(rows.map((row) => row.id));
      for (const row of data as typeof rows) {
        if (!seen.has(row.id)) rows.push(row);
      }
    }
  }
  return rows.map((row) => ({
    created_at: row.created_at,
    status: row.status,
    items: row.items || [],
  }));
}

async function level_for_guest(user_id: string | null, phone: string | null) {
  try {
    const level = guest_level(await orders_for_guest(user_id, phone));
    return {
      rank: level.rank,
      type_name: level.type_name,
      color: level.color,
      weight: level.weight,
      who: level.who,
      rush: level.rush,
      cooling: level.cooling,
      fresh: level.fresh,
      days_since: level.days_since,
    };
  } catch {
    return null;
  }
}

async function customer_payload(profile: {
  id: string;
  name: string | null;
  phone: string | null;
  bonus_balance: number | null;
  student_claimed?: boolean | null;
  student_verified?: boolean | null;
  student_verified_at?: string | null;
  student_verified_by?: string | null;
}) {
  const { is_student_discount_active } = await import('@/lib/student-discount');
  const student = await read_student_status({ user_id: profile.id, phone: profile.phone });
  const merged = {
    student_claimed: student.student_claimed || profile.student_claimed === true,
    student_verified: student.student_verified || profile.student_verified === true,
    student_verified_at: student.student_verified_at || profile.student_verified_at || null,
    student_verified_by: student.student_verified_by || profile.student_verified_by || null,
    student_expires_at: student.student_expires_at || null,
  };
  const history = await orders_for_guest(profile.id, profile.phone);
  let level = null;
  try {
    const row = guest_level(history);
    level = {
      rank: row.rank,
      type_name: row.type_name,
      color: row.color,
      weight: row.weight,
      who: row.who,
      rush: row.rush,
      cooling: row.cooling,
      fresh: row.fresh,
      days_since: row.days_since,
    };
  } catch {
    level = null;
  }
  const staff_row = await find_staff_for_profile({ user_id: profile.id, phone: profile.phone }).catch(() => null);
  return {
    id: profile.id,
    name: (profile.name || '').trim() || null,
    phone: profile.phone,
    bonus_balance: profile.bonus_balance ?? 0,
    ...merged,
    student_verified: is_student_discount_active(merged),
    level,
    purchases: purchases_from_orders(history),
    staff: staff_row ? staff_mark_of(staff_row) : null,
  };
}

const POS_WALKIN_EMAIL = 'walkin@yoboba.internal';
const WALKIN_STORE = 'pos-walkin-user';
let walkin_user: Promise<string> | null = null;

async function find_auth_user_by_email(
  admin: ReturnType<typeof create_service_client>,
  email: string
) {
  const target = email.toLowerCase();
  for (let page = 1; page <= 30; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return null;
    const hit = (data.users || []).find((u) => (u.email || '').toLowerCase() === target);
    if (hit) return hit.id;
    if ((data.users || []).length < 1000) break;
  }
  return null;
}

async function pos_guest_user_id(): Promise<string> {
  if (!walkin_user) {
    walkin_user = (async () => {
      const { read_json_store, write_json_store } = await import('@/lib/data-store');
      const admin = create_service_client();
      const stored = await read_json_store<string | null>(WALKIN_STORE, null);
      if (stored) {
        try {
          const { data: known } = await admin.auth.admin.getUserById(stored);
          const known_email = (known?.user?.email || '').toLowerCase();
          if (known_email === POS_WALKIN_EMAIL) return stored;
        } catch {
          /* сохранённый id битый — ищем аккаунт кассы по почте */
        }
      }

      const created = await admin.auth.admin.createUser({
        email: POS_WALKIN_EMAIL,
        email_confirm: true,
        user_metadata: { name: 'гость' },
      });
      let uid = created.data?.user?.id || '';
      if (!uid && /already|registered|exists|duplicate/i.test(created.error?.message || '')) {
        uid = (await find_auth_user_by_email(admin, POS_WALKIN_EMAIL)) || '';
      }
      if (!uid) throw new Error(created.error?.message || 'не удалось создать гостя точки');
      const { data: profile } = await admin.from('profiles').select('id').eq('id', uid).maybeSingle();
      if (!profile) {
        await admin.from('profiles').insert({
          id: uid,
          name: 'гость',
          phone: null,
          bonus_balance: 0,
          role: 'user',
          updated_at: new Date().toISOString(),
        });
      }
      await write_json_store(WALKIN_STORE, uid).catch(() => {});
      return uid;
    })().catch((e) => {
      walkin_user = null;
      throw e;
    });
  }
  return walkin_user;
}

async function resolve_walk_in_user_id(
  customer_name: string,
  customer_phone: string | null
): Promise<{ user_id: string; bonus_earned_base: boolean }> {
  if (customer_phone) {
    const existing = await find_profile_by_phone(customer_phone);
    if (existing) return { user_id: existing.id, bonus_earned_base: true };

    const admin = create_service_client();
    const email = `walkin-${crypto.randomUUID()}@yoboba.internal`;
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: {
        name: customer_name,
        phone: customer_phone,
      },
    });

    if (error || !created.user) {
      throw new Error(error?.message || 'не удалось создать гостя точки');
    }

    const user_id = created.user.id;
    const { error: profile_err } = await admin.from('profiles').upsert(
      {
        id: user_id,
        name: customer_name,
        phone: customer_phone,
        bonus_balance: 0,
        role: 'user',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (profile_err) {
      const existing_phone = await find_profile_by_phone(customer_phone);
      if (existing_phone) {
        await admin.auth.admin.deleteUser(user_id).catch(() => {});
        return { user_id: existing_phone.id, bonus_earned_base: true };
      }
      await admin.auth.admin.deleteUser(user_id).catch(() => {});
      throw new Error(`не удалось создать профиль гостя: ${profile_err.message}`);
    }

    return { user_id, bonus_earned_base: true };
  }

  return { user_id: await pos_guest_user_id(), bonus_earned_base: false };
}

export async function GET(request: Request) {
  if (!(await is_staff())) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }

  const url = new URL(request.url);
  if (url.searchParams.get('completed') === '1') {
    const day = url.searchParams.get('day') || moscow_today_iso();
    const { completed_orders_for_day } = await import('@/lib/cashier-sales-server');
    const { get_handed_orders } = await import('@/lib/handed-orders-server');
    const [from_orders, handed_snapshots] = await Promise.all([
      completed_orders_for_day(day),
      get_handed_orders({ shift_date: day }),
    ]);
    const by_id = new Map<string, order>();
    for (const order of from_orders) by_id.set(order.id, order);
    for (const order of handed_snapshots) {
      if (!by_id.has(order.id)) by_id.set(order.id, { ...order, status: 'completed' });
    }
    const completed = [...by_id.values()].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    return NextResponse.json({ orders: completed });
  }

  const raw_code = url.searchParams.get('code');
  if (raw_code) {
    const {
      parse_pickup_code_input,
      pickup_lookup_allowed,
      resolve_pickup_code,
    } = await import('@/lib/pickup-code-server');
    const code = parse_pickup_code_input(raw_code);
    if (!code) {
      return NextResponse.json({ customer: null, error: 'код должен быть из 6 цифр' }, { status: 400 });
    }
    const rate_key = `seller-code:${(await cookies()).get(session_cookie)?.value || 'anon'}`;
    if (!pickup_lookup_allowed(rate_key)) {
      return NextResponse.json(
        { customer: null, error: 'слишком много попыток — подождите минуту' },
        { status: 429 }
      );
    }
    console.log('[pickup] seller lookup try', { raw: raw_code, code });
    const resolved = await resolve_pickup_code(code);
    if (!resolved) {
      const { pickup_code_miss_reason } = await import('@/lib/pickup-code-server');
      const reason = await pickup_code_miss_reason(code);
      console.error('[pickup] seller lookup miss', code, reason);
      return NextResponse.json({
        customer: null,
        code,
        error: reason,
      });
    }
    console.info(
      '[pickup] seller lookup ok',
      code,
      resolved.user_id,
      resolved.name,
      resolved.phone,
      resolved.bonus_balance
    );
    if (is_supabase_configured()) {
      const admin = create_service_client();
      const full = await admin
        .from('profiles')
        .select(
          'id, name, phone, bonus_balance, student_claimed, student_verified, student_verified_at, student_verified_by, student_expires_at'
        )
        .eq('id', resolved.user_id)
        .maybeSingle();
      const profile = full.error
        ? (
            await admin
              .from('profiles')
              .select('id, name, phone, bonus_balance')
              .eq('id', resolved.user_id)
              .maybeSingle()
          ).data
        : full.data;
      if (profile) {
        return NextResponse.json({
          phone: profile.phone,
          code,
          customer: await customer_payload(profile),
        });
      }
    }
    const student = await read_student_status({
      user_id: resolved.user_id,
      phone: resolved.phone,
    });
    return NextResponse.json({
      phone: resolved.phone,
      code,
      customer: {
        id: resolved.user_id,
        name: (resolved.name || '').trim() || null,
        phone: resolved.phone,
        bonus_balance: resolved.bonus_balance,
        ...student,
        level: await level_for_guest(resolved.user_id, resolved.phone),
      },
    });
  }

  const raw = url.searchParams.get('phone');
  const phone = normalize_phone(raw);
  const user_id = url.searchParams.get('user_id') || undefined;

  if (!phone && !user_id) {
    return NextResponse.json({ customer: null });
  }

  if (user_id && is_supabase_configured()) {
    const admin = create_service_client();
    const { data: by_id } = await admin
      .from('profiles')
      .select('id, name, phone, bonus_balance')
      .eq('id', user_id)
      .maybeSingle();
    if (by_id) {
      return NextResponse.json({
        phone: by_id.phone,
        customer: await customer_payload(by_id),
      });
    }
  }

  if (!phone) {
    return NextResponse.json({ customer: null });
  }

  const profile = await find_profile_by_phone(phone);
  if (profile) {
    return NextResponse.json({
      phone,
      customer: await customer_payload(profile),
    });
  }

  // демо-баланс только без supabase: иначе касса покажет цифру из локального файла
  const { get_demo_bonus } = await import('@/lib/demo-bonus-server');
  const demo = is_supabase_configured() ? null : await get_demo_bonus(phone);
  if (demo) {
    const student = await read_student_status({ phone });
    return NextResponse.json({
      phone,
      customer: {
        id: `demo-${phone}`,
        name: (demo.name || '').trim() || null,
        phone: demo.phone,
        bonus_balance: demo.bonus_balance,
        ...student,
        level: await level_for_guest(null, demo.phone),
      },
    });
  }

  return NextResponse.json({ customer: null, phone });
}

export async function POST(request: Request) {
  if (!(await is_staff())) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }

  const body = await request.json();
  const spot_id_raw = typeof body.spot_id === 'string' ? body.spot_id.trim() : '';
  const spot_id = spot_id_raw || null;
  const raw_items = body.items as order_item[] | undefined;
  if (!raw_items?.length) {
    return NextResponse.json({ error: 'корзина пуста' }, { status: 400 });
  }

  const menu = await load_menu_map();
  const pickup_code_raw = body.pickup_code as string | undefined;
  let customer_phone = normalize_phone(body.customer_phone as string | undefined);
  let pickup_code_used: string | null = null;
  let pickup_user_id: string | null = null;

  if (pickup_code_raw) {
    const { parse_pickup_code_input, resolve_pickup_code } = await import(
      '@/lib/pickup-code-server'
    );
    const code = parse_pickup_code_input(pickup_code_raw);
    if (!code) {
      return NextResponse.json({ error: 'код должен быть из 6 цифр' }, { status: 400 });
    }
    const resolved = await resolve_pickup_code(code);
    if (!resolved) {
      return NextResponse.json({ error: 'код не найден или устарел' }, { status: 400 });
    }
    pickup_code_used = code;
    pickup_user_id = resolved.user_id;
    if (!customer_phone && resolved.phone) {
      customer_phone = normalize_phone(resolved.phone);
    }
  }

  const raw_confirm_student = Boolean(body.confirm_student);
  let student_verified = false;
  const { is_student_discount_active } = await import('@/lib/student-discount');
  if (customer_phone) {
    let student = await read_student_status({ phone: customer_phone });
    if (raw_confirm_student && !is_student_discount_active(student)) {
      student = await set_student_verified({
        phone: customer_phone,
        verified: true,
        by: await staff_actor_name(),
      });
    }
    student_verified = is_student_discount_active(student);
  } else if (pickup_user_id) {
    let student = await read_student_status({ user_id: pickup_user_id });
    if (raw_confirm_student && !is_student_discount_active(student)) {
      student = await set_student_verified({
        user_id: pickup_user_id,
        verified: true,
        by: await staff_actor_name(),
      });
    }
    student_verified = is_student_discount_active(student);
  }

  const staff = Boolean(body.staff);
  const discount = staff ? null : parse_discount(body.discount);
  const frost_pct = staff ? 0 : await current_frost_discount();
  const items: order_item[] = await (async () => {
    const configured = raw_items.map((row) => {
      const m = menu.get(row.menu_id);
      const qty = Math.max(1, Math.round(Number(row.quantity) || 1));
      const configured_unit = Math.max(0, Math.round(Number(row.price) || m?.price || 0));
      const volume = typeof row.volume === 'string' && /^\d+$/.test(row.volume) ? row.volume : undefined;
      const normalized = normalize_order_item_fields({
        name: row.name || m?.name || 'напиток',
        volume,
      });
      const combo = parse_combo_order_fields(row);
      return {
        menu_id: row.menu_id,
        name: normalized.name,
        configured_unit,
        quantity: qty,
        volume: normalized.volume,
        category: m?.category,
        prep_grams: parse_prep_grams(row.prep_grams),
        cheese_cap: parse_cheese_cap(row.cheese_cap),
        ...combo,
      };
    });

    let staff_costs: number[] | null = null;
    if (staff) {
      try {
        const [finance, menu_store] = await Promise.all([
          read_finance_state(),
          read_published_menu(),
        ]);
        const menu_items = upgrade_menu_store(menu_store).items;
        const view = bind_spot(finance, spot_id);
        staff_costs = configured.map((c) =>
          staff_unit_cost(
            view,
            {
              menu_id: c.menu_id,
              name: c.name,
              volume: c.volume,
              price: c.configured_unit,
              ...(c.combo_components?.length ? { combo_components: c.combo_components } : {}),
            },
            menu_items
          )
        );
      } catch (e) {
        console.error('staff cost', e instanceof Error ? e.message : e);
        staff_costs = configured.map(() => 0);
      }
    }

    const lines = configured.map((c, i) => ({
      unit: staff
        ? staff_costs?.[i] ?? 0
        : guest_line_price(
            c.configured_unit,
            { category: c.category, menu_id: c.menu_id, name: c.name },
            student_verified,
            frost_pct
          ),
      qty: c.quantity,
    }));
    return configured.map((c, i) => {
      const price = discounted_unit(lines, i, discount, staff);
      return {
      menu_id: c.menu_id,
      name: c.name,
      price,
      ...(price < c.configured_unit ? { list_price: c.configured_unit } : {}),
      quantity: c.quantity,
      ...(c.volume ? { volume: c.volume } : {}),
      ...(c.combo_picks?.length ? { combo_picks: c.combo_picks } : {}),
      ...(c.combo_components?.length ? { combo_components: c.combo_components } : {}),
      ...(c.prep_grams ? { prep_grams: c.prep_grams } : {}),
      ...(c.cheese_cap ? { cheese_cap: c.cheese_cap } : {}),
      kind: staff ? ('staff' as const) : ('sale' as const),
      };
    });
  })();

  const total_price = items.reduce((s, i) => s + i.price * i.quantity, 0);
  const pickup_minutes = Math.max(5, Math.min(60, Number(body.pickup_minutes) || 10));
  let is_paid = Boolean(body.is_paid);
  let payment_type =
    (body.payment_type as 'cash' | 'card' | 'bonus' | 'online') || 'cash';
  const redeem_bonus = Boolean(body.redeem_bonus);
  const pickup_time =
    (body.pickup_time as string | undefined) ||
    new Date(Date.now() + pickup_minutes * 60_000).toISOString();

  let customer_name =
    (body.customer_name as string | undefined)?.trim() || 'гость точки';
  const staff_name =
    (body.staff_name as string | undefined)?.trim() || (body.seller_name as string | undefined)?.trim() || 'персонал';
  if (staff) customer_name = staff_name;
  let user_id: string | null = null;
  let bonus_earned = 0;
  let can_earn_bonus = false;
  let bonus_redeemed = 0;
  let bonus_balance: number | null = null;
  let final_total = total_price;
  const bonus_for_items = calc_order_bonus(
    items.map((i) => ({
      menu_id: i.menu_id,
      quantity: i.quantity,
      category: menu.get(i.menu_id)?.category,
    }))
  );

  if (customer_phone) {
    const profile = await find_profile_by_phone(customer_phone);
    if (profile) {
      user_id = profile.id;
      const profile_name = (profile.name || '').trim();
      if (profile_name) customer_name = profile_name;
      bonus_balance = profile.bonus_balance ?? 0;
    }
    // баллы копятся на телефон: и найденному гостю, и новому (профиль создадим ниже)
    can_earn_bonus = true;
    bonus_earned = bonus_for_items;
  } else if (pickup_user_id) {
    user_id = pickup_user_id;
    can_earn_bonus = true;
    bonus_earned = bonus_for_items;
    if (is_supabase_configured()) {
      const admin = create_service_client();
      const { data: by_id } = await admin
        .from('profiles')
        .select('id, name, phone, bonus_balance')
        .eq('id', pickup_user_id)
        .maybeSingle();
      if (by_id) {
        const profile_name = (by_id.name || '').trim();
        if (profile_name) customer_name = profile_name;
        bonus_balance = by_id.bonus_balance ?? 0;
        if (!customer_phone) customer_phone = normalize_phone(by_id.phone);
      }
    }
  }
  if (staff) {
    customer_name = staff_name;
    can_earn_bonus = false;
    bonus_earned = 0;
  }

  const {
    redeem_bonus_points,
    refund_bonus_points,
    earn_bonus_for_paid_order,
    ensure_demo_bonus_row,
  } = await import('@/lib/bonus-server');
  const { FREE_DRINK_BONUS_THRESHOLD } = await import('@/lib/cart-summary');
  const actor = await staff_actor_name();

  const stock_ok = await assert_order_stock({ items, spotId: spot_id });
  if (!stock_ok.ok) {
    return NextResponse.json(
      { error: stock_ok.error, shortages: stock_ok.shortages },
      { status: 409 }
    );
  }

  // если после списания заказ не создался — баллы возвращаем, а не теряем
  let redeemed_from_user: string | null = null;
  const refund_redeemed = async (why: string) => {
    if (!redeemed_from_user || bonus_redeemed <= 0) return;
    const back = await refund_bonus_points({
      user_id: redeemed_from_user,
      amount: bonus_redeemed,
      reason: `refund:${why}`,
      actor,
    });
    if (back.ok) bonus_balance = back.bonus_balance;
    redeemed_from_user = null;
  };

  if (redeem_bonus) {
    if (staff) {
      return NextResponse.json({ error: 'напиток персонала нельзя оплатить бобаллами' }, { status: 400 });
    }
    if (!customer_phone && !pickup_user_id) {
      return NextResponse.json(
        { error: 'нужен телефон или код гостя, чтобы списать бобаллы' },
        { status: 400 }
      );
    }
    if (!is_supabase_configured() && customer_phone) {
      await ensure_demo_bonus_row({
        phone: customer_phone,
        name: customer_name,
        seed: FREE_DRINK_BONUS_THRESHOLD,
      });
    }
    const result = await redeem_bonus_points({
      user_id: user_id || pickup_user_id,
      phone: customer_phone,
      amount: FREE_DRINK_BONUS_THRESHOLD,
      actor,
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, bonus_balance: result.bonus_balance },
        { status: result.status }
      );
    }
    bonus_redeemed = result.redeemed;
    bonus_balance = result.bonus_balance;
    if (is_supabase_configured()) {
      redeemed_from_user = result.customer.id;
      if (!user_id) user_id = result.customer.id;
    }
    final_total = 0;
    is_paid = true;
    payment_type = 'bonus';
    can_earn_bonus = false;
    bonus_earned = 0;
  }

  if (is_supabase_configured()) {
    try {
      const admin = create_service_client();
      if (!user_id) {
        const resolved = await resolve_walk_in_user_id(customer_name, customer_phone);
        user_id = resolved.user_id;
        can_earn_bonus = can_earn_bonus && resolved.bonus_earned_base;
      }

      const daily = await allocate_daily_order_number(admin);
      const payload = {
        user_id,
        items,
        total_price: final_total,
        payment_type: payment_type === 'bonus' ? 'online' : payment_type,
        is_paid,
        customer_name,
        customer_phone,
        pickup_time,
        status: 'new' as const,
        order_number: daily.order_number,
        order_day: daily.order_day,
        ...(spot_id ? { spot_id } : {}),
      };

      let { data, error } = await admin.from('orders').insert(payload).select('*').single();

      if (error && /spot_id/i.test(error.message) && spot_id) {
        const { spot_id: _drop, ...without_spot } = payload;
        const retry_spot = await admin.from('orders').insert(without_spot).select('*').single();
        data = retry_spot.data;
        error = retry_spot.error;
      }

      if (error && /is_paid|customer_name|customer_phone|payment_type/i.test(error.message)) {
        const retry = await admin
          .from('orders')
          .insert({
            user_id,
            items,
            total_price: final_total,
            payment_type: payment_type === 'bonus' ? 'online' : payment_type,
            pickup_time,
            status: 'new',
            order_number: daily.order_number,
            order_day: daily.order_day,
            ...(spot_id ? { spot_id } : {}),
          })
          .select('*')
          .single();
        data = retry.data;
        error = retry.error;
        if (error && /spot_id/i.test(error.message) && spot_id) {
          const retry2 = await admin
            .from('orders')
            .insert({
              user_id,
              items,
              total_price: final_total,
              payment_type: payment_type === 'bonus' ? 'online' : payment_type,
              pickup_time,
              status: 'new',
              order_number: daily.order_number,
              order_day: daily.order_day,
            })
            .select('*')
            .single();
          data = retry2.data;
          error = retry2.error;
        }
      }

      if (error || !data) {
        await refund_redeemed('order_insert_failed');
        return NextResponse.json(
          { error: error?.message || 'не удалось создать заказ', bonus_balance },
          { status: 500 }
        );
      }

      // бобаллы только если заказ уже оплачен (paid_now на кассе); иначе — в PATCH is_paid
      let earned_now = 0;
      if (can_earn_bonus && is_paid && user_id) {
        const earned = await earn_bonus_for_paid_order({
          order_id: String((data as { id?: string }).id || ''),
          user_id,
          customer_phone,
          customer_name,
          items: items.map((i) => ({
            menu_id: i.menu_id,
            quantity: i.quantity,
            category: menu.get(i.menu_id)?.category,
            kind: i.kind,
          })),
          payment_type,
          is_paid,
          staff,
          actor,
        });
        if (earned.earned > 0) {
          bonus_balance = earned.bonus_balance;
          earned_now = earned.earned;
        } else if (earned.error) {
          console.error('seller order: bonus earn failed', user_id, earned.error);
        }
      }

      // ждать списание: иначе удаление заказа раньше записи оставляет «хвост» на складе
      await record_order_stock({
        orderId: String((data as { id?: string }).id || ''),
        items,
        kind: staff ? 'staff' : 'sale',
        spotId: spot_id,
      });

      // сжигаем код только если заказ привязали по pickup-коду
      // (заказ по телефону раньше убивал QR на экране гостя)
      if (pickup_code_used && !staff) {
        const { invalidate_pickup_code } = await import('@/lib/pickup-code-server');
        await invalidate_pickup_code({
          code: pickup_code_used,
          user_id: user_id || pickup_user_id,
        });
      }

      return NextResponse.json({
        order: {
          ...data,
          customer_name,
          customer_phone,
          is_paid,
          payment_type,
          total_price: final_total,
        },
        bonus_earned: earned_now,
        bonus_redeemed,
        bonus_balance,
        bonus_warning:
          can_earn_bonus && is_paid && bonus_earned > 0 && !earned_now
            ? 'заказ создан, но бобаллы не начислились — проверьте гостя'
            : undefined,
      });
    } catch (e) {
      // supabase настроен — в демо-стор не уходим: баллы там не сохраняются
      const message = e instanceof Error ? e.message : 'не удалось создать заказ';
      await refund_redeemed('order_failed');
      console.error('seller order failed', message);
      return NextResponse.json({ error: message, bonus_balance }, { status: 500 });
    }
  }

  const order = await create_fake_order_from_items(items, pickup_minutes, pickup_time, {
    name: customer_name,
    phone: customer_phone || undefined,
    is_paid,
  });

  if (redeem_bonus) {
    await update_demo_order(order.id, {
      total_price: 0,
      payment_type: 'bonus',
      is_paid: true,
    });
    order.total_price = 0;
    order.payment_type = 'bonus';
    order.is_paid = true;
  }

  let earned_now = 0;
  if (can_earn_bonus && is_paid && customer_phone) {
    const earned = await earn_bonus_for_paid_order({
      order_id: order.id,
      user_id,
      customer_phone,
      customer_name,
      items: items.map((i) => ({
        menu_id: i.menu_id,
        quantity: i.quantity,
        category: menu.get(i.menu_id)?.category,
        kind: i.kind,
      })),
      payment_type,
      is_paid,
      staff,
      actor,
    });
    earned_now = earned.earned;
    if (typeof earned.bonus_balance === 'number') bonus_balance = earned.bonus_balance;
  }

  await record_order_stock({
    orderId: order.id,
    items,
    kind: staff ? 'staff' : 'sale',
    spotId: spot_id,
  });

  if (pickup_code_used && !staff) {
    const { invalidate_pickup_code } = await import('@/lib/pickup-code-server');
    await invalidate_pickup_code({
      code: pickup_code_used,
      user_id: user_id || pickup_user_id,
    });
  }

  return NextResponse.json({
    order,
    bonus_earned: staff ? 0 : earned_now,
    bonus_redeemed,
    bonus_balance,
  });
}

export async function PATCH(request: Request) {
  if (!(await is_staff())) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }

  const body = await request.json();
  const id = body.id as string | undefined;
  const patch = body.patch as Partial<order> | undefined;
  if (!id || !patch || typeof patch !== 'object') {
    return NextResponse.json({ error: 'неверные данные' }, { status: 400 });
  }

  if (id.startsWith('demo-order')) {
    const updated = await update_demo_order(id, patch);
    if (!updated) {
      return NextResponse.json({ error: 'заказ не найден' }, { status: 404 });
    }
    if (patch.status === 'completed') {
      await clear_order_prep(id);
    }
    if (patch.status === 'cancelled') {
      await release_order_stock(id);
      const { clear_order_prep_alert } = await import('@/lib/order-prep-alerts-server');
      await clear_order_prep_alert(id).catch(() => {});
    }

    let bonus_earned = 0;
    let bonus_balance: number | null = null;
    if (patch.is_paid) {
      const { earn_bonus_for_paid_order } = await import('@/lib/bonus-server');
      const earned = await earn_bonus_for_paid_order({
        order_id: updated.id,
        user_id: updated.user_id,
        customer_phone: updated.customer_phone,
        customer_name: updated.customer_name,
        items: (updated.items || []).map((i) => ({
          menu_id: i.menu_id,
          quantity: i.quantity,
          kind: i.kind,
        })),
        payment_type: updated.payment_type,
        is_paid: true,
        actor: await staff_actor_name(),
      });
      bonus_earned = earned.earned;
      bonus_balance = earned.bonus_balance;
    }

    return NextResponse.json({ order: updated, bonus_earned, bonus_balance });
  }

  if (!is_supabase_configured()) {
    return NextResponse.json({ error: 'supabase не настроен' }, { status: 500 });
  }

  const admin = create_service_client();
  const marking_paid = Boolean(patch.is_paid);
  let was_paid = false;
  if (marking_paid) {
    const { data: before } = await admin
      .from('orders')
      .select('is_paid, payment_type, total_price')
      .eq('id', id)
      .maybeSingle();
    was_paid =
      Boolean(before?.is_paid) ||
      before?.payment_type === 'bonus' ||
      (before?.payment_type === 'online' && Number(before?.total_price) === 0);
  }

  let write_patch = patch;
  const phone = normalize_phone(
    typeof patch.customer_phone === 'string' ? patch.customer_phone : null
  );
  if (phone && !patch.user_id) {
    try {
      const resolved = await resolve_walk_in_user_id(
        (typeof patch.customer_name === 'string' && patch.customer_name.trim()) || 'гость точки',
        phone
      );
      write_patch = { ...patch, customer_phone: phone, user_id: resolved.user_id };
    } catch (e) {
      const message = e instanceof Error ? e.message : 'не удалось привязать телефон';
      return NextResponse.json({ error: message }, { status: 500 });
    }
  }

  let { data, error } = await admin.from('orders').update(write_patch).eq('id', id).select('*').single();

  if (error && /is_paid|customer_/i.test(error.message)) {
    const schema_warning = error.message;
    const { is_paid: dropped_paid, customer_name: _n, customer_phone: _ph, ...rest } = write_patch;
    if (Object.keys(rest).length) {
      const retry = await admin.from('orders').update(rest).eq('id', id).select('*').single();
      data = retry.data;
      error = retry.error;
      // колонка is_paid ещё не в схеме — отдаём клиенту оплаченный снимок, чтобы UI не откатывался
      if (!error && dropped_paid != null && data) {
        data = { ...data, is_paid: Boolean(dropped_paid) };
      }
    } else if (patch.is_paid != null) {
      // только is_paid — всё равно подтверждаем клиенту и начисляем бобаллы
      const { data: current } = await admin.from('orders').select('*').eq('id', id).single();
      if (!current) {
        return NextResponse.json({
          order: { id, ...patch },
          warning: schema_warning,
        });
      }
      data = { ...current, is_paid: Boolean(patch.is_paid) };
      error = null;
    } else {
      return NextResponse.json({ order: null, warning: schema_warning });
    }
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (patch.status === 'completed') {
    await clear_order_prep(id);
  }
  if (patch.status === 'cancelled') {
    await release_order_stock(id);
    const { clear_order_prep_alert } = await import('@/lib/order-prep-alerts-server');
    await clear_order_prep_alert(id).catch(() => {});
  }

  if (patch.status && data) {
    const { push_order_status_to_user } = await import('@/lib/push-order-status');
    void push_order_status_to_user(data as order).catch(() => {});
  }

  let bonus_earned = 0;
  let bonus_balance: number | null = null;
  if (marking_paid && data && !was_paid) {
    const paid_order = data as order;
    const { earn_bonus_for_paid_order } = await import('@/lib/bonus-server');
    const earned = await earn_bonus_for_paid_order({
      order_id: paid_order.id,
      user_id: paid_order.user_id,
      customer_phone: paid_order.customer_phone,
      customer_name: paid_order.customer_name,
      items: (paid_order.items || []).map((i) => ({
        menu_id: i.menu_id,
        quantity: i.quantity,
        kind: i.kind,
      })),
      payment_type: paid_order.payment_type,
      is_paid: true,
      actor: await staff_actor_name(),
    });
    bonus_earned = earned.earned;
    bonus_balance = earned.bonus_balance;
    if (earned.error) {
      console.error('seller patch: bonus earn failed', paid_order.id, earned.error);
    }
  }

  return NextResponse.json({ order: data, bonus_earned, bonus_balance });
}
