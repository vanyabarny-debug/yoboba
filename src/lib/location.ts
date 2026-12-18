import { get_active_spots } from '@/lib/spot-store';
import type { store_spot } from '@/lib/types';

export type user_location = {
  city: string;
  spot_id?: string;
  lat?: number;
  lng?: number;
};

const storage_key = 'yoboba_location';

export const default_store_city = 'кимры';
export const default_store_address = 'Кимры, ул. Урицкого, 12';

export const demo_cities = [
  'кимры',
  'москва',
  'санкт-петербург',
  'казань',
  'новосибирск',
  'екатеринбург',
  'тверь',
  'ярославль',
];

export const store_cities = demo_cities;

export function normalize_city(city: string): string {
  return city.trim().toLowerCase().replace(/ё/g, 'е');
}

/** список городов, в которых сейчас есть активные точки */
export function get_active_store_cities(): string[] {
  const spots = get_active_spots();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of spots) {
    const c = normalize_city(s.city);
    if (c && !seen.has(c)) {
      seen.add(c);
      out.push(c);
    }
  }
  return out.length ? out : [default_store_city];
}

export function is_city_served(city: string): boolean {
  const normalized = normalize_city(city);
  return get_active_store_cities().some((store_city) => normalize_city(store_city) === normalized);
}

/** дефолтная локация: если точка одна (сейчас Кимры) — сразу она */
export function get_default_location(): user_location {
  const spots = get_active_spots();
  const first = spots[0];
  if (first) {
    return {
      city: normalize_city(first.city),
      spot_id: first.id,
      lat: first.lat,
      lng: first.lng,
    };
  }
  return { city: default_store_city };
}

export function get_location(): user_location | null {
  if (typeof window === 'undefined') return null;
  const spots = get_active_spots();
  // если активная точка всего одна — автоматом возвращаем её (Кимры)
  if (spots.length === 1) {
    const only = spots[0];
    return {
      city: normalize_city(only.city),
      spot_id: only.id,
      lat: only.lat,
      lng: only.lng,
    };
  }
  const raw = localStorage.getItem(storage_key);
  if (!raw) return get_default_location();
  try {
    const parsed = JSON.parse(raw) as user_location;
    if (parsed?.city) return parsed;
    return get_default_location();
  } catch {
    return get_default_location();
  }
}

export function set_location(location: user_location) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(storage_key, JSON.stringify(location));
}

export function clear_location() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(storage_key);
}

export function haversine_km(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const to_rad = (deg: number) => (deg * Math.PI) / 180;
  const d_lat = to_rad(lat2 - lat1);
  const d_lng = to_rad(lng2 - lng1);
  const a =
    Math.sin(d_lat / 2) ** 2 +
    Math.cos(to_rad(lat1)) * Math.cos(to_rad(lat2)) * Math.sin(d_lng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function find_nearest_spot(
  lat: number,
  lng: number,
  spots: store_spot[] = get_active_spots(),
): store_spot | null {
  let best: store_spot | null = null;
  let best_dist = Infinity;
  for (const s of spots) {
    if (typeof s.lat !== 'number' || typeof s.lng !== 'number') continue;
    const d = haversine_km(lat, lng, s.lat, s.lng);
    if (d < best_dist) {
      best_dist = d;
      best = s;
    }
  }
  return best;
}

export function resolve_spot(loc: user_location | null): store_spot | null {
  const spots = get_active_spots();
  if (!spots.length) return null;
  if (spots.length === 1) return spots[0];

  if (loc?.spot_id) {
    const by_id = spots.find((s) => s.id === loc.spot_id);
    if (by_id) return by_id;
  }

  if (typeof loc?.lat === 'number' && typeof loc?.lng === 'number') {
    const nearest = find_nearest_spot(loc.lat, loc.lng, spots);
    if (nearest) return nearest;
  }

  if (loc?.city) {
    const normalized = normalize_city(loc.city);
    const in_city = spots.find((s) => normalize_city(s.city) === normalized);
    if (in_city) return in_city;
  }

  return spots[0] ?? null;
}

export function get_selected_spot(): store_spot | null {
  return resolve_spot(get_location());
}

async function reverse_geocode(lat: number, lng: number): Promise<string | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&accept-language=ru`;
    const res = await fetch(url, {
      headers: { 'user-agent': 'yoboba-pwa/1.0' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const city =
      data.address?.city ||
      data.address?.town ||
      data.address?.village ||
      data.address?.municipality ||
      data.address?.county;
    return city ? normalize_city(String(city)) : null;
  } catch {
    return null;
  }
}

export async function detect_location(): Promise<user_location> {
  const spots = get_active_spots();

  // пока точка одна — сразу ставим её без лишних ошибок геолокации
  if (spots.length === 1) {
    const only = spots[0];
    const location: user_location = {
      city: normalize_city(only.city),
      spot_id: only.id,
      lat: only.lat,
      lng: only.lng,
    };
    set_location(location);
    return location;
  }

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    const fallback = get_default_location();
    set_location(fallback);
    return fallback;
  }

  const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: 8000,
      maximumAge: 300000,
    });
  });

  const { latitude: lat, longitude: lng } = pos.coords;

  // если у точек заданы координаты — выбираем ближайшую напрямую, без внешнего геокодера
  const nearest = find_nearest_spot(lat, lng, spots);
  if (nearest) {
    const location: user_location = {
      city: normalize_city(nearest.city),
      spot_id: nearest.id,
      lat,
      lng,
    };
    set_location(location);
    return location;
  }

  const city = (await reverse_geocode(lat, lng)) || get_default_location().city;
  const matched = spots.find((s) => normalize_city(s.city) === normalize_city(city));
  const location: user_location = {
    city: matched ? normalize_city(matched.city) : city,
    spot_id: matched?.id,
    lat,
    lng,
  };
  set_location(location);
  return location;
}

export type device_geo_capture = {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  label: string | null;
  status: 'ok' | 'denied' | 'unavailable' | 'timeout' | 'error';
};

/** GPS устройства для контроля открытия смены */
export async function capture_device_geo(): Promise<device_geo_capture> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return { lat: null, lng: null, accuracy: null, label: null, status: 'unavailable' };
  }

  try {
    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      });
    });
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const accuracy =
      typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
        ? pos.coords.accuracy
        : null;
    const city = await reverse_geocode(lat, lng);
    const label = city
      ? `${city} · ${lat.toFixed(5)}, ${lng.toFixed(5)}`
      : `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    return { lat, lng, accuracy, label, status: 'ok' };
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? Number((err as GeolocationPositionError).code)
        : NaN;
    if (code === 1) {
      return { lat: null, lng: null, accuracy: null, label: null, status: 'denied' };
    }
    if (code === 3) {
      return { lat: null, lng: null, accuracy: null, label: null, status: 'timeout' };
    }
    if (code === 2) {
      return { lat: null, lng: null, accuracy: null, label: null, status: 'unavailable' };
    }
    return { lat: null, lng: null, accuracy: null, label: null, status: 'error' };
  }
}
