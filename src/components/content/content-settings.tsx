'use client';

import { useEffect, useRef, useState } from 'react';
import {
  content_stage_label,
  content_stages,
  format_size,
  media_url,
  shoot_hint,
  shoot_state,
  type content_author,
  type content_item,
  type content_outlet,
} from '@/lib/content-plan';
import { CheckDot, PlatformGlyph, long_fmt, utc } from '@/components/content/content-ui';
import { upload_file, type upload_kind } from '@/components/content/upload';

export type board_patch = Partial<Pick<content_item, 'stage' | 'day' | 'shot' | 'script' | 'caption' | 'tags' | 'targets'>>;

type props = {
  item: content_item;
  me: content_author;
  today: string;
  outlets: content_outlet[];
  all_tags: string[];
  shoot_days: string[];
  on_close: () => void;
  on_patch: (p: board_patch) => void;
  on_act: (body: Record<string, unknown>) => Promise<void>;
  on_item: (item: content_item) => void;
  on_outlet: (name: string) => Promise<void>;
  on_delete: () => void;
};

function Field({ value, placeholder, on_save }: { value: string; placeholder: string; on_save: (v: string) => void }) {
  const [draft, set_draft] = useState(value);
  return (
    <textarea
      value={draft}
      onChange={(e) => set_draft(e.target.value)}
      onBlur={() => draft !== value && on_save(draft)}
      rows={1}
      placeholder={placeholder}
      className="min-h-[2rem] w-full resize-none bg-transparent py-1 text-sm text-neutral-800 outline-none placeholder:text-neutral-300 [field-sizing:content]"
    />
  );
}

function PostLink({ url, on_save }: { url: string; on_save: (url: string) => void }) {
  const [draft, set_draft] = useState(url);
  return (
    <input
      value={draft}
      onChange={(e) => set_draft(e.target.value)}
      onBlur={() => draft.trim() !== url && on_save(draft.trim())}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      placeholder="ссылка на пост"
      inputMode="url"
      className="min-w-0 flex-1 rounded-lg bg-neutral-100 px-2.5 py-1 text-xs text-neutral-800 outline-none placeholder:text-neutral-400"
    />
  );
}

