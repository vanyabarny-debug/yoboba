'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import type { prep_batch_view } from '@/lib/finance/prep-batches';
import { FLOATING_CLOSE_BTN_CLASS } from '@/lib/drawer-ui';
import {
  PREP_COLOR_IDS,
  PREP_SHELF_PRESETS,
  PREP_TONES,
  format_expires,
  format_shelf_hours,
  guess_prep_color,
  prep_is_foam,
  prep_tone_of,
  type prep_color_id,
} from '@/lib/finance/prep-look';

/* ------------------------------------------------------------------ */
/* данные                                                              */
/* ------------------------------------------------------------------ */

export type material_option = { id: string; name: string; unit: string };

export function usePrepBatches(spot_id: string) {
  const [preps, set_preps] = useState<prep_batch_view[]>([]);
  const [materials, set_materials] = useState<material_option[]>([]);
  const [catalog, set_catalog] = useState<material_option[]>([]);
  const load = useCallback(async () => {
    try {
      const q = spot_id ? `?spot_id=${encodeURIComponent(spot_id)}` : '';
      const res = await fetch(`/api/seller/preps${q}`, { credentials: 'same-origin' });
      if (!res.ok) return;
      const body = (await res.json()) as {
        preps?: prep_batch_view[];
        materials?: material_option[];
        catalog?: material_option[];
      };
      set_preps(body.preps ?? []);
      if (body.materials) set_materials(body.materials);
      if (body.catalog) set_catalog(body.catalog);
      else if (body.materials) set_catalog(body.materials);
    } catch {
      /* сеть моргнула — покажем прошлое */
    }
  }, [spot_id]);
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const t = window.setInterval(() => void load(), 20_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [load]);
  return { preps, materials, catalog, set_preps, reload: load };
}

/* ------------------------------------------------------------------ */
/* оформление                                                          */
/* ------------------------------------------------------------------ */

export function prep_tone(name: string, color?: prep_color_id) {
  return prep_tone_of(color, name);
}

const input_cls =
  'rounded-2xl border border-neutral-200 bg-neutral-50 px-3 py-3 text-center text-base font-bold tabular-nums outline-none focus:border-accent';
const chip_cls = (on: boolean) =>
  `rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
    on ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-600 active:bg-neutral-200'
  }`;

function format_g(n: number) {
  const v = Math.round(n);
  if (Math.abs(v) >= 1000) return `${(v / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} кг`;
  return `${v} г`;
}

function format_qty(n: number, unit: string) {
  const v = Math.round(n * 10) / 10;
  if (unit === 'г' && Math.abs(v) >= 1000) return format_g(v);
  return `${v.toLocaleString('ru-RU')} ${unit}`;
}

function made_at(iso: string | null) {
  if (!iso) return '';
  const t = new Date(iso);
  if (!Number.isFinite(t.getTime())) return '';
  const day = (d: Date) => d.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
  const time = t.toLocaleTimeString('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' });
  const now = new Date();
  if (day(t) === day(now)) return `сегодня в ${time}`;
  const y = new Date(now.getTime() - 86_400_000);
  if (day(t) === day(y)) return `вчера в ${time}`;
  return `${t.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short' })} в ${time}`;
}

function level_text(p: prep_batch_view) {
  if (!p.tracked) return 'не отмечали';
  if (p.levelG < -0.5) return `минус ${format_g(-p.levelG)}`;
  if (p.levelG <= 0.5) return 'пусто';
  return format_g(p.levelG);
}

