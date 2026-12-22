'use client';

import { createElement, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { menu_item } from '@/lib/types';
import menu_image from '@/components/menu-image';
import { menu_badge_on_card } from '@/components/menu-badge';
import { menu_item_has_badge } from '@/lib/menu-badge';
import { fly_to_cart } from '@/lib/fly-to-cart';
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
import { subscribe_site_content_store } from '@/lib/site-content-store';
import { DRAWER_CLOSE_BTN_CLASS, DRAWER_INLINE_CLOSE_BTN_CLASS } from '@/lib/drawer-ui';
import { useSheetSwipe } from '@/lib/use-sheet-swipe';
import { item_has_toppings, item_has_volumes } from '@/lib/cart-summary';
import { STUDENT_DISCOUNT_LABEL, STUDENT_DISCOUNT_PCT, frost_applies_to, guest_line_price } from '@/lib/student-discount';
import { FROST_BLUE, useFrostDiscount } from '@/lib/frost-client';
import menu_temp_marks, { drink_temps, menu_temp_choice, type drink_temp } from '@/components/menu-temp-marks';
import {
  format_stock_left,
  item_is_effectively_available,
  item_show_stock_left,
  item_stock_qty,
} from '@/lib/menu-stock';

type props = {
  item: menu_item | null;
  all_items: menu_item[];
  open: boolean;
  on_close: () => void;
  on_add: (
    item: menu_item,
    qty: number,
    options?: { volume?: string; topping: number; cheese_cap?: number; temp?: drink_temp; replace_key?: string }
  ) => void | Promise<void>;
  /** правка позиции из корзины */
  edit_mode?: boolean;
  editing_line_key?: string | null;
  initial_qty?: number;
  initial_volume?: string;
  initial_topping?: number;
  initial_cheese_cap?: number;
  initial_temp?: drink_temp;
  return_to_cart?: boolean;
  on_return_to_cart?: () => void;
  /** добавление из блока «добавить закуску» в корзине — без анимации полёта */
  skip_fly?: boolean;
  student_verified?: boolean;
};

type card_state = {
  qty: number;
  volume: string;
  topping: number;
  cheese_cap: number;
  temp?: drink_temp;
};

type history_entry = {
  item: menu_item;
  state: card_state;
};

function default_card_state(item?: menu_item | null, temp?: drink_temp): card_state {
  const options = drink_temps(item);
  return { qty: 1, volume: first_volume_id(item), topping: 0, cheese_cap: 0, temp: temp && options.includes(temp) ? temp : options[0] };
}

/** при открытии карточки (и в «похожих») показываем чистый стакан без праздничного фона */
const drawer_plain_photos: Record<string, string> = {
  'синнабон попкорн': '/images/menu/cinnabon-popcorn-plain.png?v=1',
  'масала чай': '/images/menu/masala-chai-plain.png?v=1',
  'глинтвейн бабл': '/images/menu/glintvein-plain.png?v=1',
};

function with_drawer_photo(item: menu_item): menu_item {
  const plain = drawer_plain_photos[item.name.trim().toLowerCase()];
  return plain ? { ...item, image_url: plain } : item;
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <p className="text-[15px] font-semibold tracking-tight text-neutral-900">{children}</p>
  );
}

const SHEET_ANIM_MS = 400;
const SHEET_OPEN_DELAY_MS = 24;

