import { NextResponse } from 'next/server';
import { clean_tag, default_feed_tags, ref_terms, type inspo_item } from '@/lib/content-plan';
import { content_actor, read_board, search_pinterest, search_youtube } from '@/lib/content-plan-server';

export const dynamic = 'force-dynamic';

/** где лента остановилась: закладки pinterest по тегам и теги, чьи шортсы уже показаны */
type cursor = { p: Record<string, string>; y: string[] };

function read_cursor(raw: string | null): cursor {
  try {
    const parsed = JSON.parse(Buffer.from(raw || '', 'base64url').toString('utf8')) as Partial<cursor>;
    return {
      p: parsed.p && typeof parsed.p === 'object' ? parsed.p : {},
      y: Array.isArray(parsed.y) ? parsed.y.map(String) : [],
    };
  } catch {
    return { p: {}, y: [] };
  }
}

function shuffle<T>(list: T[]) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export async function GET(request: Request) {
  const me = await content_actor();
  if (!me) return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const pin_q = (params.get('pin') || '').trim().slice(0, 100);
  if (pin_q) {
    const res = await search_pinterest(pin_q, params.get('bookmark') || '');
    return NextResponse.json(
      { pins: res.items, bookmark: res.next || null },
      { headers: { 'cache-control': 'private, no-store, max-age=0' } }
    );
  }
  const board = await read_board();
  const from_refs = board.feed.from_refs ? ref_terms(board.items) : [];
  const only = clean_tag(params.get('only') || '');
  const all = only ? [only] : [...new Set([...board.feed.tags, ...from_refs])];
  const terms = all.length ? all : default_feed_tags;
  const cur = read_cursor(params.get('cur'));

  /** сначала теги, где ещё не были, потом те, где есть следующая страница */
  const fresh = shuffle(terms.filter((t) => !(t in cur.p)));
  const more = shuffle(terms.filter((t) => cur.p[t] && cur.p[t] !== '-'));
  const pick = [...fresh, ...more].slice(0, 3);

  const batches = await Promise.all(
    pick.map(async (term) => {
      const youtube = cur.y.includes(term) ? null : search_youtube(term);
      const pins = await search_pinterest(term, cur.p[term] || '');
      cur.p[term] = pins.next || '-';
      const shorts = youtube ? await youtube : { items: [] };
      if (youtube) cur.y.push(term);
      return [...shuffle(pins.items).slice(0, 12), ...shuffle(shorts.items).slice(0, 8)];
    })
  );

  const saved = new Set(board.pool.map((p) => p.id));
  const unique = [...new Map(batches.flat().map((item) => [item.id, item])).values()];
  const items: (inspo_item & { saved: boolean })[] = shuffle(unique).map((item) => ({ ...item, saved: saved.has(item.id) }));
  const done = !terms.some((t) => !(t in cur.p) || (cur.p[t] && cur.p[t] !== '-'));

  return NextResponse.json(
    {
      items,
      cur: done ? '' : Buffer.from(JSON.stringify(cur)).toString('base64url'),
      tags: board.feed.tags,
      ref_tags: from_refs,
      from_refs: board.feed.from_refs,
    },
    { headers: { 'cache-control': 'private, no-store, max-age=0' } }
  );
}
