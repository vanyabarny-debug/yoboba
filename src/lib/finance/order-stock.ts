import { read_published_menu } from '@/lib/menu-catalog-server';
import { upgrade_menu_store } from '@/lib/menu-store';
import {
  apply_order_consumption,
  bind_spot,
  commit_spot,
  consumption_for_items,
  format_stock_shortages,
  order_stock_shortages,
  prep_guard_material_ids,
  resolve_stock_spot,
  reverse_order_consumption,
  type finance_state,
  type order_stock_item,
  type stock_shortage,
} from '@/lib/finance/model';
import {
  expire_stale_prep,
  marinade_order_block,
  normalize_prep_stations,
  prep_station_id_for_material,
} from '@/lib/finance/prep-stations';
import { mutate_finance_state, read_finance_state } from '@/lib/finance/finance-server';
import type { menu_item } from '@/lib/types';

export type stock_shortage_row = stock_shortage & { stationId: string | null };

/** магазин: prep не блокирует заказ, кассиру уходит предупреждение */
export type stock_check_mode = 'strict' | 'soft_prep';

function enrich_shortages(
  state: Parameters<typeof prep_station_id_for_material>[0],
  rows: stock_shortage[]
): stock_shortage_row[] {
  return rows.map((s) => ({
    ...s,
    stationId: prep_station_id_for_material(state, s.materialId),
  }));
}

/** протухший чай и вчерашняя тапиока уходят со склада до проверки заказа */
export async function commit_prep_expiry(spotId?: string | null) {
  const spot = resolve_stock_spot(spotId);
  try {
    await mutate_finance_state((full) => {
      const view = bind_spot(full, spot);
      const next = expire_stale_prep(view);
      if (next === view) return { state: null, value: null };
      return { state: commit_spot(full, spot, next), value: null };
    });
  } catch (e) {
    console.error('commit_prep_expiry', e instanceof Error ? e.message : e);
  }
}

async function load_menu(): Promise<menu_item[]> {
  return upgrade_menu_store(await read_published_menu()).items;
}

function marinade_stop(
  state: finance_state,
  items: order_stock_item[],
  menu: menu_item[]
): { error: string; shortages: stock_shortage_row[] } | null {
  const block = marinade_order_block(state, consumption_for_items(state, items, menu));
  if (!block) return null;
  const station = normalize_station(state, block.stationId);
  return {
    error: block.error,
    shortages: station
      ? [
          {
            materialId: station.cookedMaterialId,
            name: station.label,
            need: 0,
            have: 0,
            stationId: station.id,
          },
        ]
      : [],
  };
}

function normalize_station(state: finance_state, stationId: string) {
  return normalize_prep_stations(state.prepStations).find((s) => s.id === stationId) ?? null;
}

function is_prep_shortage(state: finance_state, row: stock_shortage_row) {
  if (row.stationId) return true;
  if (prep_guard_material_ids(state).has(row.materialId)) return true;
  // даже если станция выключена / id кастомный — тапиока и чаи не блокируют магазин
  return /tapioca|tea_black|tea_jasmine/i.test(row.materialId || '');
}

function split_shortages(state: finance_state, rows: stock_shortage_row[], mode: stock_check_mode) {
  if (mode !== 'soft_prep') return { hard: rows, soft: [] as stock_shortage_row[] };
  const hard: stock_shortage_row[] = [];
  const soft: stock_shortage_row[] = [];
  for (const row of rows) {
    if (is_prep_shortage(state, row)) soft.push(row);
    else hard.push(row);
  }
  return { hard, soft };
}

