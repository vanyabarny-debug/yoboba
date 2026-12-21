import { execFile } from 'node:child_process';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { NextResponse } from 'next/server';
import { designer_is_admin } from '@/lib/designer/require-admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const exec_file = promisify(execFile);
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
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov']);

function resolve_ext(file: File): string | null {
  const by_type = EXT_BY_TYPE[file.type.toLowerCase()];
  if (by_type) return by_type;
  const raw = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_EXT.has(raw)) return null;
  if (raw === 'jpeg') return 'jpg';
  if (raw === 'm4v') return 'mp4';
  return raw;
}

async function run_ffmpeg(args: string[]): Promise<boolean> {
  try {
    await exec_file('ffmpeg', args, { timeout: 120_000 });
    return true;
  } catch (e) {
    console.error('ffmpeg error', e instanceof Error ? e.message : e);
    return false;
  }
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
  const base = `news-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const dir = path.join(process.cwd(), 'data', 'promo-media');
  await mkdir(dir, { recursive: true });

  if (!VIDEO_EXT.has(ext)) {
    const id = `${base}.${ext}`;
    await writeFile(path.join(dir, id), buf);
    return NextResponse.json({ ok: true, url: `/api/promo-media/${id}` });
  }

  // видео: сохраняем оригинал во временный файл, жмём в быстрый mp4 (+faststart) и делаем превью-гифку + постер
  const raw_path = path.join(dir, `${base}-raw.${ext}`);
  const mp4_name = `${base}.mp4`;
  const mp4_path = path.join(dir, mp4_name);
  const gif_path = path.join(dir, `${base}.gif`);
  const jpg_path = path.join(dir, `${base}.jpg`);

  await writeFile(raw_path, buf);

  const transcoded = await run_ffmpeg([
    '-y',
    '-i', raw_path,
    '-vf', "scale='min(720,iw)':-2",
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '26',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '96k',
    '-movflags', '+faststart',
    mp4_path,
  ]);

  let final_name = mp4_name;
  let source_for_preview = mp4_path;

  if (transcoded) {
    await unlink(raw_path).catch(() => {});
  } else {
    // если ffmpeg недоступен локально — оставляем исходный файл
    final_name = `${base}.${ext}`;
    const fallback_path = path.join(dir, final_name);
    await writeFile(fallback_path, buf);
    await unlink(raw_path).catch(() => {});
    source_for_preview = fallback_path;
  }

  // короткая гифка-превью (3 сек, 320px, 8 fps) и постер-кадр
  await Promise.all([
    run_ffmpeg([
      '-y',
      '-i', source_for_preview,
      '-t', '3',
      '-vf', 'fps=8,scale=320:-2:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=96[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3',
      '-loop', '0',
      gif_path,
    ]),
    run_ffmpeg([
      '-y',
      '-ss', '0.3',
      '-i', source_for_preview,
      '-vframes', '1',
      '-q:v', '4',
      jpg_path,
    ]),
  ]);

  return NextResponse.json({ ok: true, url: `/api/promo-media/${final_name}` });
}
