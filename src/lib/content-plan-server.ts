import { mkdir, readdir, rm, stat, statfs, unlink } from 'node:fs/promises';
import path from 'node:path';
import { cookies } from 'next/headers';
import { read_json_store, write_json_store } from '@/lib/data-store';
import { read_durable_json, write_durable_json } from '@/lib/durable-json';
import { seller_id_cookie, seller_name_cookie, session_cookie } from '@/lib/session';
import { current_seller_access } from '@/lib/seller-access-server';
import {
  clean_tag,
  clean_url,
  content_stages,
  default_outlets,
  detect_platform,
  empty_board,
  first_url,
  is_day,
  iso_day,
  shift_day,
  youtube_id,
  type content_author,
  type content_board,
  type content_comment,
  type content_device,
  type content_file,
  type content_item,
  type content_role,
  type inspo_item,
} from '@/lib/content-plan';

const store_key = 'content-plan';
/** dev смотрит в тот же supabase — тестовые референсы не должны попасть на прод */
const cloud = process.env.NODE_ENV === 'production';

export const media_dir = path.join(process.cwd(), 'data', 'content-media');
export const upload_dir = path.join(media_dir, 'parts');

function text(raw: unknown, max = 4000) {
  return typeof raw === 'string' ? raw.slice(0, max) : '';
}

function parse_author(raw: unknown): content_author {
  const rec = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    id: String(rec.id || ''),
    name: String(rec.name || ''),
    role: rec.role === 'admin' ? 'admin' : 'staff',
  };
}

function parse_file(raw: unknown): content_file | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const file = String(rec.file || '');
  if (!/^[\w-]+\.[a-z0-9]{2,5}$/i.test(file)) return null;
  return {
    id: String(rec.id || file),
    file,
    name: text(rec.name, 200) || file,
    size: Number(rec.size) || 0,
    type: text(rec.type, 100),
    at: text(rec.at, 40),
  };
}

function parse_item(raw: unknown): content_item | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (!rec.id) return null;
  const url = text(rec.url, 2000);
  const media = parse_file(rec.media);
  const title = text(rec.title, 500);
  if (!url && !media && !title) return null;
  const stage = content_stages.includes(rec.stage as never) ? (rec.stage as content_item['stage']) : 'ref';
  const by = parse_author(rec.by);
  const created_at = text(rec.created_at, 40);
  const touched = (rec.touched && typeof rec.touched === 'object' ? rec.touched : null) as Record<string, unknown> | null;
  return {
    id: String(rec.id),
    url,
    platform: url ? detect_platform(url) : media ? 'file' : 'idea',
    title,
    thumb: text(rec.thumb, 2000),
    media,
    stage,
    day: is_day(rec.day) ? rec.day : rec.day === '' && stage === 'ref' ? '' : created_at.slice(0, 10),
    shot: Boolean(rec.shot),
    sources: Array.isArray(rec.sources) ? rec.sources.map(parse_file).filter((f): f is content_file => Boolean(f)) : [],
    edited: parse_file(rec.edited),
    edited_gone: Boolean(rec.edited_gone),
    approved: rec.approved ? parse_author(rec.approved) : null,
    posts: Array.isArray(rec.posts)
      ? rec.posts
          .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === 'object')
          .map((p) => ({ platform: text(p.platform, 40), url: text(p.url, 2000) }))
          .filter((p) => p.platform)
      : rec.published_url
        ? [{ platform: detect_platform(String(rec.published_url)), url: String(rec.published_url) }]
        : [],
    script: text(rec.script),
    caption: text(rec.caption),
    tags: Array.isArray(rec.tags) ? [...new Set(rec.tags.map((t) => text(t, 40).trim()).filter(Boolean))].slice(0, 12) : [],
    targets: Array.isArray(rec.targets) ? [...new Set(rec.targets.map((t) => text(t, 40).trim()).filter(Boolean))].slice(0, 12) : [],
    comments: Array.isArray(rec.comments)
      ? rec.comments
          .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object')
          .map((c) => ({ id: String(c.id), text: String(c.text || ''), at: String(c.at || ''), by: parse_author(c.by) }))
      : [],
    created_at,
    updated_at: text(rec.updated_at, 40) || created_at,
    planned_at: text(rec.planned_at, 40),
    shot_at: text(rec.shot_at, 40),
    edited_at: text(rec.edited_at, 40),
    published_at: text(rec.published_at, 40),
    touched: touched ? { at: text(touched.at, 40), by: parse_author(touched.by) } : { at: created_at, by },
    by,
  };
}

