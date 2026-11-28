import type { store_spot } from '@/lib/types';

export const intern_statuses = ['new', 'called', 'came', 'hired', 'rejected'] as const;
export type intern_status = (typeof intern_statuses)[number];

export type intern_role = 'barista' | 'creator';

export type intern_work = {
  name: string;
  data_url: string;
};

export type intern = {
  id: string;
  role: intern_role;
  name: string;
  phone: string;
  city: string;
  schedule: string[];
  intern_date: string;
  intern_time: string;
  urgent: string;
  medbook: string;
  guest: string;
  shift: string;
  cook: string;
  works: intern_work[];
  status: intern_status;
  created_at: string;
  updated_at: string;
  feedback_mood: number | null;
  feedback_liked: string;
  feedback_disliked: string;
  feedback_at: string | null;
  course_completed_at: string | null;
  quiz_results: intern_quiz_block[];
};

export type intern_notice_kind = 'apply' | 'course' | 'feedback';

export type intern_notice_event = {
  id: string;
  kind: intern_notice_kind;
  label: string;
  at: string;
};

export type intern_seen_map = Record<string, string>;

export type intern_quiz_pick = {
  text: string;
  ok: boolean;
};

export type intern_quiz_attempt = {
  picks: intern_quiz_pick[];
};

export type intern_quiz_item = {
  question: string;
  ok: boolean;
  tries: number;
  correct: string[];
  wrong: string[];
  attempts: intern_quiz_attempt[];
};

export type intern_quiz_block = {
  id: string;
  title: string;
  clean: number;
  total: number;
  items: intern_quiz_item[];
};

export const mood_faces = ['😞', '🙁', '😐', '🙂', '😄'] as const;

export const intern_status_label: Record<intern_status, string> = {
  new: 'новая',
  called: 'позвонили',
  came: 'пришёл',
  hired: 'взяли',
  rejected: 'отказ',
};

export function intern_course_done(row: intern) {
  return Boolean(row.course_completed_at);
}

export const intern_seen_event_name = 'yostudy-intern-seen';

const intern_seen_key = 'yostudy-admin-intern-seen-v1';

export function intern_notice_events(row: intern): intern_notice_event[] {
  const out: intern_notice_event[] = [];
  if (row.created_at) {
    out.push({
      id: `${row.id}:apply`,
      kind: 'apply',
      label: 'новая анкета',
      at: row.created_at,
    });
  }
  if (row.course_completed_at) {
    out.push({
      id: `${row.id}:course`,
      kind: 'course',
      label: 'прошёл обучение',
      at: row.course_completed_at,
    });
  }
  if (row.feedback_at) {
    out.push({
      id: `${row.id}:feedback`,
      kind: 'feedback',
      label: 'новый отзыв',
      at: row.feedback_at,
    });
  }
  return out;
}

export function load_intern_seen(): intern_seen_map {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(intern_seen_key);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const out: intern_seen_map = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && value) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export function save_intern_seen(next: intern_seen_map) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(intern_seen_key, JSON.stringify(next));
  window.dispatchEvent(new Event(intern_seen_event_name));
}

export function intern_unseen_notice_events(row: intern, seen: intern_seen_map): intern_notice_event[] {
  return intern_notice_events(row).filter((event) => seen[event.id] !== event.at);
}

export function mark_intern_seen(seen: intern_seen_map, row: intern): intern_seen_map {
  const next = { ...seen };
  for (const event of intern_notice_events(row)) next[event.id] = event.at;
  return next;
}

export function mark_all_interns_seen(seen: intern_seen_map, rows: intern[]): intern_seen_map {
  let next = { ...seen };
  for (const row of rows) next = mark_intern_seen(next, row);
  return next;
}

export function intern_notice_count(rows: intern[], seen: intern_seen_map = {}) {
  return rows.reduce((sum, row) => sum + intern_unseen_notice_events(row, seen).length, 0);
}

export function intern_notice_breakdown(rows: intern[], seen: intern_seen_map = {}) {
  return rows.reduce(
    (acc, row) => {
      for (const event of intern_unseen_notice_events(row, seen)) {
        if (event.kind === 'apply') acc.apply += 1;
        if (event.kind === 'course') acc.course += 1;
        if (event.kind === 'feedback') acc.feedback += 1;
      }
      return acc;
    },
    { apply: 0, course: 0, feedback: 0 }
  );
}

function normalize_match_text(value: string) {
  return value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function includes_token(haystack: string, needle: string) {
  if (!haystack || !needle) return false;
  return haystack.includes(needle) || needle.includes(haystack);
}

export function resolve_intern_spot_ids(row: intern, spots: store_spot[]) {
  const query = normalize_match_text(row.city || '');
  if (!query) return [];
  const exact = spots.filter((spot) => {
    const city = normalize_match_text(spot.city || '');
    const address = normalize_match_text(spot.address || '');
    const label = normalize_match_text(spot.label || '');
    return [city, address, label].some((value) => value && includes_token(value, query));
  });
  if (exact.length === 1) return [exact[0].id];
  const same_city = spots.filter((spot) => normalize_match_text(spot.city || '') === query);
  if (same_city.length === 1) return [same_city[0].id];
  if (exact.length > 1) return exact.map((spot) => spot.id);
  return [];
}

export function intern_matches_spot(row: intern, spot: store_spot, spots: store_spot[]) {
  return resolve_intern_spot_ids(row, spots).includes(spot.id);
}
