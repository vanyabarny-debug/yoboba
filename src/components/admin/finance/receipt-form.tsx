'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  base_unit,
  format_rub,
  new_id,
  receipt_purchase_qty,
  to_grams,
  unit_labels,
  type material,
  type material_unit,
  type receipt_gap,
  type stock_category,
} from '@/lib/finance/model';
import {
  Card,
  NumInput,
  btn_accent,
  btn_ghost_danger,
  btn_secondary,
  field_class,
} from '@/components/admin/finance/ui';

const PACK_UNITS: material_unit[] = ['g', 'kg', 'ml', 'L', 'pcs'];

type receipt_row = {
  key: string;
  materialId: string;
  creating: boolean;
  newName: string;
  newCategory: string;
  packs: number;
  packSize: number;
  packUnit: material_unit;
  packPrice: number;
  total: number;
};

export type receipt_submit = {
  materialId?: string;
  create?: { name: string; category: string; unit: material_unit };
  quantity: number;
  total: number;
  date: string;
  note?: string;
  /** без суммы или даты — подтвердят в операциях */
  pending?: receipt_gap;
};

function receipt_gap_of(has_sum: boolean, has_date: boolean): receipt_gap | undefined {
  if (has_sum && has_date) return undefined;
  return has_sum ? 'date' : has_date ? 'sum' : 'both';
}

function rub2(n: number) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function today_iso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function receipt_stamp(date_str: string) {
  const today = today_iso();
  if (!date_str || date_str === today) return new Date().toISOString();
  const end = new Date(`${date_str}T23:59:59`);
  return Number.isNaN(end.getTime()) ? new Date().toISOString() : end.toISOString();
}

function cat_of(cats: stock_category[], id: string) {
  return cats.find((c) => c.id === id) ?? cats[0];
}

function material_label(m: { id: string; name?: string } | undefined | null) {
  if (!m) return '';
  const n = (m.name || '').trim();
  if (!n || n === m.id) return '';
  return n;
}

function cat_index(cats: stock_category[], id?: string) {
  if (!id) return 999;
  const i = cats.findIndex((c) => c.id === id);
  return i < 0 ? 999 : i;
}

function format_grams(n: number) {
  return `${n.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} г`;
}

function format_qty_short(n: number) {
  return n.toLocaleString('ru-RU', { maximumFractionDigits: 3 });
}

function blank_receipt_row(
  materials: material[],
  categories: stock_category[],
  prefer?: string | null
): receipt_row {
  const m = materials.find((item) => item.id === prefer) || materials[0];
  return {
    key: new_id('r'),
    materialId: m?.id ?? '',
    creating: !m,
    newName: '',
    newCategory: categories[0]?.id ?? 'mixes',
    packs: 0,
    packSize: 1,
    packUnit: m?.unit ?? 'g',
    packPrice: 0,
    total: 0,
  };
}

