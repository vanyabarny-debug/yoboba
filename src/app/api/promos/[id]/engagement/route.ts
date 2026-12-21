import { NextResponse } from 'next/server';
import {
  add_promo_comment,
  get_promo_engagement,
  record_promo_view,
  record_promo_watch,
  toggle_promo_like,
} from '@/lib/promo-engagement-server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function clean_id(raw: string) {
  return raw.trim().slice(0, 120);
}

export async function GET(
  request: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  const promo_id = clean_id(id);
  if (!promo_id) {
    return NextResponse.json({ error: 'некорректный id' }, { status: 400 });
  }
  const url = new URL(request.url);
  const visitor_id = clean_id(url.searchParams.get('visitor_id') ?? '');
  const data = await get_promo_engagement(promo_id, visitor_id);
  return NextResponse.json(data);
}

export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  const promo_id = clean_id(id);
  if (!promo_id) {
    return NextResponse.json({ error: 'некорректный id' }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as {
    action?: string;
    visitor_id?: string;
    author?: string;
    text?: string;
    watched_sec?: number;
    duration_sec?: number;
  } | null;

  const action = body?.action;
  const visitor_id = clean_id(body?.visitor_id ?? '');

  if (action === 'view') {
    const data = await record_promo_view(promo_id, visitor_id);
    return NextResponse.json(data);
  }
  if (action === 'watch') {
    const data = await record_promo_watch(
      promo_id,
      visitor_id,
      Number(body?.watched_sec) || 0,
      Number(body?.duration_sec) || 6
    );
    return NextResponse.json(data);
  }
  if (action === 'like') {
    if (!visitor_id) {
      return NextResponse.json({ error: 'нужен visitor_id' }, { status: 400 });
    }
    const data = await toggle_promo_like(promo_id, visitor_id);
    return NextResponse.json(data);
  }
  if (action === 'comment') {
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) {
      return NextResponse.json({ error: 'напишите комментарий' }, { status: 400 });
    }
    const author = typeof body?.author === 'string' ? body.author : 'гость';
    const data = await add_promo_comment(promo_id, visitor_id, author, text);
    return NextResponse.json(data);
  }

  return NextResponse.json({ error: 'неизвестное действие' }, { status: 400 });
}
