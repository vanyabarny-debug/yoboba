import { NextResponse } from 'next/server';
import { clean_hit, record_visit } from '@/lib/site-visits-server';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Parameters<typeof clean_hit>[0];
  const hit = clean_hit(body, request.headers.get('user-agent') || '');
  if (!hit) return new NextResponse(null, { status: 204 });
  await record_visit(hit);
  return new NextResponse(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}
