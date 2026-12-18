'use client';

import { useEffect, useState } from 'react';
import {
  HOLIDAY_LOGO_GIF,
  HOLIDAY_LOGO_PNG,
  HOLIDAY_LOGO_RATIO,
  LOGO_TEXT,
  PRESET_GROUPS,
  PRINT_DPI,
  copy_doc,
  make_layer,
  mm_to_px,
  new_doc,
  size_label,
  type design_doc,
  type design_mode,
  type design_preset,
  type logo_variant,
} from '@/lib/design/model';
import { delete_doc, keep_storage, list_docs, put_doc, sweep_blobs, thumb_url } from '@/lib/design/store';

type unit = 'px' | 'mm';

const RATIOS: { label: string; w: number; h: number }[] = [
  { label: '1:1', w: 1, h: 1 },
  { label: '4:5', w: 4, h: 5 },
  { label: '16:9', w: 16, h: 9 },
  { label: '9:16', w: 9, h: 16 },
  { label: '1.91:1', w: 1200, h: 628 },
];

const TEMPLATES = [
  { id: 'menu', label: 'меню', note: 'лист с напитками и ценами из базы', href: '/admin/studio?format=menu' },
  { id: 'door', label: 'наклейка на дверь', note: 'график работы, PDF под плёнку', href: '/admin/designer/index.html' },
  { id: 'pyramid', label: 'пирамидка', note: 'A4 на три грани с полем склейки', href: '/admin/designer/index.html' },
];

