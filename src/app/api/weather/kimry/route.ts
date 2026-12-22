import { NextResponse } from 'next/server';
import { read_kimry_weather } from '@/lib/frost-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const weather = await read_kimry_weather();
  if (!weather.ok) {
    return NextResponse.json(
      { ok: false, city: 'Кимры', temp: null, discount: 0 },
      { status: 503 }
    );
  }
  return NextResponse.json(
    { ok: true, city: 'Кимры', temp: weather.temp, discount: weather.discount, updated_at: weather.updated_at },
    { headers: { 'cache-control': 'public, s-maxage=600, stale-while-revalidate=300' } }
  );
}
