import type { menu_item } from '@/lib/types';
import {
  effective_card_size,
  materials_with_preps,
  type finance_state,
} from '@/lib/finance/model';
import { cook_steps_view, resolved_prep_steps_for_volume } from '@/lib/finance/prep-steps';

/** состав для сайта и дизайнера — те же шаги, что касса показывает в рецепте */
export function recipe_compositions(state: finance_state): Map<string, string> {
  const materials = materials_with_preps(state);
  const out = new Map<string, string>();
  for (const card of state.techCards) {
    const menu_id = card.menu_item_id;
    if (!menu_id) continue;
    const key = card.sizes['500']
      ? '500'
      : Object.keys(card.sizes).sort((a, b) => (Number(a) || 0) - (Number(b) || 0))[0];
    if (!key) continue;
    const size = effective_card_size(card, key, materials);
    const steps = resolved_prep_steps_for_volume(card, key, materials, size);
    const names: string[] = [];
    const seen = new Set<string>();
    for (const step of cook_steps_view(steps, materials)) {
      if (step.locked || !(step.qty && step.qty > 0)) continue;
      const title = step.title.trim();
      const norm = title.toLowerCase();
      if (!title || seen.has(norm)) continue;
      seen.add(norm);
      names.push(title);
    }
    if (names.length) out.set(menu_id, names.join(', '));
  }
  return out;
}

export function with_recipe_compositions(items: menu_item[], state: finance_state): menu_item[] {
  const map = recipe_compositions(state);
  if (!map.size) return items;
  return items.map((item) => {
    const composition = map.get(item.id);
    return composition ? { ...item, composition } : item;
  });
}
