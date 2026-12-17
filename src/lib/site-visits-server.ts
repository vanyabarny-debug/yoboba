import { read_json_store, write_json_store } from '@/lib/data-store';
import { moscow_today_iso } from '@/lib/order-number';
import type { period_stats, traffic_report } from '@/lib/site-visits';

const store_key = 'site-visits';
const keep_days = 90;
const live_ms = 3 * 60 * 1000;
const id_cap = 8000;

export type visit_hit = {
  vid: string;
  sid: string;
  path: string;
  source: string;
  device: 'mobile' | 'desktop';
  city: string;
  signed_in: boolean;
  kind: 'view' | 'ping';
};

type day_bucket = {
  views: number;
  signed_views: number;
  visitors: string[];
  sessions: string[];
  paths: Record<string, number>;
  sources: Record<string, number>;
  devices: { mobile: number; desktop: number };
  cities: Record<string, number>;
  hours: number[];
};

type book = {
  days: Record<string, day_bucket>;
  people: Record<string, { first: string; last: string }>;
  live: Record<string, number>;
};

const page_names: Record<string, string> = {
  '/': 'главная',
  '/o-nas': 'о нас',
  '/kontakty': 'контакты',
  '/akcii': 'акции',
  '/rabota': 'работа',
  '/profile': 'профиль',
  '/boby': 'бобы',
  '/yazyk': 'язык',
  '/login': 'вход',
  '/shariki-tapioki': 'шарики тапиоки',
  '/napitok-mesyaca-subzero': 'напиток месяца',
  '/study': 'обучение',
};

const recent_views = new Map<string, number>();

function empty_day(): day_bucket {
  return {
    views: 0,
    signed_views: 0,
    visitors: [],
    sessions: [],
    paths: {},
    sources: {},
    devices: { mobile: 0, desktop: 0 },
    cities: {},
    hours: Array.from({ length: 24 }, () => 0),
  };
}

function empty_book(): book {
  return { days: {}, people: {}, live: {} };
}

function moscow_hour(date = new Date()) {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Moscow',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  const n = Number(hour);
  return Number.isFinite(n) ? n % 24 : 0;
}

function shift_day(day: string, delta: number) {
  return moscow_today_iso(new Date(new Date(`${day}T12:00:00+03:00`).getTime() + delta * 86_400_000));
}

function days_ending(today: string, count: number) {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) out.push(shift_day(today, -i));
  return out;
}

function bump(map: Record<string, number>, key: string, cap: number) {
  if (!key) return;
  map[key] = (map[key] || 0) + 1;
  const keys = Object.keys(map);
  if (keys.length <= cap) return;
  const victim = keys
    .filter((item) => item !== key)
    .sort((a, b) => map[a] - map[b])[0];
  if (victim) delete map[victim];
}

function remember(list: string[], id: string) {
  if (!id || list.includes(id) || list.length >= id_cap) return;
  list.push(id);
}

function prune(book: book, today: string) {
  const oldest = shift_day(today, -(keep_days - 1));
  for (const day of Object.keys(book.days)) {
    if (day < oldest || !/^\d{4}-\d{2}-\d{2}$/.test(day)) delete book.days[day];
  }
  for (const id of Object.keys(book.people)) {
    if (book.people[id].last < oldest) delete book.people[id];
  }
  const now = Date.now();
  for (const id of Object.keys(book.live)) {
    if (now - book.live[id] > live_ms) delete book.live[id];
  }
}

function fresh_view(vid: string, path: string) {
  const key = `${vid}|${path}`;
  const now = Date.now();
  const prev = recent_views.get(key) || 0;
  if (now - prev < 8000) return false;
  recent_views.set(key, now);
  if (recent_views.size > 4000) {
    for (const [item, at] of recent_views) {
      if (now - at > 60_000) recent_views.delete(item);
    }
  }
  return true;
}

function as_book(raw: book | null): book {
  if (!raw || typeof raw !== 'object') return empty_book();
  return {
    days: raw.days && typeof raw.days === 'object' ? raw.days : {},
    people: raw.people && typeof raw.people === 'object' ? raw.people : {},
    live: raw.live && typeof raw.live === 'object' ? raw.live : {},
  };
}