/** текст кассиру: у точки нет сваренной основы под заказ из магазина */
export function format_prep_cashier_alerts(
  state: finance_state,
  shortages: stock_shortage_row[]
): string[] {
  if (!shortages.length) return [];
  const stations = normalize_prep_stations(state.prepStations);
  const by_station = new Map<string, stock_shortage_row>();
  for (const row of shortages) {
    const stationId =
      row.stationId ||
      prep_station_id_for_material(state, row.materialId) ||
      (row.materialId.includes('tapioca') ? 'tapioca' : null);
    if (!stationId) {
      by_station.set(row.materialId, row);
      continue;
    }
    const prev = by_station.get(stationId);
    if (!prev || row.need > prev.need) by_station.set(stationId, { ...row, stationId });
  }
  const out: string[] = [];
  for (const [key, row] of by_station) {
    const station = stations.find((s) => s.id === key || s.cookedMaterialId === row.materialId);
    if (station?.id === 'tapioca' || row.materialId.includes('tapioca')) {
      out.push(
        'внимание: тапиоки на точке нет под этот заказ — позвоните гостю уточнить или варите (около часа)'
      );
      continue;
    }
    if (station?.kind === 'pot' || /tea_/i.test(row.materialId)) {
      const label = station?.label || row.name;
      out.push(`внимание: нет «${label}» под заказ из магазина — позвоните гостю или заварите заранее`);
      continue;
    }
    out.push(`внимание: не хватает «${row.name}» под заказ из магазина — уточните у гостя`);
  }
  return out;
}

/** проверка до создания/правки заказа — без списания */
export async function assert_order_stock(opts: {
  items: order_stock_item[];
  /** при правке заказа: сначала «вернуть» его прошлый расход */
  releaseOrderId?: string;
  spotId?: string | null;
  /** soft_prep — заказ из магазина: без тапиоки/чая не блокируем */
  mode?: stock_check_mode;
}): Promise<
  | { ok: true; prep_warnings: stock_shortage_row[] }
  | { ok: false; error: string; shortages: stock_shortage_row[] }
> {
  if (!opts.items.length) return { ok: true, prep_warnings: [] };
  const mode = opts.mode ?? 'strict';
  try {
    if (mode === 'soft_prep') {
      // магазин не ждёт очередь склада: списание просрочки идёт фоном
      void commit_prep_expiry(opts.spotId);
    } else {
      await commit_prep_expiry(opts.spotId);
    }
    const [full, menu] = await Promise.all([read_finance_state(), load_menu()]);
    const state = bind_spot(full, opts.spotId);
    const blocked = marinade_stop(state, opts.items, menu);
    if (blocked) {
      if (mode === 'soft_prep') {
        const shortages = enrich_shortages(
          state,
          order_stock_shortages(state, opts.items, menu, {
            releaseOrderId: opts.releaseOrderId,
          })
        );
        const { hard, soft } = split_shortages(state, shortages, mode);
        const soft_all = [...blocked.shortages, ...soft];
        if (hard.length) {
          return { ok: false, error: format_stock_shortages(state, hard), shortages: hard };
        }
        return { ok: true, prep_warnings: soft_all };
      }
      return { ok: false, error: blocked.error, shortages: blocked.shortages };
    }
    const shortages = enrich_shortages(
      state,
      order_stock_shortages(state, opts.items, menu, {
        releaseOrderId: opts.releaseOrderId,
      })
    );
    const { hard, soft } = split_shortages(state, shortages, mode);
    if (hard.length) {
      return { ok: false, error: format_stock_shortages(state, hard), shortages: hard };
    }
    if (mode === 'strict' && soft.length) {
      return { ok: false, error: format_stock_shortages(state, soft), shortages: soft };
    }
    return { ok: true, prep_warnings: soft };
  } catch (e) {
    console.error('assert_order_stock', e instanceof Error ? e.message : e);
    // магазин: сбой склада не должен ронять заказ гостя
    if (mode === 'soft_prep') return { ok: true, prep_warnings: [] };
    return { ok: false, error: 'не удалось проверить склад', shortages: [] };
  }
}

