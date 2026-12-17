import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { session_cookie } from '@/lib/session';
import { traffic_report } from '@/lib/site-visits-server';

export async function GET() {
  const store = await cookies();
  if (store.get(session_cookie)?.value !== 'admin') {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }
  const report = await traffic_report();
  return NextResponse.json(report, { headers: { 'cache-control': 'private, no-store, max-age=0' } });
}