export default function ContentSettings({
  item,
  me,
  today,
  outlets,
  all_tags,
  shoot_days,
  on_close,
  on_patch,
  on_act,
  on_item,
  on_outlet,
  on_delete,
}: props) {
  const [loading, set_loading] = useState<{ kind: upload_kind; share: number } | null>(null);
  const [error, set_error] = useState('');
  const [tag_draft, set_tag_draft] = useState('');
  const [new_outlet, set_new_outlet] = useState<string | null>(null);
  const source_input = useRef<HTMLInputElement>(null);
  const edit_input = useRef<HTMLInputElement>(null);
  const day_input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const on_key = (e: KeyboardEvent) => e.key === 'Escape' && on_close();
    window.addEventListener('keydown', on_key);
    return () => {
      window.removeEventListener('keydown', on_key);
      abort.current?.abort();
    };
  }, [on_close]);

  const state = shoot_state(item, today);
  const hint = item.stage === 'shoot' ? shoot_hint(item, today) : '';
  const posted = new Map(item.posts.map((p) => [p.platform, p.url]));
  const show_links = item.stage === 'done' || state === 'ready' || state === 'review';

  async function upload(kind: upload_kind, files: FileList | null) {
    if (!files?.length || loading) return;
    set_error('');
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      for (const file of [...files]) {
        set_loading({ kind, share: 0 });
        const next = await upload_file({
          file,
          kind,
          item: item.id,
          signal: ctrl.signal,
          on_progress: (share) => set_loading({ kind, share }),
        });
        on_item(next);
      }
    } catch (e) {
      if (!ctrl.signal.aborted) set_error(e instanceof Error ? e.message : 'не загрузилось');
    } finally {
      set_loading(null);
      abort.current = null;
    }
  }

  function add_tag(raw: string) {
    const clean = raw.replace(/^#+/, '').trim().slice(0, 40);
    set_tag_draft('');
    if (!clean || item.tags.includes(clean)) return;
    on_patch({ tags: [...item.tags, clean] });
  }

  function toggle_target(id: string) {
    const has = item.targets.includes(id);
    on_patch({ targets: has ? item.targets.filter((x) => x !== id) : [...item.targets, id] });
  }

  const suggestions = all_tags.filter((t) => !item.tags.includes(t)).slice(0, 8);
  const is_shoot_day = Boolean(item.day) && shoot_days.includes(item.day);

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center">
      <button type="button" aria-label="закрыть" onClick={on_close} className="absolute inset-0 bg-black/25" />
      <div className="relative flex max-h-[85dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:w-[400px] sm:rounded-3xl">
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <div className="flex items-center gap-4 text-[13px]">
            {content_stages.map((stage) => (
              <button
                key={stage}
                type="button"
                onClick={() => on_patch({ stage })}
                className={`transition-colors ${
                  item.stage === stage ? 'font-semibold text-neutral-900' : 'text-neutral-400 hover:text-neutral-700'
                }`}
              >
                {content_stage_label[stage]}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="удалить"
              onClick={() => confirm('удалить карточку?') && on_delete()}
              className="grid h-8 w-8 place-items-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-accent"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="закрыть"
              onClick={on_close}
              className="grid h-8 w-8 place-items-center rounded-full text-neutral-400 hover:bg-neutral-100"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pt-2 pb-[calc(1.25rem+var(--safe-bottom))]">
          {/* дата */}
          <div className="flex items-center gap-3">
            <label className="relative inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-neutral-600 hover:text-neutral-900">
              {is_shoot_day ? <span className="h-1.5 w-1.5 rounded-full bg-accent" /> : null}
              {item.day ? long_fmt.format(utc(item.day)) : 'без даты'}
              <input
                ref={day_input}
                type="date"
                value={item.day}
                onChange={(e) => e.target.value && on_patch({ day: e.target.value })}
                onClick={() => day_input.current?.showPicker?.()}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>
            {item.stage === 'ref' && item.day ? (
              <button type="button" onClick={() => on_patch({ day: '' })} className="text-xs text-neutral-300 hover:text-neutral-600">
                убрать дату
              </button>
            ) : null}
            {hint ? (
              <span className={`ml-auto text-xs tabular-nums ${state === 'late' ? 'font-medium text-accent' : 'text-neutral-400'}`}>
                {hint}
              </span>
            ) : null}
          </div>

          {/* съёмка и монтаж */}
          {item.stage === 'shoot' ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <CheckDot on={item.shot} onClick={() => on_patch({ shot: !item.shot })} label="исходники сняты" />
                <span className="flex-1 text-sm text-neutral-800">исходники сняты</span>
                {!item.edited ? (
                  <button
                    type="button"
                    onClick={() => source_input.current?.click()}
                    disabled={Boolean(loading)}
                    className="text-xs text-neutral-500 hover:text-neutral-900"
                  >
                    + файл
                  </button>
                ) : null}
              </div>
              {item.sources.map((f) => (
                <div key={f.id} className="flex items-center gap-2 pl-7 text-xs text-neutral-500">
                  <a href={media_url(f, true)} className="min-w-0 flex-1 truncate hover:text-neutral-900" download>
                    {f.name}
                  </a>
                  <span className="tabular-nums text-neutral-400">{format_size(f.size)}</span>
                  <button
                    type="button"
                    onClick={() => void on_act({ action: 'source_delete', id: item.id, file_id: f.id })}
                    className="text-neutral-400 hover:text-accent"
                  >
                    ×
                  </button>
                </div>
              ))}
              {loading?.kind === 'source' ? (
                <div className="ml-7 h-1 overflow-hidden rounded-full bg-neutral-100">
                  <div className="h-full bg-neutral-900 transition-[width]" style={{ width: `${Math.round(loading.share * 100)}%` }} />
                </div>
              ) : null}

              <div className="flex items-center gap-2.5 pt-1">
                <CheckDot
                  on={Boolean(item.edited || item.edited_gone)}
                  label="монтаж готов"
                  onClick={() => {
                    if (!item.edited) edit_input.current?.click();
                    else if (confirm('убрать смонтированное видео?')) void on_act({ action: 'edited_clear', id: item.id });
                  }}
                />
                <span className="flex-1 text-sm text-neutral-800">монтаж готов</span>
                {item.edited ? (
                  <button type="button" onClick={() => edit_input.current?.click()} className="text-xs text-neutral-400 hover:text-neutral-800">
                    заменить · {format_size(item.edited.size)}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => edit_input.current?.click()}
                    disabled={Boolean(loading)}
                    className="text-xs text-neutral-500 hover:text-neutral-900"
                  >
                    + видео
                  </button>
                )}
              </div>
              {loading?.kind === 'edited' ? (
                <div className="ml-7 h-1 overflow-hidden rounded-full bg-neutral-100">
                  <div className="h-full bg-neutral-900 transition-[width]" style={{ width: `${Math.round(loading.share * 100)}%` }} />
                </div>
              ) : null}
              {item.edited ? (
                <div className="flex items-center gap-2 pl-7">
                  {me.role === 'admin' ? (
                    <button
                      type="button"
                      onClick={() => void on_act({ action: 'approve', id: item.id })}
                      className={`rounded-full px-3 py-1 text-xs transition-colors ${
                        item.approved ? 'bg-emerald-500 text-white' : 'bg-neutral-900 text-white'
                      }`}
                    >
                      {item.approved ? 'одобрено' : 'одобрить'}
                    </button>
                  ) : (
                    <span className={`text-xs ${item.approved ? 'text-emerald-600' : 'text-neutral-400'}`}>
                      {item.approved ? `одобрено · ${item.approved.name}` : 'на проверке'}
                    </span>
                  )}
                </div>
              ) : null}
              {error ? <p className="pl-7 text-xs text-accent">{error}</p> : null}
            </div>
          ) : null}

          {/* площадки */}
          <div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {outlets.map((o) => {
                const on = item.targets.includes(o.id) || Boolean(posted.get(o.id));
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => toggle_target(o.id)}
                    className={`inline-flex items-center gap-1.5 text-[13px] transition-colors ${
                      on ? 'font-medium text-neutral-900' : 'text-neutral-400 hover:text-neutral-700'
                    }`}
                  >
                    <PlatformGlyph platform={o.id} size={13} />
                    {o.name}
                  </button>
                );
              })}
              {new_outlet === null ? (
                <button
                  type="button"
                  onClick={() => set_new_outlet('')}
                  className="text-[13px] text-neutral-300 hover:text-neutral-700"
                >
                  + площадка
                </button>
              ) : (
                <input
                  autoFocus
                  value={new_outlet}
                  onChange={(e) => set_new_outlet(e.target.value)}
                  onBlur={() => {
                    const name = new_outlet.trim();
                    set_new_outlet(null);
                    if (name) void on_outlet(name);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    if (e.key === 'Escape') set_new_outlet(null);
                  }}
                  placeholder="площадка"
                  className="w-24 bg-transparent text-[13px] outline-none placeholder:text-neutral-300"
                />
              )}
            </div>

            {show_links ? (
              <div className="mt-2.5 space-y-1.5">
                {outlets
                  .filter((o) => !item.targets.length || item.targets.includes(o.id) || posted.has(o.id))
                  .map((o) => (
                    <div key={o.id} className="flex items-center gap-2">
                      <span className="w-20 truncate text-xs text-neutral-500">{o.name}</span>
                      <PostLink
                        url={posted.get(o.id) || ''}
                        on_save={(url) => void on_act({ action: 'post', id: item.id, platform: o.id, url })}
                      />
                    </div>
                  ))}
              </div>
            ) : null}
          </div>

          {/* теги */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {item.tags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => on_patch({ tags: item.tags.filter((x) => x !== t) })}
                className="text-[13px] font-medium text-neutral-900 hover:text-accent"
              >
                #{t}
              </button>
            ))}
            {suggestions.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => add_tag(t)}
                className="text-[13px] text-neutral-400 hover:text-neutral-700"
              >
                #{t}
              </button>
            ))}
            <input
              value={tag_draft}
              onChange={(e) => set_tag_draft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  add_tag(tag_draft);
                }
              }}
              onBlur={() => tag_draft.trim() && add_tag(tag_draft)}
              placeholder="+ тег"
              className="w-20 bg-transparent text-[13px] text-neutral-800 outline-none placeholder:text-neutral-300"
            />
          </div>

          {/* сценарий и подпись */}
          <div className="space-y-2">
            <Field key={`s-${item.id}`} value={item.script} placeholder="сценарий" on_save={(script) => on_patch({ script })} />
            {item.stage !== 'ref' ? (
              <Field key={`c-${item.id}`} value={item.caption} placeholder="подпись к посту" on_save={(caption) => on_patch({ caption })} />
            ) : null}
          </div>
        </div>

        <input ref={source_input} type="file" multiple hidden accept="video/*,image/*,audio/*" onChange={(e) => { void upload('source', e.target.files); e.target.value = ''; }} />
        <input ref={edit_input} type="file" hidden accept="video/*" onChange={(e) => { void upload('edited', e.target.files); e.target.value = ''; }} />
      </div>
    </div>
  );
}
