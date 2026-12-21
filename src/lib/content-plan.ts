export const content_seen_event = 'yosquad-content-seen';

export const content_stages = ['ref', 'shoot', 'done'] as const;
export type content_stage = (typeof content_stages)[number];

export const content_stage_label: Record<content_stage, string> = {
  ref: 'референс',
  shoot: 'снять',
  done: 'опубликовано',
};

export type content_role = 'admin' | 'staff';

export type content_author = { id: string; name: string; role: content_role };

export type content_comment = {
  id: string;
  text: string;
  at: string;
  by: content_author;
};

export type content_platform = 'instagram' | 'youtube' | 'tiktok' | 'vk' | 'link' | 'idea' | 'file';

export type content_file = {
  id: string;
  /** имя на диске: <id>.<ext> */
  file: string;
  name: string;
  size: number;
  type: string;
  at: string;
};

export type content_post = { platform: string; url: string };

export type content_outlet = { id: string; name: string };

export type content_item = {
  id: string;
  /** пусто у идеи текстом и у загруженного файла */
  url: string;
  platform: content_platform;
  title: string;
  thumb: string;
  /** свой скрин или запись экрана вместо ссылки */
  media: content_file | null;
  stage: content_stage;
  /** YYYY-MM-DD — строка доски; пусто — идея без даты */
  day: string;
  shot: boolean;
  sources: content_file[];
  edited: content_file | null;
  /** монтаж был, но файл уже стёрт после публикации */
  edited_gone: boolean;
  approved: content_author | null;
  posts: content_post[];
  script: string;
  caption: string;
  tags: string[];
  targets: string[];
  comments: content_comment[];
  created_at: string;
  updated_at: string;
  planned_at: string;
  shot_at: string;
  edited_at: string;
  published_at: string;
  /** последнее событие, о котором стоит знать другому */
  touched: { at: string; by: content_author };
  by: content_author;
};

