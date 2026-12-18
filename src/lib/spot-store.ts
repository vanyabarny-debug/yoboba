import type { spot_hours, store_spot } from '@/lib/types';
import { schedule_publish_catalog } from '@/lib/published-client';

export const spot_store_version = 1;

const storage_key = 'yoboba_spot_store';
const update_event = 'yoboba-spot-update';

export const default_spots: store_spot[] = [
  {
    id: 'spot-kimry-1',
    city: 'кимры',
    address: 'Кимры, ул. Урицкого, 12',
    label: 'центр',
    is_active: true,
    yandex_org_id: '79502836324',
    lat: 56.87266,
    lng: 37.35634,
  },
];

type spot_store = {
  version: number;
  spots: store_spot[];
};

export type { spot_store };

function emit_update() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(update_event));
  }
}

export function get_default_spot_store(): spot_store {
  return {
    version: spot_store_version,
    spots: default_spots.map((s) => ({ ...s })),
  };
}

function repair_spot_store(store: spot_store): spot_store {
  const by_id = new Map(store.spots.map((s) => [s.id, s]));
  for (const def of default_spots) {
    const existing = by_id.get(def.id);
    by_id.set(def.id, {
      ...def,
      ...existing,
      address: existing?.address || def.address,
      is_active: existing?.is_active ?? def.is_active,
      yandex_org_id:
        existing && 'yandex_org_id' in existing
          ? existing.yandex_org_id
          : def.yandex_org_id,
      review_url:
        existing && 'review_url' in existing ? existing.review_url : def.review_url,
      lat: typeof existing?.lat === 'number' ? existing.lat : def.lat,
      lng: typeof existing?.lng === 'number' ? existing.lng : def.lng,
    });
  }
  let spots = [...by_id.values()];
  if (!spots.some((s) => s.is_active)) {
    spots = spots.map((s) =>
      default_spots.some((d) => d.id === s.id) ? { ...s, is_active: true } : s
    );
  }
  if (!spots.length) {
    spots = default_spots.map((s) => ({ ...s }));
  }
  const repaired = { version: spot_store_version, spots };
  if (typeof window !== 'undefined' && JSON.stringify(repaired) !== JSON.stringify(store)) {
    localStorage.setItem(storage_key, JSON.stringify(repaired));
  }
  return repaired;
}

export function get_spot_store(): spot_store {
  if (typeof window === 'undefined') return get_default_spot_store();
  const raw = localStorage.getItem(storage_key);
  if (!raw) {
    const seed = get_default_spot_store();
    localStorage.setItem(storage_key, JSON.stringify(seed));
    return seed;
  }
  try {
    const parsed = JSON.parse(raw) as spot_store;
    if (!parsed.version || parsed.version < spot_store_version) {
      return repair_spot_store({
        ...get_default_spot_store(),
        ...parsed,
        version: spot_store_version,
      });
    }
    return repair_spot_store(parsed);
  } catch {
    const seed = get_default_spot_store();
    localStorage.setItem(storage_key, JSON.stringify(seed));
    return seed;
  }
}

function clock_minutes(value: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

export function clean_spot_hours(raw: Partial<spot_hours> | null | undefined): spot_hours | null {
  const open = clock_minutes(raw?.open || '');
  const close = clock_minutes(raw?.close || '');
  if (open == null || close == null || open === close) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return { open: `${pad(Math.floor(open / 60))}:${pad(open % 60)}`, close: `${pad(Math.floor(close / 60))}:${pad(close % 60)}` };
}

/** сейчас точка открыта по своему режиму. без режима — нет */
export function spot_is_open(hours: spot_hours | null | undefined, now = new Date()) {
  const clean = clean_spot_hours(hours);
  if (!clean) return false;
  const open = clock_minutes(clean.open);
  const close = clock_minutes(clean.close);
  if (open == null || close == null) return false;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Moscow',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return false;
  const current = hour * 60 + minute;
  if (open < close) return current >= open && current < close;
  return current >= open || current < close;
}

export function get_spots(): store_spot[] {
  return get_spot_store().spots;
}

export function get_active_spots(): store_spot[] {
  return get_spots().filter((s) => s.is_active);
}

/** полный адрес точки — как у гостей в шапке */
export function spot_display(s: Pick<store_spot, 'label' | 'address' | 'city'> | null | undefined) {
  if (!s) return '';
  const address = (s.address || '').trim();
  if (address) return address;
  const label = (s.label || '').trim();
  if (label) return label;
  return (s.city || '').trim();
}

/** компактная подпись: улица из адреса (не маркетинговый label вроде «центр») */
export function spot_short(s: Pick<store_spot, 'label' | 'address' | 'city'> | null | undefined) {
  if (!s) return '';
  const address = (s.address || '').trim();
  if (address) {
    const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
    // «Кимры, ул. Урицкого, 12» → «ул. Урицкого, 12»
    if (parts.length >= 2) return parts.slice(1).join(', ');
    return address;
  }
  const label = (s.label || '').trim();
  if (label) return label;
  return (s.city || '').trim();
}

/** подписи точек сотрудника; пустой список = все точки */
export function seller_spot_labels(
  spot_ids: string[] | undefined,
  spots: store_spot[],
  empty = 'все точки'
) {
  if (!spot_ids?.length) return empty;
  return spot_ids
    .map((id) => {
      const s = spots.find((x) => x.id === id);
      return s ? spot_display(s) : id;
    })
    .filter(Boolean)
    .join(' · ');
}

/** сотрудник относится к точке (пусто spot_ids = любая) */
export function seller_works_at(spot_ids: string[] | undefined, spot_id: string | null | undefined) {
  if (!spot_id) return true;
  if (!spot_ids?.length) return true;
  return spot_ids.includes(spot_id);
}

export function save_spot_store(store: spot_store) {
  const next = { ...store, version: spot_store_version };
  localStorage.setItem(storage_key, JSON.stringify(next));
  emit_update();
  schedule_publish_catalog('spots', next);
}

export function apply_published_spot_store(store: spot_store) {
  if (typeof window === 'undefined' || !store?.spots) return null;
  const repaired = repair_spot_store({ ...store, version: spot_store_version });
  localStorage.setItem(storage_key, JSON.stringify(repaired));
  emit_update();
  return repaired;
}

export function publish_spot_store_now(store: spot_store = get_spot_store()) {
  schedule_publish_catalog('spots', { ...store, version: spot_store_version });
}

export function reset_spot_store() {
  save_spot_store(get_default_spot_store());
}

export function subscribe_spot_store(cb: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(update_event, cb);
  return () => window.removeEventListener(update_event, cb);
}

export function upsert_spot(data: store_spot) {
  const store = get_spot_store();
  const idx = store.spots.findIndex((s) => s.id === data.id);
  if (idx >= 0) store.spots[idx] = data;
  else store.spots.push(data);
  save_spot_store(store);
}

export function delete_spot(id: string) {
  const store = get_spot_store();
  store.spots = store.spots.filter((s) => s.id !== id);
  save_spot_store(store);
}

export function new_spot_id() {
  return `spot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}
