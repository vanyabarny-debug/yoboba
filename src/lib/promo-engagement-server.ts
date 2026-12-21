import { read_json_store, write_json_store } from '@/lib/data-store';

export type promo_comment = {
  id: string;
  author: string;
  text: string;
  created_at: string;
};

export type promo_engagement_entry = {
  views: number;
  likes: string[];
  comments: promo_comment[];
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
  return { views: 0, likes: [], comments: [] };
}

function sanitize_entry(raw: unknown): promo_engagement_entry {
  if (!raw || typeof raw !== 'object') return empty_entry();
  const r = raw as Record<string, unknown>;
  const views = Math.max(0, Math.round(Number(r.views) || 0));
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
  return { views, likes, comments };
}

export type promo_engagement_view = {
  views: number;
  likes_count: number;
  liked: boolean;
  comments: promo_comment[];
};

function to_view(entry: promo_engagement_entry, visitor_id: string): promo_engagement_view {
  return {
    views: entry.views,
    likes_count: entry.likes.length,
    liked: Boolean(visitor_id && entry.likes.includes(visitor_id)),
    comments: entry.comments,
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
  visitor_id: string
): Promise<promo_engagement_view> {
  return enqueue(async () => {
    const book = await read_json_store<engagement_book>(STORE_KEY, {});
    const entry = sanitize_entry(book[promo_id]);
    entry.views += 1;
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
