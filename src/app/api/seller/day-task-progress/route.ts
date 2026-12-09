import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { session_cookie } from '@/lib/session';
import { moscow_today_iso } from '@/lib/order-number';
import { read_day_task_progress, save_day_task_progress } from '@/lib/day-task-progress-server';

async function staff() {
  const store = await cookies();
  const role = store.get(session_cookie)?.value;
  return role === 'admin' || role === 'seller';
}

export async function GET(request: Request) {
  if (!(await staff())) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }
  const url = new URL(request.url);
  const spot_id = url.searchParams.get('spot_id') || '';
  const day = url.searchParams.get('day') || moscow_today_iso();
  const tasks = await read_day_task_progress(spot_id, day);
  return NextResponse.json(
    { tasks },
    { headers: { 'cache-control': 'private, no-store, max-age=0' } }
  );
}

export async function POST(request: Request) {
  if (!(await staff())) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as {
    spot_id?: string;
    day?: string;
    tasks?: unknown;
  } | null;
  const spot_id = body?.spot_id || '';
  const day = body?.day || moscow_today_iso();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(spot_id) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return NextResponse.json({ error: 'нужны точка и день' }, { status: 400 });
  }
  const tasks = await save_day_task_progress(spot_id, day, body?.tasks);
  return NextResponse.json(
    { tasks },
    { headers: { 'cache-control': 'private, no-store, max-age=0' } }
  );
}
