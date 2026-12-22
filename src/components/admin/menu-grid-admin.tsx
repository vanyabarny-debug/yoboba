'use client';

import { createElement, useEffect, useState } from 'react';
import type { menu_item } from '@/lib/types';
import menu_image from '@/components/menu-image';
import { menu_badge_on_card } from '@/components/menu-badge';
import { menu_item_has_badge } from '@/lib/menu-badge';
import edit_pencil from '@/components/admin/edit-pencil';
import ProductPhotoPicker from '@/components/admin/product-photo-picker';
import { desktop_category_heading_offset } from '@/components/menu-grid';
import { get_category_heading_style, move_menu_item, subscribe_menu_store } from '@/lib/menu-store';
import { item_in_category } from '@/lib/menu-item-categories';
import { category_heading_class_name } from '@/lib/heading-style';

type props = {
  items: menu_item[];
  categories: string[];
  active_category?: string;
  on_item_click: (item: menu_item) => void;
  on_update_item: (item: menu_item) => void;
  on_add_item: (category: string) => void;
  on_delete_item: (id: string) => void;
};

const cols = 4;

function pad_row(list: menu_item[]): (menu_item | null)[] {
  const out: (menu_item | null)[] = [...list];
  const rem = out.length % cols;
  if (rem > 0) {
    for (let i = 0; i < cols - rem; i++) out.push(null);
  }
  return out;
}

