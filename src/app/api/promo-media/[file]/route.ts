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

// превью и видео пересобираются под тем же именем — браузер должен перепроверять по ETag
const CACHE_CONTROL = 'public, max-age=0, must-revalidate';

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
  let etag: string;
  let last_modified: string;
  try {
    const info = await stat(full);
    if (!info.isFile()) {
      return NextResponse.json({ error: 'файл не найден' }, { status: 404 });
    }
    size = info.size;
    etag = `"${info.mtimeMs.toString(36)}-${size.toString(36)}"`;
    last_modified = info.mtime.toUTCString();
  } catch {
    return NextResponse.json({ error: 'файл не найден' }, { status: 404 });
  }

  const base_headers = {
    'content-type': content_type,
    'accept-ranges': 'bytes',
    'cache-control': CACHE_CONTROL,
    etag,
    'last-modified': last_modified,
  };

  const if_none_match = request.headers.get('if-none-match');
  if (if_none_match && if_none_match.split(',').some((tag) => tag.trim() === etag)) {
    return new NextResponse(null, { status: 304, headers: base_headers });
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
    const stream = Readable.toWeb(createReadStream(full, { start, end })) as ReadableStream;
    return new NextResponse(stream, {
      status: 206,
      headers: {
        ...base_headers,
        'content-length': String(end - start + 1),
        'content-range': `bytes ${start}-${end}/${size}`,
      },
    });
  }

  const stream = Readable.toWeb(createReadStream(full)) as ReadableStream;
  return new NextResponse(stream, {
    status: 200,
    headers: { ...base_headers, 'content-length': String(size) },
  });
}
