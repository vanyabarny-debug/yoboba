'use client';

import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import type { promo_banner, promo_image_crop } from '@/lib/types';
import { admin_sheet } from '@/components/admin/admin-sheet';
import { is_promo_video_url } from '@/components/promo-image-with-title';
import { classify_promo_link, allowed_platform_labels } from '@/lib/promo-link';
import { PROMO_SIZE_HINT } from '@/lib/promo-format';
import { get_page_by_slug, type site_page } from '@/lib/site-content-store';
import { get_menu_store } from '@/lib/menu-store';
import { useHydrated } from '@/lib/use-hydrated';
import PromoTitleLayoutEditor from '@/components/admin/promo-title-layout-editor';
import PromoPosRules from '@/components/admin/promo-pos-rules';
import { default_promo_title_layout } from '@/lib/promo-title-layout';

type props = {
  promo: promo_banner | null;
  categories: string[];
  on_close: () => void;
  on_save: (promo: promo_banner, page?: site_page) => void;
  on_delete?: (id: string) => void;
};

type target_kind = 'none' | 'section' | 'link';
type preview_tab = 'crop' | 'text';

const DEFAULT_CROP: promo_image_crop = { x: 50, y: 50, scale: 1 };

function slug_from_href(href: string) {
  if (!href.startsWith('/') || href.startsWith('//')) return '';
  return href.replace(/^\//, '').split('?')[0] || '';
}

function initial_kind(promo: promo_banner | null): target_kind {
  if (promo?.link_url && promo.link_url !== '/') return 'link';
  if (promo?.category || promo?.menu_id) return 'section';
  return 'none';
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export default function PromoEditSheet({ promo, categories, on_close, on_save, on_delete }: props) {
  const [draft, set_draft] = useState<promo_banner | null>(promo);
  const [kind, set_kind] = useState<target_kind>(initial_kind(promo));
  const [tab, set_tab] = useState<preview_tab>('crop');
  const [draft_page, set_draft_page] = useState<site_page | null>(null);

  const hydrated = useHydrated();
  const [promo_for, set_promo_for] = useState<promo_banner | null | undefined>(undefined);
  if (hydrated && promo_for !== promo) {
    set_promo_for(promo);
    set_draft(promo);
    set_kind(initial_kind(promo));
    set_tab('crop');
    const slug = promo?.link_url ? slug_from_href(promo.link_url) : '';
    set_draft_page(slug ? get_page_by_slug(slug) ?? null : null);
  }

  const link_check = useMemo(() => classify_promo_link(draft?.link_url), [draft?.link_url]);
  const link_invalid = kind === 'link' && !link_check.ok;

  if (!draft) return null;

  const crop = draft.image_crop ?? DEFAULT_CROP;
  const has_overlay = draft.title_in_image !== true;

  function set_crop(next: promo_image_crop) {
    if (!draft) return;
    const is_default = next.x === 50 && next.y === 50 && next.scale === 1;
    set_draft({ ...draft, image_crop: is_default ? undefined : next });
  }

  return createElement(
    admin_sheet,
    { open: true, title: draft.id ? 'редактировать акцию' : 'новая акция', on_close },
    (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.title.trim() || !draft.image_url) return;

          const base = {
            ...draft,
            title: draft.title.trim(),
            subtitle: draft.subtitle?.trim() || undefined,
            badge: draft.badge?.trim() || undefined,
            cta_label: kind === 'none' ? undefined : draft.cta_label?.trim() || undefined,
            title_in_image: draft.title_in_image === true,
            title_layout: draft.title_in_image ? undefined : draft.title_layout,
            image_vignette:
              draft.image_vignette && draft.image_vignette.strength > 0
                ? draft.image_vignette
                : undefined,
            image_crop:
              draft.image_crop &&
              (draft.image_crop.x !== 50 || draft.image_crop.y !== 50 || draft.image_crop.scale !== 1)
                ? draft.image_crop
                : undefined,
          };

          let payload: promo_banner;
          if (kind === 'link') {
            if (!link_check.ok) return;
            payload = {
              ...base,
              link_url: link_check.normalized || undefined,
              category: null,
              menu_id: null,
            };
          } else if (kind === 'section') {
            payload = {
              ...base,
              category: draft.category?.trim() || null,
              menu_id: draft.menu_id?.trim() || null,
              link_url: undefined,
            };
          } else {
            payload = {
              ...base,
              link_url: undefined,
              category: null,
              menu_id: null,
            };
          }

          const page_to_save =
            kind === 'link' && draft_page
              ? {
                  ...draft_page,
                  title: draft_page.title.trim() || payload.title,
                  body: draft_page.body,
                }
              : undefined;

          on_save(payload, page_to_save);
          on_close();
        }}
        className="space-y-4"
      >
        {promo && draft.id ? <PromoAnalyticsCard promo_id={draft.id} /> : null}

        {/* 1. Фото и кроп */}
        <section className="rounded-2xl border border-surface bg-surface/30 p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-neutral-800">1. фото и кроп</p>
              <p className="text-[11px] text-neutral-500">{PROMO_SIZE_HINT}</p>
            </div>
            {draft.image_url && has_overlay ? (
              <div className="flex rounded-pill bg-white p-0.5 text-xs border border-surface">
                <button
                  type="button"
                  onClick={() => set_tab('crop')}
                  className={`rounded-pill px-2.5 py-1 ${
                    tab === 'crop' ? 'bg-neutral-900 text-white' : 'text-neutral-600'
                  }`}
                >
                  кроп
                </button>
                <button
                  type="button"
                  onClick={() => set_tab('text')}
                  className={`rounded-pill px-2.5 py-1 ${
                    tab === 'text' ? 'bg-neutral-900 text-white' : 'text-neutral-600'
                  }`}
                >
                  текст на фото
                </button>
              </div>
            ) : null}
          </div>

          {!draft.image_url ? (
            <div className="mx-auto w-36 aspect-[4/5] rounded-2xl border border-dashed border-neutral-300 bg-white flex items-center justify-center text-xs text-neutral-400">
              4:5 · фото
            </div>
          ) : tab === 'text' && has_overlay ? (
            createElement(PromoTitleLayoutEditor, {
              title: draft.title,
              image_url: draft.image_url,
              title_in_image: false,
              layout: draft.title_layout || default_promo_title_layout(),
              on_change: (title_layout) => set_draft({ ...draft, title_layout }),
              vignette: draft.image_vignette ?? null,
              on_vignette_change: (image_vignette) =>
                set_draft({ ...draft, image_vignette: image_vignette ?? undefined }),
            })
          ) : (
            <CropBox image_url={draft.image_url} crop={crop} on_change={set_crop} />
          )}

          <MediaUploadButton
            on_pick={(url) => set_draft({ ...draft, image_url: url, image_crop: undefined })}
            label={draft.image_url ? 'заменить фото / GIF / видео' : 'выбрать фото / GIF / видео'}
          />

          {is_promo_video_url(draft.image_url) && (
            <VideoGifClipPicker
              video_url={draft.image_url}
              on_updated={(next_url) => set_draft({ ...draft, image_url: next_url })}
            />
          )}
        </section>

        {/* 2. Текст */}
        <section className="rounded-2xl border border-surface p-3 space-y-2.5">
          <p className="text-xs font-semibold text-neutral-800">2. текст и аккаунт</p>
          <label className="block space-y-1">
            <span className="text-[11px] text-neutral-500">аккаунт / точка (подпись на видео как в Instagram)</span>
            <input
              value={draft.author_handle ?? 'yomoyo Кимры'}
              onChange={(e) => set_draft({ ...draft, author_handle: e.target.value })}
              placeholder="yomoyo Кимры"
              className="w-full rounded-xl border border-surface px-3 py-2 text-sm"
            />
          </label>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-neutral-50 px-3 py-2 text-xs">
            <span className="text-neutral-600">
              статус:{' '}
              <strong className={draft.approval_status === 'pending' ? 'text-amber-600' : draft.approval_status === 'rejected' ? 'text-rose-600' : 'text-emerald-700'}>
                {draft.approval_status === 'pending'
                  ? 'ждёт одобрения'
                  : draft.approval_status === 'rejected'
                    ? 'отклонено'
                    : 'одобрено'}
              </strong>
            </span>
            <div className="flex gap-1.5">
              {draft.approval_status !== 'approved' && draft.approval_status && (
                <button
                  type="button"
                  onClick={() => set_draft({ ...draft, approval_status: 'approved', is_active: true })}
                  className="rounded-pill bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  одобрить
                </button>
              )}
              {draft.approval_status !== 'pending' && (
                <button
                  type="button"
                  onClick={() => set_draft({ ...draft, approval_status: 'pending' })}
                  className="rounded-pill bg-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-700"
                >
                  на модерацию
                </button>
              )}
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-[11px] text-neutral-500">заголовок *</span>
            <input
              value={draft.title}
              onChange={(e) => set_draft({ ...draft, title: e.target.value })}
              placeholder="например: скидка студентам −30%"
              className="w-full rounded-xl border border-surface px-3 py-2 text-sm"
              required
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-neutral-500">описание (внизу при открытии)</span>
            <textarea
              value={draft.subtitle || ''}
              onChange={(e) => set_draft({ ...draft, subtitle: e.target.value })}
              placeholder="коротко про условия или новинку"
              rows={2}
              className="w-full rounded-xl border border-surface px-3 py-2 text-sm resize-y"
            />
          </label>
          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs text-neutral-700">
              <input
                type="checkbox"
                checked={has_overlay}
                onChange={(e) => {
                  const overlay = e.target.checked;
                  set_draft({
                    ...draft,
                    title_in_image: !overlay,
                    title_layout:
                      overlay && !draft.title_layout
                        ? default_promo_title_layout()
                        : draft.title_layout,
                  });
                  if (!overlay) set_tab('crop');
                }}
              />
              накладывать заголовок поверх фото
            </label>
            <input
              value={draft.badge || ''}
              onChange={(e) => set_draft({ ...draft, badge: e.target.value })}
              placeholder="бейдж"
              className="w-28 rounded-xl border border-surface px-2.5 py-1.5 text-xs"
            />
          </div>
        </section>

        {/* 3. Кнопка перехода */}
        <section className="rounded-2xl border border-surface p-3 space-y-2.5">
          <p className="text-xs font-semibold text-neutral-800">3. кнопка перехода</p>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['none', 'нет'],
                ['section', 'раздел'],
                ['link', 'ссылка'],
              ] as [target_kind, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  set_kind(id);
                  if (id !== 'link') set_draft_page(null);
                }}
                className={`rounded-pill py-1.5 text-xs font-medium ${
                  kind === id
                    ? 'bg-neutral-900 text-white'
                    : 'border border-surface text-neutral-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {kind !== 'none' ? (
            <input
              value={draft.cta_label || ''}
              onChange={(e) => set_draft({ ...draft, cta_label: e.target.value })}
              placeholder="подпись кнопки (по умолчанию «перейти»)"
              className="w-full rounded-xl border border-surface px-3 py-2 text-sm"
            />
          ) : null}

          {kind === 'section' ? (
            <select
              value={draft.category || ''}
              onChange={(e) => set_draft({ ...draft, category: e.target.value || null })}
              className="w-full rounded-xl border border-surface px-3 py-2 text-sm capitalize"
            >
              <option value="">выбери раздел меню</option>
              {categories.map((c) => (
                <option key={c} value={c} className="capitalize">
                  {c}
                </option>
              ))}
            </select>
          ) : null}

          {kind === 'link' ? (
            <div className="space-y-1">
              <input
                value={draft.link_url || ''}
                onChange={(e) => {
                  const link_url = e.target.value;
                  set_draft({ ...draft, link_url });
                  const slug = slug_from_href(link_url);
                  set_draft_page(slug ? get_page_by_slug(slug) ?? null : null);
                }}
                placeholder="/akciya-studentam или https://vk.com/..."
                className={`w-full rounded-xl border px-3 py-2 text-sm ${
                  link_invalid ? 'border-accent' : 'border-surface'
                }`}
              />
              {link_invalid ? (
                <p className="text-xs text-accent">{link_check.ok ? '' : link_check.reason}</p>
              ) : (
                <p className="text-[11px] text-neutral-400">
                  внутренние (/akciya-...) или: {allowed_platform_labels.slice(0, 6).join(', ')}…
                </p>
              )}
            </div>
          ) : null}
        </section>

        {/* 4. Дополнительно: страница и правила кассы */}
        {kind === 'link' && draft_page ? (
          <details className="rounded-2xl border border-surface bg-surface/30 p-3">
            <summary className="cursor-pointer text-xs font-semibold text-neutral-700">
              текст страницы акции ({draft_page.slug})
            </summary>
            <div className="mt-3 space-y-2">
              <input
                value={draft_page.title}
                onChange={(e) => set_draft_page({ ...draft_page, title: e.target.value })}
                placeholder="заголовок страницы"
                className="w-full rounded-xl border border-surface px-3 py-2 text-sm bg-white"
              />
              <textarea
                value={draft_page.body}
                onChange={(e) => set_draft_page({ ...draft_page, body: e.target.value })}
                rows={10}
                className="w-full rounded-xl border border-surface px-3 py-2 text-xs bg-white resize-y font-mono leading-relaxed"
              />
            </div>
          </details>
        ) : null}

        <details className="rounded-2xl border border-surface p-3">
          <summary className="cursor-pointer text-xs font-semibold text-neutral-700">
            правила для кассы (скидка, условия)
          </summary>
          <div className="mt-3">
            {createElement(PromoPosRules, {
              value: draft.pos,
              on_change: (pos) => set_draft({ ...draft, pos }),
              categories,
              items: get_menu_store().items.filter((item) => item.archived !== true),
            })}
          </div>
        </details>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.is_active}
            onChange={(e) => set_draft({ ...draft, is_active: e.target.checked })}
          />
          показывать на сайте
        </label>

        <div className="flex gap-2 pt-1">
          {draft.id && on_delete ? (
            <button
              type="button"
              onClick={() => {
                if (confirm('удалить акцию?')) {
                  on_delete(draft.id);
                  on_close();
                }
              }}
              className="rounded-pill border border-surface px-4 py-2.5 text-sm text-accent"
            >
              удалить
            </button>
          ) : null}
          <button
            type="button"
            onClick={on_close}
            className="flex-1 rounded-pill border border-surface py-2.5 text-sm"
          >
            отмена
          </button>
          <button
            type="submit"
            disabled={link_invalid}
            className="flex-1 rounded-pill bg-accent text-accent-foreground py-2.5 text-sm font-medium disabled:opacity-40"
          >
            сохранить
          </button>
        </div>
      </form>
    )
  );
}

function CropBox({
  image_url,
  crop,
  on_change,
}: {
  image_url: string;
  crop: promo_image_crop;
  on_change: (next: promo_image_crop) => void;
}) {
  const frame_ref = useRef<HTMLDivElement>(null);

  function start_drag(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    const rect = frame_ref.current?.getBoundingClientRect();
    if (!rect) return;
    const start_x = e.clientX;
    const start_y = e.clientY;
    const origin = { ...crop };

    const move = (ev: PointerEvent) => {
      const dx = ((ev.clientX - start_x) / rect.width) * 100;
      const dy = ((ev.clientY - start_y) / rect.height) * 100;
      on_change({
        ...origin,
        x: Math.round(clamp(origin.x - dx, 0, 100)),
        y: Math.round(clamp(origin.y - dy, 0, 100)),
      });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  return (
    <div className="space-y-2.5">
      <div
        ref={frame_ref}
        onPointerDown={start_drag}
        className="relative mx-auto w-44 aspect-[4/5] overflow-hidden rounded-2xl bg-neutral-950 cursor-grab active:cursor-grabbing touch-none select-none shadow-sm"
      >
        {is_promo_video_url(image_url) ? (
          <video
            src={image_url}
            autoPlay
            muted
            loop
            playsInline
            className="size-full object-cover"
            style={{
              objectPosition: `${crop.x}% ${crop.y}%`,
              transform: crop.scale !== 1 ? `scale(${crop.scale})` : undefined,
              transformOrigin: `${crop.x}% ${crop.y}%`,
            }}
          />
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={image_url}
            alt=""
            draggable={false}
            className="size-full object-cover"
            style={{
              objectPosition: `${crop.x}% ${crop.y}%`,
              transform: crop.scale !== 1 ? `scale(${crop.scale})` : undefined,
              transformOrigin: `${crop.x}% ${crop.y}%`,
            }}
          />
        )}
        <span className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] text-white/90">
          тащи фото
        </span>
      </div>

      <div className="flex items-center gap-2 text-xs">
        <span className="w-10 text-neutral-500">зум</span>
        <input
          type="range"
          min={1}
          max={2.4}
          step={0.05}
          value={crop.scale}
          onChange={(e) => on_change({ ...crop, scale: Number(e.target.value) })}
          className="flex-1"
        />
        <span className="w-10 text-right text-neutral-600">{Math.round(crop.scale * 100)}%</span>
        {crop.x !== 50 || crop.y !== 50 || crop.scale !== 1 ? (
          <button
            type="button"
            onClick={() => on_change(DEFAULT_CROP)}
            className="text-[11px] text-neutral-500 underline"
          >
            сброс
          </button>
        ) : null}
      </div>
    </div>
  );
}

function MediaUploadButton({
  on_pick,
  label,
}: {
  on_pick: (url: string) => void;
  label: string;
}) {
  const [busy, set_busy] = useState(false);
  const [err, set_err] = useState('');

  async function on_file(file: File | undefined) {
    if (!file) return;
    set_busy(true);
    set_err('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/admin/promo-media', {
        method: 'POST',
        credentials: 'same-origin',
        body: form,
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null;
      if (!res.ok || !json?.url) {
        throw new Error(json?.error || 'не удалось загрузить файл');
      }
      on_pick(json.url);
    } catch (e) {
      set_err(e instanceof Error ? e.message : 'ошибка загрузки');
    } finally {
      set_busy(false);
    }
  }

  return (
    <div className="space-y-1">
      <label className="flex w-full cursor-pointer items-center justify-center rounded-xl border border-surface bg-neutral-50 px-3 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100">
        {busy ? 'загружаю…' : label}
        <input
          type="file"
          accept="image/*,video/*,.png,.jpg,.jpeg,.webp,.gif,.mp4,.m4v,.webm,.mov"
          className="hidden"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            void on_file(f);
          }}
        />
      </label>
      {err ? <p className="text-[11px] text-red-600">{err}</p> : null}
    </div>
  );
}

function VideoGifClipPicker({
  video_url,
  on_updated,
}: {
  video_url: string;
  on_updated: (next_url: string) => void;
}) {
  const [start, set_start] = useState(0);
  const [duration, set_duration] = useState(2.5);
  const [video_len, set_video_len] = useState(0);
  const [busy, set_busy] = useState(false);
  const [msg, set_msg] = useState<string | null>(null);
  const [gif_url, set_gif_url] = useState<string | null>(null);
  const video_ref = useRef<HTMLVideoElement | null>(null);

  const max_start = Math.max(0, (video_len || 60) - 1);

  function seek_preview(sec: number) {
    set_start(sec);
    const v = video_ref.current;
    if (v && Number.isFinite(v.duration)) v.currentTime = Math.min(sec, v.duration);
  }

  async function apply() {
    if (busy) return;
    set_busy(true);
    set_msg(null);
    try {
      const res = await fetch('/api/admin/promo-media', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ url: video_url, start, duration }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        url?: string;
        gif_url?: string;
        error?: string;
      } | null;
      if (!res.ok || !json?.url) {
        throw new Error(json?.error || 'не удалось обновить превью');
      }
      on_updated(json.url);
      set_gif_url(json.gif_url ?? null);
      set_msg('готово — нажми «сохранить» внизу, чтобы превью ушло в ленту');
    } catch (e) {
      set_msg(e instanceof Error ? e.message : 'ошибка');
    } finally {
      set_busy(false);
    }
  }

  return (
    <div className="rounded-xl bg-neutral-50 p-2.5 space-y-2">
      <div className="flex items-center justify-between text-[11px] text-neutral-600">
        <span className="font-semibold text-neutral-800">отрывок превью-GIF</span>
        <span className="tabular-nums">
          с {start.toFixed(1)} с · {duration} с{video_len ? ` из ${video_len.toFixed(0)} с` : ''}
        </span>
      </div>
      <div className="flex gap-2">
        <div className="flex-1 space-y-1">
          <p className="text-[10px] text-neutral-500">кадр старта</p>
          <video
            ref={video_ref}
            src={video_url}
            muted
            playsInline
            preload="metadata"
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) set_video_len(d);
            }}
            className="aspect-[9/16] w-full rounded-lg bg-black object-cover"
          />
        </div>
        <div className="flex-1 space-y-1">
          <p className="text-[10px] text-neutral-500">{gif_url ? 'новое превью' : 'превью появится тут'}</p>
          {gif_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={gif_url} alt="" className="aspect-[9/16] w-full rounded-lg bg-black object-cover" />
          ) : (
            <div className="aspect-[9/16] w-full rounded-lg border border-dashed border-neutral-300 bg-white" />
          )}
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={max_start}
        step={0.1}
        value={Math.min(start, max_start)}
        onChange={(e) => seek_preview(Number(e.target.value))}
        aria-label="старт отрывка"
        className="w-full"
      />
      <div className="flex items-center gap-1.5">
        {[2, 2.5, 3, 4].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => set_duration(d)}
            className={`flex-1 rounded-lg py-1 text-[11px] font-medium ${
              duration === d ? 'bg-neutral-900 text-white' : 'bg-white border border-neutral-200 text-neutral-700'
            }`}
          >
            {d} сек
          </button>
        ))}
        <button
          type="button"
          disabled={busy}
          onClick={() => void apply()}
          className="rounded-lg bg-accent px-3 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
        >
          {busy ? 'делаю…' : 'обновить'}
        </button>
      </div>
      {msg ? <p className="text-[11px] text-neutral-600">{msg}</p> : null}
    </div>
  );
}

function PromoAnalyticsCard({ promo_id }: { promo_id: string }) {
  const [stats, set_stats] = useState<{
    views: number;
    unique_views: number;
    likes_count: number;
    comments: { id: string }[];
    avg_depth_pct: number;
    skip_rate_pct: number;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/promos/${encodeURIComponent(promo_id)}/engagement`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d) set_stats(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [promo_id]);

  if (!stats) return null;

  return (
    <section className="rounded-2xl border border-surface bg-neutral-50 p-3 space-y-2">
      <p className="text-xs font-semibold text-neutral-800">аналитика объявления</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl bg-white p-2 border border-surface">
          <p className="text-[10px] text-neutral-500">просмотры / людей</p>
          <p className="text-sm font-bold tabular-nums text-neutral-900">
            {stats.views}{' '}
            <span className="text-[11px] font-normal text-neutral-500">· {stats.unique_views} чел.</span>
          </p>
        </div>
        <div className="rounded-xl bg-white p-2 border border-surface">
          <p className="text-[10px] text-neutral-500">глубина просмотра</p>
          <p className="text-sm font-bold tabular-nums text-neutral-900">{stats.avg_depth_pct}%</p>
        </div>
        <div className="rounded-xl bg-white p-2 border border-surface">
          <p className="text-[10px] text-neutral-500">доля пропусков</p>
          <p className="text-sm font-bold tabular-nums text-neutral-900">{stats.skip_rate_pct}%</p>
        </div>
        <div className="rounded-xl bg-white p-2 border border-surface">
          <p className="text-[10px] text-neutral-500">реакции</p>
          <p className="text-sm font-bold tabular-nums text-neutral-900">
            ♥ {stats.likes_count} · 💬 {stats.comments.length}
          </p>
        </div>
      </div>
    </section>
  );
}