function visibility_eye({ open }: { open: boolean }) {
  return open ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 4l16 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M9.5 5.6A11 11 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-3.4 4.1M6.2 6.3C3.5 8 2 12 2 12s3.5 7 10 7c1.5 0 2.8-.4 4-1"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function AdminDishCard({
  item,
  category,
  is_dragging,
  is_drop_target,
  on_drag_start,
  on_drag_over,
  on_drop,
  on_drag_end,
  on_item_click,
  on_update_item,
  on_delete_item,
}: {
  item: menu_item;
  category: string;
  is_dragging: boolean;
  is_drop_target: boolean;
  on_drag_start: (item_id: string, category: string) => void;
  on_drag_over: (item_id: string, category: string) => void;
  on_drop: (item_id: string, category: string) => void;
  on_drag_end: () => void;
  on_item_click: (item: menu_item) => void;
  on_update_item: (item: menu_item) => void;
  on_delete_item: (id: string) => void;
}) {
  const [editing_name, set_editing_name] = useState(false);
  const [editing_price, set_editing_price] = useState(false);
  const [name_draft, set_name_draft] = useState(item.name);
  const [price_draft, set_price_draft] = useState(String(item.price));

  function commit_name() {
    const trimmed = name_draft.trim();
    if (trimmed && trimmed !== item.name) {
      on_update_item({ ...item, name: trimmed });
    } else {
      set_name_draft(item.name);
    }
    set_editing_name(false);
  }

  function commit_price() {
    const next = Math.max(0, Math.round(Number(price_draft) || 0));
    if (next !== item.price) {
      on_update_item({ ...item, price: next });
    }
    set_price_draft(String(item.price));
    set_editing_price(false);
  }

  const can_drag = !editing_name && !editing_price;

  return (
    <div
      draggable={can_drag}
      onDragStart={(e) => {
        if (!can_drag) return;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', item.id);
        on_drag_start(item.id, category);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
        on_drag_over(item.id, category);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        on_drop(item.id, category);
      }}
      onDragEnd={on_drag_end}
      className={`group relative flex h-full w-full flex-col items-center text-center transition-all ${
        can_drag ? 'cursor-grab active:cursor-grabbing' : ''
      } ${!item.is_available ? 'opacity-50' : ''} ${
        is_dragging ? 'opacity-35 scale-95' : ''
      } ${is_drop_target ? 'ring-2 ring-accent rounded-card' : ''}`}
    >
      <div className="flex h-full w-full flex-col items-center text-center">
        <div className="relative w-full mb-2">
          <button
            type="button"
            aria-label={`открыть «${item.name}»`}
            onClick={() => on_item_click(item)}
            className="absolute inset-0 z-0 rounded-card"
          />
          <div className="relative aspect-square w-full overflow-hidden rounded-card">
            <div className="pointer-events-none h-full w-full">
              {createElement(menu_image, {
                item,
                className: 'w-full h-full',
                variant: 'card',
                fit: 'contain',
              })}
            </div>
            {menu_item_has_badge(item) &&
              createElement(menu_badge_on_card, {
                text: item.badge_text!,
                size: 'sm',
              })}
          </div>
          <div className="absolute bottom-2 right-2 z-10">
            <button
              type="button"
              aria-label={`удалить «${item.name}»`}
              onClick={() => {
                if (confirm(`удалить «${item.name}»?`)) on_delete_item(item.id);
              }}
              className="flex h-6 w-6 items-center justify-center rounded-full bg-white/95 text-neutral-500 shadow-[0_2px_8px_rgba(0,0,0,0.12)] hover:text-accent transition-colors text-sm leading-none"
            >
              ×
            </button>
          </div>
          <button
            type="button"
            aria-label={
              item.is_available ? `скрыть «${item.name}» с сайта` : `показать «${item.name}» на сайте`
            }
            aria-pressed={item.is_available}
            onClick={() => on_update_item({ ...item, is_available: !item.is_available })}
            className={`absolute top-2 left-2 z-10 flex h-7 w-7 items-center justify-center rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.12)] ${
              item.is_available ? 'bg-white/95 text-neutral-800' : 'bg-neutral-900 text-white'
            }`}
          >
            {visibility_eye({ open: item.is_available })}
          </button>
          <div className="absolute top-2 right-2 z-10 flex gap-1">
            {createElement(ProductPhotoPicker, {
              label: 'загрузить фото',
              on_save: (url) => on_update_item({ ...item, image_url: url }),
              size: 'sm',
            })}
          </div>
          {!item.is_available && (
            <span className="absolute bottom-2 left-2 z-10 rounded-pill bg-neutral-900/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
              скрыто
            </span>
          )}
        </div>

        <div className="relative w-full px-1 mb-2 min-h-[2.75rem] max-h-[2.75rem]">
          {editing_name ? (
            <input
              autoFocus
              value={name_draft}
              onChange={(e) => set_name_draft(e.target.value)}
              onBlur={commit_name}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commit_name();
                if (e.key === 'Escape') {
                  set_name_draft(item.name);
                  set_editing_name(false);
                }
              }}
              className="w-full rounded-lg border border-accent/40 px-2 py-1 text-[15px] font-bold text-center"
            />
          ) : (
            <button
              type="button"
              onClick={() => on_item_click(item)}
              className="font-bold text-[15px] leading-snug text-neutral-900 line-clamp-2 w-full"
            >
              {item.name}
            </button>
          )}
          <div className="absolute -right-1 top-0">
            {createElement(edit_pencil, {
              label: 'править название',
              onClick: () => {
                set_name_draft(item.name);
                set_editing_name(true);
              },
              className: 'h-6 w-6',
            })}
          </div>
        </div>

        <div className="relative mt-auto">
          {editing_price ? (
            <input
              autoFocus
              type="number"
              min={0}
              value={price_draft}
              onChange={(e) => set_price_draft(e.target.value)}
              onBlur={commit_price}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commit_price();
                if (e.key === 'Escape') {
                  set_price_draft(String(item.price));
                  set_editing_price(false);
                }
              }}
              className="w-24 rounded-pill border border-accent/40 bg-surface px-3 py-2 text-sm font-medium text-center"
            />
          ) : (
            <span className="inline-flex rounded-pill bg-surface px-4 py-2 text-sm font-medium text-neutral-900">
              {item.price} ₽
            </span>
          )}
          <div className="absolute -right-8 top-1/2 -translate-y-1/2">
            {createElement(edit_pencil, {
              label: 'править цену',
              onClick: () => {
                set_price_draft(String(item.price));
                set_editing_price(true);
              },
              className: 'h-6 w-6',
            })}
          </div>
        </div>
      </div>

    </div>
  );
}

function empty_cell(key: string) {
  return (
    <div key={key} aria-hidden className="pointer-events-none invisible">
      <div className="aspect-square w-full mb-2" />
      <p className="min-h-[2.75rem] mb-2" />
      <span className="inline-flex px-4 py-2 text-sm">0 ₽</span>
    </div>
  );
}

export { desktop_category_heading_offset };

