import { NextResponse } from 'next/server';
import {
  format_slot_label,
  is_pickup_feasible,
  SLOT_LIMIT,
  SLOT_STEP_MIN,
  suggest_pickup_slots,
  type pickup_slot,
} from '@/lib/kitchen-queue';
import { load_active_orders, load_menu_map } from '@/lib/kitchen-server';

type cart_line = { menu_id: string; name: string; quantity: number };

const LOAD_TIMEOUT_MS = 8_000;

function with_timeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}_timeout`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/** запасная сетка, если очередь/БД не ответили — гость всё равно может выбрать время */
function fallback_slots(now = Date.now()): pickup_slot[] {
  const step = SLOT_STEP_MIN * 60_000;
  const start = Math.ceil((now + 5 * 60_000) / step) * step;
  const slots: pickup_slot[] = [];
  for (let i = 0; i < SLOT_LIMIT; i++) {
    const at = start + i * step;
    const d = new Date(at);
    slots.push({
      at: d.toISOString(),
      label: format_slot_label(d),
      is_asap: i === 0,
      wait_minutes: Math.max(1, Math.ceil((at - now) / 60_000)),
    });
  }
  return slots;
}

export async function POST(request: Request) {
  let cart_lines: cart_line[] = [];
  let pickup_at: string | undefined;
  try {
    const body = await request.json();
    cart_lines = (body.cart_lines as cart_line[] | undefined) ?? [];
    pickup_at = body.pickup_at as string | undefined;
  } catch {
    return NextResponse.json({ error: 'неверные данные' }, { status: 400 });
  }

  if (!cart_lines.length) {
    return NextResponse.json({ error: 'корзина пуста' }, { status: 400 });
  }

  try {
    const [menu_by_id, active_orders] = await Promise.all([
      with_timeout(load_menu_map(), LOAD_TIMEOUT_MS, 'menu'),
      with_timeout(load_active_orders(), LOAD_TIMEOUT_MS, 'orders'),
    ]);

    if (pickup_at) {
      const at = new Date(pickup_at).getTime();
      if (Number.isNaN(at)) {
        return NextResponse.json({ error: 'неверное время' }, { status: 400 });
      }
      const feasible = is_pickup_feasible({
        active_orders,
        menu_by_id,
        cart_lines,
        pickup_at: at,
      });
      return NextResponse.json({ feasible });
    }

    const slots = suggest_pickup_slots({ active_orders, menu_by_id, cart_lines });
    return NextResponse.json({ slots: slots.length ? slots : fallback_slots() });
  } catch (e) {
    console.error('kitchen/slots', e instanceof Error ? e.message : e);
    if (pickup_at) {
      // при сбое проверки не блокируем гостя ложным «занято»
      return NextResponse.json({ feasible: true, degraded: true });
    }
    return NextResponse.json({ slots: fallback_slots(), degraded: true });
  }
}
