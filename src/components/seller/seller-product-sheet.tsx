'use client';

import { createElement, useEffect, useMemo, useState } from 'react';
import type { menu_item } from '@/lib/types';
import menu_image from '@/components/menu-image';
import {
  configured_unit_price,
  first_volume_id,
  get_composition,
  get_item_volumes,
  get_nutrition,
  get_topping_name,
  get_item_topping_portion_price,
  get_topping_portion_price_value,
  resolve_volume_id,
} from '@/lib/product-details';
import {
  calc_order_bonus,
  FREE_DRINK_BONUS_THRESHOLD,
  item_has_toppings,
  item_has_volumes,
} from '@/lib/cart-summary';
import { create_client } from '@/lib/supabase/client';
import { is_supabase_configured } from '@/lib/supabase/config';
import { FLOATING_CLOSE_BTN_CLASS } from '@/lib/drawer-ui';
import { drink_temps, menu_temp_choice, type drink_temp } from '@/components/menu-temp-marks';

type props = {
  item: menu_item | null;
  all_items: menu_item[];
  open: boolean;
  /** баланс бобаллов гостя, если уже найден по телефону */
  customer_bonus?: number | null;
  /** стартовые опции при правке позиции из корзины */
  initial?: { volume?: string; topping?: number; cheese_cap?: number; qty?: number; temp?: drink_temp } | null;
  /** режим: обычное добавление / правка / выбор замены */
  mode?: 'add' | 'edit' | 'replace';
  on_close: () => void;
  on_add: (
    item: menu_item,
    qty: number,
    options?: { volume?: string; topping: number; cheese_cap?: number; temp?: drink_temp }
  ) => void;
  /** начать выбор другого блюда вместо текущего */
  on_start_replace?: () => void;
};

