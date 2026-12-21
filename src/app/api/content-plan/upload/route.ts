import { appendFile, mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { iso_day, is_day, type content_file, type content_item } from '@/lib/content-plan';
import {
  content_actor,
  disk_has_room,
  drop_files,
  media_dir,
  new_id,
  notify_content,
  sweep_parts,
  update_board,
  upload_dir,
} from '@/lib/content-plan-server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const kinds = { source: 8 * 1024 ** 3, edited: 4 * 1024 ** 3, media: 300 * 1024 ** 2 } as const;
type kind = keyof typeof kinds;
const max_chunk = 9 * 1024 ** 2;

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

function ext_of(name: string, type: string) {
  const fromName = name.toLowerCase().match(/\.([a-z0-9]{2,5})$/)?.[1];
  if (fromName) return fromName;
  if (type === 'video/quicktime') return 'mov';
  if (type.startsWith('video/')) return 'mp4';
  if (type === 'image/png') return 'png';
  if (type.startsWith('image/')) return 'jpg';
  return 'bin';
}

/** файл едет кусками по 8 МБ: nginx пускает до 50 МБ за запрос, а исходники весят гигабайты */
export async function POST(request: Request) {
  const me = await content_actor();
  if (!me) return bad('доступ запрещён', 403);
  const q = new URL(request.url).searchParams;
  const kind = q.get('kind') as kind;
  if (!(kind in kinds)) return bad('неизвестный тип');
  const upload = q.get('upload') || '';
  if (!/^[\w-]{8,48}$/.test(upload)) return bad('нет id загрузки');
  const item_id = q.get('item') || '';
  const name = (q.get('name') || 'video').slice(0, 200);
  const type = (q.get('type') || '').slice(0, 100);
  const size = Number(q.get('size'));
  const offset = Number(q.get('offset'));
  if (!Number.isFinite(size) || size <= 0 || size > kinds[kind]) return bad('файл слишком большой');
  if (!Number.isFinite(offset) || offset < 0 || offset >= size) return bad('неверный кусок');
  if (kind === 'media' && !/^(image|video)\//.test(type)) return bad('нужна картинка или видео');
  if (kind === 'edited' && !type.startsWith('video/') && !/\.(mp4|mov|m4v|webm)$/i.test(name)) return bad('нужно видео');
  if (kind !== 'media' && !item_id) return bad('нет карточки');

  const part = path.join(upload_dir, `${upload}.part`);
  await mkdir(upload_dir, { recursive: true });
  const have = (await stat(part).catch(() => null))?.size ?? 0;
  if (offset === 0 && have === 0) {
    if (!(await disk_has_room(size))) return bad('на сервере нет места', 507);
    void sweep_parts();
  }
  if (have !== offset) return NextResponse.json({ offset: have });

  const chunk = Buffer.from(await request.arrayBuffer());
  if (!chunk.length || chunk.length > max_chunk || offset + chunk.length > size) return bad('неверный кусок');
  await appendFile(part, chunk);
  const next = offset + chunk.length;
  if (next < size) return NextResponse.json({ offset: next });

  const id = new_id('f');
  const file: content_file = {
    id,
    file: `${id}.${ext_of(name, type)}`,
    name,
    size,
    type: type || 'application/octet-stream',
    at: new Date().toISOString(),
  };
  await mkdir(media_dir, { recursive: true });
  await rename(part, path.join(media_dir, file.file));

  const now = file.at;
  const day = q.get('day') || '';
  if (kind === 'media') {
    const item: content_item = {
      id: new_id('ref'),
      url: '',
      platform: 'file',
      title: '',
      thumb: '',
      media: file,
      stage: 'ref',
      day: day === '' && q.has('day') ? '' : is_day(day) ? day : iso_day(new Date()),
      shot: false,
      sources: [],
      edited: null,
      edited_gone: false,
      approved: null,
      posts: [],
      script: '',
      caption: '',
      tags: [],
      targets: [],
      comments: [],
      created_at: now,
      updated_at: now,
      planned_at: '',
      shot_at: '',
      edited_at: '',
      published_at: '',
      touched: { at: now, by: me },
      by: me,
    };
    await update_board((board) => {
      board.items.push(item);
    });
    void notify_content(me.role === 'admin' ? 'staff' : 'admin', { title: `${me.name} · контент`, body: 'новый референс' }, me.id);
    return NextResponse.json({ done: true, item });
  }

  const item = await update_board(async (board) => {
    const row = board.items.find((i) => i.id === item_id);
    if (!row) return null;
    if (kind === 'source') {
      row.sources.push(file);
      if (!row.shot) {
        row.shot = true;
        row.shot_at = now;
      }
    } else {
      /** монтаж готов — исходники больше не нужны */
      await drop_files([row.edited, ...row.sources]);
      row.sources = [];
      row.edited = file;
      row.edited_gone = false;
      row.edited_at = now;
      row.approved = me.role === 'admin' ? me : null;
      if (!row.shot) {
        row.shot = true;
        row.shot_at = row.shot_at || now;
      }
      row.touched = { at: now, by: me };
    }
    row.updated_at = now;
    return row;
  });
  if (!item) {
    await rm(path.join(media_dir, file.file), { force: true });
    return bad('карточка удалена', 404);
  }
  if (kind === 'edited' && me.role !== 'admin') {
    void notify_content('admin', { title: `${me.name} · контент`, body: `монтаж готов — посмотри: ${item.title || 'ролик'}`.slice(0, 160) }, me.id);
  }
  return NextResponse.json({ done: true, item });
}
