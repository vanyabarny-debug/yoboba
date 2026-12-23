import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  clean_tag,
  clean_url,
  content_stages,
  inspo_image,
  detect_platform,
  is_day,
  is_published,
  iso_day,
  link_label,
  next_shoot_day,
  outlet_id,
  unseen_count,
  type content_author,
  type content_item,
  type content_stage,
} from '@/lib/content-plan';
import {
  clean_stale_days,
  content_actor,
  drop_files,
  make_comment,
  new_id,
  notify_content,
  parse_inspo,
  read_board,
  resolve_link,
  update_board,
} from '@/lib/content-plan-server';

export const dynamic = 'force-dynamic';

const no_store = { 'cache-control': 'private, no-store, max-age=0' };

function deny() {
  return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
}

function other(me: content_author) {
  return me.role === 'admin' ? 'staff' : 'admin';
}

function tell(me: content_author, body: string) {
  void notify_content(other(me), { title: `${me.name} · контент`, body }, me.id);
}

const day_fmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });

function day_words(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  return day_fmt.format(new Date(Date.UTC(y, m - 1, d)));
}

export async function GET(request: Request) {
  const me = await content_actor();
  if (!me) return deny();
  const board = await read_board();
  if (new URL(request.url).searchParams.get('summary')) {
    return NextResponse.json({ unseen: unseen_count(board, me) }, { headers: no_store });
  }
  return NextResponse.json(
    {
      items: board.items,
      outlets: board.outlets,
      shoot_days: board.shoot_days,
      pool: board.pool,
      feed: board.feed,
      me,
      seen_at: board.seen[me.id] || '',
      unseen: unseen_count(board, me),
    },
    { headers: no_store }
  );
}

type body = {
  action?: string;
  id?: string;
  url?: string;
  text?: string;
  day?: string;
  stage?: string;
  shot?: boolean;
  script?: string;
  caption?: string;
  tags?: string[];
  targets?: string[];
  platform?: string;
  name?: string;
  on?: boolean;
  file_id?: string;
  comment_id?: string;
  endpoint?: string;
  p256dh?: string;
  auth?: string;
  entry?: unknown;
  from_refs?: boolean;
};

function blank_item(over: Partial<content_item> & Pick<content_item, 'by' | 'created_at'>): content_item {
  return {
    id: new_id('ref'),
    url: '',
    platform: 'idea',
    title: '',
    thumb: '',
    media: null,
    stage: 'ref',
    day: '',
    shot: false,
    sources: [],
    edited: null,
    edited_gone: false,
    approved: null,
    posts: [],
    script: '',
    caption: '',
    tags: [],
    targets: [],
    comments: [],
    updated_at: over.created_at,
    planned_at: '',
    shot_at: '',
    edited_at: '',
    published_at: '',
    touched: { at: over.created_at, by: over.by },
    ...over,
  };
}