export default function ProductDrawer({
  item,
  all_items,
  open,
  on_close,
  on_add,
  edit_mode = false,
  editing_line_key = null,
  initial_qty = 1,
  initial_volume = '500',
  initial_topping = 0,
  initial_cheese_cap = 0,
  initial_temp,
  return_to_cart = false,
  on_return_to_cart,
  skip_fly = false,
  student_verified = false,
}: props) {
  const [qty, set_qty] = useState(1);
  const image_ref = useRef<HTMLDivElement>(null);
  const [volume, set_volume] = useState('500');
  const [topping, set_topping] = useState(0);
  const [cheese_cap, set_cheese_cap] = useState(0);
  const [temp, set_temp] = useState<drink_temp | undefined>(undefined);
  const [nav_item, set_nav_item] = useState<menu_item | null>(null);
  const [history, set_history] = useState<history_entry[]>([]);
  const [meta_tick, set_meta_tick] = useState(0);
  const [sheet_visible, set_sheet_visible] = useState(false);
  const [sheet_open, set_sheet_open] = useState(false);
  const [last_item, set_last_item] = useState<menu_item | null>(null);
  const body_ref = useRef<HTMLDivElement>(null);
  const saving_ref = useRef(false);
  const editing_key_ref = useRef<string | null>(editing_line_key);

  useEffect(() => {
    editing_key_ref.current = editing_line_key;
  }, [editing_line_key]);

  const resolved_item = item ?? last_item;
  const active_item = nav_item ?? resolved_item;
  const can_go_back = history.length > 0;
  const show_back_arrow = can_go_back || return_to_cart || skip_fly;
  const show_recommendations = !can_go_back && !return_to_cart && !edit_mode;
  const is_cart_edit = edit_mode || return_to_cart;
  const show_volumes = active_item ? item_has_volumes(active_item) : false;
  const show_toppings = active_item ? item_has_toppings(active_item) : false;

  function apply_card_state(state: card_state) {
    set_qty(state.qty);
    set_volume(state.volume);
    set_topping(state.topping);
    set_cheese_cap(state.cheese_cap);
    set_temp(state.temp);
  }

  function snapshot_card_state(): card_state {
    return { qty, volume, topping, cheese_cap, temp };
  }

  const [item_seen, set_item_seen] = useState<menu_item | null | undefined>(undefined);
  if (item_seen !== item) {
    set_item_seen(item);
    if (item) set_last_item(item);
  }

  const sheet_key = open && item ? item.id : null;
  const [sheet_key_seen, set_sheet_key_seen] = useState<string | null>(null);
  if (sheet_key_seen !== sheet_key) {
    set_sheet_key_seen(sheet_key);
    if (sheet_key !== null) {
      set_sheet_visible(true);
      set_sheet_open(false);
    }
  }
  if (!open && sheet_open) set_sheet_open(false);

  useEffect(() => {
    if (!open || !item) return;
    const timer = window.setTimeout(() => set_sheet_open(true), SHEET_OPEN_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [open, item?.id]);

  useEffect(() => {
    if (open || !sheet_visible) return;
    const timer = window.setTimeout(() => set_sheet_visible(false), SHEET_ANIM_MS);
    return () => window.clearTimeout(timer);
  }, [open, sheet_visible]);

  const closed = !sheet_visible && !open;
  const [was_closed, set_was_closed] = useState(false);
  if (was_closed !== closed) {
    set_was_closed(closed);
    if (closed) {
      set_last_item(null);
      set_nav_item(null);
      set_history([]);
      apply_card_state(default_card_state());
    }
  }

  useEffect(() => {
    if (!sheet_visible && !open) return;
    const prev_overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev_overflow;
    };
  }, [sheet_visible, open]);

  useEffect(() => subscribe_site_content_store(() => set_meta_tick((t) => t + 1)), []);

  const card_src = {
    item_id: item?.id,
    edit_mode,
    return_to_cart,
    initial_qty,
    initial_volume,
    initial_topping,
    initial_cheese_cap,
    initial_temp,
  };
  const [card_for, set_card_for] = useState<typeof card_src | null>(null);
  if (
    !card_for ||
    card_for.item_id !== card_src.item_id ||
    card_for.edit_mode !== edit_mode ||
    card_for.return_to_cart !== return_to_cart ||
    card_for.initial_qty !== initial_qty ||
    card_for.initial_volume !== initial_volume ||
    card_for.initial_topping !== initial_topping ||
    card_for.initial_cheese_cap !== initial_cheese_cap ||
    card_for.initial_temp !== initial_temp
  ) {
    set_card_for(card_src);
    set_nav_item(null);
    set_history([]);
    if (edit_mode || return_to_cart) {
      apply_card_state({
        qty: Math.max(1, initial_qty),
        volume: item
          ? resolve_volume_id(item, initial_volume) ?? first_volume_id(item)
          : first_volume_id(item),
        topping: Math.max(0, initial_topping),
        cheese_cap: Math.max(0, initial_cheese_cap),
        temp: initial_temp ?? drink_temps(item)[0],
      });
    } else {
      apply_card_state(default_card_state(item));
    }
  }

  const recommendations = useMemo(() => {
    if (!active_item || !show_recommendations) return [];
    const excluded = new Set<string>();
    if (item) excluded.add(item.id);
    history.forEach((entry) => excluded.add(entry.item.id));

    const same_section = all_items.filter(
      (m) =>
        m.is_available &&
        m.category === active_item.category &&
        m.id !== active_item.id &&
        !excluded.has(m.id)
    );
    if (same_section.length === 0) return [];

    const preferred_ids = new Set(active_item.recommendations ?? []);
    const preferred = same_section.filter((m) => preferred_ids.has(m.id));
    const rest = same_section.filter((m) => !preferred_ids.has(m.id));
    return [...preferred, ...rest].slice(0, 4);
  }, [active_item, all_items, item, show_recommendations, history]);

  const volume_options = active_item ? get_item_volumes(active_item) : [];
  const volume_ml = volume_options.find((v) => String(v.ml) === volume)?.ml ?? volume_options[0]?.ml ?? 500;
  const topping_max = Math.max(4, Math.round(volume_ml / 60));
  const topping_used = show_toppings ? topping : 0;
  const cheese_cap_used = show_toppings ? cheese_cap : 0;
  const volume_used = show_volumes ? volume : undefined;

  const topping_price = active_item ? get_item_topping_portion_price(active_item) : 0;
  const cheese_cap_price = get_topping_portion_price_value();

  const full_unit = useMemo(() => {
    if (!active_item) return 0;
    return configured_unit_price(active_item, volume_used, topping_used) + cheese_cap_used * cheese_cap_price;
  }, [active_item, volume_used, topping_used, cheese_cap_used, topping_price, cheese_cap_price, meta_tick]);
  const frost_pct = useFrostDiscount();
  const unit_price = guest_line_price(
    full_unit,
    active_item || { category: null, id: null },
    student_verified,
    frost_pct
  );

  const total_price = unit_price * qty;
  const frost_wins =
    frost_pct > 0 &&
    frost_applies_to(active_item || {}) &&
    (!student_verified || frost_pct > STUDENT_DISCOUNT_PCT);
  const discount_label =
    unit_price < full_unit
      ? frost_wins
        ? { text: `морозная скидка −${frost_pct}% · было ${full_unit * qty} ₽`, color: FROST_BLUE }
        : { text: STUDENT_DISCOUNT_LABEL, color: 'var(--color-accent)' }
      : null;

  const composition = useMemo(
    () => (active_item ? get_composition(active_item) : []),
    [active_item, meta_tick]
  );
  const nutrition = useMemo(
    () => (active_item ? get_nutrition(active_item, volume_ml, topping_used) : null),
    [active_item, volume_ml, topping_used, meta_tick]
  );
  const topping_name = active_item ? get_topping_name(active_item) : '';

  function finish_view() {
    if (return_to_cart || skip_fly) {
      on_return_to_cart?.();
      return;
    }
    on_close();
  }

  function pop_card() {
    const parent = history[history.length - 1];
    if (!parent) return;

    const next_history = history.slice(0, -1);
    set_history(next_history);
    set_nav_item(next_history.length > 0 ? parent.item : null);
    apply_card_state(parent.state);
  }

  function handle_back() {
    if (can_go_back) {
      pop_card();
      return;
    }
    finish_view();
  }

  const { sheet_props, backdrop_style } = useSheetSwipe({
    active: sheet_open,
    on_dismiss: finish_view,
    on_back: handle_back,
    can_back: show_back_arrow,
    get_scroll_top: () => body_ref.current?.scrollTop ?? 0,
  });

  function open_recommendation(rec: menu_item) {
    if (active_item) {
      set_history((prev) => [
        ...prev,
        { item: active_item, state: snapshot_card_state() },
      ]);
    }
    apply_card_state(default_card_state(rec));
    set_nav_item(rec);
  }

  async function handle_add_to_cart() {
    if (!active_item || saving_ref.current) return;
    if (!item_is_effectively_available(active_item)) return;
    saving_ref.current = true;

    const replace_key = is_cart_edit
      ? editing_key_ref.current || editing_line_key || `edit-${active_item.id}`
      : null;

    if (!skip_fly) fly_to_cart(image_ref.current);
    try {
      await on_add(active_item, qty, {
        ...(volume_used ? { volume: volume_used } : {}),
        topping: topping_used,
        ...(cheese_cap_used ? { cheese_cap: cheese_cap_used } : {}),
        ...(temp ? { temp } : {}),
        ...(replace_key ? { replace_key } : {}),
      });
    } finally {
      // короткая блокировка от двойного тапа
      window.setTimeout(() => {
        saving_ref.current = false;
      }, 400);
    }

    if (can_go_back) {
      pop_card();
      return;
    }

    finish_view();
  }

  if ((!sheet_visible && !open) || !resolved_item || !active_item || !nutrition) return null;

  return (
    <div className="fixed inset-0 z-[55] flex items-stretch justify-center p-0 sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="закрыть"
        className={`product-panel-backdrop absolute inset-0 bg-black/45 backdrop-blur-[3px] ${sheet_open ? 'is-visible' : ''}`}
        style={backdrop_style}
        onClick={handle_back}
      />

      <div className="relative flex h-full w-full max-w-[880px] sm:mx-4 sm:block sm:h-auto">
        <button
          type="button"
          aria-label={show_back_arrow ? 'назад' : 'закрыть'}
          onClick={handle_back}
          className={DRAWER_CLOSE_BTN_CLASS}
        >
          {show_back_arrow ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M14 6l-6 6 6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          )}
        </button>
        <div
          className={`product-panel product-panel-sheet relative flex h-full w-full flex-col bg-white shadow-[0_24px_80px_rgba(0,0,0,0.22)] sm:h-[min(84vh,460px)] sm:max-h-none sm:flex-row sm:overflow-hidden sm:rounded-[28px] ${sheet_open ? 'is-visible' : ''}`}
          {...sheet_props}
        >
          <div className="relative z-20 w-full shrink-0 overflow-visible p-0 sm:aspect-square sm:h-full sm:w-auto">
            <div
              ref={image_ref}
              className="relative aspect-square w-full overflow-hidden rounded-none bg-white sm:h-full"
            >
              {createElement(menu_image, {
                item: with_drawer_photo(active_item),
                className: 'h-full w-full',
                variant: 'fill',
                fit: 'cover',
              })}
              {frost_wins && unit_price < full_unit && (
                <span
                  className="pointer-events-none absolute left-3 top-[max(0.75rem,var(--safe-top))] z-30 rounded-pill px-4 py-2 text-[22px] sm:left-4 sm:top-4 sm:px-3.5 sm:py-1.5 sm:text-[18px] font-black leading-none tabular-nums text-white"
                  style={{ backgroundColor: FROST_BLUE }}
                >
                  −{frost_pct}%
                </span>
              )}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-white via-white/65 to-transparent sm:hidden"
              />
            </div>
            {menu_item_has_badge(active_item) &&
              createElement(menu_badge_on_card, {
                text: active_item.badge_text!,
              })}
            <button
              type="button"
              aria-label={show_back_arrow ? 'назад' : 'закрыть'}
              onClick={handle_back}
              className={`absolute top-[max(0.75rem,var(--safe-top))] right-3 z-30 sm:hidden ${DRAWER_INLINE_CLOSE_BTN_CLASS}`}
            >
              {show_back_arrow ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M14 6l-6 6 6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              )}
            </button>
          </div>

          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 z-10 h-6 bg-gradient-to-b from-white via-white/80 to-transparent backdrop-blur-[2px]"
            />
            <div ref={body_ref} className="product-panel-body relative flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain touch-pan-y px-5 pt-8 pb-[195px] sm:px-7 sm:pt-9 sm:pb-[175px]">
              <div>
                <h3 className="text-[26px] sm:text-[30px] font-extrabold leading-[1.15] tracking-tight text-neutral-900">
                  {active_item.name}
                </h3>
                {item_show_stock_left(active_item) && item_stock_qty(active_item) !== null && (
                  <p
                    className={`mt-2 text-sm font-bold ${
                      (item_stock_qty(active_item) ?? 0) <= 3 ? 'text-accent' : 'text-neutral-800'
                    }`}
                  >
                    {format_stock_left(item_stock_qty(active_item)!)}
                  </p>
                )}
                {!item_is_effectively_available(active_item) && (
                  <p className="mt-2 text-sm font-bold text-neutral-400">нет в наличии</p>
                )}
                {(show_volumes && volume_options.length > 0) || drink_temps(active_item).length > 1 ? (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                {show_volumes && volume_options.length > 0 && (
                <div className="inline-flex max-w-full flex-wrap rounded-full bg-neutral-100 p-1">
                  {volume_options.map((option) => {
                    const id = String(option.ml);
                    const active = id === volume;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => set_volume(id)}
                        className={`rounded-full px-4 py-1.5 text-sm transition-all ${
                          active
                            ? 'bg-white text-neutral-900 font-semibold shadow-[0_1px_4px_rgba(0,0,0,0.1)]'
                            : 'text-neutral-500 hover:text-neutral-800'
                        }`}
                      >
                        {option.ml} мл
                      </button>
                    );
                  })}
                </div>
                )}
                {drink_temps(active_item).length > 1 && createElement(menu_temp_choice, {
                  options: drink_temps(active_item),
                  value: temp,
                  on_change: set_temp,
                })}
                </div>
                ) : null}
              </div>

              <div className="mt-5">
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium text-neutral-700">
                  <span>{nutrition.kcal} ккал</span>
                  <span>белки {nutrition.protein} г</span>
                  <span>жиры {nutrition.fat} г</span>
                  <span>углеводы {nutrition.carb} г</span>
                </div>
                <p className="mt-2 text-[15px] leading-relaxed text-neutral-800">
                  {composition.join(', ')}
                </p>
              </div>

              {show_toppings && (
              <div className="mt-6 space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <p className="text-[15px] font-medium text-neutral-700">
                      увеличить порцию топпинга{' '}
                      <span className="font-bold font-mono tabular-nums text-neutral-900">
                        +{topping > 0 ? topping * topping_price : topping_price} ₽
                      </span>
                    </p>
                    <span className="group relative inline-flex shrink-0">
                      <button
                        type="button"
                        aria-label="что за топинг"
                        className="flex h-5 w-5 items-center justify-center rounded-full bg-accent/15 text-[11px] font-bold text-accent transition-colors hover:bg-accent/25"
                      >
                        i
                      </button>
                      <span className="pointer-events-none absolute left-0 top-7 z-30 w-60 rounded-2xl bg-neutral-900 px-3.5 py-2.5 text-xs leading-relaxed text-white opacity-0 shadow-[0_8px_24px_rgba(0,0,0,0.25)] transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
                        топинг для этого напитка — {topping_name}. одно увеличение
                        добавляет 1 порцию {topping_name} (+{topping_price} ₽). можно
                        засыпать хоть весь стакан.
                      </span>
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 rounded-full border border-black/[0.08] bg-white p-1">
                    <button
                      type="button"
                      onClick={() => set_topping((t) => Math.max(0, t - 1))}
                      disabled={topping === 0}
                      aria-label="меньше топинга"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-lg text-neutral-800 transition-opacity disabled:opacity-30"
                    >
                      −
                    </button>
                    <span className="w-7 text-center text-sm font-semibold font-mono tabular-nums">
                      {topping}
                    </span>
                    <button
                      type="button"
                      onClick={() => set_topping((t) => Math.min(topping_max, t + 1))}
                      disabled={topping >= topping_max}
                      aria-label="больше топинга"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-lg text-neutral-800 transition-opacity disabled:opacity-30"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <p className="text-[15px] font-medium text-neutral-700">
                    сырная шапка{' '}
                    <span className="font-bold font-mono tabular-nums text-neutral-900">
                      +{cheese_cap > 0 ? cheese_cap * cheese_cap_price : cheese_cap_price} ₽
                    </span>
                  </p>
                  <div className="flex shrink-0 items-center gap-1 rounded-full border border-black/[0.08] bg-white p-1">
                    <button
                      type="button"
                      onClick={() => set_cheese_cap((c) => Math.max(0, c - 1))}
                      disabled={cheese_cap === 0}
                      aria-label="меньше сырной шапки"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-lg text-neutral-800 transition-opacity disabled:opacity-30"
                    >
                      −
                    </button>
                    <span className="w-7 text-center text-sm font-semibold font-mono tabular-nums">
                      {cheese_cap}
                    </span>
                    <button
                      type="button"
                      onClick={() => set_cheese_cap((c) => Math.min(2, c + 1))}
                      disabled={cheese_cap >= 2}
                      aria-label="больше сырной шапки"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-lg text-neutral-800 transition-opacity disabled:opacity-30"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
              )}

              {show_recommendations && recommendations.length > 0 && (
                <div className="mt-6">
                  <SectionTitle>похожие</SectionTitle>
                  <div className="mt-2 grid grid-cols-4 gap-1.5 sm:mt-3 sm:grid-cols-4 sm:gap-3">
                    {recommendations.map((rec) => (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => open_recommendation(rec)}
                        className="group flex min-w-0 flex-col items-center text-center"
                      >
                        <div className="mb-1 aspect-square w-full overflow-hidden rounded-lg bg-white sm:mb-2 sm:rounded-card">
                          {createElement(menu_image, {
                            item: with_drawer_photo(rec),
                            className: 'h-full w-full',
                            variant: 'card',
                            fit: 'contain',
                          })}
                        </div>
                        <p className="mb-1 w-full px-0.5 text-[9px] sm:mb-1.5 sm:px-0.5 sm:text-[13px] font-bold leading-tight text-neutral-900 line-clamp-2 transition-colors group-hover:text-accent">
                          {rec.name}
                        </p>
                        <span className="mt-auto inline-flex rounded-pill bg-surface px-1.5 py-0.5 text-[8px] sm:px-3 sm:py-1 sm:text-xs font-semibold font-mono tabular-nums text-neutral-900 transition-colors group-hover:bg-surface/80">
                          {rec.price} ₽
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-b from-white/35 via-white/80 to-white/95 px-5 pt-11 pb-[max(1rem,var(--safe-bottom))] backdrop-blur-md [mask-image:linear-gradient(to_bottom,transparent,black_44px)] sm:px-7 sm:pt-11 sm:pb-5">
              <div className="min-[1024px]:hidden">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-neutral-500">количество</p>
                  <div className="flex items-center gap-1 rounded-full border border-black/[0.08] bg-white p-1">
                    <button
                      type="button"
                      onClick={() => set_qty((q) => Math.max(1, q - 1))}
                      disabled={qty <= 1}
                      aria-label="уменьшить количество"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-lg text-neutral-800 disabled:text-neutral-400/70"
                    >
                      −
                    </button>
                    <span className="w-8 text-center text-sm font-semibold">{qty}</span>
                    <button
                      type="button"
                      onClick={() =>
                        set_qty((q) => {
                          const max = item_stock_qty(active_item);
                          const next = q + 1;
                          if (max === null) return next;
                          return Math.min(max, next);
                        })
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-full text-lg text-neutral-800"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={handle_add_to_cart}
                    disabled={!item_is_effectively_available(active_item)}
                    aria-label={
                      is_cart_edit
                        ? `сохранить за ${total_price} рублей`
                        : `в корзину за ${total_price} рублей`
                    }
                    style={frost_wins && unit_price < full_unit ? { backgroundColor: FROST_BLUE } : undefined}
                    className={`inline-flex items-center gap-2 rounded-pill px-6 py-3 hover:opacity-95 transition-opacity disabled:cursor-not-allowed disabled:opacity-45 ${
                      frost_wins && unit_price < full_unit ? 'text-white' : 'bg-accent text-accent-foreground'
                    }`}
                  >
                    {!is_cart_edit && <span className="text-xl font-bold leading-none">+</span>}
                    <span className="text-base font-semibold">
                      {is_cart_edit ? 'сохранить' : 'в корзину'}
                    </span>
                    {frost_wins && unit_price < full_unit ? (
                      <>
                        <span className="text-sm font-medium font-mono tabular-nums line-through opacity-75">
                          {full_unit * qty} ₽
                        </span>
                        <span className="text-base font-extrabold font-mono tabular-nums">
                          {total_price} ₽
                        </span>
                      </>
                    ) : (
                      <span className="text-base font-semibold font-mono tabular-nums">
                        {total_price} ₽
                      </span>
                    )}
                  </button>
                </div>
                {discount_label && !(frost_wins && unit_price < full_unit) ? (
                  <p className="mt-1.5 text-center text-[12px] font-medium" style={{ color: discount_label.color }}>
                    {discount_label.text}
                  </p>
                ) : null}
              </div>

              <div className="hidden min-[1024px]:block">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-neutral-500">количество</p>
                  <div className="flex items-center gap-1 rounded-full border border-black/[0.08] bg-white p-1">
                    <button
                      type="button"
                      onClick={() => set_qty((q) => Math.max(1, q - 1))}
                      disabled={qty <= 1}
                      aria-label="уменьшить количество"
                      className="flex h-9 w-9 items-center justify-center rounded-full text-lg text-neutral-800 disabled:text-neutral-400/70"
                    >
                      −
                    </button>
                    <span className="w-8 text-center text-sm font-semibold">{qty}</span>
                    <button
                      type="button"
                      onClick={() =>
                        set_qty((q) => {
                          const max = item_stock_qty(active_item);
                          const next = q + 1;
                          if (max === null) return next;
                          return Math.min(max, next);
                        })
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-full text-lg text-neutral-800"
                    >
                      +
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handle_add_to_cart}
                  disabled={!item_is_effectively_available(active_item)}
                  style={frost_wins && unit_price < full_unit ? { backgroundColor: FROST_BLUE } : undefined}
                  className={`flex w-full items-center justify-center gap-2 rounded-pill py-4 text-base font-semibold hover:opacity-95 transition-opacity disabled:cursor-not-allowed disabled:opacity-45 ${
                    frost_wins && unit_price < full_unit
                      ? 'text-white shadow-[0_8px_24px_rgba(14,165,233,0.3)]'
                      : 'bg-accent text-accent-foreground shadow-[0_8px_24px_rgba(4,104,240,0.28)]'
                  }`}
                >
                  <span>{is_cart_edit ? 'сохранить' : 'в корзину'}</span>
                  {frost_wins && unit_price < full_unit ? (
                    <>
                      <span className="text-sm font-medium font-mono tabular-nums line-through opacity-75">
                        {full_unit * qty} ₽
                      </span>
                      <span className="font-extrabold font-mono tabular-nums">
                        {total_price} ₽
                      </span>
                    </>
                  ) : (
                    <span>· {total_price} ₽</span>
                  )}
                </button>
                {discount_label && !(frost_wins && unit_price < full_unit) ? (
                  <p className="mt-2 text-center text-[12px] font-medium" style={{ color: discount_label.color }}>
                    {discount_label.text}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
