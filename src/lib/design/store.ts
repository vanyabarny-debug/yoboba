import { blob_ids, type design_doc } from '@/lib/design/model';

const DB_NAME = 'yomoyo_design';
const DB_VERSION = 1;

type blob_row = { id: string; blob: Blob };

let db_promise: Promise<IDBDatabase> | null = null;
const urls = new Map<string, string>();

function open_db() {
  if (db_promise) return db_promise;
  db_promise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('thumbs')) db.createObjectStore('thumbs', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      db_promise = null;
      reject(req.error ?? new Error('хранилище браузера недоступно'));
    };
  });
  return db_promise;
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open_db();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error ?? new Error('не удалось записать в хранилище'));
    tx.onabort = () => reject(tx.error ?? new Error('не хватило места в хранилище'));
  });
}

export async function keep_storage() {
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* браузер может отказать, данные всё равно пишутся */
  }
}

export async function list_docs() {
  const all = await run<design_doc[]>('docs', 'readonly', (s) => s.getAll() as IDBRequest<design_doc[]>);
  return all.sort((a, b) => b.updated - a.updated);
}

export function get_doc(id: string) {
  return run<design_doc | undefined>('docs', 'readonly', (s) => s.get(id) as IDBRequest<design_doc | undefined>);
}

export async function put_doc(doc: design_doc) {
  await run('docs', 'readwrite', (s) => s.put(doc));
}

export async function delete_doc(id: string) {
  await run('docs', 'readwrite', (s) => s.delete(id));
  await run('thumbs', 'readwrite', (s) => s.delete(id));
  forget_url(`t:${id}`);
  await sweep_blobs();
}

export async function put_blob(blob: Blob) {
  const id = `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  await run('blobs', 'readwrite', (s) => s.put({ id, blob } satisfies blob_row));
  return id;
}

export async function get_blob(id: string) {
  const row = await run<blob_row | undefined>('blobs', 'readonly', (s) => s.get(id) as IDBRequest<blob_row | undefined>);
  return row?.blob ?? null;
}

export async function blob_url(id: string) {
  const cached = urls.get(id);
  if (cached) return cached;
  const blob = await get_blob(id);
  if (!blob) return '';
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}

export async function put_thumb(id: string, blob: Blob) {
  await run('thumbs', 'readwrite', (s) => s.put({ id, blob } satisfies blob_row));
  forget_url(`t:${id}`);
}

export async function thumb_url(id: string) {
  const key = `t:${id}`;
  const cached = urls.get(key);
  if (cached) return cached;
  const row = await run<blob_row | undefined>('thumbs', 'readonly', (s) => s.get(id) as IDBRequest<blob_row | undefined>);
  if (!row) return '';
  const url = URL.createObjectURL(row.blob);
  urls.set(key, url);
  return url;
}

function forget_url(key: string) {
  const url = urls.get(key);
  if (!url) return;
  URL.revokeObjectURL(url);
  urls.delete(key);
}

/** картинки, на которые не ссылается ни один макет, удаляются — иначе хранилище растёт после замен и отмен */
export async function sweep_blobs() {
  const docs = await list_docs();
  const used = new Set(docs.flatMap(blob_ids));
  const keys = await run<IDBValidKey[]>('blobs', 'readonly', (s) => s.getAllKeys());
  const stale = keys.map(String).filter((key) => !used.has(key));
  if (!stale.length) return;
  const db = await open_db();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('blobs', 'readwrite');
    const store = tx.objectStore('blobs');
    for (const key of stale) store.delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  for (const key of stale) forget_url(key);
}
