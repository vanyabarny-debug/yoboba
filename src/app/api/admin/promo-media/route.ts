import { execFile } from 'node:child_process';
import { mkdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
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

  // плавная гифка-превью (2.5 сек, 280px, 15 fps) и постер-кадр
  await generate_video_previews(source_for_preview, gif_path, jpg_path, 0, 2.5);

  return NextResponse.json({ ok: true, url: `/api/promo-media/${final_name}` });
}

async function generate_video_previews(
  video_path: string,
  gif_path: string,
  jpg_path: string,
  start_sec: number,
  duration_sec: number
): Promise<boolean> {
  const s = Math.max(0, Number.isFinite(start_sec) ? start_sec : 0);
  const d = Math.max(1, Math.min(5, Number.isFinite(duration_sec) ? duration_sec : 2.5));
  // пишем во временные файлы: при ошибке старое превью остаётся целым
  const gif_tmp = `${gif_path}.tmp.gif`;
  const jpg_tmp = `${jpg_path}.tmp.jpg`;
  const [gif_ok, jpg_ok] = await Promise.all([
    run_ffmpeg([
      '-y',
      '-ss', String(s),
      '-t', String(d),
      '-i', video_path,
      '-vf', 'fps=15,scale=280:-2:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle',
      '-loop', '0',
      gif_tmp,
    ]),
    run_ffmpeg([
      '-y',
      '-ss', String(s + 0.2),
      '-i', video_path,
      '-vframes', '1',
      '-q:v', '4',
      jpg_tmp,
    ]),
  ]);
  const gif_size = gif_ok ? (await stat(gif_tmp).catch(() => null))?.size ?? 0 : 0;
  if (gif_size > 0) await rename(gif_tmp, gif_path);
  else await unlink(gif_tmp).catch(() => {});
  if (jpg_ok) await rename(jpg_tmp, jpg_path).catch(() => {});
  else await unlink(jpg_tmp).catch(() => {});
  return gif_size > 0;
}

/** пересоздать превью-гифку и постер с выбранного момента видео */
export async function PATCH(request: Request) {
  if (!(await designer_is_admin())) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as {
    url?: string;
    start?: number;
    duration?: number;
  } | null;

  const url = typeof body?.url === 'string' ? body.url.trim() : '';
  const m = /^\/api\/promo-media\/([a-zA-Z0-9_-]+)\.(mp4|webm|mov)(\?.*)?$/i.exec(url);
  if (!m) {
    return NextResponse.json({ error: 'некорректный адрес видео' }, { status: 400 });
  }
  const base = m[1];
  const ext = m[2].toLowerCase();
  const dir = path.join(process.cwd(), 'data', 'promo-media');
  const video_path = path.join(dir, `${base}.${ext}`);
  const gif_path = path.join(dir, `${base}.gif`);
  const jpg_path = path.join(dir, `${base}.jpg`);

  const made = await generate_video_previews(
    video_path,
    gif_path,
    jpg_path,
    Number(body?.start) || 0,
    Number(body?.duration) || 2.5
  );
  if (!made) {
    return NextResponse.json(
      { error: 'не получилось собрать превью — проверь, что старт меньше длины видео' },
      { status: 422 }
    );
  }

  const v = Date.now().toString(36);
  return NextResponse.json({
    ok: true,
    url: `/api/promo-media/${base}.${ext}?v=${v}`,
    gif_url: `/api/promo-media/${base}.gif?v=${v}`,
  });
}