function parse_device(raw: unknown): content_device | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (!rec.endpoint || !rec.p256dh || !rec.auth) return null;
  return {
    who: String(rec.who || ''),
    role: rec.role === 'admin' ? 'admin' : 'staff',
    endpoint: String(rec.endpoint),
    p256dh: String(rec.p256dh),
    auth: String(rec.auth),
  };
}

export async function read_board(): Promise<content_board> {
  const raw = cloud
    ? await read_durable_json<content_board>(store_key, empty_board(), { migrate: true })
    : await read_json_store<content_board>(store_key, empty_board());
  const base = empty_board();
  if (!raw || typeof raw !== 'object') return base;
  const outlets = Array.isArray(raw.outlets)
    ? raw.outlets
        .filter((o) => o && typeof o === 'object' && o.id && o.name)
        .map((o) => ({ id: String(o.id), name: String(o.name).slice(0, 40) }))
    : default_outlets.map((o) => ({ ...o }));
  return {
    items: (Array.isArray(raw.items) ? raw.items : []).map(parse_item).filter((x): x is content_item => Boolean(x)),
    outlets,
    shoot_days: Array.isArray(raw.shoot_days) ? [...new Set(raw.shoot_days.filter(is_day))].sort() : [],
    seen: raw.seen && typeof raw.seen === 'object' ? { ...raw.seen } : {},
    devices: Array.isArray(raw.devices) ? raw.devices.map(parse_device).filter((d): d is content_device => Boolean(d)) : [],
    reminded: is_day(raw.reminded) ? raw.reminded : '',
    pool: (Array.isArray(raw.pool) ? raw.pool : []).map(parse_inspo).filter((x): x is inspo_item => Boolean(x)),
    feed:
      raw.feed && typeof raw.feed === 'object'
        ? {
            tags: Array.isArray(raw.feed.tags) ? [...new Set(raw.feed.tags.map((t) => clean_tag(String(t))).filter(Boolean))].slice(0, 30) : [],
            from_refs: raw.feed.from_refs !== false,
          }
        : base.feed,
    share_keys: Array.isArray(raw.share_keys)
      ? raw.share_keys
          .filter((k) => k && typeof k === 'object' && /^[\w-]{16,64}$/.test(String(k.key)))
          .map((k) => ({ key: String(k.key), by: parse_author(k.by) }))
      : [],
  };
}

/** ссылка из «поделиться» — в гору; одну и ту же второй раз не кладём */
export async function share_to_pool(raw: string, by: content_author) {
  const link = clean_url(first_url(raw));
  if (!link) return { ok: false as const, error: 'не нашлось ссылки' };
  const meta = await resolve_link(link);
  const entry = parse_inspo({
    id: `link:${meta.url}`,
    source: 'link',
    url: meta.url,
    image: meta.thumb,
    title: meta.title,
  });
  if (!entry) return { ok: false as const, error: 'не та ссылка' };
  const fresh = await update_board((board) => {
    if (board.pool.some((p) => p.id === entry.id)) return false;
    board.pool.unshift({ ...entry, by, at: new Date().toISOString() });
    board.pool = board.pool.slice(0, 500);
    return true;
  });
  return { ok: true as const, fresh, title: meta.title };
}

export function parse_inspo(raw: unknown): inspo_item | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const url = text(rec.url, 2000);
  const image = text(rec.image, 2000);
  if (!rec.id || !/^https?:\/\//.test(url) || (image && !/^https?:\/\//.test(image))) return null;
  const video = text(rec.video, 2000);
  return {
    id: text(rec.id, 200),
    source: rec.source === 'pinterest' || rec.source === 'youtube' ? rec.source : 'link',
    url,
    image,
    video: /^https?:\/\//.test(video) ? video : '',
    title: text(rec.title, 300),
    author: text(rec.author, 80),
    w: Math.max(0, Number(rec.w) || 0),
    h: Math.max(0, Number(rec.h) || 0),
    query: text(rec.query, 60),
    by: rec.by ? parse_author(rec.by) : undefined,
    at: text(rec.at, 40) || undefined,
  };
}

const browser_ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';

const search_cache = new Map<string, { at: number; value: { items: inspo_item[]; next: string } }>();

async function cached(key: string, fn: () => Promise<{ items: inspo_item[]; next: string }>) {
  const hit = search_cache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.value;
  const value = await fn();
  if (value.items.length) {
    if (search_cache.size > 300) search_cache.clear();
    search_cache.set(key, { at: Date.now(), value });
  }
  return value;
}

