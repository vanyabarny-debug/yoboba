import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  add_promo_comment,
  get_promo_engagement,
  record_promo_view,
  record_promo_watch,
  toggle_promo_like,
} from '@/lib/promo-engagement-server';
import { is_supabase_configured } from '@/lib/supabase/config';
import { create_server_client } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function clean_id(raw: string) {
  return raw.trim().slice(0, 120);
}

/** ключ реального человека для подсчёта уникальных: аккаунт (user.id) → IP (хэш) → visitor_id */
async function resolve_person_key(request: Request, visitor_id: string): Promise<string> {
  if (is_supabase_configured()) {
    try {
      const supabase = await create_server_client();
      const { data } = await supabase.auth.getUser();
      if (data.user?.id) return `u:${data.user.id}`;
    } catch {
      /* гость без сессии */
    }
  }
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip = (forwarded.split(',')[0] || request.headers.get('x-real-ip') || '').trim();
  if (ip) {
    const hash = createHash('sha256').update(ip).digest('hex').slice(0, 16);
    return `ip:${hash}`;
  }
  return visitor_id ? `v:${visitor_id}` : '';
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
    const person_key = await resolve_person_key(request, visitor_id);
    const data = await record_promo_view(promo_id, visitor_id, person_key);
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