export default function DesignHome({ on_open }: { on_open: (id: string) => void }) {
  const [docs, set_docs] = useState<design_doc[] | null>(null);
  const [preset, set_preset] = useState<string>('square');
  const [name, set_name] = useState('пост квадрат');
  const [unit, set_unit] = useState<unit>('px');
  const [w, set_w] = useState(1200);
  const [h, set_h] = useState(1200);
  const [lock, set_lock] = useState(false);
  const [mode, set_mode] = useState<design_mode>('rgb');
  const [error, set_error] = useState('');

  useEffect(() => {
    let live = true;
    void sweep_blobs()
      .catch(() => undefined)
      .then(() => list_docs())
      .then((list) => {
        if (live) set_docs(list);
      })
      .catch(() => {
        if (live) {
          set_docs([]);
          set_error('браузер не дал доступ к хранилищу — макеты не сохранятся');
        }
      });
    return () => {
      live = false;
    };
  }, []);

  function pick(item: design_preset) {
    set_preset(item.id);
    set_name(item.label);
    set_lock(false);
    if (item.print) {
      set_unit('mm');
      set_w(item.print.w_mm);
      set_h(item.print.h_mm);
      set_mode('cmyk');
    } else {
      set_unit('px');
      set_w(item.w);
      set_h(item.h);
      set_mode('rgb');
    }
  }

  function edit_w(value: number) {
    set_preset('custom');
    if (lock && w > 0) set_h(Math.max(1, Math.round((h * value) / w)));
    set_w(value);
  }

  function edit_h(value: number) {
    set_preset('custom');
    if (lock && h > 0) set_w(Math.max(1, Math.round((w * value) / h)));
    set_h(value);
  }

  function ratio(item: (typeof RATIOS)[number]) {
    set_preset('custom');
    set_h(Math.max(1, Math.round((w * item.h) / item.w)));
  }

  function switch_unit(next: unit) {
    if (next === unit) return;
    set_preset('custom');
    if (next === 'mm') {
      set_w(Math.round((w / PRINT_DPI) * 25.4));
      set_h(Math.round((h / PRINT_DPI) * 25.4));
    } else {
      set_w(mm_to_px(w));
      set_h(mm_to_px(h));
    }
    set_unit(next);
  }

  const px_w = unit === 'mm' ? mm_to_px(w) : Math.round(w);
  const px_h = unit === 'mm' ? mm_to_px(h) : Math.round(h);
  const valid = px_w >= 16 && px_h >= 16 && px_w <= 12000 && px_h <= 12000;
  const heavy = px_w * px_h > 16_777_216;

  async function create() {
    if (!valid) return;
    const doc = new_doc({
      name: name.trim() || 'макет',
      w: px_w,
      h: px_h,
      mode,
      print: unit === 'mm' ? { w_mm: w, h_mm: h, dpi: PRINT_DPI } : null,
    });
    try {
      await keep_storage();
      await put_doc(doc);
      on_open(doc.id);
    } catch {
      set_error('не получилось сохранить макет в браузере');
    }
  }

  async function create_holiday_logo_template(variant: logo_variant) {
    const is_gif = variant === 'holiday_gif';
    const doc = new_doc({
      name: is_gif ? 'новогодний логотип GIF' : 'новогодний логотип',
      w: 1080,
      h: 1080,
      mode: 'rgb',
      print: null,
    });
    const logo_w = 820;
    const logo_h = Math.round(logo_w / HOLIDAY_LOGO_RATIO);
    doc.layers = [
      make_layer({
        kind: 'logo',
        name: is_gif ? 'новогодний лого GIF' : 'новогодний лого',
        text: LOGO_TEXT,
        logo_variant: variant,
        w: logo_w,
        h: logo_h,
        x: Math.round((doc.w - logo_w) / 2),
        y: Math.round((doc.h - logo_h) / 2),
      }),
    ];
    try {
      await keep_storage();
      await put_doc(doc);
      on_open(doc.id);
    } catch {
      set_error('не получилось сохранить макет в браузере');
    }
  }

  async function duplicate(doc: design_doc) {
    await put_doc(copy_doc(doc));
    set_docs(await list_docs());
  }

  async function remove(doc: design_doc) {
    if (!window.confirm(`удалить «${doc.name}»?`)) return;
    await delete_doc(doc.id);
    set_docs(await list_docs());
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-[#eceae8] text-[#20181b]">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 p-4 md:p-6">
        <section className="grid gap-4 md:grid-cols-[1fr_320px]">
          <div className="flex flex-col gap-4 bg-white p-4">
            <h2 className="font-heading-soft text-lg">новый документ</h2>
            <div className="flex flex-col gap-2">
              <p className="text-[11px] uppercase tracking-wide text-neutral-500">шаблоны</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => void create_holiday_logo_template('holiday')}
                  className="flex items-center gap-3 border border-neutral-200 p-2.5 text-left transition-colors hover:border-[#20181b]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={HOLIDAY_LOGO_PNG}
                    alt=""
                    className="h-11 w-24 shrink-0 rounded bg-neutral-50 object-contain p-1"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">новогодний логотип</span>
                    <span className="block text-[11px] text-neutral-500">1080 × 1080 · PNG</span>
                  </span>
                </button>
                <div className="flex items-center gap-2 border border-neutral-200 p-2.5 transition-colors hover:border-[#20181b]">
                  <button
                    type="button"
                    onClick={() => void create_holiday_logo_template('holiday_gif')}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={HOLIDAY_LOGO_GIF}
                      alt=""
                      className="h-11 w-24 shrink-0 rounded bg-neutral-50 object-contain p-1"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">новогодний лого GIF</span>
                      <span className="block text-[11px] text-neutral-500">анимация гирлянды</span>
                    </span>
                  </button>
                  <a
                    href={HOLIDAY_LOGO_GIF}
                    download="yomoyo-holiday-logo.gif"
                    className="shrink-0 rounded bg-neutral-100 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-200"
                  >
                    GIF ↓
                  </a>
                </div>
              </div>
            </div>
            {PRESET_GROUPS.map((group) => (
              <div key={group.id} className="flex flex-col gap-2">
                <p className="text-[11px] uppercase tracking-wide text-neutral-500">{group.label}</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {group.items.map((item) => {
                    const iw = item.print ? item.print.w_mm : item.w;
                    const ih = item.print ? item.print.h_mm : item.h;
                    const k = 44 / Math.max(iw, ih);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => pick(item)}
                        className={`flex items-center gap-3 border p-2 text-left ${
                          preset === item.id ? 'border-[#20181b] bg-neutral-50' : 'border-black/10'
                        }`}
                      >
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center">
                          <span className="block border border-black/40 bg-neutral-100" style={{ width: iw * k, height: ih * k }} />
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className="text-sm">{item.label}</span>
                          <span className="text-[11px] text-neutral-500">
                            {item.print ? item.note : `${item.w} × ${item.h}`}
                          </span>
                          {item.print ? null : <span className="truncate text-[11px] text-neutral-400">{item.note}</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-3 bg-white p-4 text-sm">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-neutral-500">название</span>
              <input value={name} onChange={(e) => set_name(e.target.value)} className="border border-neutral-200 px-2 py-1.5" />
            </label>
            <div className="flex gap-1">
              {(['px', 'mm'] as unit[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => switch_unit(item)}
                  className={`flex-1 py-1.5 ${unit === item ? 'bg-[#20181b] text-white' : 'bg-neutral-100'}`}
                >
                  {item === 'px' ? 'пиксели' : 'миллиметры'}
                </button>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <label className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[11px] text-neutral-500">ширина</span>
                <input
                  type="number"
                  min={1}
                  value={w}
                  onChange={(e) => edit_w(Number(e.target.value))}
                  className="w-full min-w-0 border border-neutral-200 px-2 py-1.5"
                />
              </label>
              <button
                type="button"
                title="сохранять пропорции"
                onClick={() => set_lock(!lock)}
                className={`mb-0.5 px-2 py-1.5 ${lock ? 'bg-[#20181b] text-white' : 'bg-neutral-100'}`}
              >
                {lock ? '🔒' : '🔓'}
              </button>
              <label className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[11px] text-neutral-500">высота</span>
                <input
                  type="number"
                  min={1}
                  value={h}
                  onChange={(e) => edit_h(Number(e.target.value))}
                  className="w-full min-w-0 border border-neutral-200 px-2 py-1.5"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-1">
              {RATIOS.map((item) => (
                <button key={item.label} type="button" onClick={() => ratio(item)} className="bg-neutral-100 px-2 py-1 text-xs">
                  {item.label}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-neutral-500">цвет</span>
              <div className="flex gap-1">
                {(['rgb', 'cmyk'] as design_mode[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => set_mode(item)}
                    className={`flex-1 py-1.5 ${mode === item ? 'bg-[#20181b] text-white' : 'bg-neutral-100'}`}
                  >
                    {item === 'rgb' ? 'RGB · экран' : 'CMYK · печать'}
                  </button>
                ))}
              </div>
              {mode === 'cmyk' ? (
                <p className="text-[11px] leading-snug text-neutral-500">
                  макет помечается как печатный. PDF в CMYK добавим на этапе печати, пока экспорт в RGB.
                </p>
              ) : null}
            </div>
            <p className="text-[11px] text-neutral-500">
              {px_w} × {px_h} px{unit === 'mm' ? ` · ${PRINT_DPI} dpi` : ''}
            </p>
            {heavy ? (
              <p className="text-[11px] text-[#c24141]">на iPhone такой большой холст может не собраться при экспорте</p>
            ) : null}
            <button
              type="button"
              disabled={!valid}
              onClick={() => void create()}
              className="bg-[#20181b] py-2.5 text-white disabled:opacity-40"
            >
              создать
            </button>
            {error ? <p className="text-[11px] text-[#c24141]">{error}</p> : null}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading-soft text-lg">шаблоны</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            {TEMPLATES.map((item) => (
              <a key={item.id} href={item.href} className="flex flex-col bg-white p-3">
                <span className="text-sm">{item.label}</span>
                <span className="text-[11px] text-neutral-500">{item.note}</span>
              </a>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading-soft text-lg">недавние</h2>
          {docs === null ? null : docs.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {docs.map((doc) => (
                <DocCard
                  key={doc.id}
                  doc={doc}
                  on_open={() => on_open(doc.id)}
                  on_duplicate={() => void duplicate(doc)}
                  on_remove={() => void remove(doc)}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-neutral-500">макетов пока нет — выбери размер выше</p>
          )}
          <p className="text-[11px] text-neutral-500">макеты хранятся в этом браузере на этом устройстве</p>
        </section>
      </div>
    </div>
  );
}

function DocCard({
  doc,
  on_open,
  on_duplicate,
  on_remove,
}: {
  doc: design_doc;
  on_open: () => void;
  on_duplicate: () => void;
  on_remove: () => void;
}) {
  const [src, set_src] = useState('');
  useEffect(() => {
    let live = true;
    void thumb_url(doc.id).then((url) => {
      if (live) set_src(url);
    });
    return () => {
      live = false;
    };
  }, [doc.id, doc.updated]);
  return (
    <div className="flex flex-col bg-white">
      <button type="button" onClick={on_open} className="flex aspect-square items-center justify-center bg-neutral-100 p-2">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="max-h-full max-w-full shadow-sm" />
        ) : (
          <span className="text-xs text-neutral-400">{size_label(doc)}</span>
        )}
      </button>
      <div className="flex items-start justify-between gap-1 p-2">
        <button type="button" onClick={on_open} className="min-w-0 text-left">
          <span className="block truncate text-sm">{doc.name}</span>
          <span className="block text-[11px] text-neutral-500">
            {size_label(doc)}
            {doc.mode === 'cmyk' ? ' · CMYK' : ''}
          </span>
        </button>
        <div className="flex shrink-0 gap-1 text-[11px] text-neutral-500">
          <button type="button" onClick={on_duplicate} title="дублировать">
            ⧉
          </button>
          <button type="button" onClick={on_remove} title="удалить" className="text-[#c24141]">
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}
