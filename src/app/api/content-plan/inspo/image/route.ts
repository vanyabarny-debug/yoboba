import { content_actor } from '@/lib/content-plan-server';

export const dynamic = 'force-dynamic';

const hosts = new Set(['i.pinimg.com', 'i.ytimg.com']);

async function grab(url: string) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; yoSquad/1.0)' } });
    return res.ok && (res.headers.get('content-type') || '').startsWith('image/') ? res : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(request: Request) {
  if (!(await content_actor())) return new Response(null, { status: 403 });
  const raw = new URL(request.url).searchParams.get('u') || '';
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (target.protocol !== 'https:' || !hosts.has(target.hostname)) return new Response(null, { status: 400 });

  let res = await grab(target.href);
  /** вертикальной обложки у части шортсов нет — берём обычную */
  if (!res && target.hostname === 'i.ytimg.com') res = await grab(target.href.replace(/\/[\w]+\.jpg$/, '/hqdefault.jpg'));
  if (!res?.body) return new Response(null, { status: 404 });
  return new Response(res.body, {
    headers: {
      'content-type': res.headers.get('content-type') || 'image/jpeg',
      'cache-control': 'private, max-age=604800, immutable',
    },
  });
}
