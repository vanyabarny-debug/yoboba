'use client';

import { useEffect, useMemo, useState } from 'react';
import { largest_text, NEWS_FORMAT, slug, type design_doc } from '@/lib/design/model';
import { canvas_blob, render_doc } from '@/lib/design/render';
import { classify_promo_link } from '@/lib/promo-link';
import {
  apply_published_promo_store,
  get_promo_store,
  new_promo_id,
  promo_store_version,
} from '@/lib/promo-store';
import { hydrate_catalog } from '@/lib/published-client';
import type { promo_banner } from '@/lib/types';

type kind = 'png' | 'jpeg';
type step = 'export' | 'ask' | 'news' | 'done';

type promo_store_shape = {
  version: number;
  promos: promo_banner[];
  removed_ids?: string[];
};

export default function ExportDialog({ doc, on_close }: { doc: design_doc; on_close: () => void }) {
  const [step, set_step] = useState<step>('export');
  const [kind, set_kind] = useState<kind>('png');
  const [transparent, set_transparent] = useState(false);
  const [quality, set_quality] = useState(92);
  const [scale, set_scale] = useState(1);
  const [name, set_name] = useState(`yomoyo_${slug(doc.name)}_${doc.w}x${doc.h}`);
  const [weight, set_weight] = useState('');
  const [busy, set_busy] = useState(false);
  const [error, set_error] = useState('');

  const [ready_blob, set_ready_blob] = useState<Blob | null>(null);
  const [site_blob, set_site_blob] = useState<Blob | null>(null);
  const [title, set_title] = useState(() => largest_text(doc));
  const [subtitle, set_subtitle] = useState('');
  const [badge, set_badge] = useState('');
  const [link_url, set_link_url] = useState('');
  const [cta_label, set_cta_label] = useState('подробнее');
  const [title_in_image, set_title_in_image] = useState(false);

  const clear = kind === 'png' && transparent;
  const doc_ratio = doc.w / doc.h;
  const ratio_diff = Math.abs(doc_ratio - NEWS_FORMAT.ratio) > 0.04;

  useEffect(() => {
    if (step !== 'export') return;
    let live = true;
    const timer = window.setTimeout(() => {
      void build(doc, kind, clear, quality, scale)
        .then((blob) => {
          if (live) set_weight(format_bytes(blob.size));
        })
        .catch(() => {
          if (live) set_weight('');
        });
    }, 300);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [doc, kind, clear, quality, scale, step]);

  const preview_url = useMemo(() => (site_blob ? URL.createObjectURL(site_blob) : ''), [site_blob]);

  useEffect(() => {
    if (!preview_url) return;
    return () => URL.revokeObjectURL(preview_url);
  }, [preview_url]);

  function trigger_download(blob: Blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name.trim() || 'yomoyo'}.${blob.type === 'image/png' ? 'png' : 'jpg'}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function download() {
    set_busy(true);
    set_error('');
    try {
      const blob = await build(doc, kind, clear, quality, scale);
      set_ready_blob(blob);
      trigger_download(blob);
      set_step('ask');
    } catch (err) {
      set_error(err instanceof Error ? err.message : 'не удалось собрать файл');
    } finally {
      set_busy(false);
    }
  }

  async function open_news_step() {
    set_busy(true);
    set_error('');
    try {
      const [full, clean] = await Promise.all([
        ready_blob ? Promise.resolve(ready_blob) : build(doc, kind, clear, quality, scale, false),
        build(doc, kind, clear, quality, scale, true),
      ]);
      set_ready_blob(full);
      set_site_blob(clean);
      set_step('news');
    } catch (err) {
      set_error(err instanceof Error ? err.message : 'не удалось собрать файл');
    } finally {
      set_busy(false);
    }
  }

  async function publish_news(e: React.FormEvent) {
    e.preventDefault();
    const clean_title = title.trim();
    if (!clean_title) {
      set_error('укажи заголовок новости');
      return;
    }
    const checked = classify_promo_link(link_url);
    if (!checked.ok) {
      set_error(checked.reason);
      return;
    }
    set_busy(true);
    set_error('');
    try {
      const blob = site_blob ?? (await build(doc, 'jpeg', false, 92, 1, true));
      const ext = blob.type === 'image/png' ? 'png' : 'jpg';
      const form = new FormData();
      form.append('file', new File([blob], `news.${ext}`, { type: blob.type || 'image/jpeg' }));
      const upload = await fetch('/api/admin/promo-media', {
        method: 'POST',
        credentials: 'same-origin',
        body: form,
      });
      const uploaded = (await upload.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null;
      if (!upload.ok || !uploaded?.url) {
        throw new Error(uploaded?.error || 'не удалось загрузить картинку на сервер');
      }

      const remote = await hydrate_catalog<promo_store_shape>('promos');
      const base = remote?.promos ? remote : get_promo_store();
      const promo: promo_banner = {
        id: new_promo_id(),
        title: clean_title,
        subtitle: subtitle.trim() || undefined,
        badge: badge.trim() || undefined,
        image_url: uploaded.url,
        link_url: checked.normalized || undefined,
        cta_label: checked.normalized ? cta_label.trim() || 'подробнее' : undefined,
        title_in_image,
        is_active: true,
      };
      const next_store: promo_store_shape = {
        version: promo_store_version,
        promos: [promo, ...base.promos],
        removed_ids: base.removed_ids ?? [],
      };
      const pub = await fetch('/api/admin/published/promos', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(next_store),
      });
      if (!pub.ok) {
        throw new Error('не удалось опубликовать новость на сайте');
      }
      apply_published_promo_store(next_store);
      set_step('done');
    } catch (err) {
      set_error(err instanceof Error ? err.message : 'не удалось опубликовать');
    } finally {
      set_busy(false);
    }
  }

  const out_w = Math.round(doc.w * scale);
  const out_h = Math.round(doc.h * scale);

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/30 p-4" onPointerDown={on_close}>
      <div
        className="flex max-h-[92dvh] w-full max-w-md flex-col gap-3 overflow-auto bg-white p-4 text-sm text-[#20181b] shadow-xl"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <p className="font-heading-soft text-base">
            {step === 'export'
              ? 'экспорт'
              : step === 'ask'
                ? 'файл скачан'
                : step === 'news'
                  ? 'поделиться в новости сайта'
                  : 'опубликовано'}
          </p>
          <button type="button" onClick={on_close} className="text-neutral-400">
            закрыть
          </button>
        </div>

        {step === 'export' ? (
          <>
            <div className="flex gap-1">
              {(['png', 'jpeg'] as kind[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => set_kind(item)}
                  className={`flex-1 py-2 ${kind === item ? 'bg-[#20181b] text-white' : 'bg-neutral-100'}`}
                >
                  {item.toUpperCase()}
                </button>
              ))}
              <button type="button" disabled className="flex-1 bg-neutral-100 py-2 text-neutral-400" title="на этапе печати">
                PDF
              </button>
            </div>
            <p className="text-[11px] leading-snug text-neutral-500">
              {kind === 'png'
                ? 'без потерь, тяжелее. подходит для картинок с текстом и прозрачностью.'
                : 'легче, ВК и Instagram пережимают его меньше. прозрачности нет.'}
            </p>
            {kind === 'png' ? (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={transparent} onChange={(e) => set_transparent(e.target.checked)} />
                прозрачный фон
              </label>
            ) : (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-neutral-500">качество · {quality}</span>
                <input type="range" min={60} max={100} value={quality} onChange={(e) => set_quality(Number(e.target.value))} />
              </label>
            )}
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-neutral-500">масштаб</span>
              <div className="flex gap-1">
                {[0.5, 1, 2].map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => set_scale(item)}
                    className={`flex-1 py-1.5 ${scale === item ? 'bg-[#20181b] text-white' : 'bg-neutral-100'}`}
                  >
                    {item}×
                  </button>
                ))}
              </div>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-neutral-500">имя файла</span>
              <input value={name} onChange={(e) => set_name(e.target.value)} className="border border-neutral-200 px-2 py-1.5" />
            </label>
            <p className="text-[11px] text-neutral-500">
              {out_w} × {out_h} px{weight ? ` · около ${weight}` : ''}
            </p>
            {doc.mode === 'cmyk' ? (
              <p className="text-[11px] leading-snug text-neutral-500">
                макет печатный: файл пока в RGB. PDF в CMYK с вылетами — на этапе печати.
              </p>
            ) : null}
            {error ? <p className="text-[11px] text-[#c24141]">{error}</p> : null}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void download()}
                className="flex-1 bg-[#20181b] py-2.5 text-white disabled:opacity-40"
              >
                {busy ? 'собираю…' : 'скачать'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void open_news_step()}
                className="border border-black/15 px-3 py-2.5 text-xs hover:bg-neutral-50 disabled:opacity-40"
              >
                в новости сайта
              </button>
            </div>
          </>
        ) : null}

        {step === 'ask' ? (
          <div className="flex flex-col gap-3">
            <p className="text-neutral-600">поделиться этой картинкой в ленте «а у нас новости» на сайте?</p>
            {preview_url ? (
              <div className="mx-auto w-36 aspect-[4/5] overflow-hidden rounded-xl border border-black/10 bg-neutral-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview_url} alt="" className="size-full object-cover" />
              </div>
            ) : null}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void open_news_step()}
                className="flex-1 bg-[#20181b] py-2.5 text-white"
              >
                поделиться в новости
              </button>
              <button type="button" onClick={on_close} className="bg-neutral-100 px-4 py-2.5">
                готово
              </button>
            </div>
          </div>
        ) : null}

        {step === 'news' ? (
          <form onSubmit={(e) => void publish_news(e)} className="flex flex-col gap-3">
            <div className="flex gap-3">
              <div className="w-24 shrink-0 aspect-[4/5] overflow-hidden rounded-xl border border-black/10 bg-neutral-100">
                {preview_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={preview_url} alt="" className="size-full object-cover" />
                ) : null}
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 text-[11px] text-neutral-500">
                <p className="font-medium text-[#20181b]">формат новостей · 4:5 (1080×1350)</p>
                <p>
                  {ratio_diff
                    ? `у макета ${doc.w}×${doc.h} — в ленте и сторис края слегка обрежутся по центру.`
                    : 'размер совпадает с форматом новостей, ничего не обрежется.'}
                </p>
              </div>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-neutral-500">заголовок *</span>
              <input
                required
                value={title}
                onChange={(e) => set_title(e.target.value)}
                placeholder="например: новый напиток месяца"
                className="border border-neutral-200 px-2 py-1.5"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-neutral-500">описание (внизу при открытии новости)</span>
              <textarea
                rows={2}
                value={subtitle}
                onChange={(e) => set_subtitle(e.target.value)}
                placeholder="коротко про акцию или новинку"
                className="border border-neutral-200 px-2 py-1.5"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-neutral-500">бейдж</span>
                <input
                  value={badge}
                  onChange={(e) => set_badge(e.target.value)}
                  placeholder="новое · −20%"
                  className="border border-neutral-200 px-2 py-1.5"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-neutral-500">текст кнопки</span>
                <input
                  value={cta_label}
                  onChange={(e) => set_cta_label(e.target.value)}
                  placeholder="подробнее"
                  className="border border-neutral-200 px-2 py-1.5"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-neutral-500">ссылка (необязательно: /раздел или соцсеть)</span>
              <input
                value={link_url}
                onChange={(e) => set_link_url(e.target.value)}
                placeholder="/akcii или https://vk.com/..."
                className="border border-neutral-200 px-2 py-1.5"
              />
            </label>

            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={title_in_image}
                onChange={(e) => set_title_in_image(e.target.checked)}
              />
              заголовок уже на картинке (не накладывать поверх)
            </label>

            {error ? <p className="text-[11px] text-[#c24141]">{error}</p> : null}

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 bg-[#20181b] py-2.5 text-white disabled:opacity-40"
              >
                {busy ? 'публикую…' : 'опубликовать в новости'}
              </button>
              <button type="button" onClick={() => set_step('export')} className="bg-neutral-100 px-3 py-2.5">
                назад
              </button>
            </div>
          </form>
        ) : null}

        {step === 'done' ? (
          <div className="flex flex-col gap-3">
            <p className="text-neutral-600">новость добавлена первой в ленту «а у нас новости» на сайте.</p>
            <div className="flex flex-wrap gap-2">
              {ready_blob ? (
                <button
                  type="button"
                  onClick={() => trigger_download(ready_blob)}
                  className="flex-1 bg-[#20181b] py-2.5 text-white"
                >
                  скачать файл
                </button>
              ) : null}
              <a
                href="/"
                target="_blank"
                rel="noreferrer"
                className="flex-1 border border-black/15 py-2.5 text-center hover:bg-neutral-50"
              >
                открыть сайт
              </a>
              <button type="button" onClick={on_close} className="bg-neutral-100 px-4 py-2.5">
                готово
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

async function build(
  doc: design_doc,
  kind: kind,
  transparent: boolean,
  quality: number,
  scale: number,
  for_site = false,
) {
  const canvas = await render_doc(doc, { scale, transparent, for_site });
  return kind === 'png' ? canvas_blob(canvas, 'image/png') : canvas_blob(canvas, 'image/jpeg', quality / 100);
}

function format_bytes(n: number) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} КБ`;
  return `${(n / 1024 / 1024).toFixed(1)} МБ`;
}