async function fetch_json(url: string, headers: Record<string, string>, ms = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'user-agent': browser_ua, ...headers } });
    return res.ok ? await res.text() : '';
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

type pin = {
  id?: string;
  grid_title?: string;
  title?: string;
  link?: string;
  images?: Record<string, { url?: string; width?: number; height?: number }>;
  videos?: { video_list?: Record<string, { url?: string }> };
  pinner?: { username?: string; full_name?: string };
};

/** поиск пинов — тот же запрос, что делает сайт pinterest, ключ не нужен */
export function search_pinterest(query: string, bookmark = '') {
  return cached(`pin:${query}:${bookmark}`, async () => {
    const options = { query, scope: 'pins', page_size: 25, bookmarks: bookmark ? [bookmark] : [] };
    const url =
      'https://www.pinterest.com/resource/BaseSearchResource/get/?source_url=' +
      encodeURIComponent(`/search/pins/?q=${query}`) +
      '&data=' +
      encodeURIComponent(JSON.stringify({ options, context: {} }));
    const body = await fetch_json(url, {
      accept: 'application/json',
      'x-requested-with': 'XMLHttpRequest',
      'x-pinterest-pws-handler': 'www/search/[scope].js',
    });
    try {
      const json = JSON.parse(body) as { resource_response?: { data?: { results?: pin[] } | pin[]; bookmark?: string } };
      const data = json.resource_response?.data;
      const pins = (Array.isArray(data) ? data : data?.results) ?? [];
      const items = pins
        .filter((p) => p.id && p.images)
        .map((p): inspo_item => {
          const img = p.images?.['736x'] || p.images?.orig || Object.values(p.images ?? {})[0] || {};
          const vids = p.videos?.video_list ?? {};
          const video = vids.V_720P?.url || vids.V_EXP7?.url || Object.values(vids).find((v) => v.url?.endsWith('.mp4'))?.url || '';
          const numeric = /^\d+$/.test(String(p.id));
          return {
            id: `pinterest:${p.id}`,
            source: 'pinterest',
            url: numeric ? `https://www.pinterest.com/pin/${p.id}/` : p.link || img.url || '',
            image: img.url || '',
            video,
            title: (p.grid_title || p.title || '').trim().slice(0, 300),
            author: p.pinner?.full_name || p.pinner?.username || '',
            w: img.width || 0,
            h: img.height || 0,
            query,
          };
        })
        .filter((p) => p.image && p.url);
      const next = json.resource_response?.bookmark || '';
      return { items, next: next && next !== '-end-' ? next : '' };
    } catch {
      return { items: [], next: '' };
    }
  });
}

type yt_node = Record<string, unknown>;

/** шортсы из выдачи youtube — разбираем то же, что видит браузер */
export function search_youtube(query: string) {
  return cached(`yt:${query}`, async () => {
    const html = await fetch_json(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(`${query} shorts`)}&sp=EgIYAQ%253D%253D`,
      { 'accept-language': 'ru,en;q=0.8' }
    );
    const raw = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/)?.[1];
    if (!raw) return { items: [], next: '' };
    const items: inspo_item[] = [];
    const seen = new Set<string>();
    const add = (id: unknown, title: unknown, author: unknown) => {
      const vid = String(id || '');
      if (!/^[\w-]{11}$/.test(vid) || seen.has(vid)) return;
      seen.add(vid);
      items.push({
        id: `youtube:${vid}`,
        source: 'youtube',
        url: `https://www.youtube.com/shorts/${vid}`,
        image: `https://i.ytimg.com/vi/${vid}/oar2.jpg`,
        video: '',
        title: String(title || '').slice(0, 300),
        author: String(author || ''),
        w: 9,
        h: 16,
        query,
      });
    };
    const walk = (node: unknown, depth = 0) => {
      if (!node || typeof node !== 'object' || depth > 40) return;
      const o = node as yt_node;
      const lock = o.shortsLockupViewModel as yt_node | undefined;
      if (lock) {
        const tap = (lock.onTap as yt_node | undefined)?.innertubeCommand as yt_node | undefined;
        const meta = lock.overlayMetadata as { primaryText?: { content?: string } } | undefined;
        add((tap?.reelWatchEndpoint as yt_node | undefined)?.videoId, meta?.primaryText?.content, '');
      }
      const vr = o.videoRenderer as
        | { videoId?: string; title?: { runs?: { text?: string }[] }; ownerText?: { runs?: { text?: string }[] } }
        | undefined;
      if (vr) add(vr.videoId, vr.title?.runs?.[0]?.text, vr.ownerText?.runs?.[0]?.text);
      for (const value of Object.values(o)) walk(value, depth + 1);
    };
    try {
      walk(JSON.parse(raw));
    } catch {
      /* youtube сменил разметку — лента живёт на остальных */
    }
    return { items, next: '' };
  });
}

