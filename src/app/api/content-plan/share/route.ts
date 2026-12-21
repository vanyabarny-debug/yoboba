import { NextResponse } from 'next/server';
import { content_actor, read_board, share_to_pool } from '@/lib/content-plan-server';

export const dynamic = 'force-dynamic';

/**
 * «поделиться → в гору».
 * с ключом — для команды iPhone (отвечаем коротким текстом, его покажет уведомление);
 * без ключа — из нашего PWA по сессии (страница /share на Android)
 */
async function handle(request: Request) {
  const url = new URL(request.url);
  let fields: Record<string, string> = Object.fromEntries(url.searchParams);
  if (request.method === 'POST') {
    const type = request.headers.get('content-type') || '';
    if (type.includes('application/json')) {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      fields = { ...fields, ...Object.fromEntries(Object.entries(body).map(([k, v]) => [k, String(v ?? '')])) };
    } else {
      const form = await request.formData().catch(() => null);
      form?.forEach((v, k) => {
        if (typeof v === 'string') fields[k] = v;
      });
    }
  }
  const key = (fields.key || '').trim();
  const raw = [fields.url, fields.text, fields.title].filter(Boolean).join(' ');

  const by = key
    ? (await read_board()).share_keys.find((k) => k.key === key)?.by ?? null
    : await content_actor();
  if (!by) {
    return key
      ? new Response('ключ не подошёл — возьми новую команду в yoSquad', { status: 403 })
      : NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }

  const res = await share_to_pool(raw, by);
  if (key) {
    const text = !res.ok ? res.error : res.fresh ? 'в горе ✓' : 'уже в горе';
    return new Response(text, { status: res.ok ? 200 : 400, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  return NextResponse.json(res, { status: res.ok ? 200 : 400 });
}

export const GET = handle;
export const POST = handle;
