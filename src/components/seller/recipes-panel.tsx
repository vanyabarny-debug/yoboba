'use client';

import { createElement, useEffect, useMemo, useState } from 'react';
import {
  apply_published_menu_store,
  get_menu_store,
  guest_visible_categories,
  guest_visible_items,
  normalize_menu_item_images,
  subscribe_menu_store,
} from '@/lib/menu-store';
import { item_in_category } from '@/lib/menu-item-categories';
import { category_tile_meta_pos } from '@/lib/category-icons';
import { board_tile_grid, tile_grid } from '@/lib/seller-tile-grid';
import { usePageSwipe } from '@/lib/use-page-swipe';
import { combo_composition_text, get_combo_config, is_combo_item } from '@/lib/combo';
import menu_image from '@/components/menu-image';
import { FLOATING_CLOSE_BTN_CLASS } from '@/lib/drawer-ui';
import type { cook_step_view, public_recipe } from '@/lib/finance/prep-steps';
import type { menu_item } from '@/lib/types';

type props = {
  on_nav_depth?: (inside: boolean) => void;
};

function steps_word(n: number) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'шаг';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'шага';
  return 'шагов';
}

function size_list(recipe: public_recipe | undefined) {
  if (!recipe) return [];
  return Object.values(recipe.sizes).sort((a, b) => a.volume - b.volume || a.key.localeCompare(b.key));
}

function default_size(recipe: public_recipe | undefined) {
  const sizes = size_list(recipe);
  return sizes.find((s) => s.key === '500') ?? sizes[0] ?? null;
}

function step_count(recipe: public_recipe | undefined) {
  return default_size(recipe)?.steps.length ?? 0;
}