/** упрощённая карточка товара для кассира — без покупательского UI */
export default function SellerProductSheet({
  item,
  all_items,
  open,
  customer_bonus = null,
  initial = null,
  mode = 'add',
  on_close,
  on_add,
  on_start_replace,
}: props) {
  const [active, set_active] = useState<menu_item | null>(item);
  const [qty, set_qty] = useState(1);
  const [volume, set_volume] = useState('500');
  const [topping, set_topping] = useState(0);
  const [cheese_cap, set_cheese_cap] = useState(0);
  const [temp, set_temp] = useState<drink_temp | undefined>(undefined);
  const [details_open, set_details_open] = useState(false);
  const [recs, set_recs] = useState<menu_item[]>([]);

  const sheet_src = {
    open,
    item,
    qty: initial?.qty,
    volume: initial?.volume,
    topping: initial?.topping,
    cheese_cap: initial?.cheese_cap,
    temp: initial?.temp,
  };
  const [sheet_for, set_sheet_for] = useState<typeof sheet_src | null>(null);
  if (
    !sheet_for ||
    sheet_for.open !== open ||
    sheet_for.item !== item ||
    sheet_for.qty !== sheet_src.qty ||
    sheet_for.volume !== sheet_src.volume ||
    sheet_for.topping !== sheet_src.topping ||
    sheet_for.cheese_cap !== sheet_src.cheese_cap ||
    sheet_for.temp !== sheet_src.temp
  ) {
    set_sheet_for(sheet_src);
    if (open && item) {
      set_active(item);
      set_qty(Math.max(1, initial?.qty ?? 1));
      set_volume(resolve_volume_id(item, initial?.volume) ?? first_volume_id(item));
      set_topping(Math.max(0, initial?.topping ?? 0));
      set_cheese_cap(Math.max(0, initial?.cheese_cap ?? 0));
      const temps = drink_temps(item);
      set_temp(initial?.temp && temps.includes(initial.temp) ? initial.temp : temps[0]);
      set_details_open(false);
    }
  }

  if ((!open || !active) && recs.length) set_recs([]);

  useEffect(() => {
    if (!open || !active) return;
    let cancelled = false;
    const current = active;
    const fallback = all_items
      .filter((i) => i.is_available && i.id !== current.id)
      .filter((i) => i.category === current.category || i.category.includes('закуск'))
      .slice(0, 3);
    const pick: Promise<menu_item[]> = is_supabase_configured()
      ? Promise.resolve()
          .then(() =>
            create_client()
              .from('menu')
              .select('*')
              .eq('is_available', true)
              .neq('id', current.id)
              .limit(6)
          )
          .then(({ data }) => {
            const rows = (data as menu_item[]) || [];
            return rows.length ? rows.slice(0, 3) : fallback;
          })
          .catch(() => fallback)
      : Promise.resolve(fallback);
    void pick.then((next) => {
      if (!cancelled) set_recs(next);
    });
    return () => {
      cancelled = true;
    };
  }, [open, active, all_items]);

  const topping_price = active ? get_item_topping_portion_price(active) : 0;
  const topping_name = active ? get_topping_name(active) : 'тапиока';
  const show_volumes = active ? item_has_volumes(active) : false;
  const show_toppings = active ? item_has_toppings(active) : false;
  const volume_options = active ? get_item_volumes(active) : [];
  const volume_ml = volume_options.find((v) => String(v.ml) === volume)?.ml ?? volume_options[0]?.ml ?? 500;
  const topping_max = Math.max(4, Math.round(volume_ml / 60));
  const topping_used = show_toppings ? topping : 0;
  const cheese_cap_used = show_toppings ? cheese_cap : 0;
  const volume_used = show_volumes ? volume : undefined;
  const cheese_cap_price = get_topping_portion_price_value();
  const unit = active
    ? configured_unit_price(active, volume_used, topping_used) + cheese_cap_used * cheese_cap_price
    : 0;
  const line_total = unit * qty;
  const bonus_earn = active
    ? calc_order_bonus([{ id: active.id, category: active.category, quantity: qty }])
    : 0;
  const can_pay_with_bonus =
    customer_bonus != null && customer_bonus >= FREE_DRINK_BONUS_THRESHOLD;

  const composition = useMemo(
    () => (active ? get_composition(active) : []),
    [active]
  );
  const nutrition = active ? get_nutrition(active, volume_ml, topping_used) : null;

  if (!open || !active) return null;

  function add_current() {
    on_add(active!, qty, {
      volume: volume_used,
      topping: topping_used,
      ...(cheese_cap_used ? { cheese_cap: cheese_cap_used } : {}),
      ...(temp ? { temp } : {}),
    });
    on_close();
  }

  function suggest(rec: menu_item) {
    const next_temp = drink_temps(rec)[0];
    on_add(rec, 1, {
      volume: resolve_volume_id(rec),
      topping: 0,
      ...(next_temp ? { temp: next_temp } : {}),
    });
    set_active(rec);
    set_qty(1);
    set_volume(first_volume_id(rec));
    set_topping(0);
    set_cheese_cap(0);
    set_temp(next_temp);
    set_details_open(false);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-6">
      <button
        type="button"
        aria-label="закрыть"
        className="absolute inset-0 bg-black/40"
        onClick={on_close}
      />
      <div className="relative w-full max-w-md">
        <button
          type="button"
          onClick={on_close}
          className={FLOATING_CLOSE_BTN_CLASS}
          aria-label="закрыть"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>
      <div
        className="relative flex w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-xl sm:rounded-3xl"
        style={{
          maxHeight: 'min(92dvh, calc(100dvh - var(--safe-top) - var(--safe-bottom) - 1rem))',
        }}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-neutral-200 sm:hidden" />

        <div className="relative mx-4 mt-2 aspect-[16/9] max-h-[28vh] w-auto shrink-0 overflow-hidden rounded-2xl bg-white self-stretch">
          {createElement(menu_image, {
            item: active,
            className: 'h-full w-full',
            variant: 'fill',
            fit: 'contain',
          })}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 pb-4 pt-3">
          <div className="shrink-0">
            <h3 className="text-lg font-bold leading-tight text-neutral-900 line-clamp-2">
              {active.name}
            </h3>
            <p className="mt-0.5 text-base font-bold tabular-nums text-neutral-800">{unit} ₽</p>
            {can_pay_with_bonus ? (
              <p className="mt-1.5 rounded-xl bg-accent/10 px-3 py-2 text-xs font-semibold leading-snug text-accent">
                у гостя {customer_bonus} бб — можно списать {FREE_DRINK_BONUS_THRESHOLD} бб и
                отдать напиток бесплатно
              </p>
            ) : bonus_earn > 0 ? (
              <p className="mt-1.5 text-xs font-medium text-neutral-500">
                начислим{' '}
                <span className="font-semibold tabular-nums text-accent">+{bonus_earn}</span>{' '}
                бобаллов
                {customer_bonus != null ? (
                  <span className="text-neutral-400"> · сейчас {customer_bonus} бб</span>
                ) : null}
              </p>
            ) : null}
          </div>

          {drink_temps(active).length > 0 && (
            <div className="shrink-0">
              {createElement(menu_temp_choice, {
                options: drink_temps(active),
                value: temp,
                on_change: set_temp,
              })}
            </div>
          )}

          {show_volumes && volume_options.length > 0 && (
          <div className="grid shrink-0 grid-cols-2 gap-2">
            {volume_options.map((v) => {
              const id = String(v.ml);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => set_volume(id)}
                  className={`rounded-xl border py-2 text-sm font-semibold ${
                    volume === id
                      ? 'border-neutral-900 bg-neutral-900 text-white'
                      : 'border-neutral-200 bg-white text-neutral-700'
                  }`}
                >
                  {v.ml} мл
                  {v.add ? ` · +${v.add}₽` : ''}
                </button>
              );
            })}
          </div>
          )}

          {show_toppings && (
          <div className="flex shrink-0 items-center justify-between gap-3">
            <p className="text-sm text-neutral-700">
              {topping_name}{' '}
              <span className="font-mono font-semibold">+{topping_price} ₽</span>
            </p>
            <div className="flex items-center gap-1 rounded-full bg-white border border-neutral-200 p-1">
              <button
                type="button"
                onClick={() => set_topping((t) => Math.max(0, t - 1))}
                className="h-8 w-8 rounded-full text-lg"
              >
                −
              </button>
              <span className="w-6 text-center text-sm font-semibold tabular-nums">{topping}</span>
              <button
                type="button"
                onClick={() => set_topping((t) => Math.min(topping_max, t + 1))}
                className="h-8 w-8 rounded-full text-lg"
              >
                +
              </button>
            </div>
          </div>
          )}

          {show_toppings && (
          <div className="flex shrink-0 items-center justify-between gap-3">
            <p className="text-sm text-neutral-700">
              сырная шапка <span className="font-mono font-semibold">+{cheese_cap_price} ₽</span>
            </p>
            <div className="flex items-center gap-1 rounded-full bg-white border border-neutral-200 p-1">
              <button
                type="button"
                onClick={() => set_cheese_cap((c) => Math.max(0, c - 1))}
                className="h-8 w-8 rounded-full text-lg"
              >
                −
              </button>
              <span className="w-6 text-center text-sm font-semibold tabular-nums">{cheese_cap}</span>
              <button
                type="button"
                onClick={() => set_cheese_cap((c) => Math.min(2, c + 1))}
                className="h-8 w-8 rounded-full text-lg"
              >
                +
              </button>
            </div>
          </div>
          )}

          <div className="flex shrink-0 items-center justify-between gap-3">
            <p className="text-sm text-neutral-700">количество</p>
            <div className="flex items-center gap-1 rounded-full bg-white border border-neutral-200 p-1">
              <button
                type="button"
                onClick={() => set_qty((q) => Math.max(1, q - 1))}
                className="h-8 w-8 rounded-full text-lg"
              >
                −
              </button>
              <span className="w-6 text-center text-sm font-semibold tabular-nums">{qty}</span>
              <button
                type="button"
                onClick={() => set_qty((q) => q + 1)}
                className="h-8 w-8 rounded-full text-lg"
              >
                +
              </button>
            </div>
          </div>

          <div className="min-h-0 shrink overflow-hidden">
            <button
              type="button"
              onClick={() => set_details_open((o) => !o)}
              className="text-sm font-semibold text-neutral-900"
            >
              состав {details_open ? '▴' : '▾'}
            </button>
            {details_open && nutrition ? (
              <div className="mt-1 text-xs text-neutral-600 line-clamp-3">
                {nutrition.kcal} ккал · {composition.slice(0, 4).join(', ')}
              </div>
            ) : null}
          </div>

          {mode === 'add' && recs.length > 0 ? (
            <div className="min-h-0 shrink">
              <p className="mb-1.5 text-xs font-semibold text-neutral-900">предложите гостю</p>
              <div className="grid grid-cols-3 gap-2">
                {recs.map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => suggest(rec)}
                    className="flex flex-col items-center text-center rounded-xl border border-neutral-100 bg-white p-1.5"
                  >
                    <div className="mb-1 aspect-square w-full max-h-16 overflow-hidden rounded-xl bg-white">
                      {createElement(menu_image, {
                        item: rec,
                        className: 'h-full w-full',
                        variant: 'fill',
                        fit: 'contain',
                      })}
                    </div>
                    <span className="line-clamp-2 text-[10px] font-medium leading-tight text-neutral-700">
                      {rec.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-auto flex shrink-0 flex-col gap-2">
            {mode === 'edit' && on_start_replace ? (
              <button
                type="button"
                onClick={on_start_replace}
                className="w-full rounded-2xl border border-neutral-300 bg-white py-3 text-sm font-semibold text-neutral-800"
              >
                заменить
              </button>
            ) : null}
            <button
              type="button"
              onClick={add_current}
              className="w-full rounded-2xl bg-neutral-900 py-3.5 text-sm font-semibold text-white"
            >
              {mode === 'replace'
                ? `заменить · ${line_total} ₽`
                : mode === 'edit'
                  ? `сохранить · ${line_total} ₽`
                  : `в заказ · ${line_total} ₽`}
              {mode === 'add' && bonus_earn > 0 ? ` · +${bonus_earn} бб` : ''}
            </button>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
