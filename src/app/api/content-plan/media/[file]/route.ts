import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';
import { content_actor, media_dir, read_board } from '@/lib/content-plan-server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const SAFE_FILE = /^[\w-]+\.[a-z0-9]{2,5}$/i;

const CONTENT_TYPE: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

function not_found() {
  return NextResponse.json({ error: 'файл не найден' }, { status: 404 });
}

export async function GET(request: Request, ctx: { params: Promise<{ file: string }> }) {
  if (!(await content_actor())) return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  const { file } = await ctx.params;
  if (!SAFE_FILE.test(file)) return not_found();
  const full = path.join(media_dir, file);
  const info = await stat(full).catch(() => null);
  if (!info?.isFile()) return not_found();
  const size = info.size;
  const ext = file.split('.').pop()!.toLowerCase();
  const headers: Record<string, string> = {
    'content-type': CONTENT_TYPE[ext] ?? 'application/octet-stream',
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=86400',
  };

  if (new URL(request.url).searchParams.get('dl')) {
    const board = await read_board();
    const all = board.items.flatMap((i) => [i.media, i.edited, ...i.sources]);
    const name = all.find((f) => f?.file === file)?.name || file;
    headers['content-disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;
  }

  const range = request.headers.get('range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    const start = match?.[1] ? Number(match[1]) : 0;
    const end = match?.[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    if (!match || start > end || start >= size) {
      return new NextResponse(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    }
    const stream = Readable.toWeb(createReadStream(full, { start, end })) as ReadableStream;
    return new NextResponse(stream, {
      status: 206,
      headers: { ...headers, 'content-length': String(end - start + 1), 'content-range': `bytes ${start}-${end}/${size}` },
    });
  }

  const stream = Readable.toWeb(createReadStream(full)) as ReadableStream;
  return new NextResponse(stream, { status: 200, headers: { ...headers, 'content-length': String(size) } });
}
