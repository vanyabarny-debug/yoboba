import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { session_cookie } from '@/lib/session';

export const dynamic = 'force-dynamic';

type live_cook = {
  order_id: string;
  drink_key: string;
  device: string;
  at: number;
};

/** открытый рецепт на планшете точки — телефоны сотрудников открывают его следом */
const live = new Map<string, live_cook | null>();
const stale_ms = 30 * 60_000;

async function is_staff() {
  const store = await cookies();
  const role = store.get(session_cookie)?.value;
  return role === 'admin' || role === 'seller';
}

function clean(value: unknown, max = 120) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export async function GET(request: Request) {
  if (!(await is_staff())) return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  const spot = clean(new URL(request.url).searchParams.get('spot_id'));
  const row = spot
    ? live.get(spot) ?? null
    : [...live.values()].reduce<live_cook | null>((best, next) => (next && (!best || next.at > best.at) ? next : best), null);
  const fresh = row && Date.now() - row.at < stale_ms ? row : null;
  return NextResponse.json({ cook: fresh }, { headers: { 'cache-control': 'no-store' } });
}

export async function POST(request: Request) {
  if (!(await is_staff())) return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const spot = clean(body.spot_id);
  const order_id = clean(body.order_id);
  const device = clean(body.device, 64);
  if (!order_id) {
    const prev = live.get(spot);
    if (!prev || prev.device === device) live.set(spot, null);
    return NextResponse.json({ ok: true });
  }
  live.set(spot, { order_id, drink_key: clean(body.drink_key), device, at: Date.now() });
  return NextResponse.json({ ok: true });
}
