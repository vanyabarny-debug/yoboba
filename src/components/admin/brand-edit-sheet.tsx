'use client';

import { createElement, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { admin_sheet } from '@/components/admin/admin-sheet';
import {
  apply_brand_theme,
  brand_font_display_options,
  brand_font_labels,
  brand_font_sans_options,
  brand_font_stacks,
  get_brand_settings,
  type brand_font_id,
  type brand_font_weight,
  type brand_settings,
} from '@/lib/brand-store';
import {
  brand_font_weight_label,
  brand_font_weight_options,
  clamp_font_weight,
  load_brand_google_fonts,
} from '@/lib/brand-font-catalog';

type props = {
  open: boolean;
  focus?: 'logo' | 'tagline' | 'all';
  on_close: () => void;
  on_save: (settings: brand_settings) => brand_settings | void;
};

const menu_text_rows = [
  { label: 'категории', size: 'cat_heading_size', weight: 'cat_heading_weight', min: 16, max: 36 },
  { label: 'названия напитков', size: 'item_title_size', weight: 'item_title_weight', min: 12, max: 24 },
  { label: 'цены', size: 'item_price_size', weight: 'item_price_weight', min: 12, max: 24 },
] as const;

const menu_weight_options = [
  { value: 500, label: 'обычный' },
  { value: 600, label: 'полужирный' },
  { value: 700, label: 'жирный' },
  { value: 800, label: 'очень жирный' },
  { value: 900, label: 'максимум' },
];

function color_field({
  label,
  value,
  on_change,
}: {
  label: string;
  value: string;
  on_change: (value: string) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-neutral-500">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => on_change(e.target.value)}
          className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border border-surface bg-white p-0.5"
        />
        <input
          value={value}
          onChange={(e) => on_change(e.target.value)}
          placeholder="#FF6B6B"
          className="flex-1 rounded-xl border border-surface px-3 py-2 text-sm font-mono"
        />
      </div>
    </label>
  );
}

export default function BrandEditSheet({ open, focus = 'all', on_close, on_save }: props) {
  const [draft, set_draft] = useState<brand_settings>(() => get_brand_settings());
  const [snapshot, set_snapshot] = useState<brand_settings | null>(null);
  const draft_ref = useRef(draft);
  useLayoutEffect(() => {
    draft_ref.current = draft;
  });

  const [was_open, set_was_open] = useState(false);
  if (open !== was_open) {
    set_was_open(open);
    if (open) {
      const current = get_brand_settings();
      set_draft(current);
      set_snapshot(current);
    }
  }

  useEffect(() => {
    if (!open) return;
    load_brand_google_fonts(
      draft.font_sans,
      draft.font_display,
      draft.font_logo,
      draft.font_heading_soft
    );
    apply_brand_theme(draft);
  }, [open, draft]);

  function handle_cancel() {
    if (snapshot) {
      load_brand_google_fonts(
        snapshot.font_sans,
        snapshot.font_display,
        snapshot.font_logo,
        snapshot.font_heading_soft
      );
      apply_brand_theme(snapshot);
    }
    on_close();
  }

  function handle_save(e: React.FormEvent) {
    e.preventDefault();
    const saved = on_save(draft_ref.current);
    const next = saved ?? draft_ref.current;
    set_snapshot(next);
    set_draft(next);
    on_close();
  }

  function set_display_font(font_display: brand_font_id) {
    set_draft((prev) => ({
      ...prev,
      font_display,
      display_weight: clamp_font_weight(font_display, prev.display_weight),
    }));
  }

  if (!open) return null;

  const show_logo = focus === 'all' || focus === 'logo';
  const show_tagline = focus === 'all' || focus === 'tagline';
  const show_theme = focus === 'all' || focus === 'logo';
  const weight_options = brand_font_weight_options(draft.font_display);
  const logo_weight_options = brand_font_weight_options(draft.font_logo);

  return createElement(
    admin_sheet,
    {
      open: true,
      title:
      focus === 'logo'
        ? 'логотип'
        : focus === 'tagline'
          ? 'слоган'
          : 'бренд и оформление',
      on_close: handle_cancel,
    },
    (
      <form onSubmit={handle_save} className="space-y-4">
        {show_logo && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-neutral-500">текст логотипа</p>
            <input
              value={draft.brand_word}
              onChange={(e) => set_draft({ ...draft, brand_word: e.target.value })}
              placeholder="yomoyo"
              className="w-full rounded-xl border border-surface px-3 py-2 text-sm"
              required
            />
            <input
              value={draft.brand_suffix}
              onChange={(e) => set_draft({ ...draft, brand_suffix: e.target.value })}
              placeholder=" Cha"
              className="w-full rounded-xl border border-surface px-3 py-2 text-sm"
            />
            <p className="text-[11px] text-neutral-400">
              превью:{' '}
              <span
                className="leading-none text-accent text-2xl"
                style={{
                  fontFamily: brand_font_stacks[draft.font_logo],
                  fontWeight: draft.logo_weight,
                  letterSpacing: `${draft.logo_tracking}em`,
                  fontSynthesis: 'none',
                }}
              >
                {draft.brand_word || '…'}
                {draft.brand_suffix}
              </span>
            </p>
          </div>
        )}

        {show_tagline && (
          <label className="block space-y-1">
            <span className="text-xs font-medium text-neutral-500">слоган под логотипом</span>
            <input
              value={draft.tagline}
              onChange={(e) => set_draft({ ...draft, tagline: e.target.value })}
              placeholder="первая баблтишная в городе"
              className="w-full rounded-xl border border-surface px-3 py-2 text-sm"
              required
            />
          </label>
        )}

        {show_theme && (
          <>
            <div className="space-y-2 rounded-xl border border-surface bg-surface/40 p-3">
              <p className="text-xs font-medium text-neutral-500">основные цвета</p>
              {color_field({
                label: 'coral / CTA',
                value: draft.color_accent,
                on_change: (color_accent) => set_draft({ ...draft, color_accent }),
              })}
              {color_field({
                label: 'deep / hover',
                value: draft.color_accent_pink,
                on_change: (color_accent_pink) => set_draft({ ...draft, color_accent_pink }),
              })}
              {color_field({
                label: 'фон страницы',
                value: draft.color_background,
                on_change: (color_background) => set_draft({ ...draft, color_background }),
              })}
              {color_field({
                label: 'цвет текста (ink)',
                value: draft.color_foreground,
                on_change: (color_foreground) => set_draft({ ...draft, color_foreground }),
              })}
            </div>

            <div className="space-y-2 rounded-xl border border-surface bg-surface/40 p-3">
              <p className="text-xs font-medium text-neutral-500">шрифты</p>
              <label className="block space-y-1">
                <span className="text-xs text-neutral-500">wordmark (логотип)</span>
                <select
                  value={draft.font_logo}
                  onChange={(e) => {
                    const font_logo = e.target.value as brand_font_id;
                    set_draft((prev) => ({
                      ...prev,
                      font_logo,
                      logo_weight: clamp_font_weight(font_logo, prev.logo_weight),
                    }));
                  }}
                  className="w-full rounded-xl border border-surface px-3 py-2 text-sm bg-white"
                >
                  {brand_font_display_options.map((id) => (
                    <option key={id} value={id}>
                      {brand_font_labels[id]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-neutral-500">основной текст (body)</span>
                <select
                  value={draft.font_sans}
                  onChange={(e) =>
                    set_draft({ ...draft, font_sans: e.target.value as brand_font_id })
                  }
                  className="w-full rounded-xl border border-surface px-3 py-2 text-sm bg-white"
                >
                  {brand_font_sans_options.map((id) => (
                    <option key={id} value={id}>
                      {brand_font_labels[id]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-neutral-500">мягкие заголовки</span>
                <select
                  value={draft.font_heading_soft}
                  onChange={(e) =>
                    set_draft({
                      ...draft,
                      font_heading_soft: e.target.value as brand_font_id,
                    })
                  }
                  className="w-full rounded-xl border border-surface px-3 py-2 text-sm bg-white"
                >
                  {brand_font_display_options.map((id) => (
                    <option key={id} value={id}>
                      {brand_font_labels[id]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-neutral-500">игровые заголовки (script)</span>
                <select
                  value={draft.font_display}
                  onChange={(e) => set_display_font(e.target.value as brand_font_id)}
                  className="w-full rounded-xl border border-surface px-3 py-2 text-sm bg-white"
                >
                  {brand_font_display_options.map((id) => (
                    <option key={id} value={id}>
                      {brand_font_labels[id]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-neutral-500">
                  начертание wordmark
                </span>
                <select
                  value={draft.logo_weight}
                  onChange={(e) =>
                    set_draft({
                      ...draft,
                      logo_weight: Number(e.target.value) as brand_font_weight,
                    })
                  }
                  className="w-full rounded-xl border border-surface px-3 py-2 text-sm bg-white"
                >
                  {logo_weight_options.map((weight) => (
                    <option key={weight} value={weight}>
                      {brand_font_weight_label(weight)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="flex items-center justify-between text-xs text-neutral-500">
                  <span>tracking wordmark</span>
                  <span className="font-mono text-neutral-700">
                    {draft.logo_tracking.toFixed(3)}em
                  </span>
                </span>
                <input
                  type="range"
                  min={-0.08}
                  max={0.16}
                  step={0.005}
                  value={draft.logo_tracking}
                  onChange={(e) =>
                    set_draft({
                      ...draft,
                      logo_tracking: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[var(--color-accent)]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-neutral-500">
                  начертание игровых заголовков
                </span>
                <select
                  value={draft.display_weight}
                  onChange={(e) =>
                    set_draft({
                      ...draft,
                      display_weight: Number(e.target.value) as brand_font_weight,
                    })
                  }
                  className="w-full rounded-xl border border-surface px-3 py-2 text-sm bg-white"
                >
                  {weight_options.map((weight) => (
                    <option key={weight} value={weight}>
                      {brand_font_weight_label(weight)}
                    </option>
                  ))}
                </select>
                {weight_options.length === 1 && (
                  <span className="block text-[11px] text-neutral-400">
                    у этого шрифта одно начертание — fake-bold отключён
                  </span>
                )}
              </label>
              <label className="block space-y-1">
                <span className="flex items-center justify-between text-xs text-neutral-500">
                  <span>tracking заголовков</span>
                  <span className="font-mono text-neutral-700">
                    {draft.display_tracking.toFixed(3)}em
                  </span>
                </span>
                <input
                  type="range"
                  min={-0.08}
                  max={0.16}
                  step={0.005}
                  value={draft.display_tracking}
                  onChange={(e) =>
                    set_draft({
                      ...draft,
                      display_tracking: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[var(--color-accent)]"
                />
                <span className="flex justify-between text-[10px] text-neutral-400">
                  <span>теснее</span>
                  <span>шире</span>
                </span>
              </label>
              <label className="block space-y-1">
                <span className="flex items-center justify-between text-xs text-neutral-500">
                  <span>масштаб игровых заголовков</span>
                  <span className="font-mono text-neutral-700">
                    {Math.round(draft.display_scale * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={0.7}
                  max={4}
                  step={0.05}
                  value={draft.display_scale}
                  onChange={(e) =>
                    set_draft({
                      ...draft,
                      display_scale: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[var(--color-accent)]"
                />
                <span className="flex justify-between text-[10px] text-neutral-400">
                  <span>мельче</span>
                  <span>крупнее</span>
                </span>
              </label>
            </div>
            <div className="space-y-3 rounded-2xl bg-neutral-50 p-3">
              <p className="text-xs font-semibold text-neutral-700">текст меню</p>
              {menu_text_rows.map((row) => (
                <div key={row.label} className="grid grid-cols-[1fr_auto] items-center gap-2">
                  <label className="block space-y-1">
                    <span className="flex items-center justify-between text-xs text-neutral-500">
                      <span>{row.label}</span>
                      <span className="font-mono text-neutral-700">{draft[row.size]}px</span>
                    </span>
                    <input
                      type="range"
                      min={row.min}
                      max={row.max}
                      step={1}
                      value={draft[row.size]}
                      onChange={(e) => set_draft({ ...draft, [row.size]: Number(e.target.value) })}
                      className="w-full accent-[var(--color-accent)]"
                    />
                  </label>
                  <select
                    aria-label={`жирность: ${row.label}`}
                    value={draft[row.weight]}
                    onChange={(e) => set_draft({ ...draft, [row.weight]: Number(e.target.value) })}
                    className="rounded-xl border border-surface bg-white px-2 py-1.5 text-xs"
                  >
                    {menu_weight_options.map((w) => (
                      <option key={w.value} value={w.value}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </>
        )}

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={handle_cancel}
            className="flex-1 rounded-pill border border-surface py-2.5 text-sm"
          >
            отмена
          </button>
          <button
            type="submit"
            className="flex-1 rounded-pill bg-accent text-accent-foreground py-2.5 text-sm font-medium"
          >
            сохранить
          </button>
        </div>
      </form>
    )
  );
}