export function clean_hit(input: Partial<visit_hit> | null, user_agent: string): visit_hit | null {
  if (!input) return null;
  if (/bot|spider|crawler|preview|headless/i.test(user_agent)) return null;
  const vid = String(input.vid || '');
  const sid = String(input.sid || '');
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(vid) || !/^[a-zA-Z0-9-]{8,80}$/.test(sid)) return null;
  let path = String(input.path || '/').split('?')[0].split('#')[0];
  if (!path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/{2,}/g, '/').slice(0, 80);
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  if (/^\/(admin|seller|barista|studio|manage|api)(\/|$)/.test(path)) return null;
  const source_raw = String(input.source || 'прямой').trim().toLowerCase().slice(0, 40);
  const source = /^[a-z0-9а-яё._-]{1,40}$/i.test(source_raw) ? source_raw : 'прямой';
  const city_raw = String(input.city || '').trim().toLowerCase().replace(/ё/g, 'е').slice(0, 32);
  const city = /^[a-zа-я][a-zа-я\-\s]{1,31}$/i.test(city_raw) ? city_raw : '';
  const device = input.device === 'desktop' ? 'desktop' : 'mobile';
  const kind = input.kind === 'ping' ? 'ping' : 'view';
  return {
    vid,
    sid,
    path,
    source,
    device,
    city,
    signed_in: Boolean(input.signed_in),
    kind,
  };
}

export async function record_visit(hit: visit_hit) {
  const book = as_book(await read_json_store<book>(store_key, empty_book()));
  const today = moscow_today_iso();
  const now = Date.now();
  book.live[hit.vid] = now;
  if (hit.kind === 'view' && fresh_view(hit.vid, hit.path)) {
    const day = book.days[today] || empty_day();
    day.views += 1;
    if (hit.signed_in) day.signed_views += 1;
    day.hours[moscow_hour()] += 1;
    day.devices[hit.device] += 1;
    remember(day.visitors, hit.vid);
    remember(day.sessions, hit.sid);
    bump(day.paths, hit.path, 40);
    bump(day.sources, hit.source || 'прямой', 24);
    if (hit.city) bump(day.cities, hit.city, 24);
    book.days[today] = day;
    const person = book.people[hit.vid];
    book.people[hit.vid] = { first: person?.first || today, last: today };
  }
  prune(book, today);
  await write_json_store(store_key, book);
}

function page_label(path: string) {
  if (page_names[path]) return page_names[path];
  if (path.startsWith('/akciya-')) return `акция · ${path.slice(8).replace(/-/g, ' ')}`;
  if (path.startsWith('/orders/')) return 'заказ';
  return path;
}

function top_rows(map: Record<string, number>, limit: number, label: (key: string) => string = (key) => key) {
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key, count]) => ({ name: label(key), count }));
}

function period_of(book: book, days: string[]): period_stats {
  const visitors = new Set<string>();
  const sessions = new Set<string>();
  let views = 0;
  let signed = 0;
  for (const day of days) {
    const bucket = book.days[day];
    if (!bucket) continue;
    views += bucket.views || 0;
    signed += bucket.signed_views || 0;
    for (const id of bucket.visitors || []) visitors.add(id);
    for (const id of bucket.sessions || []) sessions.add(id);
  }
  const start = days[0] || '';
  let fresh = 0;
  let returning = 0;
  for (const id of visitors) {
    const person = book.people[id];
    if (person && person.first >= start) fresh += 1;
    else returning += 1;
  }
  return {
    views,
    visitors: visitors.size,
    sessions: sessions.size,
    fresh,
    returning,
    signed_share: views ? signed / views : 0,
  };
}

function merged_map(book: book, days: string[], pick: (day: day_bucket) => Record<string, number>) {
  const map: Record<string, number> = {};
  for (const day of days) {
    const bucket = book.days[day];
    if (!bucket) continue;
    for (const [key, count] of Object.entries(pick(bucket))) {
      map[key] = (map[key] || 0) + count;
    }
  }
  return map;
}

export async function traffic_report(): Promise<traffic_report> {
  const book = as_book(await read_json_store<book>(store_key, empty_book()));
  const today = moscow_today_iso();
  prune(book, today);
  const week = days_ending(today, 7);
  const month = days_ending(today, 30);
  const fortnight = days_ending(today, 14);
  const now = Date.now();
  const online = Object.values(book.live).filter((at) => now - at <= live_ms).length;
  const today_bucket = book.days[today];
  return {
    online,
    today: period_of(book, [today]),
    week: period_of(book, week),
    month: period_of(book, month),
    series: fortnight.map((day) => ({
      day,
      label: day.slice(8),
      visitors: book.days[day]?.visitors?.length || 0,
      views: book.days[day]?.views || 0,
    })),
    pages: top_rows(merged_map(book, week, (day) => day.paths || {}), 8, page_label),
    sources: top_rows(merged_map(book, week, (day) => day.sources || {}), 6),
    devices: week.reduce(
      (sum, day) => {
        const devices = book.days[day]?.devices;
        sum.mobile += devices?.mobile || 0;
        sum.desktop += devices?.desktop || 0;
        return sum;
      },
      { mobile: 0, desktop: 0 },
    ),
    cities: top_rows(merged_map(book, week, (day) => day.cities || {}), 6),
    hours: today_bucket?.hours?.length === 24 ? today_bucket.hours : Array.from({ length: 24 }, () => 0),
  };
}
