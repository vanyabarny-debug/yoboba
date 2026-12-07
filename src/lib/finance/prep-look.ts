/** цвет банки заготовки и срок годности партии */

export const PREP_COLOR_IDS = [
  'yellow',
  'white',
  'black',
  'cream',
  'orange',
  'purple',
  'pink',
  'green',
  'brown',
  'red',
] as const;

export type prep_color_id = (typeof PREP_COLOR_IDS)[number];

export type prep_tone = {
  id: prep_color_id;
  label: string;
  /** заливка */
  liquid: string;
  /** дно / крышка */
  deep: string;
  /** шапка / пена сверху, если есть */
  foam: string;
  bg: string;
  fg: string;
  border: string;
};

export const PREP_TONES: Record<prep_color_id, prep_tone> = {
  yellow: {
    id: 'yellow',
    label: 'жёлтая',
    liquid: '#F6D45A',
    deep: '#D9A61A',
    foam: '#FFF3B8',
    bg: '#FFF8E0',
    fg: '#8A5A00',
    border: '#F0D48A',
  },
  white: {
    id: 'white',
    label: 'белая',
    liquid: '#FFFEFB',
    deep: '#C8C0B4',
    foam: '#FFFFFF',
    bg: '#FFFCFA',
    fg: '#6B5E50',
    border: '#E4DCD0',
  },
  black: {
    id: 'black',
    label: 'чёрная',
    liquid: '#2A1C14',
    deep: '#0D0806',
    foam: '#4A3428',
    bg: '#F3EEEA',
    fg: '#2A1C14',
    border: '#D4C4B6',
  },
  cream: {
    id: 'cream',
    label: 'сырная',
    liquid: '#F3E0A8',
    deep: '#D4B45C',
    foam: '#FFF8E6',
    bg: '#FFF8E8',
    fg: '#8A5A12',
    border: '#F2DDB0',
  },
  orange: {
    id: 'orange',
    label: 'тыква',
    liquid: '#F08A2A',
    deep: '#C45E10',
    foam: '#FFD7A0',
    bg: '#FFF1E3',
    fg: '#B5520F',
    border: '#FFD3A8',
  },
  purple: {
    id: 'purple',
    label: 'таро',
    liquid: '#B888D4',
    deep: '#7A4AA0',
    foam: '#E8D4F5',
    bg: '#F6EEFD',
    fg: '#6B3FA0',
    border: '#E1CDF5',
  },
  pink: {
    id: 'pink',
    label: 'ягодная',
    liquid: '#E86B80',
    deep: '#C43A52',
    foam: '#FFD0D8',
    bg: '#FFEFF2',
    fg: '#B23048',
    border: '#FBCBD3',
  },
  green: {
    id: 'green',
    label: 'матча',
    liquid: '#8FBF5A',
    deep: '#5A8A28',
    foam: '#D8EFB0',
    bg: '#F0F7E8',
    fg: '#4F7A22',
    border: '#D4E8B8',
  },
  brown: {
    id: 'brown',
    label: 'шоколад',
    liquid: '#7A4A22',
    deep: '#4A2A10',
    foam: '#C4A070',
    bg: '#F6EDE4',
    fg: '#5C3310',
    border: '#E4CDB8',
  },
  red: {
    id: 'red',
    label: 'красная',
    liquid: '#C43A32',
    deep: '#8A1E18',
    foam: '#F5B8B0',
    bg: '#FDECEC',
    fg: '#8A1E18',
    border: '#F5C2C2',
  },
};

export const PREP_SHELF_PRESETS = [
  { hours: 2, label: '2 ч' },
  { hours: 4, label: '4 ч' },
  { hours: 8, label: '8 ч' },
  { hours: 12, label: '12 ч' },
  { hours: 24, label: 'сутки' },
  { hours: 48, label: '2 дня' },
] as const;

const MAX_SHELF_H = 24 * 30;

