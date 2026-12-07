import type { menu_item } from '@/lib/types';
import { item_categories } from '@/lib/menu-item-categories';

export const menu_hide_reasons = [
  { id: 'ended', label: 'закончился' },
  { id: 'no_ingredient', label: 'нет ингредиента' },
  { id: 'equipment', label: 'не работает оборудование' },
  { id: 'not_ready', label: 'не успели приготовить' },
  { id: 'quality', label: 'качество / брак' },
  { id: 'other', label: 'другое' },
] as const;

export type menu_hide_reason_id = (typeof menu_hide_reasons)[number]['id'];

export type cashier_menu_row = {
  id: string;
  name: string;
  category: string;
  categories: string[];
  visible: boolean;
  reason: string | null;
  reason_label: string | null;
  note: string | null;
  hidden_at: string | null;
  hidden_by: string | null;
};

const reason_ids = new Set<string>(menu_hide_reasons.map((row) => row.id));

export function is_menu_hide_reason(value: string): value is menu_hide_reason_id {
  return reason_ids.has(value);
}

export function menu_hide_reason_label(id: string | null | undefined): string | null {
  if (!id) return null;
  return menu_hide_reasons.find((row) => row.id === id)?.label ?? null;
}

export function cashier_menu_row(item: menu_item): cashier_menu_row {
  const cats = item_categories(item);
  const reason = item.hidden_reason?.trim() || null;
  return {
    id: item.id,
    name: item.name,
    category: item.category,
    categories: cats,
    visible: item.is_available !== false && item.archived !== true,
    reason,
    reason_label: menu_hide_reason_label(reason),
    note: item.hidden_note?.trim() || null,
    hidden_at: item.hidden_at || null,
    hidden_by: item.hidden_by?.trim() || null,
  };
}

export function cashier_menu_items(items: menu_item[]): menu_item[] {
  return items.filter((item) => item.archived !== true);
}
