'use client';

import Link from 'next/link';
import { createElement, useEffect, useRef, useState } from 'react';
import NewsTicker from '@/components/news-ticker';
import type { menu_item, promo_banner } from '@/lib/types';
import menu_image from '@/components/menu-image';
import menu_temp_marks from '@/components/menu-temp-marks';
import { menu_badge_on_card } from '@/components/menu-badge';
import { menu_item_has_badge } from '@/lib/menu-badge';
import { fly_to_cart } from '@/lib/fly-to-cart';
import promo_inline from '@/components/promo-inline';
import { get_category_heading_style, subscribe_menu_store } from '@/lib/menu-store';
import { item_in_category } from '@/lib/menu-item-categories';
import { category_heading_class_name } from '@/lib/heading-style';
import {
  format_stock_left,
  item_is_effectively_available,
  item_show_stock_left,
  item_stock_qty,
} from '@/lib/menu-stock';
import { holiday_drink, holiday_list_price, holiday_offer_live } from '@/lib/holiday-offer';
import { optimized_image_url } from '@/lib/optimized-image';
import { guest_discount_pct, guest_line_price } from '@/lib/student-discount';
import { FROST_BLUE, useFrostDiscount } from '@/lib/frost-client';

/** цена гостя с учётом студенческой/морозной скидки и что показать рядом */
function useCardPrice(item: menu_item, student_verified: boolean) {
  const frost_pct = useFrostDiscount();
  const list_price = holiday_list_price(item);
  const pay_price = guest_line_price(list_price, item, student_verified, frost_pct);
  const pct = guest_discount_pct(item, student_verified, frost_pct);
  const frost_on = frost_pct > 0 && pct === frost_pct && pay_price < list_price;
  const holiday = holiday_drink(item.id) && list_price < item.price;
  const old_price = holiday ? item.price : list_price;
  return { list_price, pay_price, pct, frost_on, holiday, old_price };
}

function FrostBadge({ pct }: { pct: number }) {
  return (
    <span
      className="pointer-events-none absolute right-1 top-3 z-30 rounded-pill px-2 py-0.5 text-[12px] font-black tabular-nums text-white"
      style={{ backgroundColor: FROST_BLUE }}
    >
      −{pct}%
    </span>
  );
}

type props = {
  items: menu_item[];
  categories: string[];
  on_item_click: (item: menu_item) => void;
  on_quick_add?: (item: menu_item) => void;
  active_category?: string;
  promos?: promo_banner[];
  on_promo_click?: (promo: promo_banner) => void;
  inline_promos?: boolean;
  student_verified?: boolean;
};

const cols = 4;

/** высота h2 + отступ до сетки на desktop (выравнивание рекламы с карточками) */
export const desktop_category_heading_offset = '3.25rem';

function pad_row(list: menu_item[]): (menu_item | null)[] {
  const out: (menu_item | null)[] = [...list];
  const rem = out.length % cols;
  if (rem > 0) {
    for (let i = 0; i < cols - rem; i++) out.push(null);
  }
  return out;
}