function ProductField({
  materials,
  categories,
  creating,
  materialId,
  newName,
  on_pick,
  on_create,
}: {
  materials: material[];
  categories: stock_category[];
  creating: boolean;
  materialId: string;
  newName: string;
  on_pick: (id: string) => void;
  on_create: () => void;
}) {
  const [open, set_open] = useState(false);
  const [query, set_query] = useState('');
  useEffect(() => {
    if (!open) return;
    function on_key(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      set_open(false);
    }
    document.addEventListener('keydown', on_key, true);
    return () => document.removeEventListener('keydown', on_key, true);
  }, [open]);
  const picked = materials.find((m) => m.id === materialId);
  const picked_cat = picked ? cat_of(categories, picked.category) : undefined;
  const q = query.trim().toLowerCase();
  const list = materials
    .filter((m) => {
      const label = (material_label(m) || 'без названия').toLowerCase();
      const cat = (cat_of(categories, m.category)?.name || '').toLowerCase();
      if (!q) return true;
      return label.includes(q) || cat.includes(q);
    })
    .sort((a, b) => {
      const by_cat = cat_index(categories, a.category) - cat_index(categories, b.category);
      if (by_cat) return by_cat;
      return (material_label(a) || 'без названия').localeCompare(material_label(b) || 'без названия', 'ru');
    });
  const title = creating ? newName.trim() || 'новый продукт' : material_label(picked) || 'выберите продукт';
  const dot = creating ? '#8E8E93' : (picked_cat?.color ?? '#8E8E93');

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => set_open((v) => !v)}
        className={`${field_class} mt-1 flex items-center gap-2 text-left`}
      >
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: dot }} />
        <span className={`min-w-0 flex-1 truncate ${!creating && !picked ? 'text-neutral-400' : ''}`}>{title}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden className={`shrink-0 text-neutral-400 ${open ? 'rotate-180' : ''}`}>
          <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <div className="mt-1 rounded-2xl border border-neutral-200/80 bg-white p-1.5 shadow-soft">
          <input
            autoFocus
            value={query}
            onChange={(e) => set_query(e.target.value)}
            placeholder="найти"
            className="mb-1 h-9 w-full rounded-xl border border-neutral-200 px-3 text-sm outline-none focus:border-accent/40"
          />
          <div className="max-h-56 overflow-y-auto">
            {list.map((m) => {
              const cat = cat_of(categories, m.category);
              const active = !creating && m.id === materialId;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    on_pick(m.id);
                    set_open(false);
                    set_query('');
                  }}
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm ${
                    active ? 'bg-neutral-900 text-white' : 'text-neutral-800 hover:bg-neutral-50'
                  }`}
                >
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: cat?.color ?? '#8E8E93' }} />
                  <span className="min-w-0 flex-1 truncate">{material_label(m) || 'без названия'}</span>
                  <span className={`shrink-0 text-[11px] ${active ? 'text-white/70' : 'text-neutral-400'}`}>{cat?.name}</span>
                </button>
              );
            })}
            {list.length === 0 ? <p className="px-3 py-2 text-sm text-neutral-400">ничего не нашлось</p> : null}
          </div>
          <button
            type="button"
            onClick={() => {
              on_create();
              set_open(false);
              set_query('');
            }}
            className="mt-1 w-full rounded-xl px-3 py-2 text-left text-sm text-neutral-400 hover:bg-neutral-50"
          >
            + новый продукт
          </button>
        </div>
      ) : null}
    </div>
  );
}

function stored_unit_of(row: receipt_row, mat: material | undefined): material_unit {
  if (row.creating) return row.packUnit === 'pcs' ? 'pcs' : 'g';
  return mat?.unit ?? 'g';
}

export type receipt_form_props = {
  materials: material[];
  categories: stock_category[];
  initial_material_id?: string | null;
  busy?: boolean;
  on_close: () => void;
  on_submit: (rows: receipt_submit[]) => void;
};

export default function ReceiptForm({
  materials,
  categories,
  initial_material_id,
  busy = false,
  on_close,
  on_submit,
}: receipt_form_props) {
  const [date, set_date] = useState(today_iso());
  const [note, set_note] = useState('');
  const [rows, set_rows] = useState<receipt_row[]>(() => [
    blank_receipt_row(materials, categories, initial_material_id),
  ]);

  useEffect(() => {
    function on_key(e: KeyboardEvent) {
      if (e.key === 'Escape') on_close();
    }
    document.addEventListener('keydown', on_key);
    return () => document.removeEventListener('keydown', on_key);
  }, [on_close]);

  function patch(key: string, next: (row: receipt_row) => receipt_row) {
    set_rows((prev) => prev.map((r) => (r.key === key ? next(r) : r)));
  }

  function line_of(row: receipt_row) {
    const mat = materials.find((m) => m.id === row.materialId);
    const stored = stored_unit_of(row, mat);
    const grams_each = to_grams(row.packSize, row.packUnit);
    const grams = grams_each == null ? 0 : grams_each * row.packs;
    const pieces = row.packUnit === 'pcs' ? row.packs * row.packSize : 0;
    const purchase = receipt_purchase_qty(row.packs, row.packSize, row.packUnit, stored);
    const mismatch = row.packs > 0 && row.packSize > 0 && purchase <= 0;
    const per_gram = grams > 0 && row.total > 0 ? row.total / grams : 0;
    const per_piece = pieces > 0 && row.total > 0 ? row.total / pieces : 0;
    const per_stored = purchase > 0 && row.total > 0 ? row.total / purchase : 0;
    const named = row.creating ? row.newName.trim() : Boolean(row.materialId);
    const ready = Boolean(named) && row.packs > 0 && row.packSize > 0 && purchase > 0;
    return { mat, stored, grams, pieces, purchase, mismatch, per_gram, per_piece, per_stored, ready };
  }

  const ready_rows = rows.filter((r) => line_of(r).ready);
  const blocked = rows.some((r) => {
    const line = line_of(r);
    const touched = r.creating ? Boolean(r.newName.trim()) || r.packs > 0 || r.total > 0 : r.packs > 0 || r.total > 0;
    return touched && !line.ready;
  });
  const hold_reason = (() => {
    if (ready_rows.length > 0 && !blocked) return '';
    const row = rows.find((r) => !line_of(r).ready) ?? rows[0];
    if (!row) return '';
    const line = line_of(row);
    if (line.mismatch) return '';
    if (row.creating && !row.newName.trim()) return 'напишите название';
    if (!(row.packs > 0)) return 'укажите число упаковок';
    if (!(row.packSize > 0)) return 'укажите вес одной упаковки';
    return '';
  })();
  const total_sum = ready_rows.reduce((s, r) => s + (r.total || 0), 0);
  const waits = ready_rows.length > 0 && (!date || ready_rows.some((r) => !(r.total > 0)));

  return (
    <Card
      title="поставка"
      hint="выберите ингредиент и сумму этой накладной. тот же продукт не дублируется: граммы сложатся, эти рубли останутся у партии"
      className="border-accent/30 ring-1 ring-accent/20"
    >
      <div className="mb-3 grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-neutral-500">
          дата
          <input type="date" max={today_iso()} className={`${field_class} mt-1`} value={date} onChange={(e) => set_date(e.target.value)} />
          {!date ? <span className="mt-1 block text-[11px] text-amber-700">без даты — подтвердят в операциях</span> : null}
        </label>
        <label className="text-xs text-neutral-500 sm:col-span-2">
          поставщик / комментарий
          <input className={`${field_class} mt-1`} value={note} placeholder="например, метро, накладная №12" onChange={(e) => set_note(e.target.value)} />
        </label>
      </div>
      <div className="space-y-3">
        {rows.map((r) => {
          const line = line_of(r);
          const dup =
            r.creating &&
            r.newName.trim() &&
            materials.some((m) => m.name.trim().toLowerCase() === r.newName.trim().toLowerCase());
          return (
            <div key={r.key} className="rounded-2xl border border-neutral-200 bg-neutral-50/70 p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1 text-xs text-neutral-500">
                  продукт
                  <ProductField
                    materials={materials}
                    categories={categories}
                    creating={r.creating}
                    materialId={r.materialId}
                    newName={r.newName}
                    on_create={() => {
                      patch(r.key, (row) => ({ ...row, creating: true, materialId: '' }));
                      requestAnimationFrame(() => {
                        document.querySelector<HTMLInputElement>(`[data-new-name="${r.key}"]`)?.focus();
                      });
                    }}
                    on_pick={(id) => {
                      const mat = materials.find((m) => m.id === id);
                      patch(r.key, (row) => ({
                        ...row,
                        creating: false,
                        materialId: id,
                        packUnit: mat?.unit ?? row.packUnit,
                        packPrice: 0,
                        total: 0,
                      }));
                    }}
                  />
                </div>
                <button
                  type="button"
                  className={`${btn_ghost_danger} mt-5`}
                  onClick={() => set_rows((prev) => prev.filter((x) => x.key !== r.key))}
                  disabled={rows.length === 1}
                >
                  ×
                </button>
              </div>
              {r.creating ? (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <label className="text-xs text-neutral-500">
                    название
                    <input
                      data-new-name={r.key}
                      className={`${field_class} mt-1`}
                      value={r.newName}
                      placeholder="например, сироп манго"
                      onChange={(e) => patch(r.key, (row) => ({ ...row, newName: e.target.value }))}
                    />
                  </label>
                  <div className="text-xs text-neutral-500 sm:col-span-2">
                    категория
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {categories.map((c) => {
                        const active = r.newCategory === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              patch(r.key, (row) => ({
                                ...row,
                                newCategory: c.id,
                                ...(c.id === 'packaging' || c.id === 'retail' ? { packUnit: 'pcs' as const } : {}),
                              }))
                            }
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${
                              active ? 'bg-neutral-900 text-white' : 'border border-neutral-200 bg-white text-neutral-600'
                            }`}
                          >
                            <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {dup ? (
                    <p className="text-[11px] text-amber-600 sm:col-span-2">такое название уже есть — можно выбрать его сверху</p>
                  ) : (
                    <p className="text-[11px] text-neutral-400 sm:col-span-2">
                      {r.packUnit === 'pcs' ? 'новый продукт считается штуками' : 'новый продукт считается в граммах'}
                    </p>
                  )}
                </div>
              ) : null}
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs text-neutral-500">
                  упаковок
                  <NumInput value={r.packs} min={0} className={`${field_class} mt-1 text-right`} on_change={(packs) => patch(r.key, (row) => {
                    if (row.packPrice > 0) return { ...row, packs, total: rub2(packs * row.packPrice) };
                    const packPrice = packs > 0 ? rub2(row.total / packs) : row.packPrice;
                    return { ...row, packs, packPrice };
                  })} />
                </label>
                <label className="text-xs text-neutral-500">
                  {r.packUnit === 'pcs' ? 'в упаковке' : 'вес 1 упаковки'}
                  <span className="mt-1 flex min-w-0 flex-wrap gap-1">
                    <NumInput
                      value={r.packSize}
                      min={0}
                      className={`${field_class} min-w-0 flex-1 text-right`}
                      on_change={(packSize) => patch(r.key, (row) => ({ ...row, packSize }))}
                    />
                    <span className="flex shrink-0 rounded-2xl border border-neutral-200 bg-white p-0.5">
                      {PACK_UNITS.map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => patch(r.key, (row) => ({ ...row, packUnit: u }))}
                          className={`rounded-xl px-2 py-1.5 text-xs ${
                            r.packUnit === u ? 'bg-neutral-900 text-white' : 'text-neutral-500 hover:bg-neutral-50'
                          }`}
                        >
                          {unit_labels[u]}
                        </button>
                      ))}
                    </span>
                  </span>
                </label>
                <label className="text-xs text-neutral-500">
                  цена упаковки, ₽
                  <NumInput
                    value={r.packPrice}
                    min={0}
                    className={`${field_class} mt-1 text-right`}
                    on_change={(packPrice) => patch(r.key, (row) => ({ ...row, packPrice, total: rub2(row.packs * packPrice) }))}
                  />
                </label>
                <label className="text-xs text-neutral-500">
                  сумма, ₽
                  <NumInput
                    value={r.total}
                    min={0}
                    className={`${field_class} mt-1 text-right`}
                    on_change={(total) =>
                      patch(r.key, (row) => ({
                        ...row,
                        total,
                        packPrice: row.packs > 0 ? rub2(total / row.packs) : row.packPrice,
                      }))
                    }
                  />
                </label>
              </div>
              {line.mismatch ? (
                <p className="mt-2 text-[11px] text-red-500">
                  {base_unit(line.stored) === 'pcs' ? 'этот продукт считается штуками' : 'для веса укажите г, кг, мл или л — не штуки'}
                </p>
              ) : line.grams > 0 ? (
                <p className="mt-2 text-[11px] text-neutral-500">
                  на склад <span className="font-medium text-neutral-900">{format_grams(line.grams)}</span>
                  {line.per_gram > 0 ? (
                    <>
                      {' · '}
                      <span className="font-medium text-neutral-900">{format_rub(line.per_gram, 4)}/г</span>
                    </>
                  ) : null}
                  {line.stored !== 'g' && line.per_stored > 0 ? (
                    <span className="text-neutral-400">
                      {' '}
                      · партия {format_rub(line.per_stored, 2)}/{unit_labels[line.stored]}
                    </span>
                  ) : null}
                </p>
              ) : line.pieces > 0 ? (
                <p className="mt-2 text-[11px] text-neutral-500">
                  на склад{' '}
                  <span className="font-medium text-neutral-900">
                    {line.pieces.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} шт
                  </span>
                  {line.per_piece > 0 ? (
                    <>
                      {' · '}
                      <span className="font-medium text-neutral-900">{format_rub(line.per_piece, 2)}/шт</span>
                    </>
                  ) : null}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          className={btn_secondary}
          onClick={() => set_rows((prev) => [...prev, blank_receipt_row(materials, categories)])}
        >
          + строка
        </button>
        <div className="flex items-center gap-3">
          <span className="text-sm text-neutral-500">
            итого <span className="font-semibold text-neutral-900">{format_rub(total_sum)}</span>
            {hold_reason ? <span className="mt-0.5 block text-right text-[11px] text-amber-700">{hold_reason}</span> : null}
            {!hold_reason && waits ? (
              <span className="mt-0.5 block text-right text-[11px] text-amber-700">
                без суммы или даты — поставка будет ждать подтверждения в операциях
              </span>
            ) : null}
          </span>
          <button type="button" className={btn_secondary} onClick={on_close} disabled={busy}>
            отмена
          </button>
          <button
            type="button"
            className={btn_accent}
            disabled={ready_rows.length === 0 || blocked || busy}
            onClick={() =>
              on_submit(
                ready_rows.map((r) => {
                  const line = line_of(r);
                  const pack = `${format_qty_short(r.packs)} уп. × ${format_qty_short(r.packSize)} ${unit_labels[r.packUnit]}`;
                  return {
                    materialId: r.creating ? undefined : r.materialId,
                    create: r.creating
                      ? { name: r.newName.trim(), category: r.newCategory, unit: line.stored }
                      : undefined,
                    quantity: line.purchase,
                    total: r.total,
                    date: receipt_stamp(date),
                    note: [note.trim(), pack].filter(Boolean).join(' · ') || undefined,
                    pending: receipt_gap_of(r.total > 0, Boolean(date)),
                  };
                }),
              )
            }
          >
            {busy ? 'записываю…' : 'оприходовать'}
          </button>
        </div>
      </div>
    </Card>
  );
}

export function ReceiptOverlay({
  open,
  z = 85,
  ...props
}: receipt_form_props & { open: boolean; z?: number }) {
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="fixed inset-0 flex items-end justify-center bg-black/30 p-3 sm:items-center sm:p-6"
      style={{ zIndex: z }}
      onMouseDown={() => {
        if (props.busy) return;
        props.on_close();
      }}
    >
      <div
        className="max-h-[min(92vh,44rem)] w-full max-w-3xl overflow-y-auto overscroll-contain"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <ReceiptForm {...props} />
      </div>
    </div>,
    document.body
  );
}
