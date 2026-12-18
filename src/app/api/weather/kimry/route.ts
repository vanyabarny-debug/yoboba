import { NextResponse } from 'next/server';

const KIMRY_LAT = 56.8736;
const KIMRY_LON = 37.3554;

/** морозная скидка: до -30°C — 1 градус = 1%, ниже -30°C — 50% */
export function frost_discount(temp_c: number): number {
  const rounded = Math.round(temp_c);
  if (rounded >= 0) return 0;
  if (rounded < -30) return 50;
  return Math.abs(rounded);
}

export async function GET() {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${KIMRY_LAT}&longitude=${KIMRY_LON}&current=temperature_2m&timezone=Europe%2FMoscow`;
    const res = await fetch(url, { next: { revalidate: 600 } });
    if (!res.ok) throw new Error('weather_fetch_failed');
    const data = (await res.json()) as {
      current?: { temperature_2m?: number; time?: string };
    };
    const raw = data?.current?.temperature_2m;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      throw new Error('weather_bad_payload');
    }
    const temp = Math.round(raw * 10) / 10;
    return NextResponse.json(
      {
        ok: true,
        city: 'Кимры',
        temp,
        discount: frost_discount(temp),
        updated_at: data.current?.time ?? new Date().toISOString(),
      },
      { headers: { 'cache-control': 'public, s-maxage=600, stale-while-revalidate=300' } }
    );
  } catch {
    return NextResponse.json(
      { ok: false, city: 'Кимры', temp: null, discount: 0 },
      { status: 503 }
    );
  }
}