export async function POST(request: Request) {
  const me = await content_actor();
  if (!me) return deny();
  const input = ((await request.json().catch(() => null)) || {}) as body;
  const now = new Date().toISOString();
  const today = iso_day(new Date());
  const touch = (item: content_item) => {
    item.touched = { at: now, by: me };
  };

  if (input.action === 'seen') {
    await update_board((board) => {
      board.seen[me.id] = now;
    });
    return NextResponse.json({ ok: true });
  }

  if (input.action === 'device') {
    const endpoint = String(input.endpoint || '');
    if (!endpoint || !input.p256dh || !input.auth) return NextResponse.json({ error: 'нет подписки' }, { status: 400 });
    await update_board((board) => {
      board.devices = board.devices.filter((d) => d.endpoint !== endpoint);
      board.devices.push({ who: me.id, role: me.role, endpoint, p256dh: String(input.p256dh), auth: String(input.auth) });
    });
    return NextResponse.json({ ok: true });
  }

  if (input.action === 'shoot_day') {
    if (!is_day(input.day)) return NextResponse.json({ error: 'нужен день' }, { status: 400 });
    const day = input.day;
    const shoot_days = await update_board((board) => {
      const set = new Set(board.shoot_days);
      if (input.on) set.add(day);
      else set.delete(day);
      board.shoot_days = [...set].sort();
      clean_stale_days(board);
      return board.shoot_days;
    });
    if (input.on && day >= today) tell(me, `день съёмок ${day_words(day)}`);
    return NextResponse.json({ shoot_days });
  }

  if (input.action === 'outlet') {
    const name = String(input.name || '').trim().slice(0, 40);
    if (!name) return NextResponse.json({ error: 'нужно название' }, { status: 400 });
    const outlets = await update_board((board) => {
      const id = outlet_id(name);
      if (!board.outlets.some((o) => o.id === id || o.name.toLowerCase() === name.toLowerCase())) {
        board.outlets.push({ id, name });
      }
      return board.outlets;
    });
    return NextResponse.json({ outlets });
  }

  if (input.action === 'add') {
    const raw = String(input.url || input.text || '').trim();
    if (!raw) return NextResponse.json({ error: 'пусто' }, { status: 400 });
    const url = clean_url(raw);
    const meta = url ? await resolve_link(url) : { url: '', title: raw.slice(0, 500), thumb: '' };
    const stage: content_stage = content_stages.includes(input.stage as never) ? (input.stage as content_stage) : 'ref';
    const item = blank_item({
      url: meta.url,
      platform: meta.url ? detect_platform(meta.url) : 'idea',
      title: meta.title,
      thumb: meta.thumb,
      stage,
      day: input.day === '' && stage === 'ref' ? '' : is_day(input.day) ? input.day : today,
      created_at: now,
      planned_at: stage === 'shoot' ? now : '',
      by: me,
    });
    await update_board((board) => {
      board.items.push(item);
    });
    tell(me, meta.url ? `новый референс${meta.title ? `: ${meta.title}` : ''}` : `новая идея: ${meta.title.slice(0, 100)}`);
    return NextResponse.json({ item });
  }

  if (input.action === 'share_key') {
    const key = await update_board((board) => {
      const mine = board.share_keys.find((k) => k.by.id === me.id);
      if (mine && !input.on) return mine.key;
      board.share_keys = board.share_keys.filter((k) => k.by.id !== me.id);
      const next = randomBytes(18).toString('base64url');
      board.share_keys.push({ key: next, by: me });
      return next;
    });
    return NextResponse.json({ key });
  }

  if (input.action === 'feed') {
    const feed = await update_board((board) => {
      if (Array.isArray(input.tags)) {
        board.feed.tags = [...new Set(input.tags.map((t) => clean_tag(String(t))).filter(Boolean))].slice(0, 30);
      }
      if (typeof input.from_refs === 'boolean') board.feed.from_refs = input.from_refs;
      return board.feed;
    });
    return NextResponse.json({ feed });
  }

  if (input.action === 'pool_add') {
    let entry = parse_inspo(input.entry);
    const link = clean_url(String(input.url || ''));
    if (!entry && link) {
      const meta = await resolve_link(link);
      const src = /pinterest\.|pin\.it/i.test(meta.url) ? 'pinterest' : 'link';
      entry = parse_inspo({ id: `link:${meta.url}`, source: src, url: meta.url, image: meta.thumb, title: meta.title });
    }
    if (!entry) return NextResponse.json({ error: 'нужна ссылка' }, { status: 400 });
    const pool = await update_board((board) => {
      if (!board.pool.some((p) => p.id === entry.id)) board.pool.unshift({ ...entry, by: me, at: now });
      board.pool = board.pool.slice(0, 500);
      return board.pool;
    });
    return NextResponse.json({ pool });
  }

  if (input.action === 'pool_refresh') {
    const board_now = await read_board();
    const hit = board_now.pool.find((p) => p.id === input.id);
    if (!hit || hit.image || !hit.url) return NextResponse.json({ pool: board_now.pool });
    const meta = await resolve_link(hit.url);
    const pool = await update_board((board) => {
      const row = board.pool.find((p) => p.id === input.id);
      if (row && !row.image) {
        if (meta.thumb) row.image = meta.thumb;
        if (!row.title && meta.title) row.title = meta.title;
        if (/pinterest\.|pin\.it/i.test(row.url) && row.source === 'link') row.source = 'pinterest';
      }
      return board.pool;
    });
    return NextResponse.json({ pool });
  }

  if (input.action === 'pool_delete') {
    const pool = await update_board((board) => {
      board.pool = board.pool.filter((p) => p.id !== input.id);
      return board.pool;
    });
    return NextResponse.json({ pool });
  }

  /** из горы или прямо из ленты — в план */
  if (input.action === 'pool_use') {
    const entry = parse_inspo(input.entry) ?? null;
    const made = await update_board((board) => {
      const hit = board.pool.find((p) => p.id === input.id) ?? entry;
      if (!hit) return null;
      board.pool = board.pool.filter((p) => p.id !== hit.id);
      const stage: content_stage = content_stages.includes(input.stage as never) ? (input.stage as content_stage) : 'ref';
      const item = blank_item({
        url: hit.url,
        platform: detect_platform(hit.url),
        title: hit.title,
        thumb: inspo_image(hit.image),
        stage,
        day: is_day(input.day) ? input.day : stage === 'ref' ? '' : today,
        tags: hit.query ? [hit.query] : [],
        created_at: now,
        planned_at: stage === 'shoot' ? now : '',
        by: hit.by ?? me,
      });
      board.items.push(item);
      return { item, pool: board.pool };
    });
    if (!made) return NextResponse.json({ error: 'не найдено' }, { status: 404 });
    tell(me, `новый референс${made.item.title ? `: ${made.item.title.slice(0, 100)}` : ''}`);
    return NextResponse.json(made);
  }

  const id = String(input.id || '');
  if (!id) return NextResponse.json({ error: 'не указан id' }, { status: 400 });

  let gone: content_item | null = null;
  let note = '';
  const result = await update_board(async (board) => {
    const idx = board.items.findIndex((row) => row.id === id);
    if (idx < 0) return null;
    const item = board.items[idx];
    const name = link_label(item).slice(0, 80);

    if (input.action === 'delete') {
      board.items.splice(idx, 1);
      gone = item;
      return 'deleted' as const;
    }

    if (input.action === 'refresh_thumb') {
      if (!item.thumb && item.url) {
        const meta = await resolve_link(item.url);
        if (meta.thumb) item.thumb = inspo_image(meta.thumb);
        if (!item.title && meta.title) item.title = meta.title;
      }
      return item;
    }

    if (input.action === 'comment') {
      const body = String(input.text || '').trim();
      if (!body) return item;
      item.comments.push(make_comment(body, me));
      note = `${name}: ${body.slice(0, 120)}`;
    } else if (input.action === 'uncomment') {
      item.comments = item.comments.filter((c) => !(c.id === input.comment_id && (c.by.id === me.id || me.role === 'admin')));
    } else if (input.action === 'approve') {
      if (me.role !== 'admin') return 'forbidden' as const;
      item.approved = item.approved ? null : me;
      if (item.approved) {
        touch(item);
        note = `можно выкладывать: ${name}`;
      }
    } else if (input.action === 'edited_clear') {
      await drop_files([item.edited]);
      item.edited = null;
      item.edited_gone = false;
      item.edited_at = '';
      item.approved = null;
    } else if (input.action === 'source_delete') {
      const hit = item.sources.find((f) => f.id === input.file_id);
      if (hit) await drop_files([hit]);
      item.sources = item.sources.filter((f) => f.id !== input.file_id);
    } else if (input.action === 'post') {
      const platform = String(input.platform || '').slice(0, 40);
      if (!platform) return item;
      const url = clean_url(String(input.url || ''));
      const was = is_published(item);
      item.posts = item.posts.filter((p) => p.platform !== platform);
      if (url) item.posts.push({ platform, url });
      if (!was && is_published(item)) {
        item.published_at = now;
        item.stage = 'done';
        if (!item.day || item.day > today) item.day = today;
        /** готовый ролик живёт на площадке — исходники и монтаж с сервера стираем */
        await drop_files([item.edited, ...item.sources, item.media?.type.startsWith('video/') ? item.media : null]);
        if (item.edited) item.edited_gone = true;
        item.edited = null;
        item.sources = [];
        if (item.media?.type.startsWith('video/')) item.media = null;
        touch(item);
        note = `опубликовано: ${name}`;
      }
      if (!is_published(item)) item.published_at = '';
    } else {
      const was_stage = item.stage;
      if (content_stages.includes(input.stage as never)) item.stage = input.stage as content_stage;
      if (is_day(input.day)) item.day = input.day;
      else if (input.day === '' && item.stage === 'ref') item.day = '';
      if (item.stage !== 'ref' && !item.day) item.day = today;
      if (item.stage === 'shoot' && was_stage !== 'shoot') {
        item.planned_at = item.planned_at || now;
        if (!is_day(input.day) && item.day < today) item.day = next_shoot_day(board.shoot_days, today) || today;
        touch(item);
        note = `снять ${day_words(item.day)}: ${name}`;
      }
      if (typeof input.shot === 'boolean' && input.shot !== item.shot) {
        item.shot = input.shot;
        item.shot_at = input.shot ? now : '';
      }
      if (typeof input.script === 'string') item.script = input.script.slice(0, 4000);
      if (typeof input.caption === 'string') item.caption = input.caption.slice(0, 4000);
      if (Array.isArray(input.tags)) {
        item.tags = [...new Set(input.tags.map((t) => String(t).trim().slice(0, 40)).filter(Boolean))].slice(0, 12);
      }
      if (Array.isArray(input.targets)) {
        item.targets = [...new Set(input.targets.map((t) => String(t).trim().slice(0, 40)).filter(Boolean))].slice(0, 12);
      }
    }
    item.updated_at = now;
    return item;
  });

  if (!result) return NextResponse.json({ error: 'не найдено' }, { status: 404 });
  if (result === 'forbidden') return deny();
  if (result === 'deleted') {
    const removed = gone as content_item | null;
    if (removed) await drop_files([removed.edited, removed.media, ...removed.sources]);
    return NextResponse.json({ ok: true });
  }
  if (note) tell(me, note);
  return NextResponse.json({ item: result });
}