export function is_prep_color_id(raw: unknown): raw is prep_color_id {
  return typeof raw === 'string' && (PREP_COLOR_IDS as readonly string[]).includes(raw);
}

export function read_prep_color(raw: unknown): prep_color_id | undefined {
  return is_prep_color_id(raw) ? raw : undefined;
}

export function read_prep_shelf_hours(raw: unknown): number | undefined {
  if (raw == null || raw === '') return undefined;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n <= 0 || n > MAX_SHELF_H) return undefined;
  return n;
}

/** цвет по названию, если кассир ещё не выбрал */
export function guess_prep_color(name: string): prep_color_id {
  const n = name.trim();
  if (/желт|yellow/i.test(n)) return 'yellow';
  if (/чёрн|черн|black|темн/i.test(n)) return 'black';
  if (/бел|white/i.test(n)) return 'white';
  if (/сыр|cheese/i.test(n)) return 'cream';
  if (/тыкв|pumpkin|манго|mango/i.test(n)) return 'orange';
  if (/таро|taro|ube/i.test(n)) return 'purple';
  if (/клубн|ягод|straw|малин|вишн/i.test(n)) return 'pink';
  if (/матч|matcha|зел/i.test(n)) return 'green';
  if (/шоколад|какао|choc/i.test(n)) return 'brown';
  if (/красн|яблок/i.test(n)) return 'red';
  return 'cream';
}

export function prep_color_of(recipe: { color?: string; name: string }): prep_color_id {
  return read_prep_color(recipe.color) ?? guess_prep_color(recipe.name);
}

export function prep_tone_of(color: prep_color_id | string | undefined, name = ''): prep_tone {
  const id = read_prep_color(color) ?? guess_prep_color(name);
  return PREP_TONES[id];
}

/** шапка / пена — сверху шапочка, не просто заливка */
export function prep_is_foam(name: string, color?: prep_color_id) {
  if (/шапк|пен|foam|cream|сыр/i.test(name)) return true;
  return color === 'yellow' || color === 'white' || color === 'cream';
}

export function prep_expires_at(startedAt: string | null | undefined, shelfHours?: number | null): Date | null {
  if (!startedAt || !shelfHours || shelfHours <= 0) return null;
  const t = new Date(startedAt).getTime();
  if (!Number.isFinite(t)) return null;
  return new Date(t + shelfHours * 3_600_000);
}

export type prep_shelf_alert = 'off' | 'ok' | 'soon' | 'expired';

export function prep_shelf_alert(
  startedAt: string | null | undefined,
  shelfHours?: number | null,
  now = Date.now()
): prep_shelf_alert {
  const at = prep_expires_at(startedAt, shelfHours);
  if (!at) return 'off';
  const left = at.getTime() - now;
  if (left <= 0) return 'expired';
  const window = Math.min(30 * 60_000, Math.max(10 * 60_000, (shelfHours ?? 0) * 3_600_000 * 0.12));
  if (left <= window) return 'soon';
  return 'ok';
}

export function format_shelf_hours(hours: number) {
  if (hours % 24 === 0) {
    const d = hours / 24;
    return d === 1 ? 'сутки' : `${d} дн.`;
  }
  return `${hours} ч`;
}

export function format_expires(at: Date, now = new Date()) {
  const left = at.getTime() - now.getTime();
  const time = at.toLocaleTimeString('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' });
  const day = (d: Date) => d.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
  if (left <= 0) {
    const ago = Math.abs(left);
    if (ago < 3_600_000) return `истёк ${Math.max(1, Math.round(ago / 60_000))} мин назад`;
    if (day(at) === day(now)) return `истёк в ${time}`;
    return `истёк ${at.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short' })}`;
  }
  if (left < 3_600_000) return `ещё ${Math.max(1, Math.round(left / 60_000))} мин`;
  if (day(at) === day(now)) return `до ${time}`;
  const y = new Date(now.getTime() + 86_400_000);
  if (day(at) === day(y)) return `до завтра ${time}`;
  return `до ${at.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short' })} ${time}`;
}
