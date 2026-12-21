import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { designer_is_admin } from '@/lib/designer/require-admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BYTES = 50 * 1024 * 1024;

const EXT_BY_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/x-m4v': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

const ALLOWED_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'm4v', 'webm', 'mov']);

function resolve_ext(file: File): string | null {
  const by_type = EXT_BY_TYPE[file.type.toLowerCase()];
  if (by_type) return by_type;
  const raw = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_EXT.has(raw)) return null;
  if (raw === 'jpeg') return 'jpg';
  if (raw === 'm4v') return 'mp4';
  return raw;
}

export async function POST(request: Request) {
  if (!(await designer_is_admin())) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { error: 'не удалось принять файл (возможно, он больше 50 МБ)' },
      { status: 413 }
    );
  }
  const file = form.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'нет файла' }, { status: 400 });
  }
  const ext = resolve_ext(file);
  if (!ext) {
    return NextResponse.json(
      { error: 'поддерживаются PNG, JPEG, WebP, GIF, MP4, WebM и MOV' },
      { status: 400 }
    );
  }
  if (file.size === 0 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'файл пустой или больше 50 МБ' }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const id = `news-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const dir = path.join(process.cwd(), 'data', 'promo-media');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, id), buf);

  return NextResponse.json({ ok: true, url: `/api/promo-media/${id}` });
}
