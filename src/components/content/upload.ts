'use client';

import type { content_item } from '@/lib/content-plan';

const chunk_size = 8 * 1024 ** 2;

export type upload_kind = 'source' | 'edited' | 'media';

/** кусками, с докачкой после обрыва связи */
export async function upload_file(input: {
  file: File;
  kind: upload_kind;
  item?: string;
  day?: string;
  on_progress?: (share: number) => void;
  signal?: AbortSignal;
}): Promise<content_item> {
  const { file, kind } = input;
  const upload = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  let offset = 0;
  let fails = 0;
  while (true) {
    if (input.signal?.aborted) throw new Error('отменено');
    const q = new URLSearchParams({
      kind,
      upload,
      name: file.name || 'video.mp4',
      type: file.type || '',
      size: String(file.size),
      offset: String(offset),
    });
    if (input.item) q.set('item', input.item);
    if (input.day !== undefined) q.set('day', input.day);
    let body: { offset?: number; done?: boolean; item?: content_item; error?: string };
    try {
      const res = await fetch(`/api/content-plan/upload?${q}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/octet-stream' },
        body: file.slice(offset, offset + chunk_size),
        signal: input.signal,
      });
      body = await res.json().catch(() => ({ error: 'сервер не ответил' }));
      if (!res.ok) {
        if (res.status >= 500 && res.status !== 507 && fails < 5) throw new Error(body.error);
        throw Object.assign(new Error(body.error || 'не загрузилось'), { fatal: true });
      }
    } catch (e) {
      if ((e as { fatal?: boolean }).fatal || input.signal?.aborted || ++fails > 5) throw e;
      await new Promise((r) => setTimeout(r, 1500 * fails));
      continue;
    }
    fails = 0;
    if (body.done && body.item) {
      input.on_progress?.(1);
      return body.item;
    }
    offset = Number(body.offset) || 0;
    input.on_progress?.(offset / file.size);
  }
}
