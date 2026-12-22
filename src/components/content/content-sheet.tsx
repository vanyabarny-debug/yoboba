'use client';

import { useState } from 'react';
import { content_stages, content_stage_label, type content_item, type content_stage } from '@/lib/content-plan';

type props = {
  items: content_item[];
  on_patch: (id: string, patch: Partial<content_item>, body: Record<string, unknown>) => void;
  on_add: (text: string, day: string) => void;
  on_remove: (id: string) => void;
  on_open: (id: string) => void;
};

export default function ContentSheet({ items, on_patch, on_add, on_remove, on_open }: props) {
  const [new_text, set_new_text] = useState('');
  const [new_day, set_new_day] = useState('');

  const sorted = [...items].sort((a, b) => {
    if (!a.day && !b.day) return b.created_at.localeCompare(a.created_at);
    if (!a.day) return 1;
    if (!b.day) return -1;
    return a.day.localeCompare(b.day) || a.created_at.localeCompare(b.created_at);
  });

  function commit_new() {
    const text = new_text.trim();
    if (!text) return;
    set_new_text('');
    on_add(text, new_day);
  }

  return (
    <div className="mt-2 overflow-x-auto rounded-2xl border border-neutral-200 bg-white">
      <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
            <th className="w-8 border-r border-neutral-200 px-2 py-2 text-center">#</th>
            <th className="w-[132px] border-r border-neutral-200 px-2 py-2">дата</th>
            <th className="w-[124px] border-r border-neutral-200 px-2 py-2">этап</th>
            <th className="min-w-[180px] border-r border-neutral-200 px-2 py-2">идея / название</th>
            <th className="min-w-[200px] border-r border-neutral-200 px-2 py-2">сценарий / заметка</th>
            <th className="w-[150px] border-r border-neutral-200 px-2 py-2">ссылка</th>
            <th className="w-14 px-2 py-2 text-center">···</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200">
          {sorted.map((item, idx) => (
            <SheetRow
              key={item.id}
              index={idx + 1}
              item={item}
              on_patch={on_patch}
              on_remove={on_remove}
              on_open={on_open}
            />
          ))}
          <tr className="bg-neutral-50/60">
            <td className="border-r border-neutral-200 px-2 py-1.5 text-center text-xs text-neutral-400">+</td>
            <td className="border-r border-neutral-200 p-0">
              <input
                type="date"
                value={new_day}
                onChange={(e) => set_new_day(e.target.value)}
                className="w-full bg-transparent px-2 py-2 text-xs text-neutral-700 outline-none focus:bg-blue-50/50"
              />
            </td>
            <td className="border-r border-neutral-200 px-2 py-1.5 text-xs text-neutral-400">реф</td>
            <td colSpan={3} className="border-r border-neutral-200 p-0">
              <input
                value={new_text}
                onChange={(e) => set_new_text(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commit_new();
                  }
                }}
                placeholder="новая строка: идея или ссылка, Enter чтобы добавить…"
                className="w-full bg-transparent px-2.5 py-2 text-[13px] outline-none placeholder:text-neutral-400 focus:bg-blue-50/50"
              />
            </td>
            <td className="px-1 text-center">
              <button
                type="button"
                disabled={!new_text.trim()}
                onClick={commit_new}
                className="rounded-lg bg-neutral-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-30"
              >
                +
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function SheetRow({
  index,
  item,
  on_patch,
  on_remove,
  on_open,
}: {
  index: number;
  item: content_item;
  on_patch: (id: string, patch: Partial<content_item>, body: Record<string, unknown>) => void;
  on_remove: (id: string) => void;
  on_open: (id: string) => void;
}) {
  const [title, set_title] = useState(item.title);
  const [script, set_script] = useState(item.script);
  const [url, set_url] = useState(item.url);

  // синхронизация, если элемент обновился с сервера
  const [prev_key, set_prev_key] = useState(`${item.title}\0${item.script}\0${item.url}`);
  const cur_key = `${item.title}\0${item.script}\0${item.url}`;
  if (cur_key !== prev_key) {
    set_prev_key(cur_key);
    set_title(item.title);
    set_script(item.script);
    set_url(item.url);
  }

  function save_title() {
    const next = title.trim();
    if (next === item.title) return;
    on_patch(item.id, { title: next }, { action: 'update', id: item.id, title: next });
  }

  function save_script() {
    const next = script.trim();
    if (next === item.script) return;
    on_patch(item.id, { script: next }, { action: 'update', id: item.id, script: next });
  }

  function save_url() {
    const next = url.trim();
    if (next === item.url) return;
    on_patch(item.id, { url: next }, { action: 'update', id: item.id, url: next });
  }

  return (
    <tr className="group hover:bg-neutral-50/70">
      <td className="border-r border-neutral-200 px-2 py-1 text-center text-xs tabular-nums text-neutral-400">
        {index}
      </td>
      <td className="border-r border-neutral-200 p-0">
        <input
          type="date"
          value={item.day}
          onChange={(e) => {
            const day = e.target.value;
            on_patch(item.id, { day }, { action: 'update', id: item.id, day });
          }}
          className="w-full bg-transparent px-2 py-2 text-xs tabular-nums text-neutral-800 outline-none focus:bg-blue-50/50"
        />
      </td>
      <td className="border-r border-neutral-200 p-0">
        <select
          value={item.stage}
          onChange={(e) => {
            const stage = e.target.value as content_stage;
            on_patch(item.id, { stage }, { action: 'update', id: item.id, stage });
          }}
          className="w-full bg-transparent px-2 py-2 text-xs font-medium text-neutral-800 outline-none focus:bg-blue-50/50"
        >
          {content_stages.map((s) => (
            <option key={s} value={s}>
              {content_stage_label[s]}
            </option>
          ))}
        </select>
      </td>
      <td className="border-r border-neutral-200 p-0">
        <input
          value={title}
          onChange={(e) => set_title(e.target.value)}
          onBlur={save_title}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
          }}
          placeholder="—"
          className="w-full bg-transparent px-2.5 py-2 text-[13px] text-neutral-900 outline-none focus:bg-blue-50/50"
        />
      </td>
      <td className="border-r border-neutral-200 p-0">
        <input
          value={script}
          onChange={(e) => set_script(e.target.value)}
          onBlur={save_script}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
          }}
          placeholder="—"
          className="w-full bg-transparent px-2.5 py-2 text-[13px] text-neutral-700 outline-none focus:bg-blue-50/50"
        />
      </td>
      <td className="border-r border-neutral-200 p-0">
        <div className="flex items-center">
          <input
            value={url}
            onChange={(e) => set_url(e.target.value)}
            onBlur={save_url}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
            }}
            placeholder="—"
            className="min-w-0 flex-1 bg-transparent px-2 py-2 text-xs text-neutral-600 outline-none focus:bg-blue-50/50"
          />
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 px-1.5 text-neutral-400 hover:text-neutral-900"
              title="открыть ссылку"
            >
              ↗
            </a>
          ) : null}
        </div>
      </td>
      <td className="px-1 py-1 text-center">
        <div className="flex items-center justify-center gap-1">
          <button
            type="button"
            onClick={() => on_open(item.id)}
            className="rounded px-1.5 py-1 text-xs text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900"
            title="карточка"
          >
            •••
          </button>
          <button
            type="button"
            onClick={() => on_remove(item.id)}
            className="rounded px-1.5 py-1 text-xs text-neutral-400 hover:bg-red-50 hover:text-red-600"
            title="удалить"
          >
            ×
          </button>
        </div>
      </td>
    </tr>
  );
}