let queue: Promise<unknown> = Promise.resolve();

/** запись по очереди: два человека на доске не затирают друг друга */
export function update_board<T>(fn: (board: content_board) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const board = await read_board();
    const out = await fn(board);
    if (cloud) await write_durable_json(store_key, board);
    else await write_json_store(store_key, board);
    return out;
  });
  queue = run.catch(() => {});
  return run;
}

export async function content_actor(): Promise<content_author | null> {
  const store = await cookies();
  const role = store.get(session_cookie)?.value;
  if (role === 'admin') {
    try {
      const { admin_account_actor } = await import('@/lib/admin-account-server');
      const account = await admin_account_actor();
      return { id: 'admin', name: account.name || 'админ', role: 'admin' };
    } catch {
      return { id: 'admin', name: 'админ', role: 'admin' };
    }
  }
  if (role !== 'seller') return null;
  const access = await current_seller_access();
  if (!access?.content) return null;
  return {
    id: store.get(seller_id_cookie)?.value || 'seller',
    name: store.get(seller_name_cookie)?.value?.trim() || 'контент',
    role: 'staff',
  };
}

export function new_id(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function fetch_text(url: string, ms = 5000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; yoSquad/1.0)', 'accept-language': 'ru,en' },
    });
    return { url: res.url, ok: res.ok, text: res.ok ? await res.text() : '' };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** короткие ссылки → полные, название и обложка там, где площадка отдаёт их без ключа */
function extract_meta(html: string, names: string[]): string {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i');
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i');
    const m = html.match(re1) || html.match(re2);
    if (m?.[1]) return m[1].replace(/&amp;/g, '&').trim();
  }
  return '';
}

export async function resolve_link(url: string): Promise<{ url: string; title: string; thumb: string }> {
  let full = url;
  const is_short =
    /\/\/(vm|vt)\.tiktok\.com\//i.test(url) ||
    /tiktok\.com\/t\//i.test(url) ||
    /\/\/pin\.it\//i.test(url);
  let prefetched_html = '';
  if (is_short) {
    const hit = await fetch_text(url);
    if (hit?.url) full = hit.url.split('?')[0];
    if (hit?.text) prefetched_html = hit.text;
  }
  if (/^https?:\/\/i\.pinimg\.com\//i.test(full) || /\.(jpe?g|png|webp|gif)(\?|$)/i.test(full)) {
    return { url: full, title: '', thumb: full };
  }
  const platform = detect_platform(full);
  const oembed =
    platform === 'youtube' && youtube_id(full)
      ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(full)}`
      : platform === 'tiktok'
        ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(full)}`
        : '';
  let title = '';
  let thumb = '';
  if (oembed) {
    const hit = await fetch_text(oembed);
    try {
      const body = JSON.parse(hit?.text || '{}') as { title?: string; thumbnail_url?: string; author_name?: string };
      title = (body.title || body.author_name || '').trim().slice(0, 140);
      thumb = body.thumbnail_url || '';
    } catch {
      /* площадка не ответила — остаётся ссылка */
    }
  }
  if (platform === 'youtube' && !thumb && youtube_id(full)) thumb = `https://i.ytimg.com/vi/${youtube_id(full)}/hqdefault.jpg`;
  if (!thumb) {
    const html = prefetched_html || (await fetch_text(full))?.text || '';
    if (html) {
      thumb = extract_meta(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src']);
      if (!thumb && /pinterest\./i.test(full)) {
        const pin_img = html.match(/https:\/\/i\.pinimg\.com\/(?:originals|736x|564x|474x)\/[^\s"'<>\\]+\.(?:jpg|jpeg|png|webp)/i);
        if (pin_img?.[0]) thumb = pin_img[0];
      }
      if (!title) {
        title = extract_meta(html, ['og:title', 'twitter:title']).slice(0, 140);
      }
    }
  }
  return { url: full, title, thumb };
}

export function make_comment(body: string, by: content_author): content_comment {
  return { id: new_id('c'), text: body.trim().slice(0, 2000), at: new Date().toISOString(), by };
}

export async function drop_files(files: (content_file | null | undefined)[]) {
  for (const f of files) {
    if (!f) continue;
    await unlink(path.join(media_dir, path.basename(f.file))).catch(() => {});
  }
}

/** места на диске хватит с запасом под сервер и базы */
export async function disk_has_room(bytes: number) {
  await mkdir(upload_dir, { recursive: true });
  try {
    const fs = await statfs(media_dir);
    return fs.bavail * fs.bsize - bytes > 2 * 1024 ** 3;
  } catch {
    return true;
  }
}

/** брошенные недогрузки старше суток */
export async function sweep_parts() {
  const names = await readdir(upload_dir).catch(() => [] as string[]);
  const cutoff = Date.now() - 24 * 3600_000;
  for (const name of names) {
    const full = path.join(upload_dir, name);
    const info = await stat(full).catch(() => null);
    if (info && info.mtimeMs < cutoff) await rm(full, { force: true }).catch(() => {});
  }
}

type push_body = { title: string; body: string; url: string };

async function push_devices(devices: content_device[], payload: push_body) {
  if (!devices.length) return;
  const [{ default: webpush }, { get_vapid_keys }] = await Promise.all([import('web-push'), import('@/lib/vapid')]);
  const vapid = await get_vapid_keys();
  if (!vapid.publicKey || !vapid.privateKey) return;
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const json = JSON.stringify({
    title: payload.title,
    body: payload.body,
    tag: `content-${Date.now()}`,
    renotify: true,
    data: { url: payload.url },
  });
  const dead: string[] = [];
  for (const d of devices) {
    try {
      await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, json);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) dead.push(d.endpoint);
    }
  }
  if (dead.length) {
    await update_board((board) => {
      board.devices = board.devices.filter((d) => !dead.includes(d.endpoint));
    }).catch(() => {});
  }
}