function PrepHowTo({ make }: { make: NonNullable<cook_step_view['make']> }) {
  const [open, set_open] = useState(false);
  return (
    <div className="mt-1">
      <button
        type="button"
        className="text-xs text-[#8a5a32] hover:text-[#3d342c]"
        onClick={() => set_open((value) => !value)}
      >
        {open ? 'скрыть' : 'как делать'}
      </button>
      {open ? (
        <ul className="mt-1 space-y-1">
          {make.map((row) => (
            <li key={row.id} className="flex items-baseline justify-between gap-3 text-sm text-[#5c5148]">
              <span className="min-w-0">
                {row.hint ? `${row.hint} · ` : ''}
                {row.title}
              </span>
              {row.qty_label ? (
                <span className="shrink-0 tabular-nums text-[#3d342c]">{row.qty_label}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default function RecipesPanel({ on_nav_depth }: props) {
  const [items, set_items] = useState<menu_item[]>([]);
  const [categories, set_categories] = useState<string[]>([]);
  const [recipes, set_recipes] = useState<public_recipe[] | null>(null);
  const [load_error, set_load_error] = useState('');
  const [step, set_step] = useState<'categories' | 'products'>('categories');
  const [category, set_category] = useState('');
  const [selected, set_selected] = useState<menu_item | null>(null);
  const [size_key, set_size_key] = useState<string | null>(null);

  useEffect(() => {
    on_nav_depth?.(step === 'products' || selected != null);
  }, [step, selected, on_nav_depth]);

  useEffect(() => {
    function apply(store: ReturnType<typeof get_menu_store>) {
      const available = guest_visible_items(normalize_menu_item_images(store.items));
      set_items(available);
      set_categories(guest_visible_categories(store.categories, available));
    }
    apply(get_menu_store());
    const unsub = subscribe_menu_store(() => apply(get_menu_store()));
    void fetch('/api/menu', { cache: 'no-store' })
      .then((r) => r.json())
      .then((body: { store?: ReturnType<typeof get_menu_store> | null }) => {
        if (!body.store?.items?.length) return;
        const synced = apply_published_menu_store(body.store);
        apply(synced ?? body.store);
      })
      .catch(() => {});
    return unsub;
  }, []);

  useEffect(() => {
    let stop = false;
    void fetch('/api/seller/recipes', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (res) => {
        const body = (await res.json()) as { recipes?: public_recipe[]; error?: string };
        if (!res.ok) throw new Error(body.error || 'не удалось загрузить рецепты');
        if (!stop) {
          set_recipes(body.recipes ?? []);
          set_load_error('');
        }
      })
      .catch((e: unknown) => {
        if (stop) return;
        set_recipes([]);
        set_load_error(e instanceof Error ? e.message : 'не удалось загрузить рецепты');
      });
    return () => {
      stop = true;
    };
  }, []);

  const by_menu = useMemo(() => {
    const map = new Map<string, public_recipe>();
    for (const recipe of recipes ?? []) map.set(recipe.menu_id, recipe);
    return map;
  }, [recipes]);

  const filtered = useMemo(() => {
    if (!category) return [];
    return items.filter((item) => item_in_category(item, category));
  }, [items, category]);

  const { viewport_ref, page_style, width: board_w, height: board_h } = usePageSwipe({
    index: 0,
    count: 1,
    enabled: step === 'products' && !selected,
    on_index: () => {},
    on_edge_back: () => {
      set_step('categories');
      set_category('');
    },
  });

  function open_category(next: string) {
    set_category(next);
    set_step('products');
  }

  function back_to_categories() {
    set_step('categories');
    set_category('');
    set_selected(null);
  }

  function open_item(item: menu_item) {
    const recipe = by_menu.get(item.id);
    const size = default_size(recipe);
    set_size_key(size?.key ?? null);
    set_selected(item);
  }

  function open_linked(item: menu_item) {
    const next = categories.find((c) => item_in_category(item, c)) ?? item.category;
    set_category(next);
    set_step('products');
    open_item(item);
  }

  const cat_meta = category ? category_tile_meta_pos(category) : null;
  const sheet = selected ? (
    <RecipeSheet
      item={selected}
      recipe={by_menu.get(selected.id)}
      loaded={recipes != null}
      size_key={size_key}
      catalog={items}
      on_size={set_size_key}
      on_open_item={open_linked}
      on_close={() => set_selected(null)}
    />
  ) : null;

  if (step === 'categories') {
    const { cols, rows } = tile_grid(Math.max(1, categories.length));
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col gap-2 overflow-hidden">
        <div
          className="grid min-h-0 flex-1 gap-2 overflow-hidden"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          }}
        >
          {categories.map((c) => {
            const meta = category_tile_meta_pos(c);
            const in_cat = items.filter((item) => item_in_category(item, c));
            const filled = in_cat.filter((item) => step_count(by_menu.get(item.id)) > 0).length;
            return (
              <button
                key={c}
                type="button"
                onClick={() => open_category(c)}
                className="flex h-full min-h-0 flex-col items-center justify-center gap-1.5 overflow-hidden rounded-2xl border px-2 py-2 transition active:brightness-95"
                style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.fg }}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/70 sm:h-11 sm:w-11">
                  {meta.icon({ className: 'h-5 w-5 sm:h-6 sm:w-6 shrink-0' })}
                </span>
                <span className="line-clamp-2 px-1 text-center text-[11px] font-semibold capitalize leading-snug sm:text-xs">
                  {meta.label}
                </span>
                <span className="text-[10px] font-medium tabular-nums opacity-70">
                  {recipes == null ? '…' : `${filled} из ${in_cat.length}`}
                </span>
              </button>
            );
          })}
        </div>
        <p className="shrink-0 py-1 text-center text-xs font-medium text-[#8a5a32]">
          {load_error || 'рецепты всех позиций'}
        </p>
        {sheet}
      </div>
    );
  }

  const { cols: prod_cols, rows: prod_rows } = board_tile_grid(
    filtered.length || 1,
    Math.max(0, board_w - 8),
    Math.max(0, board_h - 48)
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-2 overflow-hidden">
      <div ref={viewport_ref} className="relative min-h-0 flex-1 overflow-hidden touch-pan-y">
        <div className="flex h-full min-h-0 flex-col gap-2" style={page_style(0)}>
          <div className="flex shrink-0 items-center gap-2 px-0.5">
            <button
              type="button"
              onClick={back_to_categories}
              className="rounded-full border border-[#e7d3c0] bg-[#fffaf6] px-3 py-1.5 text-xs text-[#6b5344]"
            >
              разделы
            </button>
            <h2 className="min-w-0 flex-1 truncate text-sm font-semibold capitalize text-[#3d342c]">
              {category}
            </h2>
            <span className="shrink-0 text-[11px] tabular-nums text-[#8a5a32]">{filtered.length}</span>
          </div>
          <div
            className="grid min-h-0 flex-1 gap-2 overflow-hidden"
            style={{
              gridTemplateColumns: `repeat(${prod_cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${prod_rows}, minmax(0, 1fr))`,
            }}
          >
            {filtered.map((item) => {
              const n = step_count(by_menu.get(item.id));
              const combo = is_combo_item(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => open_item(item)}
                  className="flex h-full min-h-0 flex-col items-stretch justify-between gap-1 overflow-hidden rounded-2xl border border-[#efe2d4] bg-[#fffaf6] px-2 py-2 text-left transition active:bg-[#fff3e8]"
                  style={{ boxShadow: `inset 3px 0 0 ${cat_meta?.fg ?? '#c45e1a'}` }}
                >
                  <div className="relative mx-auto flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
                    {createElement(menu_image, {
                      item,
                      className: 'h-full w-full max-h-full opacity-90',
                      variant: 'fill',
                      fit: 'contain',
                    })}
                  </div>
                  <div className="shrink-0 space-y-0.5">
                    <span className="block line-clamp-2 text-[11px] font-medium leading-snug text-[#3d342c] sm:text-xs">
                      {item.name}
                    </span>
                    <span className="block text-xs font-semibold tabular-nums text-[#8a5a32]">
                      {recipes == null
                        ? '…'
                        : n > 0
                          ? `${n} ${steps_word(n)}`
                          : combo
                            ? 'напитки внутри'
                            : 'нет рецепта'}
                    </span>
                  </div>
                </button>
              );
            })}
            {filtered.length === 0 ? (
              <p className="col-span-full self-center text-center text-sm text-[#a08b7a]">в разделе пока пусто</p>
            ) : null}
          </div>
        </div>
      </div>
      {sheet}
    </div>
  );
}

function RecipeSheet({
  item,
  recipe,
  loaded,
  size_key,
  catalog,
  on_size,
  on_open_item,
  on_close,
}: {
  item: menu_item;
  recipe: public_recipe | undefined;
  loaded: boolean;
  size_key: string | null;
  catalog: menu_item[];
  on_size: (key: string) => void;
  on_open_item: (item: menu_item) => void;
  on_close: () => void;
}) {
  const sizes = size_list(recipe);
  const size = sizes.find((s) => s.key === size_key) ?? default_size(recipe);
  const steps = size?.steps ?? [];
  const combo = is_combo_item(item) && steps.length === 0;
  const cfg = combo ? get_combo_config(item) : null;
  const includes = (cfg?.includes ?? [])
    .map((row) => catalog.find((entry) => entry.id === row.menu_id))
    .filter((entry): entry is menu_item => Boolean(entry));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button type="button" aria-label="закрыть" className="absolute inset-0 bg-black/40" onClick={on_close} />
      <div className="relative w-full max-w-md">
        <button type="button" onClick={on_close} className={FLOATING_CLOSE_BTN_CLASS} aria-label="закрыть">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>
        <div
          className="relative flex w-full flex-col overflow-hidden rounded-t-3xl bg-[#fffaf6] shadow-xl sm:rounded-3xl"
          style={{
            maxHeight: 'min(92dvh, calc(100dvh - var(--safe-top) - var(--safe-bottom) - 1rem))',
          }}
        >
          <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[#eadccf] sm:hidden" />
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 pb-4 pt-3">
            <div className="flex shrink-0 items-center gap-3">
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-white">
                {createElement(menu_image, {
                  item,
                  className: 'h-full w-full',
                  variant: 'fill',
                  fit: 'contain',
                })}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#c45e1a]">рецепт</p>
                <h3 className="line-clamp-2 text-lg font-bold leading-tight text-[#3d342c]">{item.name}</h3>
              </div>
            </div>

            {sizes.length > 1 ? (
              <div className="flex shrink-0 flex-wrap gap-2">
                {sizes.map((row) => {
                  const on = row.key === size?.key;
                  return (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() => on_size(row.key)}
                      className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${
                        on
                          ? 'border-[#3d342c] bg-[#3d342c] text-[#fffaf6]'
                          : 'border-[#eadccf] bg-white text-[#5c5148]'
                      }`}
                    >
                      {row.label || `${row.volume} мл`}
                    </button>
                  );
                })}
              </div>
            ) : size ? (
              <p className="shrink-0 text-sm font-semibold text-[#5c5148]">{size.label || `${size.volume} мл`}</p>
            ) : null}

            <div className="min-h-0 flex-1 overflow-y-auto">
              {!loaded ? (
                <p className="py-6 text-center text-sm text-[#a08b7a]">загружаю рецепт…</p>
              ) : steps.length ? (
                <ol className="divide-y divide-[#f0e4d8]">
                  {steps.map((s, index) => (
                    <li key={s.id} className="flex items-start gap-3 py-3">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#fff1e3] text-[11px] font-semibold tabular-nums text-[#c45e1a]">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        {s.hint ? (
                          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#c45e1a]">{s.hint}</p>
                        ) : null}
                        <p className="font-medium leading-snug text-[#3d342c]">{s.title}</p>
                        {s.when ? (
                          <p className="mt-0.5 text-[11px] text-[#8a5a32]">
                            {s.when === 'hot' ? 'горячий' : 'холодный'}
                          </p>
                        ) : null}
                        {s.make?.length ? <PrepHowTo make={s.make} /> : null}
                      </div>
                      {s.qty_label ? (
                        <p className="shrink-0 text-base font-semibold tabular-nums text-[#3d342c]">{s.qty_label}</p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : combo && cfg ? (
                <div className="py-2">
                  <p className="text-sm leading-snug text-[#5c5148]">
                    свой рецепт не хранится. рецепты у напитков, которые в него входят.
                  </p>
                  <p className="mt-2 text-sm font-medium text-[#3d342c]">{combo_composition_text(cfg, catalog)}</p>
                  {includes.length ? (
                    <ul className="mt-3 space-y-1">
                      {includes.map((drink) => (
                        <li key={drink.id}>
                          <button
                            type="button"
                            onClick={() => on_open_item(drink)}
                            className="w-full rounded-2xl bg-white px-3 py-2.5 text-left text-sm font-medium text-[#3d342c]"
                          >
                            {drink.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-[#a08b7a]">рецепт ещё не заполнен</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
