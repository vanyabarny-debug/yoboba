import { NextResponse } from 'next/server';
import { create_server_client } from '@/lib/supabase/server';
import { create_service_client } from '@/lib/supabase/service';
import { FREE_DRINK_BONUS_THRESHOLD } from '@/lib/cart-summary';
import {
  earn_bonus_for_paid_order,
  redeem_bonus_points,
  refund_bonus_points,
} from '@/lib/bonus-server';
import { normalize_phone } from '@/lib/phone';
import { allocate_daily_order_number } from '@/lib/order-number';
import { is_pickup_feasible } from '@/lib/kitchen-queue';
import { load_active_orders, load_menu_map } from '@/lib/kitchen-server';
import { parse_combo_order_fields } from '@/lib/combo';
import type { order_item } from '@/lib/types';
import { guest_line_price } from '@/lib/student-discount';
import { parse_cheese_cap } from '@/lib/cheese-cap';
import { current_frost_discount } from '@/lib/frost-server';
import { read_student_status } from '@/lib/student-server';
import {
  assert_order_stock,
  format_prep_cashier_alerts,
  record_order_stock,
} from '@/lib/finance/order-stock';
import { bind_spot } from '@/lib/finance/model';
import { read_finance_state } from '@/lib/finance/finance-server';
import { save_order_prep_alert } from '@/lib/order-prep-alerts-server';

export async function GET() {
  const supabase = await create_server_client();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'не авторизован' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('orders')
    .select('id, user_id, items, total_price, status, payment_type, pickup_time, created_at, order_number, order_day')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error && /does not exist/i.test(error.message)) {
    const fallback = await supabase
      .from('orders')
      .select('id, user_id, items, total_price, status, payment_type, pickup_time, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    if (fallback.error) {
      console.error('orders GET', fallback.error.message);
      return NextResponse.json({ error: 'не удалось загрузить заказы' }, { status: 500 });
    }
    return NextResponse.json({ orders: fallback.data || [] });
  }

  if (error) {
    console.error('orders GET', error.message);
    return NextResponse.json({ error: 'не удалось загрузить заказы' }, { status: 500 });
  }

  return NextResponse.json({ orders: data || [] });
}