/** контент-сотрудники: аккаунт гостя, к которому они привязаны */
async function staff_profiles(): Promise<string[]> {
  const [{ get_sellers }, { parse_seller_access }] = await Promise.all([
    import('@/lib/sellers-server'),
    import('@/lib/seller-access'),
  ]);
  const sellers = await get_sellers();
  return sellers
    .filter((s) => s.is_active && parse_seller_access(s.access).content && s.profile_id)
    .map((s) => s.profile_id as string);
}

/** сообщить второй стороне: админ ↔ контент. себе не шлём */
export async function notify_content(to: content_role, payload: Omit<push_body, 'url'>, except = '') {
  if (process.env.NODE_ENV !== 'production') return;
  try {
    const board = await read_board();
    const devices = board.devices.filter((d) => d.role === to && d.who !== except);
    const sent = new Set(devices.map((d) => d.endpoint));
    const url = to === 'admin' ? '/admin/designer' : '/seller/content';
    await push_devices(devices, { ...payload, url });
    if (to === 'staff') {
      const { send_push_to_user_id } = await import('@/lib/push-server');
      for (const id of await staff_profiles()) {
        await send_push_to_user_id(
          id,
          { title: payload.title, body: payload.body, tag: `content-${Date.now()}`, renotify: true, data: { url } },
          [...sent]
        ).catch(() => {});
      }
    }
  } catch (e) {
    console.warn('content push', e instanceof Error ? e.message : e);
  }
}

/** утром — что снимаем сегодня и что зависло */
export async function morning_reminder() {
  const now = new Date();
  const today = iso_day(now);
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Moscow', hour: '2-digit', hour12: false }).format(now));
  if (hour < 9 || hour >= 21) return;
  const board = await read_board();
  if (board.reminded === today) return;
  await update_board((b) => {
    b.reminded = today;
  });
  const shoot = board.items.filter((i) => i.stage === 'shoot' && !i.shot);
  const now_list = shoot.filter((i) => i.day === today);
  const late = shoot.filter((i) => i.day && i.day < today);
  const is_shoot_day = board.shoot_days.includes(today);
  if (!now_list.length && !late.length && !is_shoot_day) return;
  const parts: string[] = [];
  if (now_list.length) parts.push(`сегодня снимаем ${now_list.length}`);
  else if (is_shoot_day) parts.push('сегодня день съёмок');
  if (late.length) parts.push(`не снято с прошлых дней: ${late.length}`);
  const body = parts.join(' · ');
  await notify_content('staff', { title: 'съёмка', body });
  await notify_content('admin', { title: 'съёмка', body });
}

export function clean_stale_days(board: content_board) {
  const keep_from = shift_day(iso_day(new Date()), -400);
  board.shoot_days = board.shoot_days.filter((d) => d >= keep_from);
}
