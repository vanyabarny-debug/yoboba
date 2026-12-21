import { read_json_store, write_json_store } from '@/lib/data-store';

export type promo_comment = {
  id: string;
  author: string;
  text: string;
  created_at: string;
};

export type promo_engagement_entry = {
  views: number;
  unique_viewers: string[];
  likes: string[];
  comments: promo_comment[];
  /** сумма процентов глубины просмотра (0..100) по завершённым сессиям */
  watch_depth_sum: number;
  watch_sessions: number;
  /** сколько раз пропустили (< 25% или < 3 сек) */
  skips: number;
};

type engagement_book = Record<string, promo_engagement_entry>;

const STORE_KEY = 'promo-engagement';
const MAX_COMMENTS = 200;

let tail: Promise<void> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = tail.then(job, job);
  tail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function empty_entry(): promo_engagement_entry {
  return {
    views: 0,
    unique_viewers: [],
    likes: [],
    comments: [],
    watch_depth_sum: 0,
    watch_sessions: 0,
    skips: 0,
  };
}

function sanitize_entry(raw: unknown): promo_engagement_entry {
  if (!raw || typeof raw !== 'object') return empty_entry();
  const r = raw as Record<string, unknown>;
  const views = Math.max(0, Math.round(Number(r.views) || 0));
  const unique_viewers = Array.isArray(r.unique_viewers)
    ? [...new Set(r.unique_viewers.filter((v): v is string => typeof v === 'string' && v.trim().length > 0))]
    : [];
  const likes = Array.isArray(r.likes)
    ? [...new Set(r.likes.filter((v): v is string => typeof v === 'string' && v.trim().length > 0))]
    : [];
  const comments = Array.isArray(r.comments)
    ? r.comments
        .filter((c): c is promo_comment => {
          if (!c || typeof c !== 'object') return false;
          const o = c as Record<string, unknown>;
          return typeof o.id === 'string' && typeof o.text === 'string' && typeof o.created_at === 'string';
        })
        .slice(-MAX_COMMENTS)
    : [];
  const watch_depth_sum = Math.max(0, Number(r.watch_depth_sum) || 0);
  const watch_sessions = Math.max(0, Math.round(Number(r.watch_sessions) || 0));
  const skips = Math.max(0, Math.round(Number(r.skips) || 0));
  return { views, unique_viewers, likes, comments, watch_depth_sum, watch_sessions, skips };
}

export type promo_engagement_view = {
  views: number;
  unique_views: number;
  likes_count: number;
  liked: boolean;
  comments: promo_comment[];
  avg_depth_pct: number;
  skip_rate_pct: number;
};

function to_view(entry: promo_engagement_entry, visitor_id: string): promo_engagement_view {
  const avg_depth_pct =
    entry.watch_sessions > 0 ? Math.round(entry.watch_depth_sum / entry.watch_sessions) : 0;
  const skip_rate_pct =
    entry.watch_sessions > 0 ? Math.round((entry.skips / entry.watch_sessions) * 100) : 0;
  return {
    views: entry.views,
    unique_views: entry.unique_viewers.length,
    likes_count: entry.likes.length,
    liked: Boolean(visitor_id && entry.likes.includes(visitor_id)),
    comments: entry.comments,
    avg_depth_pct,
    skip_rate_pct,
  };
}

export async function get_promo_engagement(
  promo_id: string,
  visitor_id: string
): Promise<promo_engagement_view> {
  const book = await read_json_store<engagement_book>(STORE_KEY, {});
  return to_view(sanitize_entry(book[promo_id]), visitor_id);
}

export async function record_promo_view(
  promo_id: string,
  visitor_id: string,
  person_key?: string
): Promise<promo_engagement_view> {
  return enqueue(async () => {
    const book = await read_json_store<engagement_book>(STORE_KEY, {});
    const entry = sanitize_entry(book[promo_id]);
    entry.views += 1;
    const key = person_key || visitor_id;
    if (key && !entry.unique_viewers.includes(key)) {
      entry.unique_viewers = [...entry.unique_viewers, key];
    }
    book[promo_id] = entry;
    await write_json_store(STORE_KEY, book);
    return to_view(entry, visitor_id);
  });
}

export async function record_promo_watch(
  promo_id: string,
  visitor_id: string,
  watched_sec: number,
  duration_sec: number
): Promise<promo_engagement_view> {
  return enqueue(async () => {
    const book = await read_json_store<engagement_book>(STORE_KEY, {});
    const entry = sanitize_entry(book[promo_id]);
    const dur = Math.max(0.5, Number.isFinite(duration_sec) ? duration_sec : 6);
    const watched = Math.max(0, Math.min(dur, Number.isFinite(watched_sec) ? watched_sec : 0));
    const pct = Math.round((watched / dur) * 100);
    entry.watch_depth_sum += pct;
    entry.watch_sessions += 1;
    if (pct < 25 || (dur > 4 && watched < 3)) {
      entry.skips += 1;
    }
    book[promo_id] = entry;
    await write_json_store(STORE_KEY, book);
    return to_view(entry, visitor_id);
  });
}

export async function toggle_promo_like(
  promo_id: string,
  visitor_id: string
): Promise<promo_engagement_view> {
  return enqueue(async () => {
    const book = await read_json_store<engagement_book>(STORE_KEY, {});
    const entry = sanitize_entry(book[promo_id]);
    if (visitor_id) {
      const has = entry.likes.includes(visitor_id);
      entry.likes = has
        ? entry.likes.filter((id) => id !== visitor_id)
        : [...entry.likes, visitor_id];
      book[promo_id] = entry;
      await write_json_store(STORE_KEY, book);
    }
    return to_view(entry, visitor_id);
  });
}

export async function add_promo_comment(
  promo_id: string,
  visitor_id: string,
  author: string,
  text: string
): Promise<promo_engagement_view> {
  return enqueue(async () => {
    const book = await read_json_store<engagement_book>(STORE_KEY, {});
    const entry = sanitize_entry(book[promo_id]);
    const clean_text = text.trim().slice(0, 300);
    const clean_author = author.trim().slice(0, 40) || 'гость';
    if (clean_text) {
      entry.comments = [
        ...entry.comments,
        {
          id: `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          author: clean_author,
          text: clean_text,
          created_at: new Date().toISOString(),
        },
      ].slice(-MAX_COMMENTS);
      book[promo_id] = entry;
      await write_json_store(STORE_KEY, book);
    }
    return to_view(entry, visitor_id);
  });
}
