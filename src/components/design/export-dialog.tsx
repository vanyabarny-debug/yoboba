'use client';

import { useEffect, useState } from 'react';
import { slug, type design_doc } from '@/lib/design/model';
import { canvas_blob, render_doc } from '@/lib/design/render';

type kind = 'png' | 'jpeg';

export default function ExportDialog({ doc, on_close }: { doc: design_doc; on_close: () => void }) {
  const [kind, set_kind] = useState<kind>('png');
  const [transparent, set_transparent] = useState(false);
  const [quality, set_quality] = useState(92);
  const [scale, set_scale] = useState(1);
  const [name, set_name] = useState(`yomoyo_${slug(doc.name)}_${doc.w}x${doc.h}`);
  const [weight, set_weight] = useState('');
  const [busy, set_busy] = useState(false);
  const [error, set_error] = useState('');

  const clear = kind === 'png' && transparent;

  useEffect(() => {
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
  }, [doc, kind, clear, quality, scale]);

  async function download() {
    set_busy(true);
    set_error('');
    try {
      const blob = await build(doc, kind, clear, quality, scale);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${name.trim() || 'yomoyo'}.${kind === 'png' ? 'png' : 'jpg'}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      on_close();
    } catch (err) {
      set_error(err instanceof Error ? err.message : 'не удалось собрать файл');
    } finally {
      set_busy(false);
    }
  }

  const out_w = Math.round(doc.w * scale);
  const out_h = Math.round(doc.h * scale);

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/30 p-4" onPointerDown={on_close}>
      <div
        className="flex w-full max-w-sm flex-col gap-3 bg-white p-4 text-sm text-[#20181b] shadow-xl"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <p className="font-heading-soft text-base">экспорт</p>
          <button type="button" onClick={on_close} className="text-neutral-400">
            закрыть
          </button>
        </div>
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
        <button
          type="button"
          disabled={busy}
          onClick={() => void download()}
          className="bg-[#20181b] py-2.5 text-white disabled:opacity-40"
        >
          {busy ? 'собираю…' : 'скачать'}
        </button>
      </div>
    </div>
  );
}

async function build(doc: design_doc, kind: kind, transparent: boolean, quality: number, scale: number) {
  const canvas = await render_doc(doc, { scale, transparent });
  return kind === 'png' ? canvas_blob(canvas, 'image/png') : canvas_blob(canvas, 'image/jpeg', quality / 100);
}

function format_bytes(n: number) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} КБ`;
  return `${(n / 1024 / 1024).toFixed(1)} МБ`;
}