function DishCard({
  item,
  on_item_click,
  on_quick_add,
  student_verified = false,
}: {
  item: menu_item;
  on_item_click: (item: menu_item) => void;
  on_quick_add?: (item: menu_item) => void;
  student_verified?: boolean;
}) {
  const available = item_is_effectively_available(item);
  const stock_qty = item_stock_qty(item);
  const show_stock = item_show_stock_left(item);
  const image_ref = useRef<HTMLDivElement>(null);
  const { list_price, pay_price, frost_on, holiday, old_price, pct } = useCardPrice(item, student_verified);

  function quick_add() {
    if (!on_quick_add) return;
    fly_to_cart(image_ref.current);
    on_quick_add(item);
  }

  return (
    <div className="group relative z-0 flex h-full w-full flex-col items-center text-center hover:z-20 focus-within:z-20">
      <button
        type="button"
        onClick={() => on_item_click(item)}
        className="flex w-full flex-col items-center text-center min-[1024px]:min-h-0 min-[1024px]:flex-1"
      >
        {/* wrapper без overflow — плашка может выходить за край карточки */}
        <div className="relative z-10 w-full mb-2 overflow-visible pt-2 pl-1.5">
          <div
            ref={image_ref}
            className={`relative aspect-square w-full overflow-hidden rounded-card ${
              available ? '' : 'opacity-45 saturate-[0.6]'
            }`}
          >
            {createElement(menu_image, {
              item,
              className: 'w-full h-full',
              variant: 'card',
              fit: 'contain',
            })}
          </div>
          {!available && (
            <span className="pointer-events-none absolute inset-x-0 bottom-2 z-30 mx-auto w-max rounded-pill bg-neutral-900/80 px-2.5 py-1 text-[11px] font-bold text-white">
              нет в наличии
            </span>
          )}
          {show_stock && stock_qty !== null && (
            <span
              className={`pointer-events-none absolute inset-x-0 bottom-2 z-30 mx-auto w-max rounded-pill px-2.5 py-1 text-[11px] font-bold text-white ${
                stock_qty <= 3 ? 'bg-accent' : 'bg-neutral-900/75'
              }`}
            >
              {format_stock_left(stock_qty)}
            </span>
          )}
          {menu_item_has_badge(item) &&
            createElement(menu_badge_on_card, {
              text: item.badge_text!,
            })}
          {available && frost_on ? <FrostBadge pct={pct} /> : null}
        </div>
        <p
          className={`menu-item-title leading-snug w-full px-1 mb-1 line-clamp-2 min-[1024px]:mb-0 min-[1024px]:min-h-[2.75rem] transition-colors ${
            available ? 'text-neutral-900 group-hover:text-accent' : 'text-neutral-400'
          }`}
        >
          <span className="inline-flex items-center justify-center gap-1">
            <span>{item.name}</span>
            {createElement(menu_temp_marks, { item, size: 13 })}
          </span>
        </p>
      </button>
      <div className="mt-1 min-[1024px]:mt-2 flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={!available}
          onClick={() => (available ? on_item_click(item) : undefined)}
          className={`menu-item-price inline-flex items-baseline rounded-pill px-4 py-2 tabular-nums transition-colors ${
            available
              ? 'bg-surface text-neutral-900 hover:bg-surface/80'
              : 'bg-surface/60 text-neutral-400 cursor-not-allowed'
          }`}
          aria-label={`${item.name}, ${pay_price} рублей — подробнее`}
        >
          {pay_price} ₽
          {(frost_on || (holiday && !student_verified)) && old_price > pay_price ? (
            <span className="ml-1.5 text-[12px] font-bold text-neutral-400 line-through">{old_price}</span>
          ) : null}
          {!frost_on && student_verified && pay_price < list_price ? (
            <span className="ml-1 text-[11px] font-bold text-accent">−30%</span>
          ) : null}
        </button>
        {available && on_quick_add && (
          <button
            type="button"
            onClick={quick_add}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-accent hover:bg-accent/10 transition-colors"
            aria-label={`быстро добавить ${item.name} в корзину`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

const HOLIDAY_CATEGORY = 'новогодние новинки';

/** по названию: у живой позиции может быть сгенерированный id */
const holiday_card_bg: Record<string, string> = {
  'глинтвейн бабл': '#8e1b22',
  'масала чай': '#194a3a',
  'синнабон попкорн': '#009a93',
};

function HolidayHeroCard({
  item,
  on_item_click,
  on_quick_add,
  student_verified = false,
}: {
  item: menu_item;
  on_item_click: (item: menu_item) => void;
  on_quick_add?: (item: menu_item) => void;
  student_verified?: boolean;
}) {
  const available = item_is_effectively_available(item);
  const stock_qty = item_stock_qty(item);
  const show_stock = item_show_stock_left(item);
  const image_ref = useRef<HTMLDivElement>(null);
  const { list_price, pay_price, frost_on, old_price, pct } = useCardPrice(item, student_verified);
  const has_multi_volumes = (item.volumes?.length ?? 0) > 1;
  const bg = holiday_card_bg[item.name.trim().toLowerCase()] ?? '#1f2937';

  function quick_add() {
    if (!on_quick_add) return;
    fly_to_cart(image_ref.current);
    on_quick_add(item);
  }

  return (
    <div className="group relative z-0 flex h-full w-full flex-col items-center text-center hover:z-20 focus-within:z-20">
      {/* цветная карточка начинается ниже верхушки стакана и пара, как на референсе */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 top-[24%] rounded-[24px] shadow-[0_10px_28px_rgba(15,23,42,0.12)] transition-transform duration-300 group-hover:-translate-y-0.5 ${
          available ? '' : 'opacity-55 saturate-[0.6]'
        }`}
        style={{ backgroundColor: bg }}
        aria-hidden
      />

      <button
        type="button"
        onClick={() => on_item_click(item)}
        className="relative z-10 flex w-full flex-1 flex-col items-center text-center"
      >
        <div
          ref={image_ref}
          className={`relative aspect-[3/4] w-full overflow-visible ${
            available ? '' : 'opacity-55 saturate-[0.6]'
          }`}
        >
          {createElement(menu_image, {
            item,
            className: 'h-full w-full',
            variant: 'fill',
            fit: 'contain',
          })}
          {!available && (
            <span className="pointer-events-none absolute inset-x-0 bottom-2 z-30 mx-auto w-max rounded-pill bg-neutral-900/85 px-2.5 py-1 text-[11px] font-bold text-white">
              нет в наличии
            </span>
          )}
          {show_stock && stock_qty !== null && (
            <span
              className={`pointer-events-none absolute inset-x-0 bottom-2 z-30 mx-auto w-max rounded-pill px-2.5 py-1 text-[11px] font-bold text-white ${
                stock_qty <= 3 ? 'bg-accent' : 'bg-neutral-900/80'
              }`}
            >
              {format_stock_left(stock_qty)}
            </span>
          )}
          {menu_item_has_badge(item) &&
            createElement(menu_badge_on_card, {
              text: item.badge_text!,
            })}
          {available && frost_on ? <FrostBadge pct={pct} /> : null}
        </div>

        <p className="menu-item-title mt-1.5 w-full px-3 leading-snug text-white line-clamp-2 min-h-[2.6rem]">
          <span className="inline-flex items-center justify-center gap-1">
            <span>{item.name}</span>
            {createElement(menu_temp_marks, { item, size: 13 })}
          </span>
        </p>
      </button>

      <div className="relative z-10 mt-2 mb-4 flex shrink-0 items-center justify-center gap-1.5 px-3">
        <button
          type="button"
          disabled={!available}
          onClick={() => (available ? on_item_click(item) : undefined)}
          className={`menu-item-price inline-flex items-baseline rounded-full px-3 py-2 tabular-nums transition-opacity ${
            available ? 'text-white hover:opacity-80' : 'text-white/60 cursor-not-allowed'
          }`}
          aria-label={`${item.name}, ${pay_price} рублей — подробнее`}
        >
          {has_multi_volumes ? `от ${pay_price} ₽` : `${pay_price} ₽`}
          {frost_on && old_price > pay_price ? (
            <span className="ml-1.5 text-[12px] font-bold text-white/55 line-through">{old_price}</span>
          ) : null}
          {!frost_on && student_verified && pay_price < list_price ? (
            <span className="ml-1 text-[11px] font-bold text-rose-300">−30%</span>
          ) : null}
        </button>
        {available && on_quick_add && (
          <button
            type="button"
            onClick={quick_add}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white hover:opacity-80 transition-opacity"
            aria-label={`быстро добавить ${item.name} в корзину`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}

function empty_cell(key: string) {
  return (
    <div key={key} aria-hidden className="pointer-events-none invisible">
      <div className="aspect-square w-full mb-2" />
      <p className="min-h-[2.75rem] mb-1 min-[1024px]:mb-2" />
      <span className="inline-flex px-4 py-2 text-[15px] font-extrabold">0 ₽</span>
    </div>
  );
}

export default function MenuGrid({
  items,
  categories,
  on_item_click,
  on_quick_add,
  active_category,
  promos = [],
  on_promo_click,
  inline_promos = false,
  student_verified = false,
}: props) {
  const [, set_tick] = useState(0);
  useEffect(() => subscribe_menu_store(() => set_tick((t) => t + 1)), []);

  const visible_categories = active_category
    ? [active_category]
    : categories.filter((cat) => items.some((i) => item_in_category(i, cat)));

  const active_promos = promos.filter((p) => p.is_active);
  const show_inline = inline_promos && !active_category && on_promo_click;

  if (visible_categories.length === 0) {
    return (
      <p className="text-center text-neutral-400 py-16 text-sm">
        в этой категории пока нет позиций
      </p>
    );
  }

  const non_empty_categories = visible_categories.filter((category) =>
    items.some((i) => item_in_category(i, category)),
  );

  return (
    <div className="space-y-8 sm:space-y-10">
      {visible_categories.map((category) => {
        const cat_items = items
          .filter((i) => item_in_category(i, category))
          .sort((a, b) => Number(b.is_available) - Number(a.is_available));
        if (!cat_items.length) {
          if (active_category) {
            return (
              <p key={category} className="text-center text-neutral-400 py-16 text-sm">
                в категории «{category}» пока нет позиций
              </p>
            );
          }
          return null;
        }

        const desktop_cells = pad_row(cat_items);
        const category_promos = show_inline
          ? active_promos.filter((p) => p.category === category)
          : [];
        const heading_style = get_category_heading_style(category);
        const rendered_idx = non_empty_categories.indexOf(category);
        const show_mobile_ticker =
          !active_category &&
          rendered_idx >= 0 &&
          rendered_idx % 2 === 1 &&
          rendered_idx < non_empty_categories.length - 1;

        return (
          <div key={category}>
            <section
              id={`cat-${encodeURIComponent(category)}`}
              className="scroll-mt-36 overflow-visible sm:scroll-mt-40"
            >
              {!active_category && (
                <h2 className={category_heading_class_name(heading_style)}>{category}</h2>
              )}

              {category.trim().toLowerCase() === HOLIDAY_CATEGORY ? (
                <div className="grid grid-cols-2 min-[1024px]:grid-cols-4 gap-2 gap-y-5 overflow-visible pt-1">
                  {cat_items.map((item) => (
                    <div key={item.id} className="min-w-0 h-full overflow-visible">
                      {createElement(HolidayHeroCard, { item, on_item_click, on_quick_add, student_verified })}
                    </div>
                  ))}
                  {desktop_cells.slice(cat_items.length).map((_, idx) => (
                    <div key={`empty-${category}-${idx}`} className="hidden min-[1024px]:block">
                      {empty_cell(`empty-${category}-${idx}`)}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 min-[1024px]:grid-cols-4 gap-2 gap-y-5 overflow-visible">
                  {cat_items.map((item) => (
                    <div key={item.id} className="min-w-0 min-[1024px]:h-full overflow-visible">
                      {createElement(DishCard, { item, on_item_click, on_quick_add, student_verified })}
                    </div>
                  ))}
                  {desktop_cells.slice(cat_items.length).map((_, idx) => (
                    <div key={`empty-${category}-${idx}`} className="hidden min-[1024px]:block">
                      {empty_cell(`empty-${category}-${idx}`)}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {!active_category &&
              holiday_offer_live() &&
              rendered_idx === (non_empty_categories.length > 1 ? 1 : 0) && (
                <div className="min-[1024px]:hidden mt-6 mb-2">
                  <Link
                    href="/akciya-novogodnie-podarki"
                    className="relative block w-full aspect-[2/3] rounded-card overflow-hidden isolate hover:brightness-[1.03] transition-[filter,opacity]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={optimized_image_url('/images/promos/promo-ny.png?v=1', 640)}
                      alt="новогодние подарки"
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover"
                    />
                  </Link>
                </div>
              )}

            {category_promos.length > 0 &&
              !holiday_offer_live() &&
              createElement(promo_inline, {
                promos: category_promos,
                on_promo_click: on_promo_click!,
              })}

            {show_mobile_ticker && (
              <div className="mt-7 min-[1024px]:hidden">
                {createElement(NewsTicker, { embedded: true })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