export async function record_order_stock(opts: {
  orderId: string;
  items: order_stock_item[];
  kind?: 'sale' | 'staff';
  date?: string;
  spotId?: string | null;
  mode?: stock_check_mode;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!opts.orderId || !opts.items.length) return { ok: true };
  const mode = opts.mode ?? 'strict';
  try {
    if (mode === 'soft_prep') void commit_prep_expiry(opts.spotId);
    else await commit_prep_expiry(opts.spotId);
    const menu = await load_menu();
    const spot = resolve_stock_spot(opts.spotId);
    return await mutate_finance_state<{ ok: true } | { ok: false; error: string }>((full) => {
      const state = bind_spot(full, spot);
      const blocked = marinade_stop(state, opts.items, menu);
      if (blocked && mode !== 'soft_prep') {
        return { state: null, value: { ok: false as const, error: blocked.error } };
      }
      const shortages = enrich_shortages(
        state,
        order_stock_shortages(state, opts.items, menu, {
          releaseOrderId: opts.orderId,
        })
      );
      const { hard } = split_shortages(state, shortages, mode);
      const block = mode === 'soft_prep' ? hard : shortages;
      if (block.length) {
        const error = format_stock_shortages(state, block);
        console.error('record_order_stock blocked', opts.orderId, error);
        return { state: null, value: { ok: false as const, error } };
      }
      return {
        state: commit_spot(
          full,
          spot,
          apply_order_consumption(state, {
            orderId: opts.orderId,
            items: opts.items,
            kind: opts.kind,
            date: opts.date,
            menu,
          })
        ),
        value: { ok: true as const },
      };
    });
  } catch (e) {
    console.error('record_order_stock', opts.orderId, e instanceof Error ? e.message : e);
    return { ok: false, error: 'не удалось списать со склада' };
  }
}

export async function release_order_stock(orderId: string) {
  if (!orderId) return;
  try {
    const removed = await mutate_finance_state((state) => {
      const next = reverse_order_consumption(state, orderId);
      const n = state.stockMovements.length - next.stockMovements.length;
      if (!n) return { state: null, value: 0 };
      return { state: next, value: n };
    });
    if (!removed) {
      // повтор через мгновение — списание могло ещё писаться после создания заказа
      await new Promise((r) => setTimeout(r, 400));
      await mutate_finance_state((state) => {
        const next = reverse_order_consumption(state, orderId);
        if (next.stockMovements.length === state.stockMovements.length) {
          return { state: null, value: undefined };
        }
        return { state: next, value: undefined };
      });
    }
  } catch (e) {
    console.error('release_order_stock', orderId, e instanceof Error ? e.message : e);
  }
}

/** снять старый расход заказа и записать новый одним сохранением */
export async function replace_order_stock(opts: {
  orderId: string;
  items: order_stock_item[];
  keep: boolean;
  kind?: 'sale' | 'staff';
  date?: string;
  spotId?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!opts.orderId) return { ok: true };
  try {
    await commit_prep_expiry(opts.spotId);
    const menu = opts.keep ? await load_menu() : [];
    const spot = resolve_stock_spot(opts.spotId);
    return await mutate_finance_state<{ ok: true } | { ok: false; error: string }>((state) => {
      const released = reverse_order_consumption(state, opts.orderId);
      if (!opts.keep || !opts.items.length) {
        const changed = released.stockMovements.length !== state.stockMovements.length;
        return { state: changed ? released : null, value: { ok: true as const } };
      }
      const view = bind_spot(released, spot);
      const blocked = marinade_stop(view, opts.items, menu);
      if (blocked) return { state: null, value: { ok: false as const, error: blocked.error } };
      const shortages = order_stock_shortages(view, opts.items, menu);
      if (shortages.length) {
        return {
          state: null,
          value: { ok: false as const, error: format_stock_shortages(view, shortages) },
        };
      }
      return {
        state: commit_spot(
          released,
          spot,
          apply_order_consumption(view, {
            orderId: opts.orderId,
            items: opts.items,
            kind: opts.kind,
            date: opts.date,
            menu,
          })
        ),
        value: { ok: true as const },
      };
    });
  } catch (e) {
    console.error('replace_order_stock', opts.orderId, e instanceof Error ? e.message : e);
    return { ok: false, error: 'не удалось обновить склад' };
  }
}
