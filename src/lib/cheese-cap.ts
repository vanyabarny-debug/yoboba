/** доп «сырная шапка» на кассе: порция заготовки вместо части молока */
export const CHEESE_CAP_G = 50;
export const CHEESE_CAP_MILK_G = 50;
export const CHEESE_CAP_MILK_ID = 'milk';

export function find_cheese_cap_prep<T extends { id: string; name?: string }>(preps: T[]): T | null {
  return preps.find((p) => /сырн\S*\s+шапк/i.test(p.name || '')) ?? null;
}

export function parse_cheese_cap(raw: unknown): number | undefined {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 4) : undefined;
}