export type content_device = {
  who: string;
  role: content_role;
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type content_board = {
  items: content_item[];
  outlets: content_outlet[];
  shoot_days: string[];
  /** когда человек последний раз открывал доску — для точек «новое» */
  seen: Record<string, string>;
  devices: content_device[];
  /** день, за который утреннее напоминание уже ушло */
  reminded: string;
  /** гора рефов: сохранено из ленты, ждёт своего дня */
  pool: inspo_item[];
  feed: feed_settings;
  /** личные ключи для «поделиться → в гору» из чужих приложений (команда iPhone) */
  share_keys: { key: string; by: content_author }[];
};

export type inspo_source = 'pinterest' | 'youtube' | 'link';

export type inspo_item = {
  /** source:внешний id — одинаковый пин не сохранится дважды */
  id: string;
  source: inspo_source;
  url: string;
  image: string;
  video: string;
  title: string;
  author: string;
  w: number;
  h: number;
  /** по какому тегу нашлось */
  query: string;
  by?: content_author;
  at?: string;
};

export type feed_settings = { tags: string[]; from_refs: boolean };

export const default_feed_tags = ['bubble tea', 'boba', 'coffee shop reels'];

export const default_outlets: content_outlet[] = [
  { id: 'instagram', name: 'Instagram' },
  { id: 'tiktok', name: 'TikTok' },
  { id: 'youtube', name: 'YouTube' },
  { id: 'vk', name: 'VK' },
];

export function empty_board(): content_board {
  return {
    items: [],
    outlets: default_outlets.map((o) => ({ ...o })),
    shoot_days: [],
    seen: {},
    devices: [],
    reminded: '',
    pool: [],
    feed: { tags: [...default_feed_tags], from_refs: true },
    share_keys: [],
  };
}

/** первая ссылка из того, что прислало меню «поделиться» (там бывает текст вокруг) */
export function first_url(raw: string) {
  return raw.match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? '';
}

export function clean_tag(raw: string) {
  return raw.replace(/^#+/, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40);
}

const noise_tags = new Set(['shorts', 'short', 'viral', 'fyp', 'foryou', 'foryoupage', 'reels', 'reel', 'video', 'trending', 'trend', 'tiktok', 'youtube', 'instagram', 'explore', 'рек', 'рекомендации']);

/** о чём наши рефы: теги карточек и хэштеги из названий */
export function ref_terms(items: Pick<content_item, 'tags' | 'title'>[]) {
  const count = new Map<string, number>();
  for (const item of items) {
    const words = [...item.tags, ...(item.title.match(/#[\p{L}\p{N}_]+/gu) ?? [])].map(clean_tag);
    for (const w of new Set(words)) {
      if (w.length < 3 || noise_tags.has(w)) continue;
      count.set(w, (count.get(w) ?? 0) + 1);
    }
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, 16);
}

/** картинки площадок — через наш сервер: так грузится и там, где площадку режут */
export function inspo_image(url: string) {
  if (!/^https:\/\/i\.(pinimg|ytimg)\.com\//.test(url)) return url;
  return `/api/content-plan/inspo/image?u=${encodeURIComponent(url)}`;
}

export function detect_platform(raw: string): content_platform {
  const host = safe_host(raw);
  if (/(^|\.)instagram\.com$/.test(host) || host === 'instagr.am') return 'instagram';
  if (/(^|\.)youtube\.com$/.test(host) || host === 'youtu.be') return 'youtube';
  if (/(^|\.)tiktok\.com$/.test(host)) return 'tiktok';
  if (/(^|\.)(vk\.com|vk\.ru|vkvideo\.ru)$/.test(host)) return 'vk';
  return 'link';
}

function safe_host(raw: string) {
  try {
    return new URL(raw).hostname.replace(/^www\.|^m\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export function clean_url(raw: string) {
  const text = String(raw || '').trim();
  const found = text.match(/https?:\/\/[^\s<>"']+/i)?.[0] || (/^[\w.-]+\.[a-z]{2,}\//i.test(text) ? `https://${text}` : '');
  if (!found) return '';
  try {
    const url = new URL(found);
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|igsh|igshid|si$|feature$|is_from_webapp|sender_device|_r$|_t$)/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return '';
  }
}

export function youtube_id(raw: string) {
  try {
    const url = new URL(raw);
    if (url.hostname === 'youtu.be') return url.pathname.slice(1).split('/')[0] || '';
    const v = url.searchParams.get('v');
    if (v) return v;
    const m = url.pathname.match(/\/(shorts|embed|live)\/([\w-]{6,})/);
    return m?.[2] || '';
  } catch {
    return '';
  }
}

export type content_embed = { src: string; vertical: boolean } | null;

/** плеер прямо в карточке, без перехода в приложение */
export function content_embed(raw: string): content_embed {
  if (!raw) return null;
  const platform = detect_platform(raw);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (platform === 'youtube') {
    const id = youtube_id(raw);
    if (!id) return null;
    return { src: `https://www.youtube.com/embed/${id}?rel=0&playsinline=1`, vertical: url.pathname.includes('/shorts/') };
  }
  if (platform === 'instagram') {
    const m = url.pathname.match(/\/(p|reel|reels|tv)\/([\w-]+)/);
    if (!m) return null;
    const kind = m[1] === 'p' ? 'p' : 'reel';
    return { src: `https://www.instagram.com/${kind}/${m[2]}/embed/`, vertical: true };
  }
  if (platform === 'tiktok') {
    const id = url.pathname.match(/\/(video|photo)\/(\d+)/)?.[2];
    if (!id) return null;
    return { src: `https://www.tiktok.com/player/v1/${id}?rel=0&description=0&music_info=0`, vertical: true };
  }
  if (platform === 'vk') {
    const m = `${url.pathname}${url.search}${url.hash}`.match(/(video|clip)(-?\d+)_(\d+)/);
    if (!m) return null;
    return { src: `https://vk.com/video_ext.php?oid=${m[2]}&id=${m[3]}&hd=2`, vertical: m[1] === 'clip' };
  }
  return null;
}

export function link_label(item: Pick<content_item, 'title' | 'url' | 'platform'>) {
  if (item.title) return item.title;
  const host = safe_host(item.url);
  if (item.platform === 'instagram') return 'instagram';
  if (item.platform === 'tiktok') {
    const user = item.url.match(/@([\w.]+)/)?.[1];
    return user ? `@${user}` : 'tiktok';
  }
  return host || item.url;
}

export function media_url(file: Pick<content_file, 'file'>, download = false) {
  return `/api/content-plan/media/${encodeURIComponent(file.file)}${download ? '?dl=1' : ''}`;
}

export function is_video_file(file: Pick<content_file, 'type' | 'file'> | null | undefined) {
  if (!file) return false;
  return file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(file.file);
}

export function format_size(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} ГБ`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} МБ`;
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

export function outlet_id(name: string) {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return slug || `outlet-${Date.now().toString(36)}`;
}

export function iso_day(date: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(date);
}

export function shift_day(day: string, delta: number) {
  const [y, m, d] = day.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + delta));
  return next.toISOString().slice(0, 10);
}

export function days_between(from: string, to: string) {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export function is_day(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function next_shoot_day(shoot_days: string[], from: string) {
  return [...shoot_days].sort().find((d) => d >= from) || '';
}

export function is_published(item: Pick<content_item, 'posts'>) {
  return item.posts.some((p) => p.url);
}

export type shoot_state = 'wait' | 'today' | 'late' | 'edit' | 'review' | 'ready';

/** где ролик сейчас внутри «снять» */
export function shoot_state(item: content_item, today: string): shoot_state {
  if (item.edited || item.edited_gone) return item.approved ? 'ready' : 'review';
  if (item.shot) return 'edit';
  if (!item.day || item.day > today) return 'wait';
  return item.day === today ? 'today' : 'late';
}

export function shoot_hint(item: content_item, today: string) {
  const state = shoot_state(item, today);
  if (state === 'ready') return 'можно выкладывать';
  if (state === 'review') return 'на проверке';
  if (state === 'edit') return 'монтаж';
  if (state === 'today') return 'сегодня';
  if (!item.day) return '';
  const n = days_between(today, item.day);
  if (state === 'late') return `−${-n} д`;
  return n === 1 ? 'завтра' : `через ${n} д`;
}

/** новое от другого человека с момента его прошлого визита */
export function item_unseen(item: content_item, me: Pick<content_author, 'id'>, seen_at: string) {
  const fresh = (at: string, by: content_author) => by.id !== me.id && Boolean(at) && (!seen_at || at > seen_at);
  return fresh(item.touched.at, item.touched.by) || item.comments.some((c) => fresh(c.at, c.by));
}

export function unseen_count(board: content_board, me: Pick<content_author, 'id'>) {
  const seen_at = board.seen[me.id] || '';
  return board.items.filter((item) => item_unseen(item, me, seen_at)).length;
}
