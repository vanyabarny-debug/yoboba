import { expand_items_for_stock } from '@/lib/combo';
import { ingredients_from_steps } from '@/lib/finance/prep-steps';
import { ttk_preset_for } from '@/lib/finance/ttk-presets';
import type { menu_item } from '@/lib/types';
import {
  bind_spot,
  cost_per_base_unit,
  default_materials,
  effective_card_size,
  material_cost,
  material_is_free,
  material_is_infinite,
  size_key_for_item,
  type finance_state,
  type material,
  type order_stock_item,
  type tech_card,
} from '@/lib/finance/model';

export type staff_cost_input = {
  menu_id: string;
  name?: string;
  volume?: string;
  price?: number;
  combo_components?: order_stock_item['combo_components'];
};

function sibling_ids(menu_id: string) {
  const id = String(menu_id || '').trim();
  if (!id) return [] as string[];
  if (id.endsWith('-led')) return [id, id.slice(0, -4)];
  return [id, `${id}-led`];
}

function fold_name(raw: string) {
  return String(raw || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/со льдом|холодн(ый|ая|ое)|горяч(ий|ая|ее)/g, '')
    .replace(/\d+\s*мл/g, '')
    .replace(/[«»"']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function size_has_ingredients(card: tech_card) {
  return Object.values(card.sizes || {}).some(
    (size) => size && Object.keys(size.ingredients || {}).length > 0
  );
}

function fill_from_ttk(state: finance_state, card: tech_card): tech_card {
  if (size_has_ingredients(card)) return card;
  const preset = ttk_preset_for(card);
  if (!preset?.steps?.length) return card;
  const { ingredients, packaging } = ingredients_from_steps(preset.steps, state.materials);
  if (!Object.keys(ingredients).length) return card;
  const prev = card.sizes['500'] || Object.values(card.sizes)[0];
  return {
    ...card,
    sizes: {
      ...card.sizes,
      '500': {
        volume: 500,
        ingredients,
        packaging: Object.keys(packaging).length ? packaging : { ...(prev?.packaging || {}) },
      },
    },
  };
}

function stub_card(menu_id: string, name?: string): tech_card {
  return {
    id: `tc_${menu_id || 'item'}`,
    name: name || menu_id,
    menu_item_id: menu_id,
    sizes: {},
  };
}

export function find_tech_card(
  state: Pick<finance_state, 'techCards'>,
  menu_id: string,
  name?: string
): tech_card | null {
  const cards = state.techCards ?? [];
  const by_id = sibling_ids(menu_id).flatMap((id) => cards.filter((c) => c.menu_item_id === id));
  const needle = fold_name(name || '');
  const named = needle
    ? cards.filter((c) => {
        const n = fold_name(c.name || '');
        return n && (n.includes(needle) || needle.includes(n));
      })
    : [];
  const hits = [...by_id, ...named];
  return hits.find(size_has_ingredients) ?? hits[0] ?? null;
}

function resolve_card(state: finance_state, menu_id: string, name?: string): tech_card | null {
  const found = find_tech_card(state, menu_id, name);
  const candidates = [
    found,
    stub_card(menu_id, name),
    ...sibling_ids(menu_id).map((id) => stub_card(id, name)),
  ].filter(Boolean) as tech_card[];
  for (const card of candidates) {
    const filled = fill_from_ttk(state, card);
    if (size_has_ingredients(filled)) return filled;
  }
  return found ? fill_from_ttk(state, found) : null;
}

function catalog_material(state: finance_state, material_id: string): material | undefined {
  const live = state.materials.find((m) => m.id === material_id);
  const fallback = default_materials.find((m) => m.id === material_id);
  if (live && live.costPerUnit > 0) return live;
  if (fallback && fallback.costPerUnit > 0) {
    return live ? { ...live, costPerUnit: fallback.costPerUnit, unit: fallback.unit } : fallback;
  }
  return live ?? fallback;
}

/** рубли за граммы: сначала FIFO/станция, иначе цена карточки сырья или каталога */
function listed_money(state: finance_state, material_id: string, qty: number) {
  if (!(qty > 0)) return 0;
  const live = material_cost(state, material_id, qty);
  if (live > 0) return live;
  const mat = catalog_material(state, material_id);
  if (!mat || material_is_free(mat) || material_is_infinite(mat)) return 0;
  return cost_per_base_unit(mat) * qty;
}

function card_cost_rub(state: finance_state, card: tech_card, size_key: string) {
  const size = effective_card_size(card, size_key, state.materials);
  if (!size) return 0;
  let total = 0;
  for (const [id, q] of Object.entries(size.ingredients)) total += listed_money(state, id, q);
  for (const [id, q] of Object.entries(size.packaging)) total += listed_money(state, id, q);
  return total;
}

export function staff_unit_cost(
  state: finance_state,
  line: staff_cost_input,
  menu: menu_item[]
): number {
  const menu_by_id = new Map(menu.map((m) => [m.id, m]));
  const parts = expand_items_for_stock(
    [
      {
        menu_id: line.menu_id,
        name: line.name || menu_by_id.get(line.menu_id)?.name || 'напиток',
        price: Number(line.price) || 0,
        quantity: 1,
        ...(line.volume ? { volume: line.volume } : {}),
        ...(line.combo_components?.length ? { combo_components: line.combo_components } : {}),
      },
    ],
    menu
  );

  let total = 0;
  for (const part of parts) {
    const card = resolve_card(state, part.menu_id, part.name);
    if (!card) continue;
    const key = size_key_for_item(card, {
      volume: part.volume,
      name: part.name,
      menu_item: menu_by_id.get(part.menu_id),
    });
    total += card_cost_rub(state, card, key) * Math.max(1, part.quantity || 1);
  }
  if (!(total > 0)) return 0;
  return Math.max(1, Math.round(total));
}

export function staff_unit_costs(
  state: finance_state,
  lines: staff_cost_input[],
  menu: menu_item[],
  spotId?: string | null
): number[] {
  const view = bind_spot(state, spotId);
  return lines.map((line) => staff_unit_cost(view, line, menu));
}
