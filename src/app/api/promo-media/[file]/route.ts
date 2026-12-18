import { readFile } from 'node:fs/promises';
import path from 'node:path';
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
  _request: Request,
  ctx: { params: Promise<{ file: string }> },
) {
  const { file } = await ctx.params;
  if (!SAFE_FILE.test(file)) {
    return NextResponse.json({ error: 'файл не найден' }, { status: 404 });
  }
  const ext = file.split('.').pop()?.toLowerCase() ?? 'png';
  const full = path.join(process.cwd(), 'data', 'promo-media', file);
  try {
    const bytes = await readFile(full);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'content-type': CONTENT_TYPE[ext] ?? 'application/octet-stream',
        'content-length': String(bytes.length),
        'cache-control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return NextResponse.json({ error: 'файл не найден' }, { status: 404 });
  }
}
