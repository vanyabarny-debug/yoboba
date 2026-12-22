import { frost_discount } from '@/lib/frost-discount';

const KIMRY_LAT = 56.8736;
const KIMRY_LON = 37.3554;
const CACHE_MS = 10 * 60_000;

export type kimry_weather = {
  ok: boolean;
  temp: number | null;
  discount: number;
  updated_at: string | null;
};

let cached: { at: number; value: kimry_weather } | null = null;

export async function read_kimry_weather(): Promise<kimry_weather> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${KIMRY_LAT}&longitude=${KIMRY_LON}&current=temperature_2m&timezone=Europe%2FMoscow`;
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('weather_fetch_failed');
    const data = (await res.json()) as { current?: { temperature_2m?: number; time?: string } };
    const raw = data?.current?.temperature_2m;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) throw new Error('weather_bad_payload');
    const temp = Math.round(raw * 10) / 10;
    const value: kimry_weather = {
      ok: true,
      temp,
      discount: frost_discount(temp),
      updated_at: data.current?.time ?? new Date().toISOString(),
    };
    cached = { at: Date.now(), value };
    return value;
  } catch {
    // погода не ответила — держим последнее известное значение, иначе без скидки
    if (cached) return cached.value;
    return { ok: false, temp: null, discount: 0, updated_at: null };
  }
}

/** морозная скидка для расчёта цены заказа на сервере */
export async function current_frost_discount(): Promise<number> {
  return (await read_kimry_weather()).discount;
}
