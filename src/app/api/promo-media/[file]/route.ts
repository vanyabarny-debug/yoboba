import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const SAFE_FILE = /^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif|mp4|webm|mov)$/;

const CONTENT_TYPE: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

export async function GET(
  request: Request,
  ctx: { params: Promise<{ file: string }> },
) {
  const { file } = await ctx.params;
  if (!SAFE_FILE.test(file)) {
    return NextResponse.json({ error: 'файл не найден' }, { status: 404 });
  }
  const ext = file.split('.').pop()?.toLowerCase() ?? 'png';
  const content_type = CONTENT_TYPE[ext] ?? 'application/octet-stream';
  const full = path.join(process.cwd(), 'data', 'promo-media', file);

  let size: number;
  try {
    const info = await stat(full);
    if (!info.isFile()) {
      return NextResponse.json({ error: 'файл не найден' }, { status: 404 });
    }
    size = info.size;
  } catch {
    return NextResponse.json({ error: 'файл не найден' }, { status: 404 });
  }

  const range = request.headers.get('range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: { 'content-range': `bytes */${size}` },
      });
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= size) {
      return new NextResponse(null, {
        status: 416,
        headers: { 'content-range': `bytes */${size}` },
      });
    }
    const chunk_size = end - start + 1;
    const stream = Readable.toWeb(createReadStream(full, { start, end })) as ReadableStream;
    return new NextResponse(stream, {
      status: 206,
      headers: {
        'content-type': content_type,
        'content-length': String(chunk_size),
        'content-range': `bytes ${start}-${end}/${size}`,
        'accept-ranges': 'bytes',
        'cache-control': 'public, max-age=31536000, immutable',
      },
    });
  }

  const stream = Readable.toWeb(createReadStream(full)) as ReadableStream;
  return new NextResponse(stream, {
    status: 200,
    headers: {
      'content-type': content_type,
      'content-length': String(size),
      'accept-ranges': 'bytes',
      'cache-control': 'public, max-age=31536000, immutable',
    },
  });
}