export default function MenuGridAdmin({
  items,
  categories,
  active_category,
  on_item_click,
  on_update_item,
  on_add_item,
  on_delete_item,
}: props) {
  const [, set_tick] = useState(0);
  const [dragging, set_dragging] = useState<{ id: string; category: string } | null>(null);
  const [over_item, set_over_item] = useState<{ id: string; category: string } | null>(null);
  const [over_category, set_over_category] = useState<string | null>(null);

  useEffect(() => subscribe_menu_store(() => set_tick((t) => t + 1)), []);

  function clear_drag() {
    set_dragging(null);
    set_over_item(null);
    set_over_category(null);
  }

  function handle_drop_on_item(target_id: string, target_category: string) {
    if (!dragging) return;
    if (dragging.id !== target_id || dragging.category !== target_category) {
      move_menu_item(dragging.id, dragging.category, target_category, target_id);
    }
    clear_drag();
  }

  function handle_drop_on_category(target_category: string) {
    if (!dragging) return;
    move_menu_item(dragging.id, dragging.category, target_category, null);
    clear_drag();
  }

  const visible_categories = active_category
    ? [active_category]
    : dragging
      ? categories
      : categories.filter((cat) => items.some((i) => item_in_category(i, cat)));

  if (visible_categories.length === 0) {
    return (
      <p className="text-center text-neutral-400 py-16 text-sm">
        в этой категории пока нет позиций
      </p>
    );
  }

  return (
    <div className="space-y-8 sm:space-y-10">
      {visible_categories.map((category) => {
        const cat_items = items.filter((i) => item_in_category(i, category));
        const desktop_cells = pad_row(cat_items);
        const heading_style = get_category_heading_style(category);
        const is_cat_over = Boolean(dragging && over_category === category);

        return (
          <section
            key={category}
            id={`cat-${encodeURIComponent(category)}`}
            onDragOver={(e) => {
              if (!dragging) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (over_category !== category) set_over_category(category);
              if (over_item && over_item.category !== category) set_over_item(null);
            }}
            onDrop={(e) => {
              if (!dragging) return;
              e.preventDefault();
              handle_drop_on_category(category);
            }}
            className={`scroll-mt-36 sm:scroll-mt-40 rounded-2xl transition-colors ${
              is_cat_over ? 'ring-2 ring-accent/50 bg-accent/5 p-2 -m-2' : ''
            }`}
          >
            {!active_category && (
              <div className="flex items-center justify-between mb-4 sm:mb-5">
                <h2 className={category_heading_class_name(heading_style, 'text-xl sm:text-2xl font-bold capitalize')}>
                  {category}
                </h2>
                <button
                  type="button"
                  onClick={() => on_add_item(category)}
                  className="text-xs rounded-pill bg-accent text-accent-foreground px-3 py-1.5"
                >
                  + блюдо
                </button>
              </div>
            )}

            {active_category && (
              <div className="flex justify-end mb-4">
                <button
                  type="button"
                  onClick={() => on_add_item(category)}
                  className="text-xs rounded-pill bg-accent text-accent-foreground px-3 py-1.5"
                >
                  + блюдо
                </button>
              </div>
            )}

            {cat_items.length === 0 ? (
              <div className="rounded-card border-2 border-dashed border-neutral-200 py-8 text-center text-xs text-neutral-400">
                перетащи напиток сюда
              </div>
            ) : (
              <div className="grid grid-cols-2 min-[1024px]:grid-cols-4 gap-2 gap-y-5">
                {cat_items.map((item) => (
                  <div key={item.id} className="min-w-0">
                    {createElement(AdminDishCard, {
                      item,
                      category,
                      is_dragging: dragging?.id === item.id && dragging?.category === category,
                      is_drop_target:
                        over_item?.id === item.id &&
                        over_item?.category === category &&
                        dragging?.id !== item.id,
                      on_drag_start: (id, cat) => {
                        set_dragging({ id, category: cat });
                        set_over_category(cat);
                      },
                      on_drag_over: (id, cat) => {
                        if (over_item?.id !== id || over_item?.category !== cat) {
                          set_over_item({ id, category: cat });
                        }
                        if (over_category !== cat) set_over_category(cat);
                      },
                      on_drop: handle_drop_on_item,
                      on_drag_end: clear_drag,
                      on_item_click,
                      on_update_item,
                      on_delete_item,
                    })}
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
        );
      })}
    </div>
  );
}