/** банка с уровнем и цветом заготовки */
function Jar({
  fill,
  name,
  color,
  size = 44,
  idle = false,
}: {
  fill: number;
  name: string;
  color?: prep_color_id;
  size?: number;
  idle?: boolean;
}) {
  const tone = prep_tone_of(color, name);
  const foam = prep_is_foam(name, tone.id);
  const uid = useId().replace(/:/g, '');
  const f = Math.max(0, Math.min(1, idle ? Math.max(fill, 0.3) : fill));
  const top = 30;
  const bottom = 92;
  const level = bottom - (bottom - top) * f;
  const lid = tone.deep;
  const body =
    'M16 28 C16 24 20 22 25 22 H47 C52 22 56 24 56 28 V84 C56 93 47 97 36 97 C25 97 16 93 16 84 Z';
  return (
    <svg width={size} height={size * 1.44} viewBox="0 0 72 106" aria-hidden="true" className="shrink-0 drop-shadow-sm">
      <defs>
        <linearGradient id={`g-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tone.foam} />
          <stop offset="18%" stopColor={tone.liquid} />
          <stop offset="100%" stopColor={tone.deep} />
        </linearGradient>
        <linearGradient id={`f-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tone.foam} />
          <stop offset="100%" stopColor={tone.liquid} />
        </linearGradient>
        <clipPath id={`c-${uid}`}>
          <path d={body} />
        </clipPath>
      </defs>
      <ellipse cx="36" cy="101" rx="17" ry="2.5" fill="rgba(70,40,8,0.16)" />
      <rect x="21" y="1.5" width="30" height="8" rx="2.4" fill={lid} />
      <rect x="23" y="2.8" width="26" height="2" rx="1" fill="white" opacity="0.38" />
      <path d="M19 9.5 H53 L55 15 H17 Z" fill={lid} />
      <rect x="17" y="14.5" width="38" height="4" rx="1.2" fill={lid} />
      <rect x="19" y="15.2" width="34" height="1" fill="white" opacity="0.22" />
      <rect x="22" y="19" width="28" height="2" rx="0.6" fill={lid} opacity="0.88" />
      <rect x="22" y="22" width="28" height="2" rx="0.6" fill={lid} opacity="0.7" />
      <path d={body} fill="rgba(255,255,255,0.52)" stroke={lid} strokeWidth="1.65" />
      <g clipPath={`url(#c-${uid})`}>
        {f > 0.01 ? (
          <>
            <rect x="0" y={level} width="72" height={108 - level} fill={`url(#g-${uid})`} />
            {foam && f > 0.12 ? (
              <>
                <ellipse cx="36" cy={level + 4} rx="21" ry="8" fill={`url(#f-${uid})`} />
                <ellipse cx="24" cy={level + 1.2} rx="7.5" ry="4.8" fill={tone.foam} />
                <ellipse cx="38" cy={level - 0.6} rx="8.5" ry="5.2" fill={tone.foam} />
                <ellipse cx="50" cy={level + 1.6} rx="6.2" ry="4.2" fill={tone.foam} opacity="0.92" />
              </>
            ) : (
              <path
                d={`M14 ${level + 1} Q36 ${level - 3.5} 58 ${level + 1}`}
                fill="none"
                stroke="white"
                strokeWidth="2"
                opacity="0.38"
              />
            )}
          </>
        ) : null}
      </g>
      <path d="M23 32 C21 50 21 70 24 86" stroke="white" strokeWidth="3.2" strokeLinecap="round" opacity="0.48" />
      <path d="M50 34 C53 54 52 74 49 86" stroke="white" strokeWidth="1.4" strokeLinecap="round" opacity="0.16" />
      <ellipse cx="36" cy="27" rx="13" ry="2" fill="white" opacity="0.2" />
    </svg>
  );
}

function ColorDots({
  value,
  on_change,
}: {
  value: prep_color_id;
  on_change: (id: prep_color_id) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {PREP_COLOR_IDS.map((id) => {
        const tone = PREP_TONES[id];
        const on = value === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => on_change(id)}
            title={tone.label}
            aria-label={tone.label}
            className={`h-9 w-9 rounded-full border-2 shadow-sm transition-transform ${
              on ? 'scale-110 ring-2 ring-neutral-900 ring-offset-1' : 'opacity-85'
            }`}
            style={{
              background: `linear-gradient(180deg, ${tone.foam} 0%, ${tone.liquid} 52%, ${tone.deep} 100%)`,
              borderColor: on ? '#1a1a1a' : id === 'white' ? '#D4CBBE' : tone.border,
            }}
          />
        );
      })}
    </div>
  );
}