export async function POST(request: Request) {
  const supabase = await create_server_client();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'не авторизован' }, { status: 401 });
  }

  const body = await request.json();
  const spot_id_raw = typeof body.spot_id === 'string' ? body.spot_id.trim() : '';
  const spot_id = spot_id_raw || null;
  const items = body.items as order_item[] | undefined;
  const total_price = Number(body.total_price);
  const payment_type = (body.payment_type as string) || 'cash';
  const pickup_time = body.pickup_time as string | undefined;
  const redeem_bonus = Boolean(body.redeem_bonus);

  if (!items?.length || Number.isNaN(total_price) || !pickup_time) {
    return NextResponse.json({ error: 'неверные данные заказа' }, { status: 400 });
  }

  const pickup_at = new Date(pickup_time).getTime();
  if (Number.isNaN(pickup_at) || pickup_at <= Date.now()) {
    return NextResponse.json({ error: 'неверное время выдачи' }, { status: 400 });
  }

  const cart_lines = items.map((i) => ({
    menu_id: i.menu_id,
    name: i.name,
    quantity: i.quantity,
  }));

  let menu_by_id: Awaited<ReturnType<typeof load_menu_map>>;
  let active_orders: Awaited<ReturnType<typeof load_active_orders>> = [];
  try {
    const loaded = await Promise.all([
      load_menu_map(),
      Promise.race([
        load_active_orders(),
        new Promise<Awaited<ReturnType<typeof load_active_orders>>>((resolve) =>
          setTimeout(() => resolve([]), 8_000)
        ),
      ]),
    ]);
    menu_by_id = loaded[0];
    active_orders = loaded[1];
  } catch (e) {
    console.error('orders POST kitchen load', e instanceof Error ? e.message : e);
    menu_by_id = await load_menu_map().catch(() => new Map());
    active_orders = [];
  }

  const admin = create_service_client();
  const { data: profile } = await admin
    .from('profiles')
    .select('id, bonus_balance, phone, name')
    .eq('id', user.id)
    .maybeSingle();
  if (!profile) {
    await admin.from('profiles').upsert(
      { id: user.id, name: 'гость', bonus_balance: 0, role: 'user' },
      { onConflict: 'id' }
    );
  }

  const profile_phone =
    normalize_phone(profile?.phone) ||
    normalize_phone((user.user_metadata as { phone?: string } | undefined)?.phone);
  if (!profile_phone) {
    return NextResponse.json(
      { error: 'укажите номер телефона перед заказом' },
      { status: 400 }
    );
  }

  const customer_name =
    (profile?.name || '').trim() ||
    ((user.user_metadata as { name?: string } | undefined)?.name || '').trim() ||
    'гость';

  // пустая очередь при таймауте — не режем гостя; иначе проверяем занятость слота
  if (active_orders.length) {
    const feasible = is_pickup_feasible({
      active_orders,
      menu_by_id,
      cart_lines,
      pickup_at,
    });
    if (!feasible) {
      return NextResponse.json(
        { error: 'это время уже занято — выберите другой слот' },
        { status: 409 }
      );
    }
  }

  const student = await read_student_status({ user_id: user.id, phone: profile_phone });
  const frost_pct = await current_frost_discount();
  const priced_items: order_item[] = items.map((i) => {
    const menu = menu_by_id.get(i.menu_id);
    const combo = parse_combo_order_fields(i);
    return {
      menu_id: i.menu_id,
      name: i.name,
      quantity: i.quantity,
      ...(typeof i.volume === 'string' && /^\d+$/.test(i.volume) ? { volume: i.volume } : {}),
      ...(i.temp === 'cold' || i.temp === 'hot' ? { temp: i.temp } : {}),
      ...(parse_cheese_cap(i.cheese_cap) ? { cheese_cap: parse_cheese_cap(i.cheese_cap) } : {}),
      ...combo,
      price: guest_line_price(
        Number(i.price) || 0,
        { category: menu?.category, menu_id: i.menu_id, name: menu?.name ?? i.name },
        student.student_verified,
        frost_pct
      ),
    };
  });
  const priced_total = priced_items.reduce((s, i) => s + i.price * i.quantity, 0);

  let redeemed = 0;
  let bonus_balance_after = Number(profile?.bonus_balance) || 0;
  let final_total = priced_total;
  let final_payment = payment_type;
  let is_paid = false;

  // магазин: без сваренной тапиоки/чая заказ всё равно принимаем — кассиру уйдёт предупреждение
  const stock_ok = await assert_order_stock({
    items: priced_items,
    spotId: spot_id,
    mode: 'soft_prep',
  });
  if (!stock_ok.ok) {
    return NextResponse.json(
      { error: stock_ok.error, shortages: stock_ok.shortages },
      { status: 409 }
    );
  }
  const prep_warnings = stock_ok.prep_warnings;

  // если после списания заказ не создался — возвращаем баллы
  const refund_redeemed = async (why: string) => {
    if (redeemed <= 0) return;
    const back = await refund_bonus_points({
      user_id: user.id,
      amount: redeemed,
      reason: `refund:${why}`,
      actor: 'app',
    });
    if (back.ok) bonus_balance_after = back.bonus_balance;
    redeemed = 0;
  };

  if (redeem_bonus) {
    const result = await redeem_bonus_points({
      user_id: user.id,
      phone: profile_phone,
      amount: FREE_DRINK_BONUS_THRESHOLD,
      actor: 'app',
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, bonus_balance: result.bonus_balance },
        { status: result.status }
      );
    }
    redeemed = result.redeemed;
    bonus_balance_after = result.bonus_balance;
    final_total = 0;
    final_payment = 'bonus';
    is_paid = true;
  }

  let daily_number: { order_day: string; order_number: number };
  try {
    daily_number = await allocate_daily_order_number(admin);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'не удалось выдать номер заказа';
    await refund_redeemed('order_number_failed');
    return NextResponse.json(
      { error: message, bonus_balance: bonus_balance_after },
      { status: 500 }
    );
  }

  const order_payload = {
    user_id: user.id,
    items: priced_items,
    total_price: final_total,
    payment_type: final_payment,
    pickup_time,
    status: 'new' as const,
    is_paid,
    customer_name,
    customer_phone: profile_phone,
    order_number: daily_number.order_number,
    order_day: daily_number.order_day,
    ...(spot_id ? { spot_id } : {}),
  };

  let { data, error } = await supabase.from('orders').insert(order_payload).select().single();

  if (error && /spot_id/i.test(error.message) && spot_id) {
    const { spot_id: _drop, ...without_spot } = order_payload;
    const retry_spot = await supabase.from('orders').insert(without_spot).select().single();
    data = retry_spot.data;
    error = retry_spot.error;
  }

  if (error && /is_paid|customer_name|customer_phone|payment_type/i.test(error.message)) {
    const retry = await supabase
      .from('orders')
      .insert({
        user_id: user.id,
        items: priced_items,
        total_price: final_total,
        payment_type: final_payment === 'bonus' ? 'online' : final_payment,
        pickup_time,
        status: 'new',
        order_number: daily_number.order_number,
        order_day: daily_number.order_day,
        ...(spot_id ? { spot_id } : {}),
      })
      .select()
      .single();
    data = retry.data
      ? { ...retry.data, is_paid, customer_name, customer_phone: profile_phone, payment_type: final_payment }
      : retry.data;
    error = retry.error;
    if (error && /spot_id/i.test(error.message) && spot_id) {
      const retry2 = await supabase
        .from('orders')
        .insert({
          user_id: user.id,
          items: priced_items,
          total_price: final_total,
          payment_type: final_payment === 'bonus' ? 'online' : final_payment,
          pickup_time,
          status: 'new',
          order_number: daily_number.order_number,
          order_day: daily_number.order_day,
        })
        .select()
        .single();
      data = retry2.data
        ? { ...retry2.data, is_paid, customer_name, customer_phone: profile_phone, payment_type: final_payment }
        : retry2.data;
      error = retry2.error;
    }
  }

  if (error || !data) {
    await refund_redeemed('order_insert_failed');
    return NextResponse.json(
      { error: error?.message || 'не удалось создать заказ', bonus_balance: bonus_balance_after },
      { status: 500 }
    );
  }

  const order_id = String((data as { id?: string }).id || '');
  // склад и алерт кассиру — фоном: гость уже получил заказ, очередь finance не должна держать ответ
  void record_order_stock({
    orderId: order_id,
    items: priced_items,
    kind: 'sale',
    spotId: spot_id,
    mode: 'soft_prep',
  }).catch((e) => console.error('record_order_stock', order_id, e instanceof Error ? e.message : e));

  if (prep_warnings.length && order_id) {
    void (async () => {
      try {
        const view = bind_spot(await read_finance_state(), spot_id);
        const messages = format_prep_cashier_alerts(view, prep_warnings);
        if (messages.length) await save_order_prep_alert(order_id, messages);
      } catch (e) {
        console.error('prep_alert', e instanceof Error ? e.message : e);
      }
    })();
  }

  await supabase.from('cart_items').delete().eq('user_id', user.id);

  // бобаллы только после оплаты (is_paid); при создании заказа обычно ещё нет
  let earned = 0;
  if (!redeem_bonus && is_paid && !user.is_anonymous) {
    const result = await earn_bonus_for_paid_order({
      order_id: String((data as { id?: string }).id || ''),
      user_id: user.id,
      customer_phone: profile_phone,
      items: priced_items.map((i) => ({
        menu_id: i.menu_id,
        quantity: i.quantity,
        category: menu_by_id.get(i.menu_id)?.category,
      })),
      payment_type: final_payment,
      is_paid,
      actor: 'app',
    });
    if (result.earned > 0) {
      earned = result.earned;
      if (typeof result.bonus_balance === 'number') {
        bonus_balance_after = result.bonus_balance;
      }
    } else if (result.error) {
      console.error('order: bonus earn failed', user.id, result.error);
    }
  }

  return NextResponse.json({
    order: { ...data, is_paid, payment_type: final_payment, total_price: final_total },
    bonus_earned: earned,
    bonus_redeemed: redeemed,
    bonus_balance: bonus_balance_after,
  });
}