function CompositionCard({
  lines,
  color,
  name,
  yieldG,
}: {
  lines: { id: string; name: string; qty: number; unit: string }[];
  color?: prep_color_id;
  name: string;
  yieldG?: number;
}) {
  const tone = prep_tone_of(color, name);
  const total = lines.reduce((sum, row) => sum + (row.qty > 0 ? row.qty : 0), 0);
  if (!lines.length) return null;
  return (
    <div className="overflow-hidden rounded-2xl border" style={{ background: tone.bg, borderColor: tone.border }}>
      <div className="flex items-baseline justify-between px-3 pt-2.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">состав</p>
        {yieldG && yieldG > 0 ? (
          <p className="text-[11px] font-semibold tabular-nums text-neutral-400">на {format_g(yieldG)}</p>
        ) : null}
      </div>
      <div className="mx-3 mb-3 mt-2 overflow-hidden rounded-xl border border-white/80 bg-white/75">
        {lines.map((row, i) => {
          const share = total > 0 ? row.qty / total : 1 / lines.length;
          const layer = i % 2 === 0 ? tone.liquid : tone.foam;
          const pct = Math.max(12, Math.round(share * 100));
          return (
            <div
              key={row.id}
              className="relative flex min-h-[2.15rem] items-center gap-2.5 px-2.5 py-1.5"
              style={{ boxShadow: i ? 'inset 0 1px 0 rgba(255,255,255,0.65)' : undefined }}
            >
              <span className="h-7 w-1.5 shrink-0 rounded-full" style={{ background: layer }} />
              <span className="h-1.5 min-w-[1.5rem] flex-1 overflow-hidden rounded-full bg-black/5">
                <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: layer }} />
              </span>
              <span className="min-w-0 max-w-[45%] truncate text-sm font-semibold text-neutral-800">{row.name}</span>
              <span className="shrink-0 text-sm font-bold tabular-nums text-neutral-900">
                {format_qty(row.qty, row.unit)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ShelfChips({
  value,
  on_change,
}: {
  value: number | null;
  on_change: (hours: number | null) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <button
        type="button"
        onClick={() => on_change(null)}
        className={chip_cls(value == null)}
      >
        без срока
      </button>
      {PREP_SHELF_PRESETS.map((row) => (
        <button
          key={row.hours}
          type="button"
          onClick={() => on_change(row.hours)}
          className={chip_cls(value === row.hours)}
        >
          {row.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* плитка на доске                                                     */
/* ------------------------------------------------------------------ */

export default function prep_batches_card({
  preps,
  on_open,
}: {
  preps: prep_batch_view[];
  on_open: () => void;
}) {
  const worst = preps.some((p) => p.alert === 'expired')
    ? 'expired'
    : preps.some((p) => p.alert === 'empty')
      ? 'empty'
      : preps.some((p) => p.alert === 'soon')
        ? 'soon'
        : preps.some((p) => p.alert === 'low')
          ? 'low'
          : 'ok';
  const shown = preps.slice(0, 4);
  return (
    <article
      className={`relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border ${
        worst === 'expired' || worst === 'empty' ? 'border-red-300' : worst === 'soon' || worst === 'low' ? 'border-amber-300' : ''
      }`}
      style={{
        background: 'linear-gradient(180deg, #FFFDF8 0%, #F8E9C8 55%, #EFD6A4 100%)',
        borderColor: worst === 'ok' ? '#E8C98A' : undefined,
        containerType: 'size',
      }}
    >
      <button
        type="button"
        onClick={on_open}
        className="flex min-h-0 flex-1 flex-col px-2.5 pb-2 pt-2.5 text-left active:scale-[0.99]"
        aria-label="заготовки"
      >
        <div className="flex items-center justify-between gap-2 px-0.5">
          <p className="text-[clamp(0.72rem,3.2cqw,0.95rem)] font-bold tracking-tight text-[#7A4E12]">заготовки</p>
          {worst !== 'ok' ? (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase text-white ${
                worst === 'expired' || worst === 'empty' ? 'bg-red-500' : 'bg-amber-500'
              }`}
            >
              {worst === 'expired' ? 'срок' : worst === 'empty' ? 'пусто' : worst === 'soon' ? 'скоро' : 'мало'}
            </span>
          ) : (
            <span className="text-[clamp(0.6rem,2.4cqw,0.72rem)] font-semibold text-[#B0894A]">
              {preps.length ? `${preps.length}` : 'новая'}
            </span>
          )}
        </div>
        <div
          className={`mt-1 grid min-h-0 flex-1 content-center items-end gap-x-1 gap-y-1 ${
            shown.length <= 1 ? 'grid-cols-1' : 'grid-cols-2'
          }`}
        >
          {shown.length ? (
            shown.map((p) => (
              <div key={p.id} className="flex min-w-0 flex-col items-center">
                <Jar fill={p.fill} name={p.name} color={p.color} size={shown.length === 1 ? 52 : 36} idle={!p.tracked} />
                <p className="mt-0.5 max-w-full truncate px-0.5 text-center text-[clamp(0.58rem,2.5cqw,0.72rem)] font-bold leading-tight text-[#5C3A12]">
                  {p.name}
                </p>
                <p
                  className={`text-[clamp(0.55rem,2.2cqw,0.68rem)] font-semibold tabular-nums ${
                    p.alert === 'expired' || p.alert === 'empty'
                      ? 'text-red-600'
                      : p.alert === 'soon' || p.alert === 'low'
                        ? 'text-amber-700'
                        : 'text-[#9A7040]'
                  }`}
                >
                  {p.tracked ? level_text(p) : '—'}
                </p>
              </div>
            ))
          ) : (
            <div className="col-span-2 flex flex-col items-center justify-center py-1">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-dashed border-[#D4B57A] text-2xl font-light text-[#C49A4A]">
                +
              </span>
              <p className="mt-1.5 text-center text-[clamp(0.65rem,2.8cqw,0.8rem)] font-semibold text-[#9A7040]">
                создать
              </p>
            </div>
          )}
        </div>
        {preps.length > shown.length ? (
          <p className="pt-0.5 text-center text-[11px] font-semibold text-[#B0894A]">ещё {preps.length - shown.length}</p>
        ) : null}
      </button>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* окно заготовок                                                       */
/* ------------------------------------------------------------------ */

type action = 'make' | 'add' | 'writeoff' | 'fact';

const ACTIONS: { id: action; label: string }[] = [
  { id: 'make', label: 'приготовить' },
  { id: 'add', label: 'добавить' },
  { id: 'writeoff', label: 'списать' },
  { id: 'fact', label: 'факт' },
];

function default_tab(p: prep_batch_view | null): action {
  return p && p.tracked && p.levelG > 0.5 ? 'add' : 'make';
}

/** доливают обычно жидкое — молоко в шапку */
function default_add(p: prep_batch_view) {
  return (p.ingredients.find((row) => row.unit === 'мл') ?? p.ingredients[0])?.materialId ?? '';
}

function recipe_grams(p: prep_batch_view) {
  return p.yieldG > 0 ? String(Math.round(p.yieldG)) : '';
}

type draft_line = { materialId: string; qty: string };

/** монтировать только открытым — начальное состояние берётся при открытии */
export function PrepBatchesSheet({
  preps,
  spot_id,
  materials,
  catalog,
  on_close,
  on_preps,
}: {
  preps: prep_batch_view[];
  spot_id: string;
  /** всё, что можно добавить в заготовку кроме её состава */
  materials?: material_option[];
  /** сырьё для нового рецепта */
  catalog?: material_option[];
  on_close: () => void;
  on_preps: (next: prep_batch_view[]) => void;
}) {
  const [active_id, set_active_id] = useState<string | null>(() => (preps.length === 1 ? preps[0].id : null));
  const [tab, set_tab] = useState<action>(() => default_tab(preps.length === 1 ? preps[0] : null));
  const [grams, set_grams] = useState(() => (preps.length === 1 ? recipe_grams(preps[0]) : ''));
  const [add_id, set_add_id] = useState(() => (preps.length === 1 ? default_add(preps[0]) : ''));
  const [add_qty, set_add_qty] = useState('');
  const [busy, set_busy] = useState(false);
  const [error, set_error] = useState('');
  const [notice, set_notice] = useState('');
  const [howto, set_howto] = useState(false);
  const [creating, set_creating] = useState(false);
  const [draft_name, set_draft_name] = useState('');
  const [draft_yield, set_draft_yield] = useState('');
  const [draft_lines, set_draft_lines] = useState<draft_line[]>([]);
  const [draft_color, set_draft_color] = useState<prep_color_id>('cream');
  const [draft_shelf, set_draft_shelf] = useState<number | null>(null);
  const [color_touched, set_color_touched] = useState(false);
  const [adding_mat, set_adding_mat] = useState('');

  const active = preps.find((p) => p.id === active_id) ?? null;
  const recipe_mats = catalog?.length ? catalog : materials ?? [];

  function pick(p: prep_batch_view | null) {
    set_creating(false);
    set_active_id(p?.id ?? null);
    const t = default_tab(p);
    set_tab(t);
    set_grams(p && t === 'make' ? recipe_grams(p) : '');
    set_add_id(p ? default_add(p) : '');
    set_add_qty('');
    set_error('');
    set_notice('');
    set_howto(false);
  }

  function start_create() {
    set_active_id(null);
    set_creating(true);
    set_draft_name('');
    set_draft_yield('');
    set_draft_lines([]);
    set_draft_color('cream');
    set_draft_shelf(null);
    set_color_touched(false);
    set_adding_mat('');
    set_error('');
    set_notice('');
  }

  function pick_tab(t: action) {
    set_tab(t);
    set_grams(active && t === 'make' ? recipe_grams(active) : '');
    set_error('');
    set_notice('');
  }

  const own_options: material_option[] = (active?.ingredients ?? []).map((row) => ({
    id: row.materialId,
    name: row.name,
    unit: row.unit,
  }));
  const add_options = {
    own: own_options,
    rest: (materials ?? []).filter((row) => !own_options.some((own) => own.id === row.id)),
  };

  async function post(payload: Record<string, unknown>, fail: string) {
    if (!active || busy) return;
    set_busy(true);
    set_error('');
    set_notice('');
    try {
      const res = await fetch('/api/seller/preps', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ ...payload, recipeId: active.id, ...(spot_id ? { spot_id } : {}) }),
      });
      const body = (await res.json()) as { error?: string; message?: string; preps?: prep_batch_view[] };
      if (!res.ok) {
        set_error(body.error || fail);
        return;
      }
      if (body.preps) on_preps(body.preps);
      set_notice(body.message || 'готово');
      set_add_qty('');
      if (payload.kind !== 'make' && payload.kind !== 'style') set_grams('');
    } catch {
      set_error('сеть недоступна');
    } finally {
      set_busy(false);
    }
  }

  const g = Number(grams.replace(',', '.'));
  const g_ok = grams.trim() !== '' && Number.isFinite(g) && g > 0;
  const left = active ? Math.max(0, active.levelG) : 0;
  const scale = active && active.yieldG > 0 && g_ok ? g / active.yieldG : 1;
  const add_mat = [...add_options.own, ...add_options.rest].find((row) => row.id === add_id);
  const add_n = Number(add_qty.replace(',', '.'));
  const add_ok = Boolean(add_mat) && add_qty.trim() !== '' && Number.isFinite(add_n) && add_n > 0;
  const fact_ok = grams.trim() !== '' && Number.isFinite(g) && g >= 0;

  const implied_yield = draft_lines.reduce((sum, row) => {
    const n = Number(row.qty.replace(',', '.'));
    return sum + (Number.isFinite(n) && n > 0 ? n : 0);
  }, 0);
  const create_ok =
    draft_name.trim().length >= 2 &&
    draft_lines.some((row) => {
      const n = Number(row.qty.replace(',', '.'));
      return row.materialId && Number.isFinite(n) && n > 0;
    });

  async function create_recipe() {
    if (busy || !create_ok) return;
    set_busy(true);
    set_error('');
    set_notice('');
    const yield_n = Number(draft_yield.replace(',', '.'));
    try {
      const res = await fetch('/api/seller/preps', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'create',
          name: draft_name.trim(),
          yieldG: Number.isFinite(yield_n) && yield_n > 0 ? yield_n : implied_yield,
          color: draft_color,
          shelfHours: draft_shelf,
          ingredients: draft_lines
            .map((row) => ({ materialId: row.materialId, qty: Number(row.qty.replace(',', '.')) }))
            .filter((row) => row.materialId && Number.isFinite(row.qty) && row.qty > 0),
          ...(spot_id ? { spot_id } : {}),
        }),
      });
      const body = (await res.json()) as {
        error?: string;
        message?: string;
        recipeId?: string;
        preps?: prep_batch_view[];
      };
      if (!res.ok) {
        set_error(body.error || 'не удалось создать');
        return;
      }
      if (body.preps) on_preps(body.preps);
      const created = body.preps?.find((p) => p.id === body.recipeId) ?? body.preps?.at(-1) ?? null;
      set_creating(false);
      if (created) pick(created);
      set_notice(body.message || 'заготовка создана');
    } catch {
      set_error('сеть недоступна');
    } finally {
      set_busy(false);
    }
  }

  const unused_mats = recipe_mats.filter((row) => !draft_lines.some((line) => line.materialId === row.id));

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center p-3 sm:items-center">
      <button
        type="button"
        className="absolute inset-0 cursor-default bg-black/25 backdrop-blur-[2px]"
        aria-label="закрыть"
        onClick={on_close}
      />
      <div className="relative w-full max-w-md">
        <button type="button" onClick={on_close} className={FLOATING_CLOSE_BTN_CLASS} aria-label="закрыть">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>

        <div className="relative overflow-hidden rounded-[1.5rem] border border-[#E8C98A] bg-[#FFFDF8] shadow-[0_20px_50px_rgba(90,50,10,0.18)]">
          {/* шапка */}
          <div
            className="flex items-center gap-3 px-4 pb-3 pt-4"
            style={{
              background: active
                ? prep_tone(active.name, active.color).bg
                : creating
                  ? prep_tone(draft_name, draft_color).bg
                  : 'linear-gradient(180deg,#FFF8E6,#FFF3DC)',
            }}
          >
            {active || creating ? (
              <button
                type="button"
                onClick={() => pick(null)}
                className="-ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/80 text-neutral-700"
                aria-label="все заготовки"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            ) : null}
            {active ? (
              <Jar fill={active.fill} name={active.name} color={active.color} size={52} idle={!active.tracked} />
            ) : null}
            {creating ? (
              <Jar fill={0.45} name={draft_name || 'новая'} color={draft_color} size={52} idle={!draft_name.trim()} />
            ) : null}
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-bold tracking-tight text-neutral-900">
                {active ? active.name : creating ? 'новая заготовка' : 'заготовки'}
              </p>
              {active ? (
                <p className="mt-0.5 text-sm tabular-nums text-neutral-600">
                  <span
                    className={`font-semibold ${
                      active.alert === 'expired' || active.alert === 'empty'
                        ? 'text-red-600'
                        : active.alert === 'soon' || active.alert === 'low'
                          ? 'text-amber-600'
                          : 'text-neutral-900'
                    }`}
                  >
                    {level_text(active)}
                  </span>
                  {active.tracked && active.fullG > 0 && active.levelG > 0.5 ? (
                    <span> из {format_g(active.fullG)}</span>
                  ) : null}
                  {active.startedAt ? <span className="text-neutral-400"> · {made_at(active.startedAt)}</span> : null}
                  {active.shelf !== 'off' && active.expiresAt ? (
                    <span
                      className={`ml-1 ${
                        active.shelf === 'expired'
                          ? 'font-semibold text-red-600'
                          : active.shelf === 'soon'
                            ? 'font-semibold text-amber-600'
                            : 'text-neutral-400'
                      }`}
                    >
                      · {format_expires(new Date(active.expiresAt))}
                    </span>
                  ) : null}
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-neutral-500">
                  {creating
                    ? 'цвет банки и срок — по желанию'
                    : 'сколько в банке · сырьё списывается по рецепту'}
                </p>
              )}
            </div>
          </div>

          <div className="max-h-[72vh] overflow-y-auto px-4 pb-4 pt-3">
            {creating ? (
              <div className="space-y-3">
                <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-400">
                  название
                  <input
                    autoFocus
                    value={draft_name}
                    onChange={(e) => {
                      const name = e.target.value;
                      set_draft_name(name);
                      if (!color_touched) set_draft_color(guess_prep_color(name));
                    }}
                    placeholder="сырная шапка"
                    className="mt-1 w-full rounded-2xl border border-[#E8C98A] bg-white px-3 py-3 text-base font-semibold text-neutral-900 outline-none focus:border-accent"
                  />
                </label>
                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-neutral-400">цвет банки</p>
                  <ColorDots
                    value={draft_color}
                    on_change={(id) => {
                      set_color_touched(true);
                      set_draft_color(id);
                    }}
                  />
                  <p className="mt-1.5 text-[11px] text-neutral-400">{PREP_TONES[draft_color].label}</p>
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-neutral-400">
                    срок годности
                    <span className="ml-1 font-medium normal-case tracking-normal">необязательно</span>
                  </p>
                  <ShelfChips value={draft_shelf} on_change={set_draft_shelf} />
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-neutral-400">состав</p>
                  <div
                    className={draft_lines.length ? 'overflow-hidden rounded-2xl border bg-white/80' : ''}
                    style={draft_lines.length ? { borderColor: PREP_TONES[draft_color].border } : undefined}
                  >
                    {draft_lines.map((line, i) => {
                      const mat = recipe_mats.find((row) => row.id === line.materialId);
                      const tone = PREP_TONES[draft_color];
                      const layer = i % 2 === 0 ? tone.liquid : tone.foam;
                      return (
                        <div
                          key={line.materialId || i}
                          className="flex items-center gap-2 px-2.5 py-1.5"
                          style={{ boxShadow: i ? 'inset 0 1px 0 rgba(255,255,255,0.7)' : undefined }}
                        >
                          <span className="h-7 w-1.5 shrink-0 rounded-full" style={{ background: layer }} />
                          <span className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-800">
                            {mat?.name || 'ингредиент'}
                          </span>
                          <input
                            inputMode="decimal"
                            value={line.qty}
                            onChange={(e) =>
                              set_draft_lines((rows) =>
                                rows.map((row, idx) => (idx === i ? { ...row, qty: e.target.value } : row))
                              )
                            }
                            placeholder="0"
                            className={`${input_cls} w-20 py-2 text-sm`}
                          />
                          <span className="w-8 text-xs text-neutral-400">{mat?.unit || 'г'}</span>
                          <button
                            type="button"
                            onClick={() => set_draft_lines((rows) => rows.filter((_, idx) => idx !== i))}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:bg-red-50 hover:text-red-500"
                            aria-label="убрать"
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {unused_mats.length ? (
                    <select
                      value={adding_mat}
                      onChange={(e) => {
                        const id = e.target.value;
                        if (!id) return;
                        set_draft_lines((rows) => [...rows, { materialId: id, qty: '' }]);
                        set_adding_mat('');
                      }}
                      className="mt-2 w-full rounded-2xl border border-dashed border-[#E8C98A] bg-white px-3 py-2.5 text-sm text-neutral-600 outline-none"
                    >
                      <option value="">+ ингредиент…</option>
                      {unused_mats.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="mt-2 text-xs text-neutral-400">все позиции склада уже в составе</p>
                  )}
                </div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-400">
                  выход, г
                  <input
                    inputMode="decimal"
                    value={draft_yield}
                    onChange={(e) => set_draft_yield(e.target.value)}
                    placeholder={implied_yield > 0 ? String(Math.round(implied_yield)) : 'из состава'}
                    className={`${input_cls} mt-1 w-full`}
                  />
                </label>
                <p className="text-center text-[11px] text-neutral-400">
                  {implied_yield > 0
                    ? `по составу ≈ ${format_g(implied_yield)} · после сохранения можно сразу готовить`
                    : 'граммы ингредиентов на одну партию'}
                </p>
                <button
                  type="button"
                  disabled={busy || !create_ok}
                  onClick={() => void create_recipe()}
                  className="w-full rounded-2xl bg-[#C47A1A] py-3 text-sm font-bold text-white shadow-lg disabled:opacity-40"
                >
                  {busy ? '…' : 'создать заготовку'}
                </button>
                {notice ? <p className="text-center text-sm font-medium text-emerald-700">{notice}</p> : null}
                {error ? <p className="text-center text-sm text-red-600">{error}</p> : null}
              </div>
            ) : !active ? (
              <div className="grid grid-cols-2 gap-2.5">
                {preps.map((p) => {
                    const tone = prep_tone(p.name, p.color);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => pick(p)}
                        className="flex flex-col items-center rounded-2xl border px-2 pb-2.5 pt-3 text-center active:scale-[0.98]"
                        style={{ background: tone.bg, borderColor: tone.border }}
                      >
                        <Jar fill={p.fill} name={p.name} color={p.color} size={64} idle={!p.tracked} />
                        <p className="mt-1.5 w-full truncate text-sm font-bold text-neutral-900">{p.name}</p>
                        <p
                          className={`text-xs font-semibold tabular-nums ${
                            p.alert === 'expired' || p.alert === 'empty'
                              ? 'text-red-600'
                              : p.alert === 'soon' || p.alert === 'low'
                                ? 'text-amber-600'
                                : 'text-neutral-500'
                          }`}
                        >
                          {level_text(p)}
                        </p>
                        {p.shelf !== 'off' && p.expiresAt ? (
                          <p
                            className={`mt-0.5 text-[10px] font-semibold ${
                              p.shelf === 'expired' ? 'text-red-600' : p.shelf === 'soon' ? 'text-amber-600' : 'text-neutral-400'
                            }`}
                          >
                            {format_expires(new Date(p.expiresAt))}
                          </p>
                        ) : null}
                      </button>
                    );
                  })}
                <button
                  type="button"
                  onClick={start_create}
                  className="flex min-h-[8.5rem] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#E8C98A] bg-white/70 px-2 py-4 text-[#9A7040] active:scale-[0.98]"
                >
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF3DC] text-2xl font-light text-[#C47A1A]">
                    +
                  </span>
                  <p className="mt-2 text-sm font-bold">новая</p>
                  <p className="text-[11px] font-medium text-[#B0894A]">заготовка</p>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {!active.ready ? (
                  <p className="rounded-xl bg-amber-50 px-3 py-2 text-center text-xs font-semibold text-amber-800">
                    у заготовки не заполнен состав — по заказам сырьё не списывается. заполните в админке: склад →
                    заготовки
                  </p>
                ) : null}

                <CompositionCard
                  name={active.name}
                  color={active.color}
                  yieldG={active.yieldG}
                  lines={active.ingredients.map((row) => ({
                    id: row.materialId,
                    name: row.name,
                    qty: row.qty,
                    unit: row.unit,
                  }))}
                />

                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-neutral-400">цвет банки</p>
                  <ColorDots
                    value={active.color}
                    on_change={(id) => void post({ kind: 'style', color: id }, 'не удалось сохранить цвет')}
                  />
                  <p className="mt-1.5 text-[11px] text-neutral-400">{PREP_TONES[active.color].label}</p>
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-neutral-400">
                    срок годности
                    {active.shelfHours ? (
                      <span className="ml-1 font-medium normal-case tracking-normal text-neutral-500">
                        {format_shelf_hours(active.shelfHours)} после готовки
                      </span>
                    ) : (
                      <span className="ml-1 font-medium normal-case tracking-normal">необязательно</span>
                    )}
                  </p>
                  <ShelfChips
                    value={active.shelfHours}
                    on_change={(hours) => void post({ kind: 'style', shelfHours: hours }, 'не удалось сохранить срок')}
                  />
                </div>

                <div className="grid grid-cols-4 gap-1 rounded-2xl bg-neutral-100 p-1">
                  {ACTIONS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => pick_tab(a.id)}
                      className={`rounded-xl py-2 text-xs font-semibold transition-colors ${
                        tab === a.id ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500'
                      }`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>

                {tab === 'make' ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <input
                        inputMode="decimal"
                        value={grams}
                        onChange={(e) => set_grams(e.target.value)}
                        placeholder="г"
                        aria-label="сколько граммов приготовили"
                        className={`${input_cls} w-28 shrink-0`}
                      />
                      <span className="text-sm text-neutral-500">г готовой</span>
                    </div>
                    {active.yieldG > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {[0.5, 1, 2].map((k) => {
                          const v = Math.round(active.yieldG * k);
                          return (
                            <button key={k} type="button" className={chip_cls(Number(grams) === v)} onClick={() => set_grams(String(v))}>
                              {k === 1 ? 'рецепт' : k === 0.5 ? '½' : `×${k}`} · {format_g(v)}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}

                    {active.ingredients.length ? (
                      <div className="rounded-2xl border border-neutral-100 bg-neutral-50/70 px-3 py-2.5">
                        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                          положить{g_ok ? ` на ${format_g(g)}` : ''}
                        </p>
                        <div className="space-y-1">
                          {active.ingredients.map((row) => {
                            const need = row.qty * scale;
                            const short = row.have + 0.5 < need;
                            return (
                              <div key={row.materialId} className="flex items-baseline gap-2 text-sm">
                                <span className="min-w-0 flex-1 truncate text-neutral-800">{row.name}</span>
                                <span className="font-bold tabular-nums text-neutral-900">{format_qty(need, row.unit)}</span>
                                <span
                                  className={`w-24 shrink-0 text-right text-[11px] tabular-nums ${
                                    short ? 'font-semibold text-red-600' : 'text-neutral-400'
                                  }`}
                                >
                                  склад {format_qty(Math.max(0, row.have), row.unit)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    {active.steps.length ? (
                      <div>
                        <button
                          type="button"
                          onClick={() => set_howto((v) => !v)}
                          className="text-xs font-semibold text-neutral-500"
                        >
                          {howto ? 'скрыть, как готовить' : 'как готовить'}
                        </button>
                        {howto ? (
                          <ol className="mt-1.5 space-y-1 text-sm text-neutral-700">
                            {active.steps.map((s, i) => (
                              <li key={i} className="flex gap-2">
                                <span className="w-4 shrink-0 text-right text-neutral-400">{i + 1}.</span>
                                <span>
                                  <span className="font-semibold">{s.title}</span>
                                  {s.qty > 0 ? ` — ${format_qty(s.qty * scale, s.unit)}` : ''}
                                  {s.hint ? <span className="text-neutral-500"> · {s.hint}</span> : null}
                                </span>
                              </li>
                            ))}
                          </ol>
                        ) : null}
                      </div>
                    ) : null}

                    {active.tracked && left > 0.5 ? (
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          disabled={busy || !g_ok}
                          onClick={() => void post({ kind: 'make', grams: g, mode: 'more' }, 'не удалось записать')}
                          className="w-full rounded-2xl bg-accent/95 py-3 text-sm font-bold text-white shadow-lg disabled:opacity-50"
                        >
                          {busy ? '…' : `доготовил${g_ok ? ` +${format_g(g)}` : ''} → ${format_g(left + (g_ok ? g : 0))}`}
                        </button>
                        <button
                          type="button"
                          disabled={busy || !g_ok}
                          onClick={() => {
                            if (!confirm(`старый остаток ${format_g(left)} спишется. начать новую партию?`)) return;
                            void post({ kind: 'make', grams: g, mode: 'new' }, 'не удалось записать');
                          }}
                          className="w-full rounded-2xl border border-neutral-200 py-2.5 text-sm font-semibold text-neutral-700 disabled:opacity-50"
                        >
                          новая партия — старое выбросил
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || !g_ok}
                        onClick={() => void post({ kind: 'make', grams: g, mode: 'new' }, 'не удалось записать')}
                        className="w-full rounded-2xl bg-accent/95 py-3 text-sm font-bold text-white shadow-lg disabled:opacity-50"
                      >
                        {busy ? '…' : `приготовил${g_ok ? ` ${format_g(g)}` : ''}`}
                      </button>
                    )}
                    <p className="text-center text-[11px] text-neutral-400">
                      склад сейчас не трогаем: сырьё спишется по заказам — ровно столько, сколько ушло в стаканы
                    </p>
                  </div>
                ) : null}

                {tab === 'add' ? (
                  <div className="space-y-3">
                    <select
                      value={add_id}
                      onChange={(e) => set_add_id(e.target.value)}
                      aria-label="что добавили"
                      className="w-full rounded-2xl border border-neutral-200 bg-neutral-50 px-3 py-3 text-sm font-semibold outline-none focus:border-accent"
                    >
                      {!add_id ? <option value="">что добавили…</option> : null}
                      {add_options.own.length ? (
                        <optgroup label="из рецепта">
                          {add_options.own.map((row) => (
                            <option key={row.id} value={row.id}>
                              {row.name}
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                      {add_options.rest.length ? (
                        <optgroup label="другое">
                          {add_options.rest.map((row) => (
                            <option key={row.id} value={row.id}>
                              {row.name}
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                    </select>
                    <div className="flex items-center gap-2">
                      <input
                        inputMode="decimal"
                        value={add_qty}
                        onChange={(e) => set_add_qty(e.target.value)}
                        placeholder={add_mat?.unit || 'г'}
                        aria-label="сколько добавили"
                        className={`${input_cls} w-28 shrink-0`}
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {[10, 20, 50].map((v) => (
                          <button key={v} type="button" className={chip_cls(add_qty === String(v))} onClick={() => set_add_qty(String(v))}>
                            {v} {add_mat?.unit || 'г'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy || !add_ok}
                      onClick={() => void post({ kind: 'add', materialId: add_id, qty: add_n }, 'не удалось добавить')}
                      className="w-full rounded-2xl bg-accent/95 py-3 text-sm font-bold text-white shadow-lg disabled:opacity-50"
                    >
                      {busy ? '…' : add_ok ? `добавил ${format_qty(add_n, add_mat!.unit)} ${add_mat!.name}` : 'добавил'}
                    </button>
                    <p className="text-center text-[11px] text-neutral-400">
                      сразу спишется со склада, а в контейнере станет на столько же больше
                    </p>
                  </div>
                ) : null}

                {tab === 'writeoff' ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <input
                        inputMode="decimal"
                        value={grams}
                        onChange={(e) => set_grams(e.target.value)}
                        placeholder={left > 0.5 ? `всё — ${Math.round(left)}` : 'г'}
                        aria-label="сколько списать, г"
                        className={`${input_cls} w-32 shrink-0`}
                      />
                      <span className="text-sm text-neutral-500">г выбросили</span>
                    </div>
                    <button
                      type="button"
                      disabled={busy || !active.ready || (!g_ok && left <= 0.5)}
                      onClick={() => {
                        const amount = g_ok ? g : left;
                        if (!confirm(`списать ${format_g(amount)} ${active.name}?`)) return;
                        void post({ kind: 'writeoff', ...(g_ok ? { grams: g } : {}) }, 'не удалось списать');
                      }}
                      className="w-full rounded-2xl bg-red-500 py-3 text-sm font-bold text-white shadow-lg disabled:opacity-40"
                    >
                      {busy ? '…' : g_ok ? `списать ${format_g(g)}` : left > 0.5 ? `списать всё — ${format_g(left)}` : 'списать'}
                    </button>
                    <p className="text-center text-[11px] text-neutral-400">
                      сырьё уйдёт в списания в пропорции рецепта
                    </p>
                  </div>
                ) : null}

                {tab === 'fact' ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <input
                        inputMode="decimal"
                        value={grams}
                        onChange={(e) => set_grams(e.target.value)}
                        placeholder="г"
                        aria-label="сколько сейчас в контейнере, г"
                        className={`${input_cls} w-28 shrink-0`}
                      />
                      <span className="text-sm text-neutral-500">г сейчас в контейнере</span>
                    </div>
                    <button
                      type="button"
                      disabled={busy || !fact_ok}
                      onClick={() => void post({ kind: 'fact', grams: g }, 'не удалось записать')}
                      className="w-full rounded-2xl border border-neutral-200 py-3 text-sm font-bold text-neutral-800 disabled:opacity-50"
                    >
                      {busy ? '…' : 'так и есть'}
                    </button>
                    <p className="text-center text-[11px] text-neutral-400">
                      если меньше, чем показывает программа, разница спишется как потеря. можно 0
                    </p>
                  </div>
                ) : null}

                {notice ? <p className="text-center text-sm font-medium text-emerald-700">{notice}</p> : null}
                {error ? <p className="text-center text-sm text-red-600">{error}</p> : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
