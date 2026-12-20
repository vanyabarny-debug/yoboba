/**
 * финансовая модель точки (портирована из Bubble Manager) + склад.
 * структура состояния совместима с бэкапом bubble_manager_backup_*.json,
 * поэтому старые файлы импортируются без потерь.
 */
import type { menu_item, seller_schedule } from '@/lib/types';
import { expand_items_for_stock } from '@/lib/combo';
import { CHEESE_CAP_G, CHEESE_CAP_MILK_G, CHEESE_CAP_MILK_ID, find_cheese_cap_prep } from '@/lib/cheese-cap';
import { seller_month_pay } from '@/lib/staff-schedule';
import { get_item_volumes } from '@/lib/product-details';

export const FINANCE_STATE_VERSION = 11;

export type plan_horizon = 3 | 6 | 12;
export type plan_strategy_id = 'launch' | 'conservative' | 'balanced' | 'growth' | 'custom';

export type plan_reinvest_split = {
  marketing: number;
  equipment: number;
  stock: number;
  reserve: number;
};

/** цель и стратегия роста для вкладки «план» */
export type business_plan = {
  horizonMonths: plan_horizon;
  /** целевая чистая прибыль точки, ₽/мес */
  monthlyNetTarget: number;
  strategyId: plan_strategy_id;
  /** доля чистой в развитие (0–100); 0 = всё себе, реинвест не обязателен */
  reinvestPct: number;
  reinvestSplit: plan_reinvest_split;
  /** ожидаемый рост трафика, %/мес */
  trafficGrowthPct: number;
  /** ожидаемый рост среднего чека, %/мес */
  ticketGrowthPct: number;
  /** наклон микса к маржинальным SKU, 0–15 */
  mixTiltPct: number;
  /**
   * Сколько стаканов/день реально можете при нормальной узнаваемости/рекламе.
   * 0 = только факт: ёмкость от среднего шт/день за прошедшие дни × средний чек.
   */
  assumedCupsPerDay: number;
};

export type plan_metric_id =
  | 'revenue'
  | 'orders'
  | 'cups'
  | 'avg_check'
  | 'avg_cups_per_order'
  | 'net_profit'
  | 'unique_customers'
  | 'returned_customers_30d'
  | 'returned_customers_30d_rate'
  | 'writeoffs_sum'
  | 'taro_cups'
  | 'mango_marakuya_cups'
  | 'combos'
  | 'promo_taro_20_orders'
  | 'promo_taro_20_customers'
  | 'promo_taro_20_customers_with_3_plus_orders';

export type plan_metric_format = 'rub' | 'number' | 'percent';

export type plan_metric_target = {
  id: plan_metric_id;
  label: string;
  value: number;
  format: plan_metric_format;
  lowerIsBetter?: boolean;
};

export type plan_fantasy = {
  mode: 'model' | 'manual';
  traffic: number;
  conversionPct: number;
  avgCheck: number;
  avgCupsPerOrder: number;
  cogsPct: number;
  rent: number;
  payroll: number;
  otherFixed: number;
  marketing: number;
  equipment: number;
  writeoffs: number;
  taxPct: number;
  uniqueCustomers: number;
  returnedCustomers30d: number;
  taroCups: number;
  mangoMarakuyaCups: number;
  combos: number;
  promoTaro20Orders: number;
  promoTaro20Customers: number;
  promoTaro20CustomersWith3PlusOrders: number;
};

export type approved_business_plan = {
  id: string;
  month: string;
  spotId?: string;
  title: string;
  source: 'model' | 'manual';
  createdAt: string;
  metrics: plan_metric_target[];
};

export const DEFAULT_REINVEST_SPLIT: plan_reinvest_split = {
  marketing: 40,
  equipment: 25,
  stock: 20,
  reserve: 15,
};

export function default_business_plan(): business_plan {
  return {
    horizonMonths: 6,
    monthlyNetTarget: 0,
    strategyId: 'launch',
    reinvestPct: 15,
    reinvestSplit: { marketing: 70, equipment: 10, stock: 10, reserve: 10 },
    trafficGrowthPct: 5,
    ticketGrowthPct: 1,
    mixTiltPct: 5,
    assumedCupsPerDay: 0,
  };
}

export function default_plan_fantasy(): plan_fantasy {
  return {
    mode: 'model',
    traffic: 0,
    conversionPct: 0,
    avgCheck: 0,
    avgCupsPerOrder: 1,
    cogsPct: 30,
    rent: 0,
    payroll: 0,
    otherFixed: 0,
    marketing: 0,
    equipment: 0,
    writeoffs: 0,
    taxPct: 0,
    uniqueCustomers: 0,
    returnedCustomers30d: 0,
    taroCups: 0,
    mangoMarakuyaCups: 0,
    combos: 0,
    promoTaro20Orders: 0,
    promoTaro20Customers: 0,
    promoTaro20CustomersWith3PlusOrders: 0,
  };
}

export const DEFAULT_PLAN_KPIS: plan_metric_id[] = ['revenue', 'orders', 'cups', 'avg_check', 'net_profit'];

/** id категории склада (сырьё / упаковка / свои) */
export type material_category = string;

export type stock_category = { id: string; name: string; color: string };

/** метки как в Finder: цветная точка у файла */
export const FINDER_LABEL_COLORS = [
  '#FF3B30',
  '#FF9500',
  '#FFCC00',
  '#34C759',
  '#007AFF',
  '#5856D6',
  '#AF52DE',
  '#FF2D55',
  '#8E8E93',
] as const;

export const default_stock_categories: stock_category[] = [
  { id: 'conc', name: 'концентраты', color: '#FF2D55' },
  { id: 'syrups', name: 'сиропы', color: '#AF52DE' },
  { id: 'toppings', name: 'топинги', color: '#FF9500' },
  { id: 'liquids', name: 'жидкости', color: '#5AC8FA' },
  { id: 'mixes', name: 'смеси', color: '#FFCC00' },
  { id: 'prep', name: 'заготовки', color: '#34C759' },
  { id: 'packaging', name: 'упаковка', color: '#007AFF' },
  { id: 'retail', name: 'готовая продукция', color: '#8E8E93' },
];

const STOCK_SHELF_IDS = new Set(default_stock_categories.map((c) => c.id));

export function merge_stock_categories(existing: stock_category[]): stock_category[] {
  const by_id = new Map(existing.map((c) => [c.id, c]));
  const out: stock_category[] = default_stock_categories.map((d) => ({ ...d }));
  for (const [id, row] of by_id) {
    if (STOCK_SHELF_IDS.has(id) || id === 'dry' || id === 'raw') continue;
    out.push(row);
  }
  return out;
}

const STATION_PREP_IDS = new Set(['tapioca', 'tea_black', 'tea_jasmine']);

/** сваренная тапиока и заваренный чай — это заготовка, не сухая смесь */
export function is_station_prep(m: { id: string; name?: string }) {
  if (STATION_PREP_IDS.has(m.id)) return true;
  const n = (m.name || '').toLowerCase().replace(/ё/g, 'е');
  if (/сух/.test(n)) return false;
  return /заварен|сварен/.test(n);
}

/** стаканы, крышки, плёнка, трубочки — всегда штуки, не граммы и не килограммы */
export function material_is_piece_pack(m: { id?: string; name?: string; category?: string }) {
  const cat = (m.category || '').toLowerCase();
  if (cat === 'packaging' || cat === 'retail') return true;
  const id = (m.id || '').toLowerCase();
  const n = (m.name || '').toLowerCase().replace(/ё/g, 'е');
  if (id === 'lid' || id === 'film' || id === 'straw' || id.startsWith('cup_')) return true;
  return /стакан|крышк|пленк|трубоч/.test(n);
}

/** полка по названию. упаковка и готовая еда остаются отдельными: это не ингредиент напитка. */
export function classify_material(m: { id: string; name?: string }): string {
  const id = m.id.toLowerCase();
  const n = (m.name || '').toLowerCase().replace(/ё/g, 'е');
  const pack_id = id === 'lid' || id === 'film' || id === 'straw' || id.startsWith('cup_');
  if (/стакан|крышк|пленк|трубоч|упаков/.test(n) || pack_id) return 'packaging';
  if (/моти|макарун/.test(n) || id === 'mochi' || id === 'macaroon') return 'retail';
  if (id.startsWith('batch_') || is_station_prep(m)) return 'prep';
  if (/сироп/.test(n) || id.startsWith('syrup_') || id === 'honey') return 'syrups';
  if (
    /концентрат|пюре|экстракт|сок/.test(n) ||
    id.startsWith('conc_') ||
    id.startsWith('puree_') ||
    id.startsWith('juice_') ||
    id === 'menthol'
  ) {
    return 'conc';
  }
  if (
    /джус|желе|болл|топинг|топпинг|тапиок|заморож|ната де/.test(n) ||
    id.startsWith('jb_') ||
    id.startsWith('jelly_') ||
    id.startsWith('topping_') ||
    id === 'tapioca_dry'
  ) {
    return 'toppings';
  }
  const liquid_id =
    id === 'milk' ||
    id === 'cream' ||
    id === 'soda' ||
    id === 'condensed' ||
    id === 'water' ||
    id === 'ice' ||
    id === 'rose_water';
  if (/молоко|сливк|вода|лед|газир|моцарел|творож/.test(n) || liquid_id) return 'liquids';
  return 'mixes';
}

/** уже выбранную полку не трогаем. пустую и старые id раскладываем по названию.
 *  сваренное и заваренное всегда остаётся заготовкой — иначе чай уезжает в смеси и его не видно в рецепте. */
export function stock_category_for(m: { id: string; name: string; category?: string }): string {
  if (is_station_prep(m)) return 'prep';
  const chosen = m.category?.trim() || '';
  if (chosen && STOCK_SHELF_IDS.has(chosen)) return chosen;
  return classify_material(m);
}
export type material_unit = 'g' | 'kg' | 'ml' | 'L' | 'pcs';

export type material = {
  id: string;
  name: string;
  category: material_category;
  unit: material_unit;
  /**
   * фолбэк за единицу (`unit`), если у остатка нет поставки с суммой
   * (старт учёта, пустой склад). живые рубли лежат на партиях поставок.
   */
  costPerUnit: number;
  /** минимальный остаток в базовых единицах (г / мл / шт) — ниже него подсвечиваем */
  minStock?: number;
  /**
   * вес тары в единицах взвешивания инвентаризации:
   * граммы для сыпучего, литры для жидкостей. штуки без тары.
   */
  tareWeight?: number;
};

/** шаг готовки для кассира: понятное имя, сколько класть, короткая подсказка */
export type prep_step = {
  id: string;
  title: string;
  hint?: string;
  materialId?: string;
  /** в базовых единицах материала (г / мл / шт); 0 — действие без граммовки */
  qty: number;
  /** как показать количество, если это не граммы склада: «9 капель» */
  qty_label?: string;
  /** шаг только для холодной или только для горячей подачи */
  when?: 'cold' | 'hot';
};

export type tech_card_size = {
  volume: number;
  /** ингредиенты: material_id → количество в базовых единицах (г / мл / шт) */
  ingredients: Record<string, number>;
  packaging: Record<string, number>;
  /** @deprecated этапы теперь на tech_card.steps */
  steps?: prep_step[];
  /** если true — 650 мл правится отдельно; иначе всегда от 500 мл × 1,3 */
  manual?: boolean;
};

/** сохранённые поля ТТК (разделы 4–6) — заполняются пресетом или вручную перед копированием */
export type tech_card_ttk = {
  appearance: string;
  color: string;
  taste: string;
  consistency: string;
  serveTemp?: string;
  storage: string;
  nutrition: Record<string, { protein: string; fat: string; carbs: string; energy: string }>;
};

export type tech_card = {
  id: string;
  name: string;
  /** позиция меню сайта, к которой привязана техкарта */
  menu_item_id?: string | null;
  /** можно заказать холодным — иконка в меню и выбор у гостя */
  cold?: boolean;
  /** можно заказать горячим */
  hot?: boolean;
  /** этапы готовки общие для всех объёмов; граммовка — для базового (обычно 500 мл) */
  steps?: prep_step[];
  /** поля ТТК для копирования документа */
  ttk?: tech_card_ttk;
  /** ключи размеров: только объём в мл ('500', '650') */
  sizes: Record<string, tech_card_size>;
};

export type opex_category = {
  id: string;
  name: string;
  /** число месяца, когда ждём оплату; без поля — платёж не планируется */
  payDay?: number;
  /** YYYY-MM, с какого месяца ждём оплату — старые месяцы не висят долгом */
  payFrom?: string;
};

export type equipment = {
  id: string;
  name: string;
  price: number;
  months: number;
  /** YYYY-MM первого месяца амортизации; без поля — амортизируется в каждом месяце модели */
  from?: string;
  /** операция покупки в журнале — удаляется вместе с ней */
  txId?: string;
};

export type sales_cell = { price: number; qty: number };

export type transaction_edit = {
  at: string;
  actorId: string;
  actorName: string;
  text: string;
};

export type transaction = {
  id: string;
  day: number;
  type: 'expense' | 'income';
  /** material | capex | investment | other_income | other_expense | collection | <opex category id> */
  category: string;
  amount: number;
  description: string;
  materialId?: string;
  /** количество в единицах закупки материала (`material.unit`) */
  quantity?: number;
  /** когда операция была по времени, ISO; без поля — полдень этого дня */
  at?: string;
  channel?: 'cash' | 'card';
  actorId?: string;
  actorName?: string;
  createdAt?: string;
  spotId?: string;
  edits?: transaction_edit[];
  /** YYYY-MM, за какой месяц оплата постоянной статьи; операция лежит в этом месяце, даже если платили в другом */
  forMonth?: string;
  /** id строки ФОТ месяца, которую закрывает эта выплата */
  payrollLine?: string;
  /** поставка со склада без суммы или даты — ждёт подтверждения в операциях, в кассу ещё не входит */
  pending?: receipt_gap;
};

export type receipt_gap = 'sum' | 'date' | 'both';

/** тип выплаты персоналу */
export type payroll_kind = 'salary' | 'advance' | 'bonus' | 'one_time' | 'other';

export const PAYROLL_KINDS: { id: payroll_kind; label: string }[] = [
  { id: 'salary', label: 'зп' },
  { id: 'advance', label: 'аванс' },
  { id: 'bonus', label: 'премия' },
  { id: 'one_time', label: 'разовая' },
  { id: 'other', label: 'прочее' },
];

export function payroll_kind_label(kind?: payroll_kind | string) {
  return PAYROLL_KINDS.find((k) => k.id === kind)?.label ?? 'зп';
}

function parse_payroll_kind(raw: unknown): payroll_kind {
  const s = String(raw || '');
  return PAYROLL_KINDS.some((k) => k.id === s) ? (s as payroll_kind) : 'salary';
}

/** строка ФОТ: выплата сотруднику за месяц */
export type payroll_line = {
  id: string;
  /** связь с сотрудником из персонала; без id — свободная строка */
  sellerId?: string;
  name: string;
  /** сумма на руки, ₽ */
  amount: number;
  /** если true — сверху считается НДФЛ от этой суммы */
  withNdfl: boolean;
  /** зп / аванс / премия / разовая / прочее */
  kind?: payroll_kind;
  /** комментарий к выплате */
  note?: string;
  /** выплата подтверждена операцией: сумма — факт, карточка сотрудника её не переписывает */
  paidTx?: string;
};

function payroll_paid_of(l: { paidTx?: unknown }) {
  return typeof l.paidTx === 'string' && l.paidTx ? { paidTx: l.paidTx.slice(0, 80) } : {};
}

export type month_data = {
  /** YYYY-MM */
  month: string;
  sales: Record<string, Record<string, sales_cell>>;
  retailSales?: Record<string, sales_cell>;
  opex: Record<string, number>;
  /** разбивка ФОТ по людям; сумма синхронизируется в opex.salary* */
  payroll?: payroll_line[];
  cashFlow?: { inflowInvestments: number; outflowCapex: number };
  transactions?: transaction[];
};

export type stock_movement_type = 'in' | 'out' | 'writeoff' | 'adjust' | 'sale' | 'staff';

export type stock_actor_role = 'admin' | 'seller';

export type stock_actor = {
  id: string;
  name: string;
  role: stock_actor_role;
};

export type stock_audit_action =
  | 'adjust'
  | 'inventory'
  | 'writeoff'
  | 'receipt'
  | 'delete_movement'
  | 'prep';

export type stock_audit_entry = {
  id: string;
  at: string;
  actorId: string;
  actorName: string;
  actorRole: stock_actor_role;
  action: stock_audit_action;
  materialId?: string;
  materialName?: string;
  qtyBefore?: number;
  qtyAfter?: number;
  note?: string;
  movementId?: string;
  /** точка. пусто — только Кимры, старые записи до разделения складов */
  spotId?: string;
};

export type stock_movement = {
  id: string;
  /** ISO дата */
  date: string;
  type: stock_movement_type;
  materialId: string;
  /** количество в базовых единицах (г / мл / шт); для adjust — новый остаток */
  qty: number;
  /**
   * деньги движения, ₽ — фиксируются в момент записи.
   * поступление: сумма накладной; sale/staff/writeoff: себестоимость по цене на тот день.
   * без total отчёты падают на текущую цену материала (наследие).
   */
  total?: number;
  note?: string;
  /** связанная операция закупки */
  transactionId?: string;
  /** заказ, из которого списан расход (sale / staff) */
  orderId?: string;
  actorId?: string;
  actorName?: string;
  actorRole?: stock_actor_role;
  /** точка. пусто — только Кимры, старые записи до разделения складов */
  spotId?: string;
};

export type order_stock_item = {
  menu_id: string;
  name: string;
  price: number;
  quantity: number;
  volume?: string;
  kind?: 'sale' | 'staff';
  combo_components?: {
    menu_id: string;
    name: string;
    volume?: string;
    quantity?: number;
  }[];
  /** положено по факту на всю строку, г — меньше техкарты, когда в чане не хватило */
  prep_grams?: Record<string, number>;
  /** доп сырных шапок на один стакан */
  cheese_cap?: number;
};

export type stock_guard_settings = {
  /** блокировать заказ без тапиоки / чая (сваренного и сухого) */
  prep: boolean;
  /** блокировать по всем ингредиентам техкарты (молоко, сиропы, стаканы…) */
  all: boolean;
};

export const DEFAULT_STOCK_GUARD: stock_guard_settings = { prep: true, all: false };

/** материалы «варка/заваривание» — всегда под галочкой prep */
export const PREP_GUARD_MATERIAL_IDS = [
  'tapioca',
  'tapioca_dry',
  'tea_black',
  'tea_black_dry',
  'tea_jasmine',
  'tea_jasmine_dry',
] as const;

export function normalize_stock_guard(raw: unknown): stock_guard_settings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STOCK_GUARD };
  const o = raw as Partial<stock_guard_settings>;
  return {
    prep: o.prep === false ? false : true,
    all: o.all === true,
  };
}

export function stock_guard_of(state: Pick<finance_state, 'stockGuard'>): stock_guard_settings {
  return normalize_stock_guard(state.stockGuard);
}

/** рецепт заготовки. ингредиенты — только складские позиции, в базовых единицах, на весь выход */
export type prep_recipe = {
  id: string;
  name: string;
  /** грамм готовой заготовки, которые даёт этот рецепт */
  yieldG: number;
  ingredients: Record<string, number>;
  /** как собрать заготовку. кассир видит это свёрнутым внутри шага напитка */
  steps?: prep_step[];
  /** цвет банки на кассе */
  color?: string;
  /** сколько часов партия годна после готовки; нет — срок не считаем */
  shelfHours?: number;
};

export function is_prep_recipe_id(id: string) {
  return id.startsWith('batch_');
}

/**
 * живая партия заготовки на точке. сама заготовка на складе не лежит:
 * сырьё списывается по заказам через рецепт, а партия только показывает, сколько осталось в контейнере.
 * уровень = baseG минус граммы заготовки в заказах после baseAt.
 */
export type prep_batch = {
  recipeId: string;
  spotId?: string;
  /** когда приготовили текущую партию */
  startedAt: string;
  /** граммы в контейнере на момент baseAt */
  baseG: number;
  baseAt: string;
  /** 100% шкалы — сколько было сразу после готовки / доготовки */
  fullG: number;
};

/** сколько граммов заготовки ушло в заказ — чтобы уровень партии падал и возвращался при отмене */
export type prep_usage = {
  orderId: string;
  recipeId: string;
  grams: number;
  date: string;
  spotId?: string;
};

export function prep_as_material(p: prep_recipe): material {
  return {
    id: p.id,
    name: p.name.trim() || 'заготовка',
    category: 'prep',
    unit: 'g',
    costPerUnit: 0,
  };
}

/** складские позиции плюс заготовки — для рецепта, этапов и названия в техкарте */
export function materials_with_preps(state: Pick<finance_state, 'materials' | 'prepRecipes'>): material[] {
  const extra = (state.prepRecipes ?? [])
    .filter((p) => p.id && !state.materials.some((m) => m.id === p.id))
    .map(prep_as_material);
  return extra.length ? [...state.materials, ...extra] : state.materials;
}

export type finance_state = {
  version: number;
  materials: material[];
  techCards: tech_card[];
  opexCategories: opex_category[];
  stockCategories: stock_category[];
  /** один раз разложили старые полки на концентраты / сиропы / топинги / жидкости / смеси / заготовки */
  stockShelvesMigrated?: boolean;
  equipments: equipment[];
  monthsData: month_data[];
  stockMovements: stock_movement[];
  /** id техкарт и позиций меню, которые удалили — дефолты из кода их не возвращают */
  removedTechCardIds?: string[];
  /** id ингредиентов, которые удалили — дефолты из кода их не возвращают */
  removedMaterialIds?: string[];
  /** id удалённых операций и движений склада — старая вкладка их не вернёт */
  removedTxIds?: string[];
  removedMovementIds?: string[];
  /** журнал «кто / что / когда» — дублируется в supabase.stock_audit */
  stockAudit?: stock_audit_entry[];
  /** станции варки тапиоки / заваривания чая — расход и выход правит кассир */
  prepStations?: import('@/lib/finance/prep-stations').prep_station[];
  /** кастрюли по точкам. у Кимр живая кастрюля по-прежнему в prepStations */
  prepBySpot?: Record<string, import('@/lib/finance/prep-stations').prep_station[]>;
  /**
   * заготовка: рецепт из нескольких ингредиентов на `yieldG` грамм готового.
   * в напитке указывается, сколько грамм заготовки кладут — сырьё списывается само.
   */
  prepRecipes: prep_recipe[];
  /** партии заготовок по точкам: сколько осталось в контейнере */
  prepBatches?: prep_batch[];
  /** граммы заготовок в заказах после последней отметки партии */
  prepUsage?: prep_usage[];
  /** один раз перенесли старый остаток на сухие SKU */
  prepStockMigrated?: boolean;
  /**
   * блокировка заказа при нехватке сырья.
   * prep — тапиока/чаи (вкл. по умолчанию); all — вся техкарта (выкл. по умолчанию).
   */
  stockGuard?: stock_guard_settings;
  /** ISO время последней полной инвентаризации; нет — склад считается неподтверждённым */
  stockCountedAt?: string | null;
  /** инвентаризация по точкам. Кимры ещё читают stockCountedAt */
  stockCountedAtBySpot?: Record<string, string>;
  /**
   * с этого момента считаются потрачено / реализовано / потеряно.
   * инвентаризация на этой отметке — стартовый остаток, не закупка и не потеря.
   * ставится один раз и не сдвигается следующими инвентаризациями.
   */
  stockBooksFrom?: string | null;
  /** старые минусы до старта учёта сняты один раз и больше не возвращаются сами */
  stockDebtCleared?: boolean;
  /** ставка налога, % — смысл зависит от taxRegime */
  taxRate: number;
  /** НДФЛ с ФОТ «на руки», % */
  ndflRate: number;
  /** режим налогообложения */
  taxRegime: tax_regime;
  /** патент: фикс в месяц, ₽ */
  taxPatentMonthly: number;
  /** страховые взносы (ОПС/ОМС/ВНиМ), % от ФОТ «на руки»; на АУСН = 0 */
  insuranceRate: number;
  /** фикс. взнос на травматизм ₽/мес (на АУСН при наличии сотрудников), иначе 0 */
  injuryMonthly?: number;
  /** комиссия эквайринга, % от безналичной выручки */
  acquiringRate?: number;
  /** произвольные налоги/взносы — только для режима custom (другие страны и т.п.) */
  customTaxes?: custom_tax_line[];
  /** цель чистой и стратегия роста (вкладка «план») */
  businessPlan?: business_plan;
  /** черновик сценария для вкладки «план»: ручная фантазия или модель */
  planFantasy?: plan_fantasy;
  /** утверждённые планы по месяцам и точкам */
  approvedPlans?: approved_business_plan[];
  /** метрики, которые нужно держать в верхних KPI дашборда */
  planKpis?: plan_metric_id[];
}

export type tax_regime = 'ausn_income' | 'ausn_profit' | 'usn_income' | 'usn_profit' | 'patent' | 'custom';

export type tax_kind = 'income' | 'profit' | 'patent' | 'custom';

/** база произвольного налога в custom-режиме */
export type custom_tax_basis = 'revenue' | 'profit' | 'payroll' | 'fixed';

export type custom_tax_line = {
  id: string;
  name: string;
  basis: custom_tax_basis;
  /** % или ₽/мес при basis=fixed */
  value: number;
};

export const CUSTOM_TAX_BASIS: { id: custom_tax_basis; label: string }[] = [
  { id: 'revenue', label: '% с выручки' },
  { id: 'profit', label: '% с прибыли' },
  { id: 'payroll', label: '% с ФОТ' },
  { id: 'fixed', label: 'фикс ₽/мес' },
];

/** травматизм на АУСН 2026: 2 959 ₽/год (пост. Правительства № 1729) */
export const AUSN_INJURY_YEARLY = 2959;
export const AUSN_INJURY_MONTHLY = Math.round(AUSN_INJURY_YEARLY / 12); // 247

export type tax_regime_meta = {
  id: tax_regime;
  label: string;
  hint: string;
  kind: tax_kind;
  rate: number;
  insurance_rate: number;
  /** показывать поле страховых взносов % */
  show_insurance: boolean;
  /** показывать травматизм */
  show_injury: boolean;
  injury_monthly: number;
  /** показывать НДФЛ (РФ) */
  show_ndfl: boolean;
  /** минимальный налог, % с доходов — для «доходы − расходы» */
  min_rate?: number;
};

export const TAX_REGIMES: tax_regime_meta[] = [
  {
    id: 'ausn_income',
    label: 'аусн «доходы»',
    hint: 'налог 8% с доходов',
    kind: 'income',
    rate: 8,
    insurance_rate: 0,
    show_insurance: false,
    show_injury: true,
    injury_monthly: AUSN_INJURY_MONTHLY,
    show_ndfl: true,
  },
  {
    id: 'ausn_profit',
    label: 'аусн «доходы − расходы»',
    hint: 'налог 20% с прибыли · мин. 3% с доходов',
    kind: 'profit',
    rate: 20,
    insurance_rate: 0,
    show_insurance: false,
    show_injury: true,
    injury_monthly: AUSN_INJURY_MONTHLY,
    show_ndfl: true,
    min_rate: 3,
  },
  {
    id: 'usn_income',
    label: 'усн «доходы»',
    hint: 'налог 6% с доходов · уменьшается на взносы',
    kind: 'income',
    rate: 6,
    insurance_rate: 30,
    show_insurance: true,
    show_injury: false,
    injury_monthly: 0,
    show_ndfl: true,
  },
  {
    id: 'usn_profit',
    label: 'усн «доходы − расходы»',
    hint: 'налог 15% с прибыли · мин. 1% с доходов',
    kind: 'profit',
    rate: 15,
    insurance_rate: 30,
    show_insurance: true,
    show_injury: false,
    injury_monthly: 0,
    show_ndfl: true,
    min_rate: 1,
  },
  {
    id: 'patent',
    label: 'патент (ПСН)',
    hint: 'стоимость патента задаёте сами (по региону)',
    kind: 'patent',
    rate: 0,
    insurance_rate: 30,
    show_insurance: true,
    show_injury: false,
    injury_monthly: 0,
    show_ndfl: true,
  },
  {
    id: 'custom',
    label: 'свой / другая страна',
    hint: 'любые налоги: % с выручки, прибыли, ФОТ или фикс',
    kind: 'custom',
    rate: 0,
    insurance_rate: 0,
    show_insurance: false,
    show_injury: false,
    injury_monthly: 0,
    show_ndfl: false,
  },
];

export function tax_regime_of(state: Pick<finance_state, 'taxRegime'>): tax_regime_meta {
  return TAX_REGIMES.find((r) => r.id === state.taxRegime) ?? TAX_REGIMES[0];
}

export function tax_label(state: Pick<finance_state, 'taxRegime' | 'taxRate' | 'customTaxes'>): string {
  const r = tax_regime_of(state);
  if (r.id === 'custom') {
    const names = (state.customTaxes ?? [])
      .filter((t) => t.basis !== 'payroll' && (Number(t.value) || 0) > 0)
      .map((t) => t.name.trim())
      .filter(Boolean);
    if (names.length === 1) return names[0]!;
    if (names.length > 1) return 'налоги';
    return 'налоги';
  }
  if (r.kind === 'patent') return 'патент';
  if (r.kind === 'profit') return `налог ${r.rate}% с прибыли`;
  return `налог ${r.rate}% с выручки`;
}

export function default_custom_taxes(): custom_tax_line[] {
  return [
    { id: new_id('ctx'), name: 'sales tax', basis: 'revenue', value: 0 },
    { id: new_id('ctx'), name: 'payroll tax', basis: 'payroll', value: 0 },
  ];
}

/** применить режим: ставки по закону РФ; custom — свои строки */
export function apply_tax_regime(state: finance_state, id: tax_regime): finance_state {
  const next = TAX_REGIMES.find((r) => r.id === id) ?? TAX_REGIMES[0];
  if (next.id === 'custom') {
    return {
      ...state,
      taxRegime: 'custom',
      taxRate: 0,
      insuranceRate: 0,
      injuryMonthly: 0,
      ndflRate: 0,
      customTaxes: state.customTaxes?.length ? state.customTaxes : default_custom_taxes(),
    };
  }
  return {
    ...state,
    taxRegime: next.id,
    taxRate: next.rate,
    insuranceRate: next.show_insurance ? next.insurance_rate : 0,
    injuryMonthly: next.show_injury ? next.injury_monthly : 0,
    ndflRate: state.ndflRate > 0 ? state.ndflRate : 13,
  };
}

export function injury_monthly_of(state: Pick<finance_state, 'taxRegime' | 'injuryMonthly'>) {
  const r = tax_regime_of(state);
  if (!r.show_injury) return 0;
  return Math.max(0, Math.round(Number(state.injuryMonthly ?? r.injury_monthly) || 0));
}

export function custom_taxes_of(state: Pick<finance_state, 'customTaxes'>): custom_tax_line[] {
  return Array.isArray(state.customTaxes) ? state.customTaxes : [];
}

/** сумма custom-налогов с выручки/прибыли/фикса */
export function custom_business_tax(
  lines: custom_tax_line[],
  revenue: number,
  deductible: number
): number {
  let sum = 0;
  for (const t of lines) {
    const v = Math.max(0, Number(t.value) || 0);
    if (t.basis === 'revenue') sum += revenue * (v / 100);
    else if (t.basis === 'profit') sum += Math.max(0, revenue - deductible) * (v / 100);
    else if (t.basis === 'fixed') sum += v;
  }
  return Math.max(0, sum);
}

/** % с ФОТ из custom-строк (сумма ставок) */
export function custom_payroll_rate(lines: custom_tax_line[]): number {
  return lines
    .filter((t) => t.basis === 'payroll')
    .reduce((s, t) => s + Math.max(0, Number(t.value) || 0), 0);
}

export function is_salary_opex(id: string) {
  return id.toLowerCase().includes('salary');
}

export function salary_opex_id(state: Pick<finance_state, 'opexCategories'>) {
  return state.opexCategories.find((c) => is_salary_opex(c.id))?.id ?? 'salary';
}

export function other_opex_sum(opex: Record<string, number> | undefined) {
  let s = 0;
  for (const [id, val] of Object.entries(opex ?? {})) {
    if (is_salary_opex(id)) continue;
    s += Number(val) || 0;
  }
  return s;
}

/** месяц-донор постоянных расходов (аренда/свет…): ближайший ≤ month с суммой > 0, иначе любой заполненный */
export function find_opex_donor(state: finance_state, month: string): month_data | null {
  const filled = state.monthsData
    .filter((m) => other_opex_sum(m.opex) > 0)
    .sort((a, b) => a.month.localeCompare(b.month));
  if (!filled.length) return null;
  return [...filled].reverse().find((m) => m.month <= month) ?? filled[filled.length - 1];
}

/**
 * Opex месяца: ФОТ свой; постоянные — из месяца, иначе наследуем из донора
 * (чтобы прошлый месяц не был «пустым», если модель заполнена в текущем).
 */
export function resolve_month_opex(state: finance_state, month: string): Record<string, number> {
  const md = state.monthsData.find((m) => m.month === month);
  const own: Record<string, number> = { ...(md?.opex ?? {}) };
  for (const c of state.opexCategories) {
    if (own[c.id] == null) own[c.id] = 0;
  }
  if (other_opex_sum(own) > 0) return own;
  const donor = find_opex_donor(state, month);
  if (!donor || donor.month === month) return own;
  const merged = { ...own };
  for (const [id, val] of Object.entries(donor.opex ?? {})) {
    if (is_salary_opex(id)) continue;
    merged[id] = Number(val) || 0;
  }
  return merged;
}

/** проставить унаследованные постоянные во все пустые месяцы */
export function backfill_opex_months(state: finance_state): finance_state {
  const donor = find_opex_donor(state, '9999-12');
  if (!donor) return state;
  let changed = false;
  const monthsData = state.monthsData.map((m) => {
    if (other_opex_sum(m.opex) > 0) return m;
    const next_opex = { ...m.opex };
    let touched = false;
    for (const [id, val] of Object.entries(donor.opex ?? {})) {
      if (is_salary_opex(id)) continue;
      const v = Number(val) || 0;
      if (!(v > 0)) continue;
      if (Number(next_opex[id]) > 0) continue;
      next_opex[id] = v;
      touched = true;
    }
    if (!touched) return m;
    changed = true;
    return { ...m, opex: next_opex };
  });
  return changed ? { ...state, monthsData } : state;
}

export function ndfl_from_net(salary: number, ndfl_rate: number) {
  const r = Math.min(99, Math.max(0, ndfl_rate));
  if (r >= 100) return 0;
  return salary * (r / (100 - r));
}

export function insurance_from_net(salary: number, insurance_rate: number) {
  return Math.max(0, salary) * (Math.max(0, insurance_rate) / 100);
}

export function payroll_totals(
  lines: payroll_line[],
  ndfl_rate: number,
  insurance_rate = 0
): { net: number; taxable: number; ndfl: number; insurance: number } {
  let net = 0;
  let taxable = 0;
  for (const line of lines) {
    const a = Math.max(0, Math.round(Number(line.amount) || 0));
    net += a;
    if (line.withNdfl) taxable += a;
  }
  return {
    net,
    taxable,
    ndfl: ndfl_from_net(taxable, ndfl_rate),
    insurance: insurance_from_net(taxable, insurance_rate),
  };
}

function payroll_rates_of(
  state: Pick<finance_state, 'ndflRate' | 'insuranceRate' | 'taxRegime' | 'customTaxes'>
) {
  const r = tax_regime_of(state);
  if (r.id === 'custom') {
    return { ndfl_rate: 0, insurance_rate: custom_payroll_rate(custom_taxes_of(state)) };
  }
  return {
    ndfl_rate: r.show_ndfl ? Math.max(0, Number(state.ndflRate) || 0) : 0,
    insurance_rate: r.show_insurance ? Math.max(0, Number(state.insuranceRate) || 0) : 0,
  };
}

/** ФОТ месяца: из payroll, иначе одна строка из opex.salary */
export function resolve_month_payroll(
  state: Pick<finance_state, 'opexCategories' | 'ndflRate' | 'insuranceRate' | 'taxRegime' | 'customTaxes'>,
  m: month_data
): { lines: payroll_line[]; net: number; taxable: number; ndfl: number; insurance: number } {
  const { ndfl_rate, insurance_rate } = payroll_rates_of(state);
  const raw = Array.isArray(m.payroll)
    ? m.payroll
        .filter((l) => l && typeof l === 'object')
        .map((l): payroll_line => ({
          id: String(l.id || l.sellerId || new_id('pay')),
          ...(l.sellerId ? { sellerId: String(l.sellerId) } : {}),
          name: String(l.name || 'сотрудник').trim() || 'сотрудник',
          amount: Math.max(0, Math.round(Number(l.amount) || 0)),
          withNdfl: Boolean(l.withNdfl),
          kind: parse_payroll_kind(l.kind),
          ...(l.note ? { note: String(l.note).trim().slice(0, 200) } : {}),
          ...payroll_paid_of(l),
        }))
    : [];
  if (raw.length) {
    return { lines: raw, ...payroll_totals(raw, ndfl_rate, insurance_rate) };
  }
  let salary = 0;
  for (const [id, val] of Object.entries(m.opex ?? {})) {
    if (is_salary_opex(id)) salary += Number(val) || 0;
  }
  const lines: payroll_line[] =
    salary > 0
      ? [{ id: 'payroll_all', name: 'ФОТ', amount: Math.round(salary), withNdfl: true, kind: 'salary' }]
      : [];
  return { lines, ...payroll_totals(lines, ndfl_rate, insurance_rate) };
}

/** записать разбивку ФОТ и синхронизировать opex.salary */
export function set_month_payroll(
  state: finance_state,
  month: string,
  lines: payroll_line[]
): finance_state {
  const cleaned = lines
    .map(
      (l): payroll_line => ({
        id: String(l.id || l.sellerId || new_id('pay')),
        ...(l.sellerId ? { sellerId: String(l.sellerId) } : {}),
        name: String(l.name || '').trim() || 'сотрудник',
        amount: Math.max(0, Math.round(Number(l.amount) || 0)),
        withNdfl: Boolean(l.withNdfl),
        kind: parse_payroll_kind(l.kind),
        ...(String(l.note || '').trim()
          ? { note: String(l.note).trim().slice(0, 200) }
          : {}),
        ...payroll_paid_of(l),
      })
    )
    .filter((l) => l.name || l.amount > 0 || l.sellerId);
  const net = payroll_totals(cleaned, state.ndflRate, state.insuranceRate).net;
  const sid = salary_opex_id(state);
  const cats = state.opexCategories.some((c) => c.id === sid)
    ? state.opexCategories
    : [...state.opexCategories, { id: sid, name: 'зарплатный фонд (ФОТ)' }];
  return update_month({ ...state, opexCategories: cats }, month, (m) => ({
    ...m,
    payroll: cleaned,
    opex: { ...m.opex, [sid]: net },
  }));
}

type seller_pay_source = {
  id: string;
  name: string;
  role_title?: string;
  is_active?: boolean;
  salary_net?: number;
  with_ndfl?: boolean;
  shift_rate?: number;
  schedule?: seller_schedule | null;
};

function is_legacy_fot_lump(p: payroll_line) {
  if (p.sellerId) return false;
  const name = (p.name || '').trim().toLowerCase();
  return p.id === 'payroll_all' || name === 'фот' || name === 'зарплатный фонд';
}

function seller_pay_label(s: Pick<seller_pay_source, 'name' | 'role_title'>) {
  const role = (s.role_title || '').trim();
  const name = (s.name || '').trim() || 'сотрудник';
  return role ? `${role} ${name}` : name;
}

/** слить ФОТ месяца с актуальным персоналом (база ЗП из карточки сотрудника) */
export function merge_payroll_with_sellers(
  payroll: payroll_line[] | undefined,
  sellers: seller_pay_source[],
  month?: string
): payroll_line[] {
  const active = sellers.filter((s) => s.is_active !== false);
  const stored = Array.isArray(payroll) ? payroll : [];
  const lines: payroll_line[] = [];
  const seen_sellers = new Set<string>();

  // сначала все сохранённые выплаты (у одного человека может быть несколько: аванс + зп + премия)
  for (const p of stored) {
    if (p.sellerId) {
      const seller = active.find((s) => s.id === p.sellerId);
      if (!seller) {
        // уволен — оставляем выплату как есть
        lines.push({
          ...p,
          kind: parse_payroll_kind(p.kind),
        });
        seen_sellers.add(p.sellerId);
        continue;
      }
      // строка «зп» из карточки следует за карточкой; ноль в карточке не затирает введённое вручную
      const card_pay = month && p.id === `pay-${seller.id}` && !p.paidTx ? seller_month_pay(seller, month) : 0;
      lines.push({
        ...p,
        id: p.id || new_id('pay'),
        sellerId: p.sellerId,
        name: seller_pay_label(seller) || p.name,
        kind: parse_payroll_kind(p.kind),
        ...(card_pay > 0
          ? { amount: card_pay, withNdfl: seller.with_ndfl != null ? Boolean(seller.with_ndfl) : true }
          : {}),
      });
      seen_sellers.add(p.sellerId);
      continue;
    }
    if (is_legacy_fot_lump(p) && active.length) continue; // общая строка «ФОТ» → люди из персонала
    lines.push({ ...p, kind: parse_payroll_kind(p.kind) });
  }

  // сотрудники без ни одной выплаты в месяце — одна строка «зп» из карточки (даже с 0 ₽)
  for (const s of active) {
    if (seen_sellers.has(s.id)) continue;
    const amount = month ? seller_month_pay(s, month) : Math.max(0, Math.round(Number(s.salary_net) || 0));
    lines.push({
      id: `pay-${s.id}`,
      sellerId: s.id,
      name: seller_pay_label(s),
      amount,
      withNdfl: s.with_ndfl != null ? Boolean(s.with_ndfl) : amount > 0,
      kind: 'salary',
    });
  }

  return lines;
}

/** Сколько зарплаты можно заложить и сколько чистой при этом останется.
 *  Пул — прибыль до ФОТ. keep — чистая, которую не трогаем.
 *  Без налога остаток пула уходит на руки. С налогом из остатка ещё платится НДФЛ и взносы. */
export function affordable_payroll(input: {
  net_profit: number;
  salary: number;
  ndfl: number;
  insurance: number;
  ndfl_rate: number;
  insurance_rate: number;
  keep?: number;
}) {
  const pool = input.net_profit + input.salary + input.ndfl + input.insurance;
  const keep = Math.min(Math.max(0, input.keep ?? 0), Math.max(0, pool));
  const budget = pool - keep;
  const ndfl_rate = Math.min(99, Math.max(0, input.ndfl_rate));
  const insurance_rate = Math.max(0, input.insurance_rate) / 100;
  const load = ndfl_rate / (100 - ndfl_rate) + insurance_rate;
  const with_tax = load > 0 ? budget / (1 + load) : budget;
  return {
    pool,
    keep,
    without_tax: budget,
    with_tax,
    tax: budget - with_tax,
  };
}

/**
 * налог с продаж за период.
 * «доходы − расходы»: не меньше минимального налога с доходов (1% усн, 3% аусн).
 * усн «доходы»: уменьшается на уплаченные взносы — с работниками не больше чем наполовину.
 */
export function compute_month_tax(
  state: finance_state,
  revenue: number,
  deductible: number,
  opts?: { insurance?: number }
) {
  const r = tax_regime_of(state);
  if (r.id === 'custom') {
    return custom_business_tax(custom_taxes_of(state), revenue, deductible);
  }
  if (r.kind === 'patent') return Math.max(0, Number(state.taxPatentMonthly) || 0);
  const rate = r.rate / 100;
  const base_revenue = Math.max(0, revenue);
  if (r.kind === 'profit') {
    const by_profit = Math.max(0, (revenue - deductible) * rate);
    const minimum = base_revenue * ((r.min_rate ?? 0) / 100);
    return Math.max(by_profit, minimum);
  }
  const full = base_revenue * rate;
  if (r.id === 'usn_income') {
    const insurance = Math.max(0, Number(opts?.insurance) || 0);
    if (insurance > 0) return Math.max(full - insurance, full / 2);
  }
  return full;
}

export const unit_labels: Record<material_unit, string> = {
  g: 'г',
  kg: 'кг',
  ml: 'мл',
  L: 'л',
  pcs: 'шт',
};

export const material_category_labels: Record<string, string> = {
  dry: 'чаи и смеси',
  liquids: 'молоко и жидкости',
  toppings: 'сиропы и топпинги',
  packaging: 'упаковка',
  retail: 'готовая продукция',
  raw: 'сырьё',
};

export function next_finder_color(used: string[]) {
  const taken = new Set(used.map((c) => c.toLowerCase()));
  return FINDER_LABEL_COLORS.find((c) => !taken.has(c.toLowerCase())) ?? FINDER_LABEL_COLORS[used.length % FINDER_LABEL_COLORS.length];
}

/** базовая единица для склада и техкарт */
export function base_unit(unit: material_unit): 'g' | 'ml' | 'pcs' {
  if (unit === 'kg' || unit === 'g') return 'g';
  if (unit === 'L' || unit === 'ml') return 'ml';
  return 'pcs';
}

export function base_unit_label(unit: material_unit) {
  return unit_labels[base_unit(unit)];
}

/** сколько базовых единиц в одной единице закупки */
export function base_per_unit(unit: material_unit) {
  return unit === 'kg' || unit === 'L' ? 1000 : 1;
}

/** вес в граммах. мл и л считаем как воду: 1 мл = 1 г. штуки не переводятся. */
export function to_grams(amount: number, unit: material_unit): number | null {
  if (!(amount > 0) || !Number.isFinite(amount) || unit === 'pcs') return null;
  return amount * base_per_unit(unit);
}

/** цена закупки: для граммов (доли рубля) оставляем 4 знака, иначе 2 */
export function round_cost(price: number) {
  if (!Number.isFinite(price) || price <= 0) return 0;
  const digits = price < 1 ? 4 : 2;
  const factor = 10 ** digits;
  return Math.round(price * factor) / factor;
}

/**
 * партия в единицах закупки материала.
 * вес упаковки в г / кг / мл / л сходится в граммы, затем в единицу карточки (1 мл = 1 г).
 * штуки с весом не смешиваются.
 */
export function receipt_purchase_qty(
  packs: number,
  pack_size: number,
  pack_unit: material_unit,
  material_unit: material_unit,
) {
  if (!(packs > 0) || !(pack_size > 0) || !Number.isFinite(packs) || !Number.isFinite(pack_size)) return 0;
  const pack_pcs = pack_unit === 'pcs';
  const mat_pcs = base_unit(material_unit) === 'pcs';
  if (pack_pcs !== mat_pcs) return 0;
  if (pack_pcs) return packs * pack_size;
  const grams = to_grams(pack_size, pack_unit);
  if (grams == null) return 0;
  return (grams * packs) / base_per_unit(material_unit);
}

/** цена одной базовой единицы (за 1 г / 1 мл / 1 шт). вода и лёд — 0 */
export function cost_per_base_unit(m: material) {
  if (material_is_free(m)) return 0;
  return m.costPerUnit / base_per_unit(m.unit);
}

/** себестоимость движения: зафиксированный total, иначе текущая цена */
export function movement_money(mat: material | undefined, mv: Pick<stock_movement, 'qty' | 'total'>) {
  if (mv.total != null && Number.isFinite(Number(mv.total))) return Number(mv.total);
  if (!mat) return 0;
  return mv.qty * cost_per_base_unit(mat);
}

/** красиво показать количество в базовых единицах */
export function format_base_qty(m: material, qty: number) {
  const b = base_unit(m.unit);
  if (b === 'pcs') return `${Math.round(qty).toLocaleString('ru-RU')} шт`;
  if (Math.abs(qty) >= 1000) {
    return `${(qty / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ${b === 'g' ? 'кг' : 'л'}`;
  }
  return `${Math.round(qty).toLocaleString('ru-RU')} ${b === 'g' ? 'г' : 'мл'}`;
}

export function format_rub(n: number, digits = 0) {
  return `${(Number(n) || 0).toLocaleString('ru-RU', { maximumFractionDigits: digits })} ₽`;
}

export function month_label(month: string) {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
}

export function current_month_id(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function new_id(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/* ------------------------------------------------------------------ */
/* дефолты (из Bubble Manager)                                          */
/* ------------------------------------------------------------------ */

/**
 * позиции, которых нет в карточках склада.
 * вода и лёд сюда не входят: они остаются ингредиентами, но бесплатные и без лимита.
 */
export function is_infinite_stock(id_or_name: string) {
  const s = id_or_name.trim().toLowerCase().replace(/ё/g, 'е');
  // наследие: только явный id снега (если был)
  return s === 'snow';
}

const FREE_STOCK_IDS = new Set(['water', 'ice']);

/** фильтрованная вода и пищевой лёд: в рецепте есть, со склада не списываются и стоят 0 */
export function material_is_free(m: { id: string; name?: string }) {
  if (FREE_STOCK_IDS.has(m.id)) return true;
  const n = (m.name || '').trim().toLowerCase().replace(/ё/g, 'е');
  return n === 'вода (фильтрованная)' || n === 'лед пищевой';
}

export function is_free_stock_id(id: string) {
  return FREE_STOCK_IDS.has(id);
}

export function material_is_infinite(m: { id: string; name: string }) {
  return is_infinite_stock(m.id);
}

/** то же, что material_is_infinite — алиас для склада/API */
export const material_excluded_from_warehouse = material_is_infinite;

export const default_materials: material[] = [
  { id: 'tea_black', name: 'чай чёрный (заваренный)', category: 'prep', unit: 'kg', costPerUnit: 1500, minStock: 400 },
  { id: 'tea_jasmine', name: 'чай зелёный жасмин (заваренный)', category: 'prep', unit: 'kg', costPerUnit: 1600, minStock: 400 },
  { id: 'tea_black_dry', name: 'чай чёрный (сухой лист)', category: 'mixes', unit: 'kg', costPerUnit: 1500, minStock: 400 },
  { id: 'tea_jasmine_dry', name: 'чай жасмин (сухой лист)', category: 'mixes', unit: 'kg', costPerUnit: 1600, minStock: 400 },
  { id: 'matcha', name: 'матча (порошок)', category: 'mixes', unit: 'kg', costPerUnit: 3500, minStock: 200 },
  { id: 'taro_mix', name: 'смесь «таро»', category: 'mixes', unit: 'kg', costPerUnit: 900, minStock: 1000 },
  { id: 'cocoa', name: 'какао-порошок', category: 'mixes', unit: 'kg', costPerUnit: 700, minStock: 500 },
  { id: 'cane_sugar', name: 'сахар тростниковый', category: 'mixes', unit: 'kg', costPerUnit: 120, minStock: 1000 },
  { id: 'spices', name: 'специи (масала)', category: 'mixes', unit: 'kg', costPerUnit: 1800 },
  { id: 'milk', name: 'молоко', category: 'liquids', unit: 'L', costPerUnit: 80, minStock: 5000 },
  { id: 'cream', name: 'сливки', category: 'liquids', unit: 'L', costPerUnit: 220 },
  { id: 'condensed', name: 'сгущённое молоко', category: 'liquids', unit: 'kg', costPerUnit: 280 },
  { id: 'soda', name: 'газированная вода', category: 'liquids', unit: 'L', costPerUnit: 25, minStock: 5000 },
  { id: 'ice', name: 'лёд пищевой', category: 'liquids', unit: 'kg', costPerUnit: 0 },
  { id: 'water', name: 'вода (фильтрованная)', category: 'liquids', unit: 'L', costPerUnit: 0 },
  { id: 'cheese_foam', name: 'сырная шапка', category: 'mixes', unit: 'kg', costPerUnit: 650, minStock: 1000 },
  { id: 'tapioca', name: 'тапиока сваренная', category: 'prep', unit: 'kg', costPerUnit: 400, minStock: 2000 },
  { id: 'tapioca_dry', name: 'тапиока сухая', category: 'toppings', unit: 'kg', costPerUnit: 400, minStock: 2000 },
  { id: 'syrup_brown_sugar', name: 'сироп «чёрный сахар»', category: 'syrups', unit: 'L', costPerUnit: 420, minStock: 2000 },
  { id: 'syrup_chocolate', name: 'сироп «шоколадный»', category: 'syrups', unit: 'L', costPerUnit: 400, minStock: 1000 },
  { id: 'syrup_curacao', name: 'сироп «блю кюрасао»', category: 'syrups', unit: 'L', costPerUnit: 450, minStock: 1000 },
  { id: 'syrup_raspberry', name: 'сироп «малина»', category: 'syrups', unit: 'L', costPerUnit: 400, minStock: 1000 },
  { id: 'syrup_strawberry', name: 'сироп «клубника»', category: 'syrups', unit: 'L', costPerUnit: 400, minStock: 1000 },
  { id: 'syrup_vanilla', name: 'сироп «ванильный»', category: 'syrups', unit: 'L', costPerUnit: 400, minStock: 1000 },
  { id: 'syrup_caramel', name: 'сироп «карамельный»', category: 'syrups', unit: 'L', costPerUnit: 420, minStock: 1000 },
  { id: 'topping_caramel', name: 'топинг «карамель»', category: 'toppings', unit: 'kg', costPerUnit: 480, minStock: 1000 },
  { id: 'juice_lemon', name: 'сок лимона', category: 'conc', unit: 'L', costPerUnit: 350, minStock: 500 },
  { id: 'syrup_coconut_caramel', name: 'сироп «кокос карамельный»', category: 'syrups', unit: 'L', costPerUnit: 450, minStock: 1000 },
  { id: 'conc_strawberry', name: 'концентрат клубники', category: 'conc', unit: 'L', costPerUnit: 480, minStock: 1000 },
  { id: 'conc_pineapple', name: 'концентрат ананаса', category: 'conc', unit: 'L', costPerUnit: 480, minStock: 1000 },
  { id: 'puree_strawberry', name: 'пюре клубника', category: 'conc', unit: 'kg', costPerUnit: 550, minStock: 1000 },
  { id: 'puree_mango', name: 'пюре манго', category: 'conc', unit: 'kg', costPerUnit: 550, minStock: 1000 },
  { id: 'mat_mvp3tx9c_lzy9o', name: 'концентрат тыквы', category: 'conc', unit: 'kg', costPerUnit: 666, minStock: 1000 },
  { id: 'honey', name: 'мёд', category: 'syrups', unit: 'kg', costPerUnit: 500, minStock: 500 },
  { id: 'rose_water', name: 'розовая вода', category: 'liquids', unit: 'L', costPerUnit: 900, minStock: 200 },
  { id: 'menthol', name: 'экстракт ментола', category: 'conc', unit: 'ml', costPerUnit: 8 },
  { id: 'jb_strawberry', name: 'джус-боллы клубника', category: 'toppings', unit: 'kg', costPerUnit: 620, minStock: 1500 },
  { id: 'jb_passion', name: 'джус-боллы маракуйя', category: 'toppings', unit: 'kg', costPerUnit: 620, minStock: 1500 },
  { id: 'jb_mango', name: 'джус-боллы манго', category: 'toppings', unit: 'kg', costPerUnit: 620, minStock: 1500 },
  { id: 'jb_yogurt', name: 'джус-боллы йогурт', category: 'toppings', unit: 'kg', costPerUnit: 620, minStock: 1500 },
  { id: 'jb_mango_passion', name: 'джус-боллы манго-маракуйя', category: 'toppings', unit: 'kg', costPerUnit: 640, minStock: 1500 },
  { id: 'jelly_lychee', name: 'желе «личи»', category: 'toppings', unit: 'kg', costPerUnit: 480, minStock: 1000 },
  { id: 'jelly_coconut', name: 'желе кокосовое', category: 'toppings', unit: 'kg', costPerUnit: 480, minStock: 1000 },
  { id: 'cup_plastic', name: 'стаканы пластиковые', category: 'packaging', unit: 'pcs', costPerUnit: 5, minStock: 200 },
  { id: 'lid', name: 'крышки', category: 'packaging', unit: 'pcs', costPerUnit: 2, minStock: 200 },
  { id: 'film', name: 'плёнка для запайки', category: 'packaging', unit: 'pcs', costPerUnit: 1, minStock: 300 },
  { id: 'straw', name: 'трубочки широкие', category: 'packaging', unit: 'pcs', costPerUnit: 1.5, minStock: 300 },
  { id: 'cup_paper', name: 'бумажные стаканчики', category: 'packaging', unit: 'pcs', costPerUnit: 6, minStock: 100 },
  { id: 'mochi', name: 'моти (закупка)', category: 'retail', unit: 'pcs', costPerUnit: 90 },
  { id: 'macaroon', name: 'макаруны', category: 'retail', unit: 'pcs', costPerUnit: 60 },
];

const sealed = (ingredients: Record<string, number>, volume: number): tech_card_size => ({
  volume,
  ingredients,
  packaging: { cup_plastic: 1, film: 1, straw: 1 },
});

const lidded = (ingredients: Record<string, number>, volume: number): tech_card_size => ({
  volume,
  ingredients,
  packaging: { cup_plastic: 1, lid: 1, straw: 1 },
});

function scale_ml_ing(ing: Record<string, number>, from_ml: number, to_ml: number) {
  const k = from_ml > 0 ? to_ml / from_ml : 1;
  return Object.fromEntries(
    Object.entries(ing).map(([id, q]) => [id, Math.round(q * k * 10) / 10])
  );
}

/** только два объёма меню: 500 и 650 мл (650 по умолчанию авто от 500) */
function sizes_500_650(
  ingredients_500: Record<string, number>,
  kind: 'sealed' | 'lidded' = 'sealed'
): Record<string, tech_card_size> {
  const wrap = kind === 'sealed' ? sealed : lidded;
  return {
    '500': wrap(ingredients_500, 500),
    '650': wrap(scale_ml_ing(ingredients_500, 500, 650), 650),
  };
}

/** исходные техкарты — только 500/650 мл (S/M/L больше не используем) */
export const default_tech_cards: tech_card[] = [
  {
    id: 'tc_classic_milk',
    name: 'классический милк бабл ти',
    menu_item_id: 'original-black',
    sizes: sizes_500_650({ tea_black: 5, milk: 150, syrup_brown_sugar: 20, tapioca: 50 }),
  },
  {
    id: 'tc_jasmine_milk',
    name: 'зелёный жасмин',
    menu_item_id: 'jasmine-green',
    sizes: sizes_500_650({ tea_jasmine: 5, milk: 150, syrup_brown_sugar: 20, tapioca: 50 }),
  },
  {
    id: 'tc_fruit_juiceballs',
    name: 'фруктовый чай с джус-болами',
    menu_item_id: 'klubnika-mango',
    sizes: sizes_500_650(
      { puree_strawberry: 40, cane_sugar: 15, milk: 120, jb_mango: 50 },
      'lidded'
    ),
  },
  {
    id: 'tc_mango_marakuya',
    name: 'манго маракуйя',
    menu_item_id: 'mango-marakuya',
    cold: true,
    hot: false,
    sizes: sizes_500_650(
      { puree_mango: 40, cane_sugar: 15, milk: 120, jb_passion: 50 },
      'lidded'
    ),
  },
  {
    id: 'tc_matcha_latte',
    name: 'матча латте',
    menu_item_id: 'matcha-latte-tiger',
    cold: true,
    hot: true,
    sizes: sizes_500_650({
      tapioca: 50,
      syrup_brown_sugar: 40,
      matcha: 7,
      water: 20,
      milk: 248,
      ice: 100,
      cheese_foam: 35,
    }),
  },
  {
    id: 'tc_matcha_lichi',
    name: 'матча личи',
    menu_item_id: 'matcha-lichi',
    cold: false,
    hot: true,
    sizes: sizes_500_650({ jelly_lychee: 50, matcha: 7, water: 20, milk: 413 }),
  },
  {
    id: 'tc_vanilny_milktea',
    name: 'ванильный милкти',
    menu_item_id: 'vanilny-milktea',
    cold: true,
    hot: false,
    sizes: sizes_500_650({
      tapioca: 50,
      syrup_brown_sugar: 10,
      syrup_vanilla: 40,
      milk: 390,
      ice: 100,
    }),
  },
  {
    id: 'tc_cherny_karamel',
    name: 'карамельный чёрный чай',
    menu_item_id: 'cherny-karamel',
    cold: false,
    hot: true,
    sizes: sizes_500_650({
      tapioca: 50,
      topping_caramel: 10,
      syrup_caramel: 45,
      tea_black: 220,
      milk: 165,
    }),
  },
  {
    id: 'tc_cherny_karamel_led',
    name: 'карамельный чёрный чай',
    menu_item_id: 'cherny-karamel-led',
    cold: true,
    hot: false,
    sizes: sizes_500_650({
      tapioca: 50,
      topping_caramel: 10,
      syrup_caramel: 45,
      tea_black: 220,
      milk: 85,
      ice: 100,
    }),
  },
  {
    id: 'tc_taro',
    name: 'таро',
    menu_item_id: 'taro',
    cold: true,
    hot: true,
    sizes: sizes_500_650({ taro_mix: 50, milk: 310, tapioca: 50, cheese_foam: 50, ice: 100 }),
  },
  {
    id: 'tc_cocoa',
    name: 'какао',
    menu_item_id: 'kakao',
    sizes: sizes_500_650({ cocoa: 18, milk: 220, syrup_chocolate: 20, cheese_foam: 30 }),
  },
  {
    id: 'tc_masala',
    name: 'масала чай',
    menu_item_id: 'masala-chai',
    sizes: sizes_500_650({
      tea_black: 6,
      cane_sugar: 12,
      spices: 3,
      cream: 40,
      tapioca: 50,
      cheese_foam: 30,
    }),
  },
  {
    id: 'tc_pumpkin_honey_latte',
    name: 'медовый тыквенный латте',
    menu_item_id: 'medovy-tykvenny-latte',
    cold: false,
    hot: true,
    sizes: sizes_500_650({
      mat_mvp3tx9c_lzy9o: 50,
      milk: 310,
      tapioca: 50,
      cheese_foam: 50,
    }),
  },
  {
    id: 'tc_strawberry_lemonade',
    name: 'клубничный лимонад',
    menu_item_id: 'klubnichny-limonad',
    sizes: sizes_500_650({ soda: 250, conc_strawberry: 40, jb_strawberry: 50 }, 'lidded'),
  },
  {
    id: 'tc_pineapple_passion_lemonade',
    name: 'ананас маракуйя',
    menu_item_id: 'ananas-marakuya',
    sizes: sizes_500_650({ soda: 250, conc_pineapple: 40, jb_passion: 50 }, 'lidded'),
  },
  {
    id: 'tc_tropic_fusion',
    name: 'тропический фьюжн',
    menu_item_id: 'tropichesky-limonad',
    sizes: sizes_500_650(
      { soda: 250, syrup_curacao: 35, jb_passion: 50, jelly_lychee: 20 },
      'lidded'
    ),
  },
  {
    id: 'tc_rose_milk',
    name: 'нежная роза',
    menu_item_id: 'nezhnaya-roza',
    sizes: sizes_500_650(
      { milk: 220, conc_strawberry: 30, jb_strawberry: 50, rose_water: 8 },
      'lidded'
    ),
  },
  {
    id: 'tc_raspberry_yogurt',
    name: 'малиновый йогурт',
    menu_item_id: 'malinovy-yogurt',
    sizes: sizes_500_650(
      { milk: 200, syrup_raspberry: 30, condensed: 20, jb_yogurt: 50 },
      'lidded'
    ),
  },
  {
    id: 'tc_tropic_mango',
    name: 'тропический манго',
    menu_item_id: 'tropichesky-mango',
    sizes: sizes_500_650(
      { milk: 200, syrup_coconut_caramel: 30, jb_mango_passion: 50, jelly_lychee: 20 },
      'lidded'
    ),
  },
  {
    id: 'tc_subzero',
    name: 'сабзиро',
    menu_item_id: 'subzero',
    sizes: sizes_500_650(
      { soda: 280, syrup_curacao: 35, jb_yogurt: 60, menthol: 2 },
      'lidded'
    ),
  },
];

/** только наследие Bubble Manager — не канонические water/ice из ТТК */
const lumped_material_ids = new Set(['juiceballs', 'syrup', 'tea', 'fruits', 'toppings']);

/** снятые эксперименты меню — вычищаем техкарты при нормализации */
const dropped_menu_item_ids = new Set(['malinovy-fuz']);
const dropped_tech_card_ids = new Set(['tc_malinovy_fuz', 'tc_thai_tea']);

function recipe_hint(card: { id: string; name: string; menu_item_id?: string | null }) {
  return `${card.id} ${card.menu_item_id || ''} ${card.name}`.toLowerCase();
}

function closest_size(sizes: Record<string, tech_card_size>, key: string): tech_card_size | undefined {
  if (sizes[key]) return sizes[key];
  const want = Number(key) || 0;
  const entries = Object.entries(sizes);
  if (!entries.length) return undefined;
  return entries.reduce((best, cur) => {
    const bv = best[1].volume || Number(best[0]) || 0;
    const cv = cur[1].volume || Number(cur[0]) || 0;
    return Math.abs(cv - want) < Math.abs(bv - want) ? cur : best;
  })[1];
}

/** наследие Bubble Manager S/M/L → только 500/650 */
export function migrate_sizes_to_ml(
  sizes: Record<string, tech_card_size>
): Record<string, tech_card_size> {
  const has_sml = Boolean(sizes.S || sizes.M || sizes.L);
  if (!has_sml) {
    // выкинуть любые нечисловые ключи на всякий случай
    const only_ml = Object.fromEntries(
      Object.entries(sizes).filter(([k]) => /^\d+$/.test(k))
    );
    return Object.keys(only_ml).length ? only_ml : sizes;
  }
  const next: Record<string, tech_card_size> = {};
  for (const [k, s] of Object.entries(sizes)) {
    if (/^\d+$/.test(k)) next[k] = s;
  }
  if (!next['500']) {
    const src = sizes.M || sizes.S || sizes.L;
    if (src) next['500'] = { ...src, volume: 500, ingredients: { ...src.ingredients }, packaging: { ...src.packaging } };
  }
  if (!next['650']) {
    const src = sizes.L || sizes.M || next['500'];
    if (src) {
      next['650'] = {
        ...src,
        volume: 650,
        ingredients: { ...src.ingredients },
        packaging: { ...src.packaging },
      };
    }
  }
  return next;
}

function remap_ingredients(ing: Record<string, number>, hint: string): Record<string, number> {
  const h = hint.toLowerCase().replace(/ё/g, 'е');
  const next: Record<string, number> = {};
  for (const [id, q] of Object.entries(ing)) {
    if (!id || q == null || is_infinite_stock(id)) continue;
    next[id] = q;
  }
  const take = (from: string, to: string) => {
    if (next[from] == null) return;
    if (next[to] == null) next[to] = next[from];
    delete next[from];
  };
  if (next.tea != null) take('tea', /жасмин/.test(h) ? 'tea_jasmine' : 'tea_black');
  if (next.juiceballs != null) {
    let to = 'jb_strawberry';
    if (/манго/.test(h) && /маракуй/.test(h)) to = 'jb_mango_passion';
    else if (/йогурт|сабзиро|malinovy/.test(h)) to = 'jb_yogurt';
    else if (/маракуй|фьюжн|tropichesky-limonad/.test(h)) to = 'jb_passion';
    else if (/манго|klubnika-mango|fruit/.test(h)) to = 'jb_mango';
    take('juiceballs', to);
  }
  if (next.syrup != null) {
    let to = 'syrup_brown_sugar';
    if (/какао|шоколад|kakao/.test(h)) to = 'syrup_chocolate';
    else if (/малин|yogurt/.test(h)) to = 'syrup_raspberry';
    else if (/фьюжн|кюрасао|сабзиро|tropichesky-limonad|subzero/.test(h)) to = 'syrup_curacao';
    else if (/тропическ.*манго|кокос|tropichesky-mango/.test(h)) to = 'syrup_coconut_caramel';
    else if (/лимонад|роза|nezhnaya|klubnichny/.test(h)) to = 'conc_strawberry';
    take('syrup', to);
  }
  if (next.toppings != null) take('toppings', 'jelly_lychee');
  if (next.fruits != null) take('fruits', 'puree_strawberry');
  return next;
}

function overlay_recipe(target: tech_card, source: tech_card) {
  for (const [key, size] of Object.entries(target.sizes)) {
    const src = closest_size(source.sizes, key);
    if (!src) continue;
    size.ingredients = remap_ingredients({ ...src.ingredients }, recipe_hint(target));
    if (!Object.keys(size.packaging).length) size.packaging = { ...src.packaging };
    if (!size.steps?.length && src.steps?.length) size.steps = src.steps.map((s) => ({ ...s, id: new_id('step') }));
  }
}

/** старые названия Bubble Manager → актуальные позиции меню */
const menu_name_aliases: [string, string][] = [
  ['классический милк', 'чёрный сахар'],
  ['милк бабл', 'чёрный сахар'],
  ['матча латте с тапиокой', 'матча латте'],
  ['фруктовый чай с джус-болами', 'клубника манго'],
  ['фруктовый чай', 'клубника манго'],
];

export const default_opex_categories: opex_category[] = [
  { id: 'rent', name: 'аренда помещения' },
  { id: 'electricity', name: 'свет' },
  { id: 'water', name: 'вода' },
  { id: 'salary', name: 'зарплатный фонд (ФОТ)' },
  { id: 'bank', name: 'банковское обслуживание' },
];

/** старая статья «непредвиденные» — это не фикс: такие траты идут операциями «расход» */
export function is_unexpected_opex(id: string) {
  return id === 'unexpected';
}

export type opex_template_row = { id: string; name: string; group: string; hint: string };

/**
 * типовые постоянные (условно-постоянные) расходы точки общепита.
 * не зависят от числа проданных стаканов; сырьё, упаковка, эквайринг, налоги и амортизация считаются отдельно.
 */
export const OPEX_TEMPLATE: opex_template_row[] = [
  { id: 'rent', name: 'аренда помещения', group: 'помещение', hint: 'по договору, включая арендные каникулы' },
  { id: 'utilities', name: 'коммунальные платежи (если не в аренде)', group: 'помещение', hint: 'отопление, эксплуатационные' },
  { id: 'electricity', name: 'свет', group: 'помещение', hint: 'по счётчику' },
  { id: 'water', name: 'вода', group: 'помещение', hint: 'вода и водоотведение' },
  { id: 'waste', name: 'вывоз мусора, дезинсекция', group: 'помещение', hint: 'договор с региональным оператором, СЭС' },
  { id: 'cleaning', name: 'хозтовары и уборка', group: 'помещение', hint: 'химия, салфетки, перчатки' },
  { id: 'security', name: 'охрана, тревожная кнопка', group: 'помещение', hint: '' },
  { id: 'bank', name: 'банковское обслуживание (РКО)', group: 'деньги и касса', hint: 'тариф счёта, без эквайринга' },
  { id: 'kassa', name: 'онлайн-касса, ОФД, фискальный накопитель', group: 'деньги и касса', hint: 'ФН ~ раз в 15–36 мес — делите на месяцы' },
  { id: 'software', name: 'программы и подписки', group: 'деньги и касса', hint: 'учёт, Честный знак, ЕГАИС, сервисы' },
  { id: 'internet', name: 'интернет и связь', group: 'деньги и касса', hint: '' },
  { id: 'accounting', name: 'бухгалтерия, юрист', group: 'деньги и касса', hint: 'аутсорс, сервисы отчётности' },
  { id: 'ip_insurance', name: 'фикс. взносы ИП за себя', group: 'налоги вне ФОТ', hint: 'на усн и патенте: годовая сумма / 12; на аусн не платятся' },
  { id: 'marketing', name: 'маркетинг и реклама', group: 'продвижение', hint: 'таргет, блогеры, печать — регулярный бюджет' },
  { id: 'repair', name: 'обслуживание и мелкий ремонт оборудования', group: 'оборудование', hint: 'чистка льдогенератора, сервис' },
  { id: 'med', name: 'медкнижки и обучение персонала', group: 'персонал', hint: 'годовая сумма / 12' },
];

export const default_equipments: equipment[] = [
  { id: 'eq_1', name: 'машина для запайки стаканов', price: 17000, months: 24 },
  { id: 'eq_2', name: 'льдогенератор (15 кг/сут)', price: 16000, months: 24 },
  { id: 'eq_3', name: 'вармер (6 л) медленноварка', price: 8000, months: 24 },
  { id: 'eq_4', name: 'блендер профессиональный', price: 4000, months: 24 },
  { id: 'eq_5', name: 'термопот (17 л) ×3', price: 24000, months: 24 },
  { id: 'eq_6', name: 'холодильник (бытовой)', price: 10000, months: 24 },
  { id: 'eq_7', name: 'индукционная плита', price: 3000, months: 24 },
  { id: 'eq_8', name: 'комбайн кухонный', price: 10000, months: 24 },
  { id: 'eq_9', name: 'весы и мерный инвентарь', price: 500, months: 24 },
  { id: 'eq_10', name: 'гастроёмкости, контейнеры', price: 4000, months: 24 },
  { id: 'eq_11', name: 'посуда (джиггеры, ложки, тёрки, ножи)', price: 2000, months: 24 },
  { id: 'eq_12', name: 'шейкеры', price: 2000, months: 24 },
];

export function empty_month(month: string, opex: opex_category[]): month_data {
  const o: Record<string, number> = {};
  for (const c of opex) o[c.id] = 0;
  return { month, sales: {}, retailSales: {}, opex: o, cashFlow: { inflowInvestments: 0, outflowCapex: 0 }, transactions: [] };
}

export function default_finance_state(): finance_state {
  return {
    version: FINANCE_STATE_VERSION,
    materials: default_materials.map((m) => ({ ...m })),
    techCards: default_tech_cards.map((c) => ({ ...c, sizes: Object.fromEntries(Object.entries(c.sizes).map(([k, s]) => [k, { ...s, ingredients: { ...s.ingredients }, packaging: { ...s.packaging } }])) })),
    opexCategories: default_opex_categories.map((c) => ({ ...c })),
    stockCategories: default_stock_categories.map((c) => ({ ...c })),
    equipments: default_equipments.map((e) => ({ ...e })),
    monthsData: [empty_month(current_month_id(), default_opex_categories)],
    stockMovements: [],
    stockAudit: [],
    stockCountedAt: null,
    stockBooksFrom: null,
    stockDebtCleared: false,
    stockGuard: { ...DEFAULT_STOCK_GUARD },
    prepRecipes: [],
    taxRate: 8,
    ndflRate: 13,
    taxRegime: 'ausn_income',
    taxPatentMonthly: 0,
    insuranceRate: 0,
    injuryMonthly: AUSN_INJURY_MONTHLY,
    businessPlan: default_business_plan(),
    planFantasy: default_plan_fantasy(),
    approvedPlans: [],
    planKpis: [...DEFAULT_PLAN_KPIS],
  };
}

export function needs_stock_count(state: finance_state) {
  return !state.stockCountedAt;
}

/** текущая точка. старые движения без метки живут только здесь */
export const LEGACY_SPOT_ID = 'spot-kimry-1';

export function resolve_stock_spot(spotId?: string | null) {
  const id = (spotId || '').trim();
  return id || LEGACY_SPOT_ID;
}

export function movement_on_spot(row: { spotId?: string }, spotId: string) {
  const id = resolve_stock_spot(spotId);
  const row_id = (row.spotId || '').trim();
  if (row_id) return row_id === id;
  return id === LEGACY_SPOT_ID;
}

function fresh_prep_stations(stations: finance_state['prepStations']): finance_state['prepStations'] {
  if (!stations) return undefined;
  return stations.map((s) => ({
    ...s,
    batchFullG: 0,
    openBatch: null,
    marinadePending: false,
    brewedAt: null,
    yieldSamples: [],
  }));
}

function prep_for_spot(state: finance_state, spotId: string): finance_state['prepStations'] {
  if (spotId === LEGACY_SPOT_ID) return state.prepStations;
  const saved = state.prepBySpot?.[spotId];
  if (saved) return saved;
  return fresh_prep_stations(state.prepStations);
}

/** склад, кастрюли и отметка инвентаризации одной точки */
export function bind_spot(state: finance_state, spotId?: string | null): finance_state {
  const id = resolve_stock_spot(spotId);
  const counted =
    state.stockCountedAtBySpot?.[id] ||
    (id === LEGACY_SPOT_ID ? state.stockCountedAt ?? null : null);
  return {
    ...state,
    stockMovements: state.stockMovements.filter((mv) => movement_on_spot(mv, id)),
    stockAudit: (state.stockAudit ?? []).filter((e) => movement_on_spot(e, id)),
    prepStations: prep_for_spot(state, id),
    prepBatches: (state.prepBatches ?? []).filter((row) => movement_on_spot(row, id)),
    prepUsage: (state.prepUsage ?? []).filter((row) => movement_on_spot(row, id)),
    stockCountedAt: counted,
  };
}

/**
 * записать правку склада одной точки обратно в общий документ.
 * каталог и месяцы берутся из next, движения других точек остаются.
 */
export function commit_spot(
  full: finance_state,
  spotId: string | null | undefined,
  next: finance_state
): finance_state {
  const id = resolve_stock_spot(spotId);
  const before = bind_spot(full, id);
  const stamp_mv = next.stockMovements.map((mv) => ({ ...mv, spotId: mv.spotId || id }));
  const stamp_aud = (next.stockAudit ?? []).map((e) => ({ ...e, spotId: e.spotId || id }));
  const counted_changed = (next.stockCountedAt || null) !== (before.stockCountedAt || null);
  const stockCountedAtBySpot =
    counted_changed && next.stockCountedAt
      ? { ...(full.stockCountedAtBySpot ?? {}), [id]: next.stockCountedAt }
      : full.stockCountedAtBySpot;
  return {
    ...next,
    stockMovements: [...full.stockMovements.filter((mv) => !movement_on_spot(mv, id)), ...stamp_mv],
    stockAudit: [...(full.stockAudit ?? []).filter((e) => !movement_on_spot(e, id)), ...stamp_aud],
    prepBatches: [
      ...(full.prepBatches ?? []).filter((row) => !movement_on_spot(row, id)),
      ...(next.prepBatches ?? []).map((row) => ({ ...row, spotId: row.spotId || id })),
    ],
    prepUsage: [
      ...(full.prepUsage ?? []).filter((row) => !movement_on_spot(row, id)),
      ...(next.prepUsage ?? []).map((row) => ({ ...row, spotId: row.spotId || id })),
    ],
    prepBySpot:
      id === LEGACY_SPOT_ID ? full.prepBySpot : { ...(full.prepBySpot ?? {}), [id]: next.prepStations ?? [] },
    prepStations: id === LEGACY_SPOT_ID ? next.prepStations : full.prepStations,
    stockCountedAt:
      id === LEGACY_SPOT_ID ? (next.stockCountedAt ?? full.stockCountedAt ?? null) : (full.stockCountedAt ?? null),
    stockCountedAtBySpot,
  };
}

/* ------------------------------------------------------------------ */
/* нормализация / импорт бэкапа Bubble Manager                          */
/* ------------------------------------------------------------------ */

function num(v: unknown, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function read_string_map(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = key.trim().slice(0, 80);
    if (!id || typeof value !== 'string' || !value.trim()) continue;
    out[id] = value.trim();
  }
  return Object.keys(out).length ? out : undefined;
}

function read_prep_by_spot(raw: unknown): finance_state['prepBySpot'] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: NonNullable<finance_state['prepBySpot']> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = key.trim().slice(0, 80);
    if (!id || id === LEGACY_SPOT_ID || !Array.isArray(value)) continue;
    out[id] = value as NonNullable<finance_state['prepStations']>;
  }
  return Object.keys(out).length ? out : undefined;
}

function clean_iso(value: unknown) {
  if (typeof value !== 'string' || value.length < 10 || value.length > 40) return '';
  return Number.isFinite(new Date(value).getTime()) ? value : '';
}

function clean_spot(value: unknown) {
  const id = typeof value === 'string' ? value.trim().slice(0, 80) : '';
  return id ? { spotId: id } : {};
}

function read_prep_batches(raw: unknown): prep_batch[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: prep_batch[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const o = row as Record<string, unknown>;
    const recipeId = String(o.recipeId || '').trim();
    const startedAt = clean_iso(o.startedAt);
    const baseAt = clean_iso(o.baseAt);
    if (!recipeId || !startedAt || !baseAt) continue;
    out.push({
      recipeId,
      ...clean_spot(o.spotId),
      startedAt,
      baseG: Math.round(num(o.baseG) * 10) / 10,
      baseAt,
      fullG: Math.max(0, Math.round(num(o.fullG))),
    });
  }
  return out;
}

function read_prep_usage(raw: unknown): prep_usage[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: prep_usage[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const o = row as Record<string, unknown>;
    const orderId = String(o.orderId || '').trim();
    const recipeId = String(o.recipeId || '').trim();
    const date = clean_iso(o.date);
    const grams = num(o.grams);
    if (!orderId || !recipeId || !date || !(grams > 0)) continue;
    out.push({ orderId, recipeId, grams: Math.round(grams * 10) / 10, date, ...clean_spot(o.spotId) });
  }
  return out;
}

function read_transaction_edits(raw: unknown): transaction_edit[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const edits: transaction_edit[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const e = row as Partial<transaction_edit>;
    const at = clean_iso(e.at);
    const actorName = typeof e.actorName === 'string' ? e.actorName.trim().slice(0, 80) : '';
    const text = typeof e.text === 'string' ? e.text.trim().slice(0, 400) : '';
    if (!at || !actorName || !text) continue;
    edits.push({
      at,
      actorId: typeof e.actorId === 'string' ? e.actorId.trim().slice(0, 80) : '',
      actorName,
      text,
    });
  }
  return edits.length ? edits.slice(-30) : undefined;
}

function read_transaction(raw: unknown): transaction {
  const t = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const at = clean_iso(t.at);
  const createdAt = clean_iso(t.createdAt);
  const channel = t.channel === 'card' || t.channel === 'cash' ? t.channel : undefined;
  const actorName = typeof t.actorName === 'string' ? t.actorName.trim().slice(0, 80) : '';
  const actorId = typeof t.actorId === 'string' ? t.actorId.trim().slice(0, 80) : '';
  const spotId = typeof t.spotId === 'string' ? t.spotId.trim().slice(0, 80) : '';
  const edits = read_transaction_edits(t.edits);
  const forMonth = typeof t.forMonth === 'string' && /^\d{4}-\d{2}$/.test(t.forMonth) ? t.forMonth : '';
  const payrollLine = typeof t.payrollLine === 'string' ? t.payrollLine.trim().slice(0, 80) : '';
  return {
    id: String(t.id || new_id('tx')),
    day: Math.min(31, Math.max(1, Math.round(num(t.day, 1)))),
    type: t.type === 'income' ? 'income' : 'expense',
    category: String(t.category || 'other_expense'),
    amount: num(t.amount),
    description: String(t.description || ''),
    ...(t.materialId ? { materialId: String(t.materialId) } : {}),
    ...(t.quantity != null ? { quantity: num(t.quantity) } : {}),
    ...(at ? { at } : {}),
    ...(channel ? { channel } : {}),
    ...(actorId ? { actorId } : {}),
    ...(actorName ? { actorName } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(spotId ? { spotId } : {}),
    ...(edits ? { edits } : {}),
    ...(forMonth ? { forMonth } : {}),
    ...(payrollLine ? { payrollLine } : {}),
    ...(t.pending === 'sum' || t.pending === 'date' || t.pending === 'both' ? { pending: t.pending } : {}),
  };
}

function read_opex_category(raw: Partial<opex_category>): opex_category {
  const day = Math.round(Number(raw.payDay));
  const from = typeof raw.payFrom === 'string' && /^\d{4}-\d{2}$/.test(raw.payFrom) ? raw.payFrom : '';
  return {
    id: String(raw.id),
    name: String(raw.name || raw.id),
    ...(day >= 1 && day <= 31 ? { payDay: day } : {}),
    ...(day >= 1 && day <= 31 && from ? { payFrom: from } : {}),
  };
}
export function is_bubble_manager_backup(value: unknown): value is Partial<finance_state> {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return Array.isArray(v.materials) && Array.isArray(v.techCards) && Array.isArray(v.monthsData);
}

/** приводит любой сохранённый/импортированный объект к актуальной схеме */
function read_prep_steps(raw: unknown): prep_step[] | undefined {
  if (!Array.isArray(raw) || !raw.length) return undefined;
  const steps: prep_step[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const p = row as Partial<prep_step>;
    const title = String(p.title || '').trim();
    const materialId = p.materialId ? String(p.materialId) : '';
    if (!title && !materialId) continue;
    const qty = Number(p.qty);
    const when = p.when === 'cold' || p.when === 'hot' ? p.when : undefined;
    const qty_label = String(p.qty_label || '').trim();
    steps.push({
      id: String(p.id || new_id('step')),
      title,
      ...(p.hint ? { hint: String(p.hint).trim() } : {}),
      ...(materialId ? { materialId } : {}),
      qty: Number.isFinite(qty) && qty > 0 ? qty : 0,
      ...(qty_label ? { qty_label } : {}),
      ...(when ? { when } : {}),
    });
  }
  return steps.length ? steps : undefined;
}

function read_tech_card_ttk(raw: unknown): tech_card_ttk | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const t = raw as Record<string, unknown>;
  const appearance = String(t.appearance || '').trim();
  const color = String(t.color || '').trim();
  const taste = String(t.taste || '').trim();
  const consistency = String(t.consistency || '').trim();
  const storage = String(t.storage || '').trim();
  if (!appearance && !color && !taste && !consistency && !storage) return undefined;
  const nutrition: tech_card_ttk['nutrition'] = {};
  if (t.nutrition && typeof t.nutrition === 'object') {
    for (const [k, row] of Object.entries(t.nutrition as Record<string, unknown>)) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      nutrition[k] = {
        protein: String(r.protein || '').trim(),
        fat: String(r.fat || '').trim(),
        carbs: String(r.carbs || '').trim(),
        energy: String(r.energy || '').trim(),
      };
    }
  }
  return {
    appearance,
    color,
    taste,
    consistency,
    storage,
    ...(String(t.serveTemp || '').trim() ? { serveTemp: String(t.serveTemp).trim() } : {}),
    nutrition,
  };
}

function normalize_prep_recipes(raw: unknown, material_ids: Set<string>): prep_recipe[] {
  if (!Array.isArray(raw)) return [];
  const out: prep_recipe[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const o = row as Record<string, unknown>;
    const id = String(o.id || '').trim();
    if (!id || seen.has(id) || material_ids.has(id)) continue;
    seen.add(id);
    const ingredients: Record<string, number> = {};
    const src = o.ingredients;
    if (src && typeof src === 'object') {
      for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
        if (!material_ids.has(k)) continue;
        const n = num(v);
        if (n >= 0) ingredients[k] = n;
      }
    }
    const steps = read_prep_steps(o.steps);
    const color = String(o.color || '').trim();
    const shelf = Math.round(num(o.shelfHours));
    out.push({
      id,
      name: String(o.name || '').trim(),
      yieldG: Math.max(0, num(o.yieldG)),
      ingredients,
      ...(steps ? { steps } : {}),
      ...(color ? { color } : {}),
      ...(shelf > 0 && shelf <= 24 * 30 ? { shelfHours: shelf } : {}),
    });
  }
  return out;
}

function id_list_of<K extends 'removedTxIds' | 'removedMovementIds'>(raw: unknown, key: K): { [P in K]?: string[] } {
  if (!Array.isArray(raw)) return {};
  const ids = [...new Set(raw.map((id) => String(id)).filter(Boolean))];
  return ids.length ? ({ [key]: ids } as { [P in K]?: string[] }) : {};
}

export function normalize_finance_state(raw: unknown): finance_state {
  const def = default_finance_state();
  if (!raw || typeof raw !== 'object') return def;
  const v = raw as Partial<finance_state> & Record<string, unknown>;

  let materials: material[] = Array.isArray(v.materials)
    ? v.materials
        .filter(
          (m) =>
            m &&
            typeof m === 'object' &&
            m.id &&
            !material_excluded_from_warehouse({ id: String(m.id), name: String(m.name || '') })
        )
        .map((m) => ({
          id: String(m.id),
          name: (() => {
            const raw = String(m.name || '').trim();
            return raw && raw !== String(m.id) ? raw : '';
          })(),
          category: String(m.category || 'raw').trim() || 'raw',
          unit: (['g', 'kg', 'ml', 'L', 'pcs'] as const).includes(m.unit) ? m.unit : 'pcs',
          costPerUnit: num(m.costPerUnit),
          ...(m.minStock != null ? { minStock: num(m.minStock) } : {}),
          ...(num((m as { tareWeight?: unknown }).tareWeight) > 0
            ? { tareWeight: num((m as { tareWeight?: unknown }).tareWeight) }
            : {}),
        }))
        .filter((m) => !material_excluded_from_warehouse(m))
    : def.materials;
  const removedMaterialIds = Array.isArray(v.removedMaterialIds)
    ? [...new Set(v.removedMaterialIds.map((id) => String(id)).filter(Boolean))]
    : [];
  const removed_mats = new Set(removedMaterialIds);
  materials = materials.filter((m) => !removed_mats.has(m.id));
  const shelves_ready = Boolean((v as { stockShelvesMigrated?: unknown }).stockShelvesMigrated);
  // сохранённый каталог не добираем из кода: удалённые какао и заваренные чаи иначе возвращаются
  materials = materials.map((m) => {
    const cat = is_station_prep(m)
      ? 'prep'
      : shelves_ready && STOCK_SHELF_IDS.has(m.category)
        ? m.category
        : classify_material(m);
    let next = cat === m.category ? m : { ...m, category: cat };
    if (material_is_piece_pack(next) && next.unit !== 'pcs') {
      next = { ...next, unit: 'pcs' };
      delete next.tareWeight;
    }
    if (!material_is_free(next)) return next;
    const free = { ...next, costPerUnit: 0 };
    delete free.minStock;
    return free;
  });

  const techCards: tech_card[] = Array.isArray(v.techCards)
    ? v.techCards
        .filter((t) => t && typeof t === 'object' && t.id)
        .map((t) => {
          const sizes: Record<string, tech_card_size> = {};
          for (const [key, s] of Object.entries((t.sizes ?? {}) as Record<string, Partial<tech_card_size>>)) {
            if (!s) continue;
            const legacy_steps = read_prep_steps((s as { steps?: unknown }).steps);
            sizes[key] = {
              volume: num(s.volume),
              ingredients: { ...(s.ingredients ?? {}) },
              packaging: { ...(s.packaging ?? {}) },
              ...(legacy_steps?.length ? { steps: legacy_steps } : {}),
              ...(s.manual === true ? { manual: true } : {}),
            };
          }
          let card_steps = read_prep_steps((t as { steps?: unknown }).steps);
          if (!card_steps?.length) {
            const preferred =
              sizes['500']?.steps ??
              Object.keys(sizes)
                .sort((a, b) => (Number(a) || 0) - (Number(b) || 0) || a.localeCompare(b))
                .map((k) => sizes[k]?.steps)
                .find((s) => s?.length);
            if (preferred?.length) card_steps = preferred.map((s) => ({ ...s }));
          }
          const ttk = read_tech_card_ttk((t as { ttk?: unknown }).ttk);
          return {
            id: String(t.id),
            name: String(t.name || t.id).trim(),
            menu_item_id: t.menu_item_id ?? null,
            ...(typeof t.cold === 'boolean' ? { cold: t.cold } : {}),
            ...(typeof t.hot === 'boolean' ? { hot: t.hot } : {}),
            ...(card_steps?.length ? { steps: card_steps } : {}),
            ...(ttk ? { ttk } : {}),
            sizes: migrate_sizes_to_ml(sizes),
          };
        })
    : def.techCards.map((c) => ({
        ...c,
        sizes: migrate_sizes_to_ml(
          Object.fromEntries(
            Object.entries(c.sizes).map(([k, s]) => [
              k,
              { ...s, ingredients: { ...s.ingredients }, packaging: { ...s.packaging } },
            ])
          )
        ),
      }));

  for (const card of techCards) {
    const hint = recipe_hint(card);
    for (const size of Object.values(card.sizes)) {
      size.ingredients = remap_ingredients(size.ingredients, hint);
    }
    if (!card.menu_item_id) {
      const def_card = default_tech_cards.find((d) => d.id === card.id || names_match(d.name, card.name));
      if (def_card?.menu_item_id) card.menu_item_id = def_card.menu_item_id;
    }
  }

  fold_dual_temp_tech_cards(techCards);

  const removedTechCardIds = Array.isArray(v.removedTechCardIds)
    ? [
        ...new Set([
          ...v.removedTechCardIds.map((id) => String(id)).filter(Boolean),
          ...dropped_tech_card_ids,
        ]),
      ]
    : [...dropped_tech_card_ids];
  const removed_tech = new Set(removedTechCardIds);

  // выкинуть снятые эксперименты из сохранённого стейта
  for (let i = techCards.length - 1; i >= 0; i--) {
    const c = techCards[i];
    if (
      dropped_tech_card_ids.has(c.id) ||
      (c.menu_item_id && dropped_menu_item_ids.has(c.menu_item_id))
    ) {
      techCards.splice(i, 1);
    }
  }

  for (const d of default_tech_cards) {
    if (tech_card_is_removed(removed_tech, d)) continue;
    const existing =
      techCards.find((c) => c.id === d.id) ||
      techCards.find((c) => (d.menu_item_id && c.menu_item_id === d.menu_item_id) || names_match(c.name, d.name));
    if (existing) {
      const empty = !Object.values(existing.sizes).some((s) =>
        Object.keys(s.ingredients).some((id) => !is_infinite_stock(id))
      );
      const lumped = Object.values(existing.sizes).some((s) => Object.keys(s.ingredients).some((id) => lumped_material_ids.has(id)));
      if (empty || lumped) overlay_recipe(existing, d);
      continue;
    }
    techCards.push({
      ...d,
      sizes: Object.fromEntries(
        Object.entries(d.sizes).map(([k, s]) => [k, { ...s, ingredients: { ...s.ingredients }, packaging: { ...s.packaging } }]),
      ),
    });
  }

  const opexCategories: opex_category[] = (
    Array.isArray(v.opexCategories) && v.opexCategories.length
      ? v.opexCategories.map((c) => read_opex_category(c))
      : def.opexCategories
  ).filter((c) => !(num(v.version, 0) < 10 && is_unexpected_opex(c.id)));

  const raw_cats = (v as { stockCategories?: unknown }).stockCategories;
  const stockCategories: stock_category[] = merge_stock_categories(
    Array.isArray(raw_cats) && raw_cats.length
      ? raw_cats
          .filter((c) => c && typeof c === 'object' && (c as stock_category).id)
          .map((c) => {
            const row = c as Partial<stock_category>;
            return {
              id: String(row.id),
              name: String(row.name || row.id).trim(),
              color: String(row.color || FINDER_LABEL_COLORS[0]),
            };
          })
      : default_stock_categories.map((c) => ({ ...c })),
  );

  const equipments: equipment[] = Array.isArray(v.equipments)
    ? v.equipments.map((e) => {
        const from = typeof e.from === 'string' && /^\d{4}-\d{2}$/.test(e.from) ? e.from : '';
        const txId = typeof e.txId === 'string' ? e.txId.trim().slice(0, 80) : '';
        return {
          id: String(e.id),
          name: String(e.name || ''),
          price: num(e.price),
          months: Math.max(0, Math.round(num(e.months, 24))),
          ...(from ? { from } : {}),
          ...(txId ? { txId } : {}),
        };
      })
    : def.equipments;

  const monthsData: month_data[] = Array.isArray(v.monthsData) && v.monthsData.length
    ? v.monthsData
        .filter((m) => m && /^\d{4}-\d{2}$/.test(String(m.month)))
        .map((m) => {
          const payroll_raw = (m as { payroll?: unknown }).payroll;
          const payroll: payroll_line[] | undefined = Array.isArray(payroll_raw)
            ? payroll_raw
                .filter((l): l is Record<string, unknown> => !!l && typeof l === 'object')
                .map((l) => ({
                  id: String(l.id || l.sellerId || new_id('pay')),
                  ...(l.sellerId ? { sellerId: String(l.sellerId) } : {}),
                  name: String(l.name || 'сотрудник').trim() || 'сотрудник',
                  amount: Math.max(0, Math.round(num(l.amount))),
                  withNdfl: Boolean(l.withNdfl),
                  kind: parse_payroll_kind(l.kind),
                  ...(String(l.note || '').trim()
                    ? { note: String(l.note).trim().slice(0, 200) }
                    : {}),
                  ...payroll_paid_of(l),
                }))
            : undefined;
          return {
            month: String(m.month),
            sales: (m.sales ?? {}) as month_data['sales'],
            retailSales: (m.retailSales ?? {}) as month_data['retailSales'],
            opex: Object.fromEntries(
              Object.entries((m.opex ?? {}) as Record<string, number>).filter(
                ([id]) => !(num(v.version, 0) < 10 && is_unexpected_opex(id))
              )
            ),
            ...(payroll?.length ? { payroll } : {}),
            cashFlow: {
              inflowInvestments: num(m.cashFlow?.inflowInvestments),
              outflowCapex: num(m.cashFlow?.outflowCapex),
            },
            transactions: Array.isArray(m.transactions) ? m.transactions.map((t) => read_transaction(t)) : [],
          };
        })
        .sort((a, b) => a.month.localeCompare(b.month))
    : def.monthsData;

  const incoming_version = num(v.version, 0);
  const wipe_warehouse = incoming_version < 3;
  const lock_outflow_costs = incoming_version < 6;
  // v7: раньше 650 всегда писался с manual — сбрасываем, чтобы считался от 500
  if (incoming_version < 7) {
    for (const card of techCards) {
      const base = card.sizes['500'];
      if (!base || !card.sizes['650']) continue;
      const pack = card.sizes['650'].packaging || base.packaging || {};
      card.sizes['650'] = {
        ...derive_size_from_base(base, 650, materials),
        packaging: { ...pack },
      };
    }
  }

  let stockMovements: stock_movement[] = wipe_warehouse
    ? []
    : Array.isArray(v.stockMovements)
      ? v.stockMovements
          .filter((s) => s && s.materialId)
          .map((s) => ({
            id: String(s.id || new_id('mv')),
            date: String(s.date || new Date().toISOString()),
            type: (['in', 'out', 'writeoff', 'adjust', 'sale', 'staff'] as const).includes(s.type as stock_movement_type)
              ? (s.type as stock_movement_type)
              : 'in',
            materialId: String(s.materialId),
            qty: num(s.qty),
            ...(s.total != null ? { total: num(s.total) } : {}),
            ...(s.note ? { note: String(s.note) } : {}),
            ...(s.transactionId ? { transactionId: String(s.transactionId) } : {}),
            ...(s.orderId ? { orderId: String(s.orderId) } : {}),
            ...(s.actorId ? { actorId: String(s.actorId) } : {}),
            ...(s.actorName ? { actorName: String(s.actorName) } : {}),
            ...(s.actorRole === 'admin' || s.actorRole === 'seller' ? { actorRole: s.actorRole } : {}),
            ...(typeof s.spotId === 'string' && s.spotId.trim()
              ? { spotId: s.spotId.trim().slice(0, 80) }
              : {}),
          }))
      : [];

  // v6: зафиксировать себестоимость расхода, чтобы смена цены закупки не крутила старые продажи
  if (lock_outflow_costs && stockMovements.length) {
    const by_id = new Map(materials.map((m) => [m.id, m]));
    stockMovements = stockMovements.map((mv) => {
      if (mv.total != null) return mv;
      if (mv.type !== 'sale' && mv.type !== 'staff' && mv.type !== 'writeoff' && mv.type !== 'out') return mv;
      const mat = by_id.get(mv.materialId);
      if (!mat) return mv;
      return { ...mv, total: Math.round(mv.qty * cost_per_base_unit(mat) * 100) / 100 };
    });
  }

  const stockAudit: stock_audit_entry[] = Array.isArray((v as { stockAudit?: unknown }).stockAudit)
    ? ((v as { stockAudit?: unknown[] }).stockAudit as unknown[])
        .filter((row) => row && typeof row === 'object')
        .map((row) => {
          const s = row as Partial<stock_audit_entry>;
          const role: stock_actor_role = s.actorRole === 'seller' ? 'seller' : 'admin';
          const action: stock_audit_action =
            s.action === 'inventory' ||
            s.action === 'writeoff' ||
            s.action === 'receipt' ||
            s.action === 'delete_movement' ||
            s.action === 'prep'
              ? s.action
              : 'adjust';
          return {
            id: String(s.id || new_id('aud')),
            at: String(s.at || new Date().toISOString()),
            actorId: String(s.actorId || 'unknown'),
            actorName: String(s.actorName || 'неизвестно'),
            actorRole: role,
            action,
            ...(s.materialId ? { materialId: String(s.materialId) } : {}),
            ...(s.materialName ? { materialName: String(s.materialName) } : {}),
            ...(s.qtyBefore != null ? { qtyBefore: num(s.qtyBefore) } : {}),
            ...(s.qtyAfter != null ? { qtyAfter: num(s.qtyAfter) } : {}),
            ...(s.note ? { note: String(s.note) } : {}),
            ...(s.movementId ? { movementId: String(s.movementId) } : {}),
            ...(typeof s.spotId === 'string' && s.spotId.trim()
              ? { spotId: s.spotId.trim().slice(0, 80) }
              : {}),
          };
        })
    : [];

  const stockCountedAt = wipe_warehouse ? null : v.stockCountedAt ? String(v.stockCountedAt) : null;
  const stockBooksRaw = (v as { stockBooksFrom?: unknown }).stockBooksFrom;
  const stockBooksFrom = wipe_warehouse
    ? null
    : typeof stockBooksRaw === 'string' && stockBooksRaw
      ? stockBooksRaw
      : stockCountedAt;
  // v8: последняя инвентаризация — старт учёта. v9: её граммы с ценой в карточке идут в потрачено.
  if (stockBooksFrom) {
    stockMovements = stockMovements.map((mv) => {
      if (mv.type !== 'adjust' || mv.date !== stockBooksFrom) return mv;
      if ((mv.note || '').trim() !== 'инвентаризация') return mv;
      return { ...mv, note: 'служебный: старт учёта' };
    });
  }

  const stockDebtCleared = Boolean((v as { stockDebtCleared?: unknown }).stockDebtCleared);
  // v9: минусы, накопленные до нормального учёта, обнуляем один раз. плюс на полке не трогаем.
  if (stockBooksFrom && !stockDebtCleared) {
    const qty = new Map<string, number>();
    const sorted = [...stockMovements].sort(
      (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)
    );
    for (const mv of sorted) {
      const cur = qty.get(mv.materialId) ?? 0;
      if (mv.type === 'in') {
        if (!is_remainder_invoice(mv.note)) qty.set(mv.materialId, cur + mv.qty);
      } else if (mv.type === 'adjust') qty.set(mv.materialId, mv.qty);
      else qty.set(mv.materialId, cur - mv.qty);
    }
    const last = stockMovements.reduce((max, mv) => (mv.date > max ? mv.date : max), stockBooksFrom);
    const clear_at = new Date(Date.parse(last) + 1000).toISOString();
    const mats = new Map(materials.map((m) => [m.id, m]));
    const clears: stock_movement[] = [];
    for (const [materialId, q] of qty) {
      if (!(q < -0.5)) continue;
      const mat = mats.get(materialId);
      if (!mat || material_is_free(mat) || material_is_infinite(mat)) continue;
      clears.push({
        id: `mv_clear_${materialId}`,
        date: clear_at,
        type: 'adjust',
        materialId,
        qty: 0,
        note: 'служебный: обнуление минуса',
      });
    }
    clears.sort((a, b) => a.id.localeCompare(b.id));
    const have = new Set(stockMovements.map((mv) => mv.id));
    const fresh = clears.filter((mv) => !have.has(mv.id));
    if (fresh.length) stockMovements = [...stockMovements, ...fresh];
  }
  {
    const seen = new Set<string>();
    stockMovements = stockMovements.filter((mv) => {
      if (seen.has(mv.id)) return false;
      seen.add(mv.id);
      return true;
    });
  }

  {
    const moved = new Set(stockMovements.map((m) => m.materialId));
    materials = materials.filter((m) => {
      if (material_excluded_from_warehouse(m)) return false;
      if (!lumped_material_ids.has(m.id)) return true;
      return moved.has(m.id);
    });
  }

  const base: finance_state = {
    version: FINANCE_STATE_VERSION,
    materials,
    techCards,
    removedTechCardIds,
    removedMaterialIds,
    ...id_list_of(v.removedTxIds, 'removedTxIds'),
    ...id_list_of(v.removedMovementIds, 'removedMovementIds'),
    opexCategories,
    stockCategories,
    stockShelvesMigrated: true,
    equipments,
    monthsData,
    stockMovements,
    stockAudit,
    stockCountedAt,
    stockCountedAtBySpot: read_string_map((v as { stockCountedAtBySpot?: unknown }).stockCountedAtBySpot),
    stockBooksFrom,
    stockDebtCleared: stockBooksFrom ? true : stockDebtCleared,
    taxRate: num(v.taxRate, 8),
    ndflRate: num(v.ndflRate, 13),
    taxRegime: TAX_REGIMES.some((r) => r.id === v.taxRegime) ? (v.taxRegime as tax_regime) : 'ausn_income',
    taxPatentMonthly: num((v as { taxPatentMonthly?: unknown }).taxPatentMonthly),
    insuranceRate: (() => {
      const regime_id = TAX_REGIMES.some((r) => r.id === v.taxRegime) ? (v.taxRegime as tax_regime) : 'ausn_income';
      const meta = tax_regime_of({ taxRegime: regime_id });
      if (!meta.show_insurance) return 0;
      const raw = (v as { insuranceRate?: unknown }).insuranceRate;
      return raw == null || raw === '' ? meta.insurance_rate : num(raw);
    })(),
    injuryMonthly: (() => {
      const regime_id = TAX_REGIMES.some((r) => r.id === v.taxRegime) ? (v.taxRegime as tax_regime) : 'ausn_income';
      const meta = tax_regime_of({ taxRegime: regime_id });
      if (!meta.show_injury) return 0;
      const raw = (v as { injuryMonthly?: unknown }).injuryMonthly;
      if (raw == null || raw === '') return meta.injury_monthly;
      return Math.max(0, Math.round(num(raw)));
    })(),
    acquiringRate: Math.min(10, Math.max(0, num((v as { acquiringRate?: unknown }).acquiringRate))),
    customTaxes: (() => {
      const raw = (v as { customTaxes?: unknown }).customTaxes;
      if (!Array.isArray(raw)) return undefined;
      const lines = raw
        .filter((t) => t && typeof t === 'object')
        .map((t): custom_tax_line => {
          const o = t as Record<string, unknown>;
          const basis_raw = String(o.basis || 'revenue');
          const basis: custom_tax_basis =
            basis_raw === 'profit' || basis_raw === 'payroll' || basis_raw === 'fixed'
              ? basis_raw
              : 'revenue';
          return {
            id: String(o.id || new_id('ctx')),
            name: String(o.name || '').trim() || 'налог',
            basis,
            value: Math.max(0, num(o.value)),
          };
        });
      return lines.length ? lines : undefined;
    })(),
    businessPlan: normalize_business_plan((v as { businessPlan?: unknown }).businessPlan),
    planFantasy: normalize_plan_fantasy((v as { planFantasy?: unknown }).planFantasy),
    approvedPlans: normalize_approved_plans((v as { approvedPlans?: unknown }).approvedPlans),
    planKpis: normalize_plan_kpis((v as { planKpis?: unknown }).planKpis),
    prepStations: Array.isArray((v as { prepStations?: unknown }).prepStations)
      ? ((v as { prepStations?: unknown }).prepStations as finance_state['prepStations'])
      : undefined,
    prepBySpot: read_prep_by_spot((v as { prepBySpot?: unknown }).prepBySpot),
    prepRecipes: normalize_prep_recipes((v as { prepRecipes?: unknown }).prepRecipes, new Set(materials.map((m) => m.id))),
    prepBatches: read_prep_batches((v as { prepBatches?: unknown }).prepBatches),
    prepUsage: read_prep_usage((v as { prepUsage?: unknown }).prepUsage),
    prepStockMigrated: Boolean((v as { prepStockMigrated?: unknown }).prepStockMigrated),
    stockGuard: normalize_stock_guard((v as { stockGuard?: unknown }).stockGuard),
  };
  return backfill_opex_months(base);
}

function clamp_pct(n: number, max = 100) {
  return Math.min(max, Math.max(0, n));
}

function normalize_reinvest_split(raw: unknown): plan_reinvest_split {
  const d = DEFAULT_REINVEST_SPLIT;
  if (!raw || typeof raw !== 'object') return { ...d };
  const o = raw as Partial<plan_reinvest_split>;
  const marketing = Math.max(0, num(o.marketing, d.marketing));
  const equipment = Math.max(0, num(o.equipment, d.equipment));
  const stock = Math.max(0, num(o.stock, d.stock));
  const reserve = Math.max(0, num(o.reserve, d.reserve));
  const sum = marketing + equipment + stock + reserve;
  if (sum <= 0) return { ...d };
  // нормализуем к 100, чтобы слайдеры не ломали долю
  return {
    marketing: Math.round((marketing / sum) * 1000) / 10,
    equipment: Math.round((equipment / sum) * 1000) / 10,
    stock: Math.round((stock / sum) * 1000) / 10,
    reserve: Math.round((reserve / sum) * 1000) / 10,
  };
}

export function normalize_business_plan(raw: unknown): business_plan {
  const def = default_business_plan();
  if (!raw || typeof raw !== 'object') return def;
  const o = raw as Partial<business_plan>;
  const horizon_raw = Number(o.horizonMonths);
  const horizonMonths: plan_horizon =
    horizon_raw === 3 || horizon_raw === 12 ? horizon_raw : 6;
  const strategy_raw = String(o.strategyId || '');
  const strategyId: plan_strategy_id =
    strategy_raw === 'launch' ||
    strategy_raw === 'conservative' ||
    strategy_raw === 'growth' ||
    strategy_raw === 'custom' ||
    strategy_raw === 'balanced'
      ? strategy_raw
      : 'launch';
  return {
    horizonMonths,
    monthlyNetTarget: Math.max(0, Math.round(num(o.monthlyNetTarget))),
    strategyId,
    reinvestPct: clamp_pct(num(o.reinvestPct, def.reinvestPct)),
    reinvestSplit: normalize_reinvest_split(o.reinvestSplit),
    trafficGrowthPct: clamp_pct(num(o.trafficGrowthPct, def.trafficGrowthPct), 50),
    ticketGrowthPct: clamp_pct(num(o.ticketGrowthPct, def.ticketGrowthPct), 30),
    mixTiltPct: clamp_pct(num(o.mixTiltPct, def.mixTiltPct), 15),
    assumedCupsPerDay: Math.max(0, Math.min(500, Math.round(num(o.assumedCupsPerDay)))),
  };
}

function normalize_plan_metric_id(raw: unknown): plan_metric_id | null {
  const id = String(raw || '');
  return (
    [
      'revenue',
      'orders',
      'cups',
      'avg_check',
      'avg_cups_per_order',
      'net_profit',
      'unique_customers',
      'returned_customers_30d',
      'returned_customers_30d_rate',
      'writeoffs_sum',
      'taro_cups',
      'mango_marakuya_cups',
      'combos',
      'promo_taro_20_orders',
      'promo_taro_20_customers',
      'promo_taro_20_customers_with_3_plus_orders',
    ] as plan_metric_id[]
  ).includes(id as plan_metric_id)
    ? (id as plan_metric_id)
    : null;
}

function normalize_plan_metric_format(raw: unknown): plan_metric_format {
  const format = String(raw || '');
  return format === 'number' || format === 'percent' ? format : 'rub';
}

export function normalize_plan_fantasy(raw: unknown): plan_fantasy {
  const def = default_plan_fantasy();
  if (!raw || typeof raw !== 'object') return def;
  const o = raw as Partial<plan_fantasy>;
  return {
    mode: o.mode === 'manual' ? 'manual' : 'model',
    traffic: Math.max(0, Math.round(num(o.traffic))),
    conversionPct: clamp_pct(num(o.conversionPct), 100),
    avgCheck: Math.max(0, Math.round(num(o.avgCheck))),
    avgCupsPerOrder: Math.max(0, Math.round(num(o.avgCupsPerOrder, def.avgCupsPerOrder) * 10) / 10),
    cogsPct: clamp_pct(num(o.cogsPct, def.cogsPct), 100),
    rent: Math.max(0, Math.round(num(o.rent))),
    payroll: Math.max(0, Math.round(num(o.payroll))),
    otherFixed: Math.max(0, Math.round(num(o.otherFixed))),
    marketing: Math.max(0, Math.round(num(o.marketing))),
    equipment: Math.max(0, Math.round(num(o.equipment))),
    writeoffs: Math.max(0, Math.round(num(o.writeoffs))),
    taxPct: clamp_pct(num(o.taxPct), 100),
    uniqueCustomers: Math.max(0, Math.round(num(o.uniqueCustomers))),
    returnedCustomers30d: Math.max(0, Math.round(num(o.returnedCustomers30d))),
    taroCups: Math.max(0, Math.round(num(o.taroCups))),
    mangoMarakuyaCups: Math.max(0, Math.round(num(o.mangoMarakuyaCups))),
    combos: Math.max(0, Math.round(num(o.combos))),
    promoTaro20Orders: Math.max(0, Math.round(num(o.promoTaro20Orders))),
    promoTaro20Customers: Math.max(0, Math.round(num(o.promoTaro20Customers))),
    promoTaro20CustomersWith3PlusOrders: Math.max(0, Math.round(num(o.promoTaro20CustomersWith3PlusOrders))),
  };
}

function normalize_plan_metric_targets(raw: unknown): plan_metric_target[] {
  if (!Array.isArray(raw)) return [];
  const out: plan_metric_target[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Partial<plan_metric_target>;
    const id = normalize_plan_metric_id(o.id);
    if (!id) continue;
    out.push({
      id,
      label: String(o.label || id).trim() || id,
      value: Math.round(num(o.value)),
      format: normalize_plan_metric_format(o.format),
      lowerIsBetter: o.lowerIsBetter === true ? true : undefined,
    });
  }
  return out;
}

export function normalize_approved_plans(raw: unknown): approved_business_plan[] {
  if (!Array.isArray(raw)) return [];
  const out: approved_business_plan[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Partial<approved_business_plan>;
    const month = /^\d{4}-\d{2}$/.test(String(o.month || '')) ? String(o.month) : current_month_id();
    const source = o.source === 'manual' ? 'manual' : 'model';
    const metrics = normalize_plan_metric_targets(o.metrics);
    if (!metrics.length) continue;
    out.push({
      id: String(o.id || new_id('approved_plan')),
      month,
      spotId: String(o.spotId || '').trim() || undefined,
      title: String(o.title || 'план').trim() || 'план',
      source,
      createdAt: String(o.createdAt || '').trim() || new Date().toISOString(),
      metrics,
    });
  }
  return out;
}

export function normalize_plan_kpis(raw: unknown): plan_metric_id[] {
  if (!Array.isArray(raw)) return [...DEFAULT_PLAN_KPIS];
  const seen = new Set<plan_metric_id>();
  const out: plan_metric_id[] = [];
  for (const item of raw) {
    const id = normalize_plan_metric_id(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out.length ? out : [...DEFAULT_PLAN_KPIS];
}

/* ------------------------------------------------------------------ */
/* связка с меню сайта                                                  */
/* ------------------------------------------------------------------ */

function norm_name(s: string) {
  return s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"'()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const stop_words = new Set(['с', 'и', 'со', 'на', 'в', 'классический', 'классик', 'бабл', 'ти', 'чай', 'льдом', 'тапиокой']);

function name_tokens(s: string) {
  return norm_name(s)
    .split(' ')
    .filter((w) => w && !stop_words.has(w))
    .map((w) => w.replace(/(ый|ий|ой|ая|яя|ое|ее|ые|ие|ами|ами|ой|ей|ов|ев|ах|ях|а|я|ы|и|у|ю|е|о)$/u, ''))
    .filter((w) => w.length >= 3);
}

function names_match(a: string, b: string) {
  if (norm_name(a) === norm_name(b)) return true;
  const na = norm_name(a);
  const nb = norm_name(b);
  for (const [from, to] of menu_name_aliases) {
    const nf = norm_name(from);
    const nt = norm_name(to);
    if ((na.includes(nf) && nb.includes(nt)) || (nb.includes(nf) && na.includes(nt))) return true;
  }
  const ta = name_tokens(a);
  const tb = name_tokens(b);
  if (!ta.length || !tb.length) return false;
  const common = ta.filter((w) => tb.some((x) => x.startsWith(w) || w.startsWith(x)));
  return common.length >= Math.min(ta.length, tb.length) && common.length >= 1;
}

/** ключи размеров при создании техкарты: из volumes или дефолт 500/650 */
export function menu_item_size_keys(item: menu_item): string[] {
  const vols = get_item_volumes(item).map((v) => Math.round(Number(v.ml) || 0)).filter((v) => v > 0);
  if (!vols.length) return ['500', '650'];
  return vols.map(String);
}

export function size_label(key: string) {
  if (key === '1') return 'порция';
  if (/^\d+$/.test(key)) return `${key} мл`;
  return key;
}

/** цена позиции меню для размера-ключа */
export function menu_price_for_size(item: menu_item, key: string) {
  if (!/^\d+$/.test(key) || key === '1') return item.price;
  const vol = get_item_volumes(item).find((v) => String(Math.round(Number(v.ml) || 0)) === key);
  return item.price + (vol?.add ?? 0);
}

export function size_key_for_item(
  card: tech_card,
  opts: { volume?: string; name?: string; price?: number; menu_item?: menu_item }
): string {
  const keys = Object.keys(card.sizes);
  if (!keys.length) return '1';
  const from_volume = opts.volume && /^\d+$/.test(opts.volume) ? opts.volume : undefined;
  const from_name = /(\d{3,4})\s*мл/i.exec(opts.name || '')?.[1];
  const vol = from_volume || from_name;
  if (vol && card.sizes[vol]) return vol;
  if (opts.menu_item && keys.length > 1 && opts.price != null && opts.price > 0) {
    let best = keys[0];
    let best_diff = Infinity;
    for (const k of keys) {
      const diff = Math.abs(menu_price_for_size(opts.menu_item, k) - opts.price);
      if (diff < best_diff) {
        best = k;
        best_diff = diff;
      }
    }
    return best;
  }
  return keys.slice().sort((a, b) => (Number(a) || 0) - (Number(b) || 0) || a.localeCompare(b))[0];
}

/** «таро/матча со льдом» → одна техкарта с cold+hot */
const dual_temp_led_fold: Record<string, { base_id: string; name: string }> = {
  'taro-led': { base_id: 'taro', name: 'таро' },
  'matcha-latte-tiger-led': { base_id: 'matcha-latte-tiger', name: 'матча латте' },
  tc_taro_led: { base_id: 'taro', name: 'таро' },
  tc_matcha_latte_led: { base_id: 'matcha-latte-tiger', name: 'матча латте' },
};

function size_has_recipe(size: tech_card_size | undefined) {
  if (!size) return false;
  return (
    Object.keys(size.ingredients || {}).length > 0 ||
    Object.keys(size.packaging || {}).length > 0 ||
    Boolean(size.steps?.length)
  );
}

function card_has_recipe(card: tech_card) {
  return Object.values(card.sizes).some(size_has_recipe) || Boolean(card.steps?.length);
}

function fold_dual_temp_tech_cards(cards: tech_card[]) {
  const drop = new Set<string>();
  for (const led of [...cards]) {
    const fold =
      (led.menu_item_id && dual_temp_led_fold[led.menu_item_id]) ||
      dual_temp_led_fold[led.id] ||
      (/со льдом/i.test(led.name) && /таро/i.test(led.name)
        ? { base_id: 'taro', name: 'таро' }
        : /со льдом/i.test(led.name) && /матча/i.test(led.name)
          ? { base_id: 'matcha-latte-tiger', name: 'матча латте' }
          : null);
    if (!fold) continue;
    if (led.menu_item_id === fold.base_id) {
      led.name = fold.name;
      continue;
    }
    const base =
      cards.find((c) => c.menu_item_id === fold.base_id && !drop.has(c.id)) ||
      cards.find((c) => c.id === `tc_${fold.base_id}` && !drop.has(c.id));
    if (!base) {
      led.menu_item_id = fold.base_id;
      led.name = fold.name;
      led.cold = true;
      led.hot = true;
      continue;
    }
    if (!card_has_recipe(base) && card_has_recipe(led)) {
      base.sizes = Object.fromEntries(
        Object.entries(led.sizes).map(([k, s]) => [
          k,
          {
            volume: s.volume,
            ingredients: { ...s.ingredients },
            packaging: { ...s.packaging },
            ...(s.steps?.length ? { steps: s.steps.map((st) => ({ ...st })) } : {}),
            ...(s.manual ? { manual: true } : {}),
          },
        ])
      );
      if (led.steps?.length && !base.steps?.length) {
        base.steps = led.steps.map((s) => ({ ...s }));
      }
    }
    base.cold = true;
    base.hot = true;
    base.name = fold.name;
    base.menu_item_id = fold.base_id;
    drop.add(led.id);
  }
  for (const id of drop) {
    const i = cards.findIndex((c) => c.id === id);
    if (i >= 0) cards.splice(i, 1);
  }
}

/**
 * скрещивает техкарты с меню сайта:
 * — техкарта с похожим названием привязывается к позиции;
 * — для позиций меню без техкарты создаётся пустая техкарта с объёмами из меню.
 * ничего не удаляет — техкарты без позиции в меню остаются как есть.
 */
export function tech_card_removed_keys(card: { id: string; name: string; menu_item_id?: string | null }): string[] {
  const keys = [card.id];
  if (card.menu_item_id) keys.push(card.menu_item_id, `tc_${card.menu_item_id}`);
  const name = card.name.trim().toLowerCase();
  if (name) keys.push(`name:${name}`);
  return keys;
}

export function tech_card_is_removed(
  removed: Set<string>,
  card: { id: string; name: string; menu_item_id?: string | null }
): boolean {
  return tech_card_removed_keys(card).some((key) => removed.has(key));
}

export function sync_tech_cards_with_menu(state: finance_state, menu: menu_item[]): finance_state {
  const cards = state.techCards.map((c) => ({ ...c, sizes: { ...c.sizes } }));
  const removed = new Set(state.removedTechCardIds ?? []);
  const skip_categories = new Set(['комбо', 'закуски', 'добавки']);
  const linked = new Set(cards.map((c) => c.menu_item_id).filter(Boolean) as string[]);
  /** card id → (старый ключ размера → новый), чтобы перенести продажи */
  const size_renames = new Map<string, Record<string, string>>();

  for (const item of menu) {
    if (skip_categories.has(item.category)) continue;
    if (tech_card_is_removed(removed, { id: `tc_${item.id}`, name: item.name, menu_item_id: item.id })) continue;
    const keys = menu_item_size_keys(item);

    const existing = cards.find((c) => c.menu_item_id === item.id);
    const existing_empty =
      existing &&
      !Object.values(existing.sizes).some(
        (s) => Object.keys(s.ingredients).length > 0 || Object.keys(s.packaging).length > 0
      );
    if (existing && !existing_empty) {
      linked.add(item.id);
      continue;
    }
    if (linked.has(item.id) && !existing_empty) continue;
    const unlinked = cards.filter((c) => c !== existing && !c.menu_item_id);
    const by_name =
      unlinked.find((c) => norm_name(c.name) === norm_name(item.name)) ??
      unlinked.find((c) => names_match(c.name, item.name));
    if (by_name) {
      const target = existing_empty && existing ? existing : by_name;
      target.menu_item_id = item.id;
      target.name = item.name;
      // если ещё нет 500/650 — подтянуть из наследия и сразу в мл
      const migrated = migrate_sizes_to_ml(by_name.sizes);
      if (
        !keys.some((k) => target.sizes[k] && Object.keys(target.sizes[k].ingredients).length) &&
        Object.keys(migrated).length
      ) {
        const renames: Record<string, string> = {};
        const next_sizes: Record<string, tech_card_size> = { ...target.sizes };
        keys.forEach((k) => {
          const src = migrated[k] || closest_size(migrated, k);
          if (!src) return;
          next_sizes[k] = {
            volume: Number(k) || src.volume,
            ingredients: { ...src.ingredients },
            packaging: { ...src.packaging },
            ...(src.steps?.length ? { steps: src.steps.map((s) => ({ ...s, id: new_id('step') })) } : {}),
          };
          renames[k] = k;
        });
        target.sizes = next_sizes;
        if (Object.keys(renames).length) size_renames.set(target.id, renames);
      } else if (existing_empty && existing) {
        existing.sizes = Object.fromEntries(
          Object.entries(by_name.sizes).map(([k, s]) => [
            k,
            {
              ...s,
              ingredients: { ...s.ingredients },
              packaging: { ...s.packaging },
              ...(s.steps?.length ? { steps: s.steps.map((st) => ({ ...st, id: new_id('step') })) } : {}),
            },
          ])
        );
      }
      if (existing_empty && existing && by_name !== existing) {
        const idx = cards.indexOf(by_name);
        if (idx >= 0) cards.splice(idx, 1);
      }
      linked.add(item.id);
      continue;
    }

    // тёплая/холодная пара: если «чёрный сахар» уже связан — «чёрный сахар со льдом» копирует состав
    const sibling_id = item.id.endsWith('-led') ? item.id.slice(0, -4) : `${item.id}-led`;
    const sibling_card = cards.find((c) => c.menu_item_id === sibling_id);
    if (sibling_card) {
      const sizes: Record<string, tech_card_size> = {};
      for (const k of keys) {
        const src = sibling_card.sizes[k] ?? Object.values(sibling_card.sizes)[0];
        sizes[k] = src
          ? { volume: Number(k) || src.volume, ingredients: { ...src.ingredients }, packaging: { ...src.packaging } }
          : { volume: Number(k) || 0, ingredients: {}, packaging: {} };
      }
      if (existing) {
        existing.sizes = sizes;
        existing.name = item.name;
      } else {
        cards.push({ id: `tc_${item.id}`, name: item.name, menu_item_id: item.id, sizes });
      }
      linked.add(item.id);
      continue;
    }

    if (existing) {
      linked.add(item.id);
      continue;
    }

    const sizes: Record<string, tech_card_size> = {};
    for (const k of keys) {
      sizes[k] = { volume: Number(k) || 0, ingredients: {}, packaging: {} };
    }
    cards.push({ id: `tc_${item.id}`, name: item.name, menu_item_id: item.id, sizes });
    linked.add(item.id);
  }

  if (!size_renames.size) return { ...state, techCards: cards };

  // переносим продажи со старых ключей размеров на новые (суммируем, если попали в один)
  const monthsData = state.monthsData.map((m) => {
    let changed = false;
    const sales = { ...m.sales };
    for (const [card_id, renames] of size_renames) {
      const by_size = sales[card_id];
      if (!by_size) continue;
      const next: Record<string, sales_cell> = {};
      for (const [key, cell] of Object.entries(by_size)) {
        const to = renames[key] ?? key;
        const prev = next[to];
        next[to] = prev
          ? {
              qty: prev.qty + cell.qty,
              price: prev.qty + cell.qty > 0 ? Math.round((prev.price * prev.qty + cell.price * cell.qty) / (prev.qty + cell.qty)) : cell.price,
            }
          : { ...cell };
      }
      sales[card_id] = next;
      changed = true;
    }
    return changed ? { ...m, sales } : m;
  });

  return { ...state, techCards: cards, monthsData };
}

/* ------------------------------------------------------------------ */
/* расчёты                                                              */
/* ------------------------------------------------------------------ */

export function material_by_id(state: finance_state) {
  return new Map(state.materials.map((m) => [m.id, m]));
}

type station_cost_src = {
  cookedMaterialId: string;
  dryMaterialId: string;
  defaultDryG: number;
  defaultCookedG: number;
  yieldSamples?: { dryG: number; cookedG: number }[];
  extraInputs?: { materialId: string; qty: number }[];
  enabled?: boolean;
};

function prep_stations_of(state: finance_state): station_cost_src[] {
  const rows: station_cost_src[] = [...(state.prepStations ?? [])];
  for (const list of Object.values(state.prepBySpot ?? {})) {
    if (Array.isArray(list)) rows.push(...list);
  }
  return rows;
}

/** готовых грамм на 1 г сухого — та же смесь, что у кастрюли: последняя сверка 75%, остальное 25% */
function cooked_per_dry(station: station_cost_src) {
  const manual =
    station.defaultDryG > 0 && station.defaultCookedG > 0
      ? station.defaultCookedG / station.defaultDryG
      : 0;
  const samples = (station.yieldSamples ?? []).filter((sample) => sample.dryG > 0 && sample.cookedG > 0);
  if (!samples.length || manual <= 0) return manual;
  const latest = samples[samples.length - 1];
  const latest_ratio = latest.cookedG / latest.dryG;
  const older_dry = samples.reduce((sum, sample) => sum + sample.dryG, 0) - latest.dryG;
  const older_cooked = samples.reduce((sum, sample) => sum + sample.cookedG, 0) - latest.cookedG;
  const prior = older_dry > 0 ? older_cooked / older_dry : manual;
  return prior * 0.25 + latest_ratio * 0.75;
}

function prep_yield_g(prep: prep_recipe) {
  if (prep.yieldG > 0) return prep.yieldG;
  return Object.values(prep.ingredients).reduce((sum, qty) => sum + (qty > 0 ? qty : 0), 0);
}

/** партия, а если накладной нет — цена карточки. только для сырья внутри заготовки */
function raw_money(state: finance_state, material_id: string, qty: number) {
  const fifo = fifo_portion(state, material_id, qty).cost;
  if (fifo > 0) return fifo;
  const mat = state.materials.find((row) => row.id === material_id);
  if (!mat || material_is_free(mat) || material_is_infinite(mat)) return 0;
  return cost_per_base_unit(mat) * qty;
}

/** сырьё заготовки: вложенная заготовка считается своим рецептом, остальное — партией или карточкой */
function component_money(state: finance_state, material_id: string, qty: number) {
  if (!(qty > 0)) return 0;
  if (is_prep_recipe_id(material_id) || station_for_cooked(state, material_id)) {
    return material_cost(state, material_id, qty);
  }
  return raw_money(state, material_id, qty);
}

function station_for_cooked(state: finance_state, material_id: string) {
  return prep_stations_of(state).find(
    (station) =>
      station.enabled !== false &&
      station.cookedMaterialId === material_id &&
      station.dryMaterialId &&
      station.dryMaterialId !== material_id
  );
}

/**
 * стоимость `qty` базовых единиц — как при реальном списании.
 * заготовка раскладывается на своё сырьё. вода и лёд — 0.
 * берётся более ранняя партия. у сваренного без партии — сухой рецепт станции.
 */
export function material_cost(state: finance_state, material_id: string, qty: number) {
  if (!(qty > 0)) return 0;
  const prep = (state.prepRecipes ?? []).find((row) => row.id === material_id);
  if (prep) {
    const yield_g = prep_yield_g(prep);
    if (!(yield_g > 0)) return 0;
    const k = qty / yield_g;
    let sum = 0;
    for (const [id, q] of Object.entries(prep.ingredients)) {
      if (!(q > 0) || id === material_id) continue;
      sum += component_money(state, id, q * k);
    }
    return sum;
  }
  const fifo = fifo_portion(state, material_id, qty).cost;
  if (fifo > 0) return fifo;
  const station = station_for_cooked(state, material_id);
  if (!station) return 0;
  const per = cooked_per_dry(station);
  if (!(per > 0)) return 0;
  let sum = raw_money(state, station.dryMaterialId, qty / per);
  const batch = station.defaultDryG * per;
  if (batch > 0) {
    for (const extra of station.extraInputs ?? []) {
      if (!(extra.qty > 0) || !extra.materialId || extra.materialId === material_id) continue;
      sum += raw_money(state, extra.materialId, (extra.qty * qty) / batch);
    }
  }
  return sum;
}

/** из чего сложились рубли заготовки: имя сырья и его доля на эти граммы */
export function ingredient_cost_parts(
  state: finance_state,
  material_id: string,
  qty: number
): { name: string; cost: number }[] {
  if (!(qty > 0)) return [];
  const name_of = (id: string) => state.materials.find((row) => row.id === id)?.name || id;
  const prep = (state.prepRecipes ?? []).find((row) => row.id === material_id);
  if (prep) {
    const yield_g = prep_yield_g(prep);
    if (!(yield_g > 0)) return [];
    const k = qty / yield_g;
    const parts: { name: string; cost: number }[] = [];
    for (const [id, q] of Object.entries(prep.ingredients)) {
      if (!(q > 0) || id === material_id) continue;
      parts.push({ name: name_of(id), cost: component_money(state, id, q * k) });
    }
    return parts;
  }
  const station = station_for_cooked(state, material_id);
  if (!station) return [];
  const per = cooked_per_dry(station);
  if (!(per > 0)) return [];
  const parts = [{ name: name_of(station.dryMaterialId), cost: raw_money(state, station.dryMaterialId, qty / per) }];
  const batch = station.defaultDryG * per;
  if (batch > 0) {
    for (const extra of station.extraInputs ?? []) {
      if (!(extra.qty > 0) || !extra.materialId || extra.materialId === material_id) continue;
      parts.push({
        name: name_of(extra.materialId),
        cost: raw_money(state, extra.materialId, (extra.qty * qty) / batch),
      });
    }
  }
  return parts;
}

/** true, если в этих граммах есть кусок без поставки */
export function material_unpriced(state: finance_state, material_id: string, qty: number): boolean {
  if (!(qty > 0)) return false;
  const prep = (state.prepRecipes ?? []).find((p) => p.id === material_id);
  if (prep) {
    const yield_g = prep.yieldG > 0
      ? prep.yieldG
      : Object.values(prep.ingredients).reduce((sum, q) => sum + (q > 0 ? q : 0), 0);
    if (!(yield_g > 0)) return false;
    const k = qty / yield_g;
    for (const [id, q] of Object.entries(prep.ingredients)) {
      if (q > 0 && material_unpriced(state, id, q * k)) return true;
    }
    return false;
  }
  const m = state.materials.find((x) => x.id === material_id);
  if (!m || material_is_free(m) || material_is_infinite(m)) return false;
  return fifo_portion(state, material_id, qty).unpriced > 0.5;
}

const auto_large_ml = '650';
const auto_base_ml = '500';

const LOCKED_PORTION_MATERIAL_IDS = new Set([
  'tapioca',
  'jelly_lychee',
  'jb_passion',
  'jb_yogurt',
  'jb_mango',
  'jb_strawberry',
  'topping_caramel',
  'matcha',
  'juice_lemon',
]);

function qty_stays(id: string, mat: material | undefined) {
  if (is_prep_recipe_id(id)) return false;
  if (!mat) return true;
  if (base_unit(mat.unit) === 'pcs' || mat.category === 'packaging') return true;
  if (LOCKED_PORTION_MATERIAL_IDS.has(mat.id)) return true;
  return false;
}

/** 650 мл из 500: сырьё по объёму, штучная упаковка без изменений */
export function derive_size_from_base(base: tech_card_size, to_ml: number, materials: material[]): tech_card_size {
  const from_ml = base.volume || Number(auto_base_ml) || 1;
  const k = from_ml > 0 ? to_ml / from_ml : 1;
  const by_id = new Map(materials.map((m) => [m.id, m]));
  const scale_qty = (id: string, q: number) =>
    qty_stays(id, by_id.get(id)) ? q : Math.round(q * k * 10) / 10;
  const steps = base.steps?.map((step) => ({
    ...step,
    id: `${step.id}@${to_ml}`,
    qty:
      step.qty > 0 && !(step.materialId && qty_stays(step.materialId, by_id.get(step.materialId)))
        ? Math.round(step.qty * k * 10) / 10
        : step.qty,
  }));
  return {
    volume: to_ml,
    ingredients: Object.fromEntries(Object.entries(base.ingredients).map(([id, q]) => [id, scale_qty(id, q)])),
    packaging: { ...base.packaging },
    ...(steps?.length ? { steps } : {}),
  };
}

/** 650 мл без ручной правки всегда считается от 500 мл */
export function effective_card_size(card: tech_card, key: string, materials: material[]): tech_card_size | undefined {
  const stored = card.sizes[key];
  if (key === auto_large_ml && card.sizes[auto_base_ml] && !stored?.manual) {
    return derive_size_from_base(card.sizes[auto_base_ml], Number(auto_large_ml), materials);
  }
  return stored;
}

export function tech_card_cost(state: finance_state, card: tech_card, size_key: string) {
  const s = effective_card_size(card, size_key, state.materials);
  if (!s) return 0;
  let total = 0;
  for (const [id, q] of Object.entries(s.ingredients)) total += material_cost(state, id, q);
  for (const [id, q] of Object.entries(s.packaging)) total += material_cost(state, id, q);
  return total;
}

/** в порции есть ингредиент, у которого не хватает поставки с рублями */
export function tech_card_unpriced(state: finance_state, card: tech_card, size_key: string) {
  const s = effective_card_size(card, size_key, state.materials);
  if (!s) return false;
  for (const [id, q] of Object.entries(s.ingredients)) {
    if (material_unpriced(state, id, q)) return true;
  }
  for (const [id, q] of Object.entries(s.packaging)) {
    if (material_unpriced(state, id, q)) return true;
  }
  return false;
}

export function shift_month(month: string, n: number) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** техника амортизируется с месяца покупки ровно `months` месяцев, потом списана полностью */
export function equipment_active(e: equipment, month?: string) {
  if (!(e.months > 0) || !(e.price > 0)) return false;
  if (!e.from || !month) return true;
  return month >= e.from && month < shift_month(e.from, e.months);
}

/** линейная амортизация за месяц: стоимость / срок полезного использования */
export function amortization_per_month(state: Pick<finance_state, 'equipments'>, month?: string) {
  return state.equipments.reduce((s, e) => s + (equipment_active(e, month) ? e.price / e.months : 0), 0);
}

export type tx_bucket =
  | 'material'
  | 'capex'
  | 'financing'
  | 'income'
  | 'transfer'
  | 'fixed'
  | 'salary'
  | 'expense';

/** куда операция журнала попадает в отчёте о прибыли */
export function tx_bucket_of(state: Pick<finance_state, 'opexCategories'>, t: transaction): tx_bucket {
  const cat = (t.category || '').toLowerCase();
  const desc = (t.description || '').toLowerCase();
  if (cat === 'material') return 'material';
  if (cat === 'capex') return 'capex';
  if (cat === 'collection' || cat === 'encashment' || desc.includes('инкассац')) return 'transfer';
  if (cat === 'investment') return 'financing';
  if (cat === 'other_income' || t.type === 'income') return 'income';
  if (state.opexCategories.some((c) => c.id === t.category)) {
    return is_salary_opex(t.category) ? 'salary' : 'fixed';
  }
  return 'expense';
}

/** день операции по Москве */
export function tx_ymd(month: string, t: transaction) {
  if (t.at) {
    const d = new Date(t.at);
    if (Number.isFinite(d.getTime())) return moscow_today(d);
  }
  const dim = days_in_month(month);
  return `${month}-${String(Math.min(dim, Math.max(1, Math.round(t.day) || 1))).padStart(2, '0')}`;
}

/** сколько реально заплатили по каждой постоянной статье в месяце (без ФОТ) */
export function month_opex_fact(state: finance_state, month: string): Record<string, number> {
  const md = state.monthsData.find((m) => m.month === month);
  const out: Record<string, number> = {};
  for (const t of md?.transactions ?? []) {
    if (tx_bucket_of(state, t) !== 'fixed') continue;
    out[t.category] = (out[t.category] || 0) + (Number(t.amount) || 0);
  }
  return out;
}

/**
 * постоянные расходы месяца по статьям (без ФОТ).
 * если по статье в этом месяце есть оплата в операциях — берём факт, иначе сумму из модели.
 * так аренда, внесённая операцией, не считается второй раз поверх плана.
 */
export function effective_month_opex(state: finance_state, month: string) {
  const plan = resolve_month_opex(state, month);
  const fact = month_opex_fact(state, month);
  const rows: { id: string; name: string; plan: number; fact: number; value: number; from_fact: boolean }[] = [];
  for (const c of state.opexCategories) {
    if (is_salary_opex(c.id)) continue;
    const p = Math.max(0, Number(plan[c.id]) || 0);
    const f = Math.max(0, Number(fact[c.id]) || 0);
    rows.push({ id: c.id, name: c.name, plan: p, fact: f, value: f > 0 ? f : p, from_fact: f > 0 });
  }
  return { rows, total: rows.reduce((s, r) => s + r.value, 0) };
}

/** постоянные + ФОТ месяца так, как они идут в прибыль */
function month_opex_with_payroll(state: finance_state, month: string) {
  const md = state.monthsData.find((m) => m.month === month);
  const resolved_opex = resolve_month_opex(state, month);
  const pay = md
    ? resolve_month_payroll(state, { ...md, opex: resolved_opex })
    : { lines: [], net: 0, taxable: 0, ndfl: 0, insurance: 0 };
  const other = effective_month_opex(state, month).total;
  return { opex: other + pay.net, other, pay };
}

export type period_expense_row = {
  id: string;
  ymd: string;
  at: string;
  title: string;
  amount: number;
  channel: 'cash' | 'card';
  actor: string | null;
};

/** разовые траты вне постоянных статей, закупок сырья, оборудования и инкассации */
export function period_other_flows(state: finance_state, from: string, to: string) {
  const a = from <= to ? from : to;
  const b = from <= to ? to : from;
  const expenses: period_expense_row[] = [];
  let other_expense = 0;
  let other_income = 0;
  let capex = 0;
  let investments = 0;
  for (const md of state.monthsData) {
    if (md.month < a.slice(0, 7) || md.month > b.slice(0, 7)) continue;
    for (const t of md.transactions ?? []) {
      const bucket = tx_bucket_of(state, t);
      if (bucket !== 'expense' && bucket !== 'income' && bucket !== 'capex' && bucket !== 'financing') continue;
      const ymd = tx_ymd(md.month, t);
      if (ymd < a || ymd > b) continue;
      const amount = Math.max(0, Number(t.amount) || 0);
      if (bucket === 'capex') {
        capex += amount;
        continue;
      }
      if (bucket === 'financing') {
        investments += amount;
        continue;
      }
      if (bucket === 'income') {
        other_income += amount;
        continue;
      }
      other_expense += amount;
      expenses.push({
        id: t.id,
        ymd,
        at: t.at || `${ymd}T12:00:00+03:00`,
        title: (t.description || '').trim() || 'расход',
        amount,
        channel: t.channel === 'card' ? 'card' : 'cash',
        actor: t.actorName || null,
      });
    }
  }
  expenses.sort((x, y) => (x.at < y.at ? 1 : -1));
  return { other_expense, other_income, capex, investments, expenses };
}

export type month_summary = {
  month: string;
  revenue: number;
  /** расчётная себестоимость по плану продаж */
  cogs_calc: number;
  /** себестоимость продаж: расход сырья по заказам × средняя цена закупки */
  cogs_sold: number;
  /** напитки персонала */
  cogs_staff: number;
  /** списания (брак / порча) */
  cogs_writeoff: number;
  /** то, что идёт в прибыль: факт со склада, иначе план */
  cogs: number;
  /** фактические закупки сырья из операций (это касса, не себестоимость) */
  cogs_actual: number;
  opex: number;
  salary: number;
  amortization: number;
  /** комиссия банка за безнал */
  acquiring: number;
  other_income: number;
  other_expense: number;
  capex: number;
  investments: number;
  tax: number;
  ndfl: number;
  insurance: number;
  ebitda: number;
  net_profit: number;
  margin: number;
  /** точка безубыточности, ₽ выручки */
  break_even: number;
  drinks_sold: number;
};

export function summarize_month(state: finance_state, m: month_data): month_summary {
  let revenue = 0;
  let drinks_sold = 0;
  for (const card of state.techCards) {
    const sales = m.sales[card.id];
    if (!sales) continue;
    for (const [, cell] of Object.entries(sales)) {
      if (!cell) continue;
      revenue += cell.price * cell.qty;
      drinks_sold += cell.qty;
    }
  }
  for (const [mid, cell] of Object.entries(m.retailSales ?? {})) {
    const mat = state.materials.find((x) => x.id === mid);
    if (!mat || !cell || cell.qty <= 0) continue;
    revenue += cell.price * cell.qty;
  }
  const recipe_cogs = sales_fifo_cogs(state, m.sales, m.retailSales);

  const { opex, pay } = month_opex_with_payroll(state, m.month);
  const salary = pay.net;

  let cogs_actual = 0;
  let other_income = 0;
  let other_expense = 0;
  let capex_tx = 0;
  let invest_tx = 0;
  for (const t of m.transactions ?? []) {
    const a = Number(t.amount) || 0;
    const bucket = tx_bucket_of(state, t);
    if (bucket === 'material') cogs_actual += a;
    else if (bucket === 'capex') capex_tx += a;
    else if (bucket === 'financing') invest_tx += a;
    else if (bucket === 'income') other_income += a;
    else if (bucket === 'expense') other_expense += a;
  }

  const from_stock = movement_cogs(state, m.month);
  const cogs_sold = from_stock.sold;
  const cogs_staff = from_stock.staff;
  const cogs_writeoff = from_stock.writeoff;
  // себестоимость напитков — по техкартам (рецепт × цена сырья);
  // складские sale-движения — сверка; персонал/списания — отдельно из склада
  const cogs = recipe_cogs > 0 ? recipe_cogs : cogs_sold;

  const amortization = amortization_per_month(state, m.month);
  const ndfl = pay.ndfl;
  const insurance = pay.insurance + injury_monthly_of(state);

  return close_month_summary(state, {
    month: m.month,
    revenue,
    cogs_calc: recipe_cogs,
    cogs_sold,
    cogs_staff,
    cogs_writeoff,
    cogs,
    cogs_actual,
    opex,
    salary,
    amortization,
    acquiring: 0,
    other_income,
    other_expense,
    capex: (m.cashFlow?.outflowCapex ?? 0) + capex_tx,
    investments: (m.cashFlow?.inflowInvestments ?? 0) + invest_tx,
    ndfl,
    insurance,
    drinks_sold,
  });
}

export type cashflow_row = month_summary & {
  inflow: number;
  outflow: number;
  net: number;
  opening: number;
  closing: number;
  cogs_cash: number;
  cogs_is_actual: boolean;
};

/** факт выручки из заказов перекрывает план — дашборд и деньги считают одно и то же */
type month_totals = Omit<month_summary, 'tax' | 'ebitda' | 'net_profit' | 'margin' | 'break_even'>;

function close_month_summary(state: finance_state, s: month_totals): month_summary {
  const deductible =
    s.cogs +
    s.opex +
    s.other_expense +
    s.cogs_staff +
    s.cogs_writeoff +
    s.acquiring +
    s.ndfl +
    s.insurance +
    s.amortization;
  const tax = compute_month_tax(state, s.revenue, deductible, { insurance: s.insurance });
  const ebitda =
    s.revenue - s.cogs - s.opex - s.other_expense - s.cogs_staff - s.cogs_writeoff - s.acquiring + s.other_income;
  const net_profit = ebitda - s.amortization - tax - s.ndfl - s.insurance;
  const acquiring_pct = s.revenue > 0 ? s.acquiring / s.revenue : 0;
  const margin_pct = s.revenue > 0 ? (s.revenue - s.cogs) / s.revenue - acquiring_pct : 0;
  const regime = tax_regime_of(state);
  const fixed =
    s.opex +
    s.amortization +
    s.ndfl +
    s.insurance +
    s.other_expense +
    s.cogs_staff +
    s.cogs_writeoff -
    s.other_income +
    (regime.kind === 'patent' ? tax : 0) +
    (regime.id === 'custom'
      ? custom_business_tax(
          custom_taxes_of(state).filter((t) => t.basis === 'fixed'),
          0,
          0
        )
      : 0);
  let contribution = margin_pct;
  if (regime.id === 'custom') {
    let pct_rev = 0;
    let pct_profit = 0;
    for (const t of custom_taxes_of(state)) {
      const v = Math.max(0, Number(t.value) || 0) / 100;
      if (t.basis === 'revenue') pct_rev += v;
      else if (t.basis === 'profit') pct_profit += v;
    }
    contribution = margin_pct * (1 - pct_profit) - pct_rev;
  } else if (regime.kind === 'income') contribution = margin_pct - regime.rate / 100;
  else if (regime.kind === 'profit') contribution = margin_pct * (1 - regime.rate / 100);
  return {
    ...s,
    tax,
    ebitda,
    net_profit,
    margin: s.revenue > 0 ? net_profit / s.revenue : 0,
    break_even: contribution > 0 ? fixed / contribution : 0,
  };
}

/** факт выручки из заказов перекрывает план — дашборд и деньги считают одно и то же */
export function with_fact_revenue(
  s: month_summary,
  fact_revenue: number,
  state: finance_state,
  card_revenue?: number
): month_summary {
  if (!(fact_revenue > 0)) return s;
  return close_month_summary(state, {
    ...s,
    revenue: fact_revenue,
    acquiring: acquiring_of(state, card_revenue ?? 0),
  });
}

export function acquiring_of(state: Pick<finance_state, 'acquiringRate'>, card_revenue: number) {
  const rate = Math.max(0, Number(state.acquiringRate) || 0) / 100;
  return Math.max(0, card_revenue) * rate;
}

/**
 * Точка безубыточности — не «сумма расходов», а выручка в месяц, при которой чистая ≈ 0.
 * fixed = ФОТ + пост. opex + амортизация + ндфл (+ персонал/списания, если передали);
 * contribution = доля выручки после себеса и налога с продаж.
 */
export function break_even_revenue(
  state: finance_state,
  month: string,
  opts?: { margin_pct?: number; staff_writeoff_monthly?: number; acquiring_pct?: number }
): number {
  const md = state.monthsData.find((m) => m.month === month);
  if (!md) return 0;
  const { opex, pay } = month_opex_with_payroll(state, month);
  const amort = amortization_per_month(state, month);
  const regime = tax_regime_of(state);
  const fixed =
    opex +
    amort +
    pay.ndfl +
    pay.insurance +
    injury_monthly_of(state) +
    Math.max(0, opts?.staff_writeoff_monthly ?? 0) +
    (regime.kind === 'patent' ? Number(state.taxPatentMonthly) || 0 : 0) +
    (regime.id === 'custom'
      ? custom_business_tax(
          custom_taxes_of(state).filter((t) => t.basis === 'fixed'),
          0,
          0
        )
      : 0);
  const margin_pct = Math.max(0, (opts?.margin_pct ?? 0) - Math.max(0, opts?.acquiring_pct ?? 0));
  let contribution = margin_pct;
  if (regime.id === 'custom') {
    let pct_rev = 0;
    let pct_profit = 0;
    for (const t of custom_taxes_of(state)) {
      const v = Math.max(0, Number(t.value) || 0) / 100;
      if (t.basis === 'revenue') pct_rev += v;
      else if (t.basis === 'profit') pct_profit += v;
    }
    contribution = margin_pct * (1 - pct_profit) - pct_rev;
  } else if (regime.kind === 'income') contribution = margin_pct - regime.rate / 100;
  else if (regime.kind === 'profit') contribution = margin_pct * (1 - regime.rate / 100);
  return contribution > 0 ? fixed / contribution : 0;
}

/** полные суммы месяца (не доля периода) — для подсказок «в месяце» */
export function month_fixed_totals(state: finance_state, month: string) {
  const md = state.monthsData.find((m) => m.month === month);
  if (!md) return { opex: 0, salary: 0, other_opex: 0, ndfl: 0, insurance: 0, amort: 0 };
  const { opex, other, pay } = month_opex_with_payroll(state, month);
  return {
    opex,
    salary: pay.net,
    other_opex: other,
    ndfl: pay.ndfl,
    insurance: pay.insurance + injury_monthly_of(state),
    amort: amortization_per_month(state, month),
  };
}

export function with_fact_cashflow(row: cashflow_row, live: month_summary): cashflow_row {
  const inflow = live.revenue + live.investments + live.other_income;
  const outflow =
    row.cogs_cash + live.opex + live.tax + live.ndfl + live.insurance + live.capex + live.other_expense + live.acquiring;
  const net = inflow - outflow;
  return { ...row, ...live, inflow, outflow, net, opening: row.opening, closing: row.opening + net };
}

export function cashflow_table(state: finance_state): cashflow_row[] {
  let opening = 0;
  const rows: cashflow_row[] = [];
  for (const m of state.monthsData) {
    const s = summarize_month(state, m);
    const cogs_is_actual = s.cogs_actual > 0;
    const cogs_cash = cogs_is_actual ? s.cogs_actual : s.cogs_calc;
    const inflow = s.revenue + s.investments + s.other_income;
    const outflow = cogs_cash + s.opex + s.tax + s.ndfl + s.insurance + s.capex + s.other_expense;
    const net = inflow - outflow;
    rows.push({ ...s, inflow, outflow, net, opening, closing: opening + net, cogs_cash, cogs_is_actual });
    opening += net;
  }
  return rows;
}

/* ------------------------------------------------------------------ */
/* склад                                                                */
/* ------------------------------------------------------------------ */

export type stock_row = {
  material: material;
  /** остаток в базовых единицах */
  qty: number;
  /** оценка остатка, ₽ — по средней цене закупки */
  value: number;
  low: boolean;
  last_in?: string;
};

/** YYYY-MM-DD из ISO или уже из даты */
export function day_key(iso: string) {
  return iso.slice(0, 10);
}

/** отметка старта складских денег. нет — считаем весь журнал */
export function stock_books_from(state: Pick<finance_state, 'stockBooksFrom'>): string | null {
  const v = state.stockBooksFrom;
  return typeof v === 'string' && v ? v : null;
}

/** календарный день старта в Москве */
export function stock_books_day(state: Pick<finance_state, 'stockBooksFrom'>): string | null {
  const from = stock_books_from(state);
  if (!from) return null;
  const t = new Date(from);
  if (!Number.isFinite(t.getTime())) return null;
  return moscow_today(t);
}

export function moscow_today(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${day}`;
}

export function add_days(ymd: string, n: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function days_in_month(month: string) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function each_day(from: string, to: string) {
  const a = from <= to ? from : to;
  const b = from <= to ? to : from;
  const out: string[] = [];
  for (let d = a; d <= b && out.length < 400; d = add_days(d, 1)) out.push(d);
  return out;
}

const month_genitive = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

export function format_period(from: string, to: string) {
  const a = from <= to ? from : to;
  const b = from <= to ? to : from;
  const [, am, ad] = a.split('-').map(Number);
  const [, bm, bd] = b.split('-').map(Number);
  if (a === b) return `${bd} ${month_genitive[bm - 1]}`;
  if (a.slice(0, 7) === b.slice(0, 7)) return `${ad}–${bd} ${month_genitive[bm - 1]}`;
  return `${ad} ${month_genitive[am - 1].slice(0, 3)}. — ${bd} ${month_genitive[bm - 1].slice(0, 3)}.`;
}

export function prorate_fixed(state: finance_state, from: string, to: string) {
  let opex = 0;
  let salary = 0;
  let ndfl = 0;
  let insurance = 0;
  let amort = 0;
  const per_month = new Map<string, { opex: number; salary: number; ndfl: number; insurance: number; amort: number }>();
  for (const d of each_day(from, to)) {
    const month = d.slice(0, 7);
    const dim = Math.max(1, days_in_month(month));
    let m = per_month.get(month);
    if (!m) {
      const md = state.monthsData.find((x) => x.month === month);
      const t = md ? month_opex_with_payroll(state, month) : null;
      m = {
        opex: t?.opex ?? 0,
        salary: t?.pay.net ?? 0,
        ndfl: t?.pay.ndfl ?? 0,
        insurance: t ? t.pay.insurance + injury_monthly_of(state) : 0,
        amort: amortization_per_month(state, month),
      };
      per_month.set(month, m);
    }
    opex += m.opex / dim;
    salary += m.salary / dim;
    ndfl += m.ndfl / dim;
    insurance += m.insurance / dim;
    amort += m.amort / dim;
  }
  return { opex, salary, amort, ndfl, insurance };
}

export function summarize_period(
  state: finance_state,
  from: string,
  to: string,
  opts?: { revenue?: number; card_revenue?: number; sales?: Record<string, Record<string, sales_cell>> }
): month_summary {
  const fixed = prorate_fixed(state, from, to);
  const flows = period_other_flows(state, from, to);
  const from_stock = movement_cogs_range(state, from, to);
  let revenue = opts?.revenue ?? 0;
  let drinks_sold = 0;
  if (opts?.sales) {
    for (const card of state.techCards) {
      const sales = opts.sales[card.id];
      if (!sales) continue;
      for (const [, cell] of Object.entries(sales)) {
        if (!cell) continue;
        if (!(opts.revenue && opts.revenue > 0)) revenue += cell.price * cell.qty;
        drinks_sold += cell.qty;
      }
    }
  }
  const cogs_calc = opts?.sales ? sales_fifo_cogs(state, opts.sales) : 0;
  // себе по 50% входит в факт продаж, его себес уже внутри cogs_calc
  const staff_outside_sales =
    opts?.sales && cogs_calc > 0 ? from_stock.staff : from_stock.staff + from_stock.staff_on_orders;
  // чистая: себес каждого проданного напитка по техкарте; склад — персонал и списания
  const cogs = cogs_calc > 0 ? cogs_calc : from_stock.sold;
  let patent = 0;
  for (const d of each_day(from, to)) {
    patent += (Number(state.taxPatentMonthly) || 0) / Math.max(1, days_in_month(d.slice(0, 7)));
  }
  const tax_state = tax_regime_of(state).kind === 'patent' ? { ...state, taxPatentMonthly: patent } : state;
  const purchases = warehouse_purchases_range(state, from, to);
  return close_month_summary(tax_state, {
    month: (from <= to ? to : from).slice(0, 7),
    revenue,
    cogs_calc,
    cogs_sold: from_stock.sold,
    cogs_staff: staff_outside_sales,
    cogs_writeoff: from_stock.writeoff,
    cogs,
    cogs_actual: purchases,
    opex: fixed.opex,
    salary: fixed.salary,
    amortization: fixed.amort,
    acquiring: acquiring_of(state, opts?.card_revenue ?? 0),
    other_income: flows.other_income,
    other_expense: flows.other_expense,
    capex: flows.capex,
    investments: flows.investments,
    ndfl: fixed.ndfl,
    insurance: fixed.insurance,
    drinks_sold,
  });
}

/** пн=0 … вс=6 в Europe/Moscow для YYYY-MM-DD */
export function msk_weekday_mon0(ymd: string): number {
  const utc = new Date(`${ymd}T12:00:00+03:00`);
  if (Number.isNaN(utc.getTime())) return 0;
  return (utc.getUTCDay() + 6) % 7;
}

export type month_net_projection = {
  projected_net: number;
  projected_revenue: number;
  mtd_net: number;
  mtd_revenue: number;
  remaining_net: number;
  remaining_revenue: number;
  remaining_days: number;
  rentability: number;
  method: 'closed' | 'rhythm' | 'linear';
};

/**
 * Ориентир чистой на весь месяц:
 * факт MTD + остаток дней по ритму недели (ср. выручка пн…вс) × маржа MTD − известные фикс. расходы.
 * Если ритма нет — линейный темп по дням.
 */
export function project_month_net(
  state: finance_state,
  opts: {
    month_id: string;
    today: string;
    mtd: month_summary;
    /** ср. выручка по дням недели (пн=0…вс=6), обычно из store_rhythm.weekday */
    weekday_avg_revenue?: number[] | null;
  }
): month_net_projection {
  const { month_id, today, mtd } = opts;
  const dim = days_in_month(month_id);
  const month_end = `${month_id}-${String(dim).padStart(2, '0')}`;
  const elapsed = Math.max(1, Number(today.slice(8)) || 1);
  const mtd_net = mtd.net_profit;
  const mtd_revenue = mtd.revenue;
  const closed = today >= month_end || elapsed >= dim;

  if (closed) {
    const rentability = mtd_revenue > 0 ? mtd_net / mtd_revenue : 0;
    return {
      projected_net: Math.round(mtd_net),
      projected_revenue: Math.round(mtd_revenue),
      mtd_net: Math.round(mtd_net),
      mtd_revenue: Math.round(mtd_revenue),
      remaining_net: 0,
      remaining_revenue: 0,
      remaining_days: 0,
      rentability,
      method: 'closed',
    };
  }

  const tomorrow = add_days(today, 1);
  const rest_days = tomorrow <= month_end ? each_day(tomorrow, month_end) : [];
  const remaining_days = rest_days.length;

  const avgs = opts.weekday_avg_revenue;
  let remaining_revenue = 0;
  let method: month_net_projection['method'] = 'linear';

  if (avgs && avgs.length >= 7 && remaining_days > 0) {
    let sum = 0;
    for (const d of rest_days) sum += Math.max(0, Number(avgs[msk_weekday_mon0(d)]) || 0);
    if (sum > 0) {
      remaining_revenue = sum;
      method = 'rhythm';
    }
  }

  if (method === 'linear') {
    const daily = mtd_revenue / elapsed;
    remaining_revenue = daily * remaining_days;
  }

  const cogs_rate = mtd_revenue > 0 ? (mtd.cogs + mtd.acquiring) / mtd_revenue : 0;
  const remaining_cogs = remaining_revenue * cogs_rate;
  const staff_wo_daily = (mtd.cogs_staff + mtd.cogs_writeoff) / elapsed;
  const remaining_staff_wo = staff_wo_daily * remaining_days;

  const fixed =
    remaining_days > 0
      ? prorate_fixed(state, tomorrow, month_end)
      : { opex: 0, salary: 0, amort: 0, ndfl: 0, insurance: 0 };

  const regime = tax_regime_of(state);
  let remaining_tax = 0;
  if (regime.kind === 'patent') {
    remaining_tax = ((Number(state.taxPatentMonthly) || 0) / dim) * remaining_days;
  } else {
    remaining_tax = compute_month_tax(
      state,
      remaining_revenue,
      remaining_cogs + fixed.opex + remaining_staff_wo + fixed.ndfl + fixed.insurance + fixed.amort,
      { insurance: fixed.insurance }
    );
  }

  const remaining_net =
    remaining_revenue -
    remaining_cogs -
    remaining_staff_wo -
    fixed.opex -
    fixed.amort -
    remaining_tax -
    fixed.ndfl -
    fixed.insurance;

  const projected_net = mtd_net + remaining_net;
  const projected_revenue = mtd_revenue + remaining_revenue;
  const rentability = projected_revenue > 0 ? projected_net / projected_revenue : 0;

  return {
    projected_net: Math.round(projected_net),
    projected_revenue: Math.round(projected_revenue),
    mtd_net: Math.round(mtd_net),
    mtd_revenue: Math.round(mtd_revenue),
    remaining_net: Math.round(remaining_net),
    remaining_revenue: Math.round(remaining_revenue),
    remaining_days,
    rentability,
    method,
  };
}

/** себестоимость движений за период (по зафиксированному total, иначе текущая цена) */
export function movement_cogs_range(state: finance_state, from: string, to: string) {
  let sold = 0;
  let staff = 0;
  /** себе по себестоимости: заказ уже в факте продаж, второй раз в «персонал» не вычитаем */
  let staff_on_orders = 0;
  let writeoff = 0;
  const a = from <= to ? from : to;
  const b = from <= to ? to : from;
  for (const mv of state.stockMovements) {
    const d = day_key(mv.date);
    if (d < a || d > b) continue;
    const mat = state.materials.find((x) => x.id === mv.materialId);
    if (!mat || material_is_free(mat)) continue;
    const cost = movement_money(mat, mv);
    if (mv.type === 'sale') sold += cost;
    else if (mv.type === 'staff' && mv.orderId) staff_on_orders += cost;
    else if (mv.type === 'staff') staff += cost;
    else if (mv.type === 'writeoff') writeoff += cost;
  }
  return { sold, staff, staff_on_orders, writeoff };
}

/** сколько реально заплатили за закупки на склад за период (касса, не себестоимость продаж) */
export function warehouse_purchases_range(state: finance_state, from: string, to: string) {
  let spent = 0;
  const a = from <= to ? from : to;
  const b = from <= to ? to : from;
  const mats = new Map(state.materials.map((m) => [m.id, m]));
  for (const mv of state.stockMovements) {
    const d = day_key(mv.date);
    if (d < a || d > b) continue;
    if (mv.type !== 'in') continue;
    if (is_prep_convert_note(mv.note) || is_stock_bookkeeping_note(mv.note)) continue;
    const mat = mats.get(mv.materialId);
    if (!mat || material_is_infinite(mat) || material_is_free(mat)) continue;
    spent += Number(mv.total) > 0 ? Number(mv.total) : mv.qty * cost_per_base_unit(mat);
  }
  return spent;
}

export function in_day_range(iso: string, from: string, to: string) {
  const d = day_key(iso);
  return d >= from && d <= to;
}

/** остаток = последняя инвентаризация (или 0) + поступления − списания − расход по заказам − персонал */
export function stock_qty_map(state: finance_state, as_of?: string): Map<string, number> {
  const cutoff = as_of ? day_key(as_of) : null;
  const qty = new Map<string, number>();
  const free = new Set<string>(FREE_STOCK_IDS);
  for (const m of state.materials) if (material_is_free(m)) free.add(m.id);
  const sorted = [...state.stockMovements].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const mv of sorted) {
    if (cutoff && day_key(mv.date) > cutoff) continue;
    if ((mv.type === 'sale' || mv.type === 'staff') && free.has(mv.materialId)) continue;
    const cur = qty.get(mv.materialId) ?? 0;
    // поставка на остаток только ставит рубли на уже посчитанные граммы
    if (mv.type === 'in' && is_remainder_invoice(mv.note)) continue;
    if (mv.type === 'in') qty.set(mv.materialId, cur + mv.qty);
    else if (mv.type === 'adjust') qty.set(mv.materialId, mv.qty);
    else qty.set(mv.materialId, cur - mv.qty);
  }
  return qty;
}

/** партия на складе: остаток в базовых ед. и цена за 1 базу. одна позиция — несколько партий */
export type stock_batch = {
  qty: number;
  /** 0 — граммы есть, накладной нет */
  unit_cost: number;
  unpriced?: boolean;
  movementId?: string;
  date?: string;
  note?: string;
};

function batch_qty_sum(batches: stock_batch[]) {
  return batches.reduce((s, b) => s + b.qty, 0);
}

function batch_value_sum(batches: stock_batch[]) {
  return batches.reduce((s, b) => s + b.qty * b.unit_cost, 0);
}

/** съесть qty с головы очереди; вернуть себестоимость */
function fifo_take(batches: stock_batch[], qty: number, fallback_unit: number): number {
  let left = qty;
  let cost = 0;
  while (left > 1e-9 && batches.length) {
    const b = batches[0];
    const take = Math.min(b.qty, left);
    cost += take * b.unit_cost;
    b.qty -= take;
    left -= take;
    if (b.qty <= 1e-9) batches.shift();
  }
  if (left > 1e-9) cost += left * fallback_unit;
  return cost;
}

function fifo_push(
  batches: stock_batch[],
  qty: number,
  total: number,
  fallback_unit: number,
  meta?: Pick<stock_batch, 'movementId' | 'date' | 'note'>
) {
  if (qty <= 1e-9) return;
  const priced = total > 0 && Number.isFinite(total);
  const unit = priced ? total / qty : fallback_unit;
  const unpriced = !priced && unit <= 1e-9;
  batches.push({ qty, unit_cost: unit, ...meta, ...(unpriced ? { unpriced: true } : {}) });
}

function is_opening_stock_note(note?: string) {
  return !!note && note.includes('старт учёта');
}

/** накладная на уже лежащий остаток инвентаризации: граммы не прибавляет, только ставит рубли */
export function is_remainder_invoice(note?: string) {
  return !!note && note.startsWith('поставка на остаток');
}

export function unpriced_batch_qty(batches: stock_batch[]) {
  return batches.reduce(
    (s, b) => s + (b.qty > 0.5 && (b.unpriced || b.unit_cost <= 1e-9) ? b.qty : 0),
    0
  );
}

export type legacy_price_source = 'receipt' | 'used' | 'card' | 'none';

/** цена 1 базовой единицы, если она уже была: прошлая накладная, иначе списание, иначе карточка */
export function legacy_unit_cost(
  state: finance_state,
  materialId: string,
  as_of?: string
): { unit: number; source: legacy_price_source } {
  const cutoff = as_of ? day_key(as_of) : null;
  const mat = state.materials.find((m) => m.id === materialId);
  let from_in = 0;
  let from_use = 0;
  const moves = state.stockMovements
    .filter((mv) => mv.materialId === materialId && (!cutoff || day_key(mv.date) <= cutoff))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const mv of moves) {
    if (is_remainder_invoice(mv.note)) continue;
    const total = mv.total != null && Number.isFinite(Number(mv.total)) ? Number(mv.total) : 0;
    if (!(total > 0) || !(mv.qty > 0)) continue;
    if (mv.type === 'in') from_in = total / mv.qty;
    else if ((mv.type === 'sale' || mv.type === 'staff' || mv.type === 'writeoff') && !(from_use > 0)) {
      from_use = total / mv.qty;
    }
  }
  if (from_in > 1e-9) return { unit: from_in, source: 'receipt' };
  if (from_use > 1e-9) return { unit: from_use, source: 'used' };
  const card = mat ? cost_per_base_unit(mat) : 0;
  if (card > 1e-9) return { unit: card, source: 'card' };
  return { unit: 0, source: 'none' };
}

/** цена 1 базы: средняя по партиям, которые ещё лежат, иначе карточка */
function lot_fallback_unit(mat: material | undefined, batches: stock_batch[]) {
  const qty = batch_qty_sum(batches);
  const value = batch_value_sum(batches);
  if (qty > 1e-9 && value > 0) return value / qty;
  return mat ? cost_per_base_unit(mat) : 0;
}

/**
 * очереди партий по материалам (FIFO).
 * in — новая партия; sale/staff/writeoff/out — съедают с головы;
 * adjust — выравнивает остаток. лишние граммы без накладной остаются без рублей,
 * кроме старта учёта и кроме случая, когда раньше уже была поставка с рублями:
 * тогда остаток инвентаризации стоит по той старой цене.
 * «поставка на остаток» не добавляет граммы, а ставит сумму на хвост без рублей.
 */
export function fifo_batches_map(state: finance_state, as_of?: string): Map<string, stock_batch[]> {
  const cutoff = as_of ? day_key(as_of) : null;
  const mats = new Map(state.materials.map((m) => [m.id, m]));
  const queues = new Map<string, stock_batch[]>();
  const last_in_unit = new Map<string, number>();
  const sorted = [...state.stockMovements].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const mv of sorted) {
    if (cutoff && day_key(mv.date) > cutoff) continue;
    const mat = mats.get(mv.materialId);
    const q = queues.get(mv.materialId) ?? [];
    const fallback = lot_fallback_unit(mat, q);
    const meta = { movementId: mv.id, date: mv.date, ...(mv.note ? { note: mv.note } : {}) };
    if (mv.type === 'in' && is_remainder_invoice(mv.note)) {
      const total = mv.total != null && Number.isFinite(Number(mv.total)) ? Number(mv.total) : 0;
      let left = mv.qty;
      if (left > 1e-9 && total > 0) {
        const unit = total / left;
        for (let i = 0; i < q.length && left > 1e-9; i++) {
          const b = q[i];
          if (!(b.qty > 1e-9) || !(b.unpriced || b.unit_cost <= 1e-9)) continue;
          const take = Math.min(b.qty, left);
          if (take < b.qty - 1e-9) {
            q.splice(i, 0, { ...b, qty: take, unit_cost: unit, unpriced: false });
            b.qty -= take;
            left = 0;
            break;
          }
          b.unit_cost = unit;
          b.unpriced = false;
          left -= take;
        }
        last_in_unit.set(mv.materialId, unit);
      }
    } else if (mv.type === 'in') {
      const stated = mv.total != null && Number.isFinite(Number(mv.total)) ? Number(mv.total) : null;
      const total = stated != null ? stated : mv.qty * fallback;
      fifo_push(q, mv.qty, total, fallback, meta);
      if (stated != null && stated > 0 && mv.qty > 0) last_in_unit.set(mv.materialId, stated / mv.qty);
    } else if (mv.type === 'adjust') {
      const cur = batch_qty_sum(q);
      const target = Math.max(0, mv.qty);
      if (target < cur - 1e-9) fifo_take(q, cur - target, fallback);
      else if (target > cur + 1e-9) {
        const extra = target - cur;
        if (is_opening_stock_note(mv.note)) {
          const unit = mat ? cost_per_base_unit(mat) : 0;
          fifo_push(q, extra, extra * unit, unit, meta);
          if (unit > 1e-9) last_in_unit.set(mv.materialId, unit);
        } else {
          const known = last_in_unit.get(mv.materialId) || 0;
          if (known > 1e-9) fifo_push(q, extra, extra * known, known, meta);
          else fifo_push(q, extra, 0, 0, meta);
        }
      }
    } else {
      fifo_take(q, mv.qty, fallback);
    }
    queues.set(mv.materialId, q);
  }
  return queues;
}

/** стоимость остатка по FIFO, ₽ */
export function fifo_values_map(state: finance_state, as_of?: string): Map<string, number> {
  const out = new Map<string, number>();
  const mats = new Map(state.materials.map((m) => [m.id, m]));
  for (const [id, batches] of fifo_batches_map(state, as_of)) {
    const mat = mats.get(id);
    if (mat && (material_is_infinite(mat) || material_is_free(mat))) continue;
    out.set(id, batch_value_sum(batches));
  }
  return out;
}

/** сколько стоят эти граммы, если забрать их с головы очереди, и сколько из них без накладной */
export function fifo_portion(
  state: finance_state,
  materialId: string,
  qty: number
): { cost: number; unpriced: number } {
  if (!(qty > 0)) return { cost: 0, unpriced: 0 };
  const batches = (fifo_batches_map(state).get(materialId) ?? []).map((b) => ({ ...b }));
  let left = qty;
  let cost = 0;
  let unpriced = 0;
  for (const b of batches) {
    if (left <= 1e-9) break;
    const take = Math.min(b.qty, left);
    if (b.unpriced || b.unit_cost <= 1e-9) unpriced += take;
    else cost += take * b.unit_cost;
    left -= take;
  }
  if (left > 1e-9) unpriced += left;
  return { cost: Math.round(cost * 100) / 100, unpriced };
}

/** себестоимость списания qty базовых ед. по FIFO: сначала более ранняя поставка. дырка без рублей — 0 */
export function fifo_consume_cost(state: finance_state, materialId: string, qty: number): number {
  return fifo_portion(state, materialId, qty).cost;
}

/** ₽ за 1 г / мл / шт следующей партии, которая спишется. нет поставки — 0 */
export function next_lot_cost_per_base(state: finance_state, material_id: string, as_of?: string) {
  const batches = fifo_batches_map(state, as_of).get(material_id) ?? [];
  const head = batches.find((b) => b.qty > 1e-6 && b.unit_cost > 1e-9 && !b.unpriced);
  return head ? head.unit_cost : 0;
}

/** ₽ за единицу закупки следующей партии */
export function next_lot_cost_per_unit(state: finance_state, m: material, as_of?: string) {
  if (material_is_free(m)) return 0;
  return next_lot_cost_per_base(state, m.id, as_of) * base_per_unit(m.unit);
}

/** ₽ за 1 г / мл / шт по партиям, которые ещё лежат. нет партий — цена карточки */
export function lot_cost_per_base(state: finance_state, material_id: string, as_of?: string) {
  const m = state.materials.find((x) => x.id === material_id);
  if (!m || material_is_free(m)) return 0;
  const batches = fifo_batches_map(state, as_of).get(material_id) ?? [];
  const qty = batch_qty_sum(batches);
  const value = batch_value_sum(batches);
  if (qty > 1e-9 && value > 0) return value / qty;
  return cost_per_base_unit(m);
}

/** ₽ за единицу закупки материала (кг / л / шт) по оставшимся партиям */
export function lot_cost_per_unit(state: finance_state, m: material, as_of?: string) {
  if (material_is_free(m)) return 0;
  return lot_cost_per_base(state, m.id, as_of) * base_per_unit(m.unit);
}

export type warehouse_money = {
  /** деньги, которые ещё лежат на складе */
  on_hand: number;
  /** всё, что зашло: поступления и граммы инвентаризации по цене закупки */
  spent: number;
  /** себестоимость сырья, которое ушло в напитки */
  realized: number;
  /** списания и ужатие остатка при пересчёте */
  lost: number;
};

/** варка/заваривание: сухой → готовый, это не закупка и не потеря */
function is_prep_convert_note(note?: string) {
  if (!note) return false;
  return /^(варка|заваривание)\b/i.test(note.trim());
}

/** миграция / служебный сброс остатков — не закупка и не потеря */
function is_stock_bookkeeping_note(note?: string) {
  if (!note) return false;
  const n = note.trim();
  return (
    /^миграция:/i.test(n) ||
    /^служебный:/i.test(n) ||
    /^сверка:/i.test(n) ||
    /^факт:/i.test(n)
  );
}

/**
 * граммы и литры переводятся в деньги по цене закупки.
 * инвентаризация без накладной тоже считается тратой: вбитые граммы стоят своих рублей.
 * варка (out сухого + in готового) не увеличивает spent/lost — только двигает остаток.
 */
export function warehouse_money(state: finance_state, as_of?: string): warehouse_money {
  const cutoff = as_of ? day_key(as_of) : null;
  const books = stock_books_from(state);
  const mats = new Map(state.materials.map((m) => [m.id, m]));
  const qty = new Map<string, number>();
  let spent = 0;
  let realized = 0;
  let lost = 0;

  const sorted = [...state.stockMovements].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const mv of sorted) {
    if (cutoff && day_key(mv.date) > cutoff) continue;
    const mat = mats.get(mv.materialId);
    if (!mat || material_is_infinite(mat) || material_is_free(mat)) continue;
    const unit = cost_per_base_unit(mat);
    const prev = qty.get(mv.materialId) ?? 0;
    // остаток ведём с начала журнала, деньги — только после старта учёта
    const pay = !books || mv.date > books;
    const opening_receipt =
      !!books && mv.date === books && (mv.note || '').includes('старт учёта');
    if (mv.type === 'in') {
      if (!is_remainder_invoice(mv.note)) qty.set(mv.materialId, prev + mv.qty);
      if (pay && !is_prep_convert_note(mv.note) && !is_stock_bookkeeping_note(mv.note)) {
        spent += movement_money(mat, mv);
      }
    } else if (mv.type === 'out') {
      // расход на варку / производство — не потеря
      qty.set(mv.materialId, prev - mv.qty);
    } else if (mv.type === 'adjust') {
      const delta = mv.qty - prev;
      qty.set(mv.materialId, mv.qty);
      if (opening_receipt && delta > 0) {
        // старт учёта: граммы × цена, которая была на карточке в тот день
        spent += delta * unit;
      } else if (!pay || is_stock_bookkeeping_note(mv.note)) {
        /* служебные правки только двигают остаток */
      } else if (delta > 0) {
        /* лишние граммы без накладной — это не трата, пока нет поставки */
      } else lost += -delta * unit;
    } else if (mv.type === 'sale' || mv.type === 'staff') {
      qty.set(mv.materialId, prev - mv.qty);
      if (pay) realized += movement_money(mat, mv);
    } else if (mv.type === 'writeoff') {
      qty.set(mv.materialId, prev - mv.qty);
      if (pay) lost += movement_money(mat, mv);
    } else {
      qty.set(mv.materialId, prev - mv.qty);
      if (pay) lost += movement_money(mat, mv);
    }
  }

  let on_hand = 0;
  for (const v of fifo_values_map(state, as_of).values()) on_hand += v;

  const round = (n: number) => Math.round(n);
  return { on_hand: round(on_hand), spent: round(spent), realized: round(realized), lost: round(lost) };
}

/** явные списания (writeoff) в деньгах — отдельно от полного lost (инвентарь↓ + writeoff) */
export function writeoffs_money(
  state: finance_state,
  as_of?: string
): { sum: number; count: number } {
  const cutoff = as_of ? day_key(as_of) : null;
  const mats = new Map(state.materials.map((m) => [m.id, m]));
  let sum = 0;
  let count = 0;
  for (const mv of state.stockMovements) {
    if (mv.type !== 'writeoff') continue;
    if (cutoff && day_key(mv.date) > cutoff) continue;
    const mat = mats.get(mv.materialId);
    if (!mat || material_is_infinite(mat) || material_is_free(mat)) continue;
    sum += movement_money(mat, mv);
    count += 1;
  }
  return { sum: Math.round(sum), count };
}

export function stock_levels(state: finance_state, as_of?: string): stock_row[] {
  const qty = stock_qty_map(state, as_of);
  const values = fifo_values_map(state, as_of);
  const last_in = new Map<string, string>();
  for (const mv of state.stockMovements) {
    if (mv.type !== 'in') continue;
    if (as_of && day_key(mv.date) > day_key(as_of)) continue;
    const prev = last_in.get(mv.materialId);
    if (!prev || mv.date > prev) last_in.set(mv.materialId, mv.date);
  }
  return state.materials
    .filter((m) => !material_excluded_from_warehouse(m))
    .map((m) => {
      const free = material_is_free(m);
      const q = qty.get(m.id) ?? 0;
      return {
        material: m,
        qty: q,
        value: free ? 0 : Math.max(0, values.get(m.id) ?? 0),
        low: free ? false : q < 0 || (m.minStock != null && q <= m.minStock),
        last_in: last_in.get(m.id),
      };
    });
}

/** себестоимость движений месяца (по зафиксированному total, иначе текущая цена) */
export function movement_cogs(state: finance_state, month: string) {
  let sold = 0;
  let staff = 0;
  let writeoff = 0;
  for (const mv of state.stockMovements) {
    if (!mv.date.startsWith(month)) continue;
    const mat = state.materials.find((x) => x.id === mv.materialId);
    if (!mat || material_is_free(mat)) continue;
    const cost = movement_money(mat, mv);
    if (mv.type === 'sale') sold += cost;
    else if (mv.type === 'staff') staff += cost;
    else if (mv.type === 'writeoff') writeoff += cost;
  }
  return { sold, staff, writeoff };
}

/** фактический расход сырья за месяц из движений склада */
export function consumption_from_movements(state: finance_state, month: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const mv of state.stockMovements) {
    if (!mv.date.startsWith(month)) continue;
    if (mv.type !== 'sale' && mv.type !== 'staff') continue;
    out.set(mv.materialId, (out.get(mv.materialId) ?? 0) + mv.qty);
  }
  return out;
}

export function movements_in_range(state: finance_state, from: string, to: string) {
  return state.stockMovements.filter((mv) => in_day_range(mv.date, from, to));
}

function ensure_month(state: finance_state, month: string): finance_state {
  if (state.monthsData.some((m) => m.month === month)) return state;
  const seed = empty_month(month, state.opexCategories);
  const donor = find_opex_donor(state, month);
  if (donor) {
    // постоянные с донора; ФОТ не копируем — у каждого месяца свой
    for (const [id, val] of Object.entries(donor.opex ?? {})) {
      if (is_salary_opex(id)) continue;
      seed.opex[id] = Number(val) || 0;
    }
  }
  return {
    ...state,
    monthsData: [...state.monthsData, seed].sort((a, b) => a.month.localeCompare(b.month)),
  };
}

export function apply_opex_to_all_months(state: finance_state, opex: Record<string, number>): finance_state {
  const shared: Record<string, number> = {};
  for (const [id, val] of Object.entries(opex)) {
    if (is_salary_opex(id)) continue;
    shared[id] = Number(val) || 0;
  }
  return {
    ...state,
    monthsData: state.monthsData.map((m) => ({ ...m, opex: { ...m.opex, ...shared } })),
  };
}

export function add_month(state: finance_state, month: string) {
  return ensure_month(state, month);
}

export function update_month(state: finance_state, month: string, fn: (m: month_data) => month_data): finance_state {
  const s = ensure_month(state, month);
  return { ...s, monthsData: s.monthsData.map((m) => (m.month === month ? fn(m) : m)) };
}

/** журнал склада (движения + кто/что/когда) живёт не дольше этого */
export const STOCK_KEEP_MONTHS = 12;

export function stock_keep_since(now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth() - STOCK_KEEP_MONTHS, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());
}

export function stock_keep_since_iso(now = new Date()): string {
  return stock_keep_since(now).toISOString();
}

export function stock_keep_since_day(now = new Date()): string {
  const d = stock_keep_since(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function prev_day_key(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) - 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function snap_id(day: string, materialId: string, spotId?: string) {
  if (!spotId || spotId === LEGACY_SPOT_ID) return `mv_snap_${day}_${materialId}`;
  return `mv_snap_${day}_${spotId}_${materialId}`;
}

export function filter_stock_audit(entries: stock_audit_entry[] | undefined, now = new Date()): stock_audit_entry[] {
  const since = stock_keep_since_iso(now);
  return (entries ?? []).filter((e) => e.at >= since);
}

/** старше года выкидываем; остаток на границе сворачиваем в срез, чтобы факт не обнулился */
export function prune_stock_retention(state: finance_state, now = new Date()): finance_state {
  const since_day = stock_keep_since_day(now);
  const since_iso = stock_keep_since_iso(now);
  const stockAudit = (state.stockAudit ?? []).filter((e) => e.at >= since_iso);

  const recent = state.stockMovements.filter((m) => day_key(m.date) >= since_day);
  const has_old = state.stockMovements.some((m) => day_key(m.date) < since_day);
  const audit_same = stockAudit.length === (state.stockAudit ?? []).length;

  if (!has_old && audit_same) return state;

  const as_of = prev_day_key(since_day);
  const snaps: stock_movement[] = [];
  if (has_old) {
    const spots = new Set<string>();
    for (const mv of state.stockMovements) {
      if (day_key(mv.date) < since_day) spots.add(mv.spotId || LEGACY_SPOT_ID);
    }
    for (const spot of spots) {
      const opening = stock_qty_map(bind_spot(state, spot), as_of);
      for (const [materialId, qty] of opening) {
        if (!Number.isFinite(qty) || qty === 0) continue;
        snaps.push({
          id: snap_id(as_of, materialId, spot),
          date: `${as_of}T12:00:00.000Z`,
          type: 'adjust',
          materialId,
          qty,
          spotId: spot,
          note: 'срез — старше 12 месяцев',
        });
      }
    }
    snaps.sort((a, b) => a.id.localeCompare(b.id));
  }

  const stockMovements = [...snaps, ...recent.filter((m) => !m.id.startsWith('mv_snap_'))];
  return { ...state, stockMovements, stockAudit };
}

export function stock_retention_changed(before: finance_state, after: finance_state) {
  if (before.stockMovements.length !== after.stockMovements.length) return true;
  if ((before.stockAudit?.length ?? 0) !== (after.stockAudit?.length ?? 0)) return true;
  for (let i = 0; i < before.stockMovements.length; i++) {
    if (before.stockMovements[i].id !== after.stockMovements[i].id) return true;
  }
  const a = before.stockAudit ?? [];
  const b = after.stockAudit ?? [];
  for (let i = 0; i < a.length; i++) {
    if (a[i].id !== b[i].id) return true;
  }
  return false;
}

export function actor_on_movement(actor?: stock_actor | null): Partial<stock_movement> {
  if (!actor) return {};
  return { actorId: actor.id, actorName: actor.name, actorRole: actor.role };
}

function audit_actor(actor?: stock_actor | null): Pick<stock_audit_entry, 'actorId' | 'actorName' | 'actorRole'> {
  return {
    actorId: actor?.id || 'unknown',
    actorName: actor?.name?.trim() || 'неизвестно',
    actorRole: actor?.role === 'seller' ? 'seller' : 'admin',
  };
}

export function push_stock_audit(state: finance_state, entries: stock_audit_entry[]): finance_state {
  if (!entries.length) return state;
  const since = stock_keep_since_iso();
  const prev = (state.stockAudit ?? []).filter((e) => e.at >= since);
  return { ...state, stockAudit: [...prev, ...entries.filter((e) => e.at >= since)] };
}

export type receipt_input = {
  materialId: string;
  /** количество в единицах закупки (кг / л / шт …) */
  quantity: number;
  /** сумма партии, ₽ */
  total: number;
  date: string;
  note?: string;
  /** обновить цену закупки материала по этой партии */
  update_price?: boolean;
  actor?: stock_actor | null;
  /** на какую точку легла накладная */
  spotId?: string;
  /** время операции по Москве (`…+03:00`): по нему месяц и день закупки в журнале */
  at?: string;
  channel?: 'cash' | 'card';
  /** сумма или дата не указаны — закупка ждёт подтверждения в операциях */
  pending?: receipt_gap;
};

/** поступление на склад: движение + операция закупки (попадает в ДДС и P&L) */
export function apply_receipt(state: finance_state, input: receipt_input): finance_state {
  const mat = state.materials.find((m) => m.id === input.materialId);
  if (!mat || input.quantity <= 0) return state;
  const date = input.date || new Date().toISOString();
  const local = input.at || date;
  const month = local.slice(0, 7);
  const day = Math.max(1, Math.min(31, Number(local.slice(8, 10)) || 1));
  const tx_id = new_id('tx');
  const spotId = input.spotId ? resolve_stock_spot(input.spotId) : '';
  const movement: stock_movement = {
    id: new_id('mv'),
    date,
    type: 'in',
    materialId: mat.id,
    qty: input.quantity * base_per_unit(mat.unit),
    total: input.total,
    transactionId: tx_id,
    ...(input.note ? { note: input.note } : {}),
    ...(spotId ? { spotId } : {}),
    ...actor_on_movement(input.actor),
  };
  let next = update_month(state, month, (m) => ({
    ...m,
    transactions: [
      ...(m.transactions ?? []),
      {
        id: tx_id,
        day,
        type: 'expense',
        category: 'material',
        materialId: mat.id,
        quantity: input.quantity,
        amount: input.total,
        description: input.note || `поступление: ${mat.name}`,
        ...(input.at ? { at: input.at } : {}),
        ...(input.channel ? { channel: input.channel } : {}),
        ...(input.at && spotId ? { spotId } : {}),
        ...(input.pending ? { pending: input.pending } : {}),
        ...(input.actor
          ? {
              actorId: input.actor.role === 'admin' ? `admin:${input.actor.name}` : input.actor.id,
              actorName: input.actor.name,
              createdAt: new Date().toISOString(),
            }
          : {}),
      },
    ],
  }));
  next = { ...next, stockMovements: [...next.stockMovements, movement] };
  next = push_stock_audit(next, [
    {
      id: new_id('aud'),
      at: date,
      ...audit_actor(input.actor),
      action: 'receipt',
      materialId: mat.id,
      materialName: mat.name,
      qtyAfter: movement.qty,
      note: input.note,
      movementId: movement.id,
      ...(spotId ? { spotId } : {}),
    },
  ]);
  // цена последней партии — только для отображения/фолбэка; остаток в ₽ считает FIFO
  if (input.total > 0 && input.quantity > 0 && input.update_price !== false) {
    const batch_price = round_cost(input.total / input.quantity);
    next = {
      ...next,
      materials: next.materials.map((m) => (m.id === mat.id ? { ...m, costPerUnit: batch_price } : m)),
    };
  }
  return next;
}

/**
 * рубли на остаток, который уже лежит после инвентаризации.
 * количество не растёт: накладная только закрывает граммы без цены.
 */
export function apply_remainder_invoice(
  state: finance_state,
  materialId: string,
  total: number,
  date = new Date().toISOString(),
  actor?: stock_actor | null,
  /** сколько базовых единиц закрывает эта накладная. пусто — весь остаток без рублей */
  cover_base?: number,
  pack_note?: string
): finance_state {
  if (!(total > 0)) return state;
  const mat = state.materials.find((m) => m.id === materialId);
  if (!mat || material_is_free(mat)) return state;
  const uncovered = unpriced_batch_qty(fifo_batches_map(state).get(materialId) ?? []);
  if (!(uncovered > 0.5)) return state;
  const asked = cover_base != null && cover_base > 0 ? cover_base : uncovered;
  const unit = total / asked;
  let cover = Math.min(uncovered, asked);
  if (uncovered - cover <= Math.max(1, uncovered * 0.005)) cover = uncovered;
  const money = Math.round(unit * cover * 100) / 100;
  if (!(money > 0) || !(cover > 0.5)) return state;
  const purchase_qty = cover / base_per_unit(mat.unit);
  if (!(purchase_qty > 0)) return state;
  const note = `поставка на остаток · ${pack_note || format_base_qty(mat, cover)}`;
  const tx_id = new_id('tx');
  const month = date.slice(0, 7);
  const day = Math.max(1, Math.min(31, Number(date.slice(8, 10)) || 1));
  const movement: stock_movement = {
    id: new_id('mv'),
    date,
    type: 'in',
    materialId: mat.id,
    qty: cover,
    total: money,
    transactionId: tx_id,
    note,
    ...actor_on_movement(actor),
  };
  let next = update_month(state, month, (m) => ({
    ...m,
    transactions: [
      ...(m.transactions ?? []),
      {
        id: tx_id,
        day,
        type: 'expense' as const,
        category: 'material',
        materialId: mat.id,
        quantity: purchase_qty,
        amount: money,
        description: note,
        ...(actor
          ? {
              actorId: actor.role === 'admin' ? `admin:${actor.name}` : actor.id,
              actorName: actor.name,
              createdAt: new Date().toISOString(),
            }
          : {}),
      },
    ],
  }));
  next = { ...next, stockMovements: [...next.stockMovements, movement] };
  next = push_stock_audit(next, [
    {
      id: new_id('aud'),
      at: date,
      ...audit_actor(actor),
      action: 'receipt',
      materialId: mat.id,
      materialName: mat.name,
      qtyBefore: uncovered,
      qtyAfter: uncovered,
      note,
      movementId: movement.id,
    },
  ]);
  const batch_price = round_cost(money / purchase_qty);
  if (batch_price > 0) {
    next = {
      ...next,
      materials: next.materials.map((m) => (m.id === mat.id ? { ...m, costPerUnit: batch_price } : m)),
    };
  }
  return next;
}

/** списание (порча, брак, проба) — количество в базовых единицах */
/**
 * убрать все явные списания (writeoff) из журнала — остатки вернутся,
 * writeoffs_sum и часть lost обнулятся. инвентарные adjust не трогаем.
 */
export function purge_writeoff_movements(state: finance_state): {
  state: finance_state;
  removed: number;
  movementIds: string[];
} {
  const kept: stock_movement[] = [];
  const movementIds: string[] = [];
  for (const mv of state.stockMovements) {
    if (mv.type === 'writeoff') {
      movementIds.push(mv.id);
      continue;
    }
    kept.push(mv);
  }
  if (!movementIds.length) {
    return { state, removed: 0, movementIds: [] };
  }
  const id_set = new Set(movementIds);
  const stockAudit = (state.stockAudit ?? []).filter(
    (e) => e.action !== 'writeoff' && !(e.movementId && id_set.has(e.movementId))
  );
  return {
    state: { ...state, stockMovements: kept, stockAudit },
    removed: movementIds.length,
    movementIds,
  };
}

export function apply_writeoff(
  state: finance_state,
  materialId: string,
  qty: number,
  note: string,
  date = new Date().toISOString(),
  actor?: stock_actor | null
): finance_state {
  if (qty <= 0) return state;
  const mat = state.materials.find((m) => m.id === materialId);
  const before = stock_qty_map(state).get(materialId) ?? 0;
  const total = fifo_consume_cost(state, materialId, qty);
  const movement: stock_movement = {
    id: new_id('mv'),
    date,
    type: 'writeoff',
    materialId,
    qty,
    total,
    ...(note ? { note } : {}),
    ...actor_on_movement(actor),
  };
  return push_stock_audit(
    { ...state, stockMovements: [...state.stockMovements, movement] },
    [
      {
        id: new_id('aud'),
        at: date,
        ...audit_actor(actor),
        action: 'writeoff',
        materialId,
        materialName: mat?.name,
        qtyBefore: before,
        qtyAfter: before - qty,
        note,
        movementId: movement.id,
      },
    ]
  );
}

/** инвентаризация — выставляет фактический остаток (базовые единицы) */
export function apply_adjust(
  state: finance_state,
  materialId: string,
  actual_qty: number,
  note = 'инвентаризация',
  date = new Date().toISOString(),
  actor?: stock_actor | null,
  action: 'adjust' | 'inventory' = 'adjust'
): finance_state {
  const mat = state.materials.find((m) => m.id === materialId);
  const before = stock_qty_map(state).get(materialId) ?? 0;
  const movement: stock_movement = {
    id: new_id('mv'),
    date,
    type: 'adjust',
    materialId,
    qty: actual_qty,
    note,
    ...actor_on_movement(actor),
  };
  return push_stock_audit(
    { ...state, stockMovements: [...state.stockMovements, movement] },
    [
      {
        id: new_id('aud'),
        at: date,
        ...audit_actor(actor),
        action,
        materialId,
        materialName: mat?.name,
        qtyBefore: before,
        qtyAfter: actual_qty,
        note,
        movementId: movement.id,
      },
    ]
  );
}

export function apply_inventory_count(
  state: finance_state,
  facts: { materialId: string; qty: number }[],
  date = new Date().toISOString(),
  actor?: stock_actor | null
): finance_state {
  const next = facts.reduce(
    (s, f) => apply_adjust(s, f.materialId, f.qty, 'инвентаризация', date, actor, 'inventory'),
    state
  );
  return { ...next, stockCountedAt: date };
}

export function remove_stock_movement(
  state: finance_state,
  id: string,
  actor?: stock_actor | null
): finance_state {
  const mv = state.stockMovements.find((m) => m.id === id);
  let next: finance_state = { ...state, stockMovements: state.stockMovements.filter((m) => m.id !== id) };
  if (mv?.transactionId) {
    next = {
      ...next,
      monthsData: next.monthsData.map((m) => ({
        ...m,
        transactions: (m.transactions ?? []).filter((t) => t.id !== mv.transactionId),
      })),
    };
  }
  if (!mv) return next;
  const mat = state.materials.find((m) => m.id === mv.materialId);
  return push_stock_audit(next, [
    {
      id: new_id('aud'),
      at: new Date().toISOString(),
      ...audit_actor(actor),
      action: 'delete_movement',
      materialId: mv.materialId,
      materialName: mat?.name,
      note: mv.note || mv.type,
      movementId: mv.id,
    },
  ]);
}

export const sales_consumption_note = (month: string) => `расход по продажам ${month}`;

function add_recipe(
  out: Map<string, number>,
  size: tech_card_size | undefined,
  qty: number,
  preps: prep_recipe[],
  /** граммы самих заготовок — для уровня партии на кассе */
  prep_out?: Map<string, number>
) {
  if (!size || qty <= 0) return;
  for (const [id, q] of Object.entries(size.ingredients)) {
    if (!(q > 0) || is_infinite_stock(id) || is_free_stock_id(id)) continue;
    const prep = preps.find((p) => p.id === id);
    if (prep) {
      prep_out?.set(id, (prep_out.get(id) ?? 0) + q * qty);
      const implied = Object.values(prep.ingredients).reduce((sum, grams) => sum + (grams > 0 ? grams : 0), 0);
      const yield_g = prep.yieldG > 0 ? prep.yieldG : implied;
      if (!(yield_g > 0)) continue;
      const k = (q * qty) / yield_g;
      for (const [cid, cq] of Object.entries(prep.ingredients)) {
        if (!(cq > 0) || is_infinite_stock(cid) || is_free_stock_id(cid)) continue;
        out.set(cid, (out.get(cid) ?? 0) + cq * k);
      }
      continue;
    }
    out.set(id, (out.get(id) ?? 0) + q * qty);
  }
  for (const [id, q] of Object.entries(size.packaging)) out.set(id, (out.get(id) ?? 0) + q * qty);
}

export function consumption_from_sales_map(
  state: finance_state,
  sales: Record<string, Record<string, sales_cell>>,
  retail?: Record<string, sales_cell>
): Map<string, number> {
  const out = new Map<string, number>();
  for (const card of state.techCards) {
    const by_size = sales[card.id];
    if (!by_size) continue;
    for (const [key, cell] of Object.entries(by_size)) {
      add_recipe(out, effective_card_size(card, key, state.materials), cell?.qty ?? 0, state.prepRecipes ?? []);
    }
  }
  for (const [mid, cell] of Object.entries(retail ?? {})) {
    if (cell?.qty) out.set(mid, (out.get(mid) ?? 0) + cell.qty);
  }
  return out;
}

/** очереди партий и списание порциями: каждая следующая чашка берёт следующую поставку */
function walk_sales_lots(state: finance_state, sales: Record<string, Record<string, sales_cell>>) {
  const queues = new Map<string, stock_batch[]>();
  for (const [id, batches] of fifo_batches_map(state)) {
    queues.set(id, batches.map((b) => ({ ...b })));
  }
  const take = (materialId: string, qty: number) => {
    if (!(qty > 0)) return 0;
    let q = queues.get(materialId);
    if (!q) {
      q = [];
      queues.set(materialId, q);
    }
    return fifo_take(q, qty, 0);
  };
  const by_card = new Map<string, number>();
  const preps = state.prepRecipes ?? [];
  for (const card of state.techCards) {
    const by = sales[card.id];
    if (!by) continue;
    let sum = 0;
    for (const [key, cell] of Object.entries(by)) {
      if (!cell?.qty) continue;
      const need = new Map<string, number>();
      add_recipe(need, effective_card_size(card, key, state.materials), cell.qty, preps);
      for (const [id, qty] of need) sum += take(id, qty);
    }
    if (sum > 0) by_card.set(card.id, Math.round(sum * 100) / 100);
  }
  return { by_card, take };
}

/** себестоимость продаж по напиткам: чашки идут по очереди партий */
export function sales_cogs_by_card(
  state: finance_state,
  sales: Record<string, Record<string, sales_cell>>
): Map<string, number> {
  return walk_sales_lots(state, sales).by_card;
}

/** все проданные чашки и розница, рубли партий по очереди */
export function sales_fifo_cogs(
  state: finance_state,
  sales: Record<string, Record<string, sales_cell>>,
  retail?: Record<string, sales_cell>
): number {
  const { by_card, take } = walk_sales_lots(state, sales);
  let sum = 0;
  for (const v of by_card.values()) sum += v;
  if (retail) {
    const mats = new Map(state.materials.map((m) => [m.id, m]));
    for (const [id, cell] of Object.entries(retail)) {
      if (!cell?.qty) continue;
      const mat = mats.get(id);
      if (!mat || material_is_free(mat)) continue;
      sum += take(id, cell.qty * base_per_unit(mat.unit));
    }
  }
  return Math.round(sum * 100) / 100;
}

export function consumption_for_items(
  state: finance_state,
  items: order_stock_item[],
  menu: menu_item[] = []
): Map<string, number> {
  return walk_order_items(state, items, menu).raw;
}

/** граммы заготовок в заказе: id рецепта → г */
export function prep_grams_for_items(
  state: finance_state,
  items: order_stock_item[],
  menu: menu_item[] = []
): Map<string, number> {
  return walk_order_items(state, items, menu).preps;
}

type order_walk = {
  raw: Map<string, number>;
  preps: Map<string, number>;
  /** расход каждой строки заказа по техкарте, до урезания */
  lines: Map<string, number>[];
  /** комбо: расход каждого напитка внутри строки */
  parts: { name: string; need: Map<string, number> }[][];
  /** урезанное по факту: materialId → по техкарте / положили */
  cut: Map<string, { recipe: number; actual: number }>;
};

function walk_order_items(state: finance_state, items: order_stock_item[], menu: menu_item[]): order_walk {
  const out = new Map<string, number>();
  const preps = new Map<string, number>();
  const lines: Map<string, number>[] = [];
  const parts: { name: string; need: Map<string, number> }[][] = [];
  const cut = new Map<string, { recipe: number; actual: number }>();
  const menu_by_id = new Map(menu.map((m) => [m.id, m]));
  const card_by_menu = new Map(state.techCards.filter((c) => c.menu_item_id).map((c) => [c.menu_item_id as string, c]));
  for (const line of items) {
    const line_raw = new Map<string, number>();
    const line_parts: { name: string; need: Map<string, number> }[] = [];
    // комбо раскладываем на выбранные напитки — себестоимость и остатки по ним
    for (const item of expand_items_for_stock([line], menu)) {
      const card = card_by_menu.get(item.menu_id);
      if (!card) continue;
      const key = size_key_for_item(card, {
        volume: item.volume,
        name: item.name,
        price: item.price,
        menu_item: menu_by_id.get(item.menu_id),
      });
      const item_raw = new Map<string, number>();
      add_recipe(item_raw, effective_card_size(card, key, state.materials), item.quantity, state.prepRecipes ?? [], preps);
      const caps = line.combo_components?.length ? 0 : Math.max(0, Math.round(line.cheese_cap ?? 0));
      const cap_prep = caps ? find_cheese_cap_prep(state.prepRecipes ?? []) : null;
      if (cap_prep) {
        // молоко срезаем у самого напитка — молоко внутри шапки остаётся
        const milk = item_raw.get(CHEESE_CAP_MILK_ID) ?? 0;
        if (milk > 0) item_raw.set(CHEESE_CAP_MILK_ID, Math.max(0, milk - CHEESE_CAP_MILK_G * caps * item.quantity));
        const cap_size: tech_card_size = { volume: 0, ingredients: { [cap_prep.id]: CHEESE_CAP_G * caps }, packaging: {} };
        add_recipe(item_raw, cap_size, item.quantity, state.prepRecipes ?? [], preps);
      }
      for (const [id, q] of item_raw) line_raw.set(id, (line_raw.get(id) ?? 0) + q);
      if (line.combo_components?.length) line_parts.push({ name: item.name, need: item_raw });
    }
    lines.push(new Map(line_raw));
    parts.push(line_parts);
    for (const [id, grams] of Object.entries(line.prep_grams ?? {})) {
      const recipe = line_raw.get(id) ?? 0;
      if (!(recipe > 0) || !Number.isFinite(grams)) continue;
      const actual = Math.min(recipe, Math.max(0, grams));
      line_raw.set(id, actual);
      const prev = cut.get(id) ?? { recipe: 0, actual: 0 };
      cut.set(id, { recipe: prev.recipe + recipe, actual: prev.actual + actual });
    }
    for (const [id, q] of line_raw) out.set(id, (out.get(id) ?? 0) + q);
  }
  return { raw: out, preps, lines, parts, cut };
}

export type stock_shortage = {
  materialId: string;
  name: string;
  need: number;
  have: number;
  /** кастрюля/чайник, если нехватка по prep-станции */
  stationId?: string | null;
  /** сколько этого сырья просит каждая строка заказа по техкарте; у комбо — по стаканам в parts */
  lines?: { index: number; need: number; parts?: { name: string; need: number }[] }[];
};

export function prep_guard_material_ids(state: finance_state): Set<string> {
  const ids = new Set<string>(PREP_GUARD_MATERIAL_IDS);
  for (const s of state.prepStations ?? []) {
    if (s.dryMaterialId) ids.add(s.dryMaterialId);
    if (s.cookedMaterialId) ids.add(s.cookedMaterialId);
  }
  return ids;
}

/** чего не хватает для заказа по техкартам (вода/лёд пропускаем; фильтр — stockGuard) */
export function order_stock_shortages(
  state: finance_state,
  items: order_stock_item[],
  menu: menu_item[] = [],
  opts?: { releaseOrderId?: string }
): stock_shortage[] {
  const guard = stock_guard_of(state);
  if (!guard.prep && !guard.all) return [];

  const base = opts?.releaseOrderId
    ? reverse_order_consumption(state, opts.releaseOrderId)
    : state;
  const walk = walk_order_items(base, items, menu);
  const need = walk.raw;
  const have = stock_qty_map(base);
  const mats = new Map(base.materials.map((m) => [m.id, m]));
  const prep_ids = guard.prep ? prep_guard_material_ids(base) : null;
  const out: stock_shortage[] = [];
  for (const [materialId, qty] of need) {
    if (qty <= 0) continue;
    const mat = mats.get(materialId);
    if (mat ? material_is_infinite(mat) || material_is_free(mat) : is_infinite_stock(materialId) || is_free_stock_id(materialId)) continue;
    if (!guard.all && prep_ids && !prep_ids.has(materialId)) continue;
    const on_hand = have.get(materialId) ?? 0;
    if (on_hand + 0.5 < qty) {
      out.push({
        materialId,
        name: mat?.name || materialId,
        need: qty,
        have: Math.max(0, on_hand),
        lines: walk.lines
          .map((line, index) => {
            const cups = (walk.parts[index] ?? [])
              .map((p) => ({ name: p.name, need: Math.round((p.need.get(materialId) ?? 0) * 10) / 10 }))
              .filter((p) => p.need > 0);
            return {
              index,
              need: Math.round((line.get(materialId) ?? 0) * 10) / 10,
              ...(cups.length > 1 ? { parts: cups } : {}),
            };
          })
          .filter((row) => row.need > 0),
      });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

export function format_stock_shortages(state: finance_state, shortages: stock_shortage[]): string {
  if (!shortages.length) return '';
  const mats = new Map(state.materials.map((m) => [m.id, m]));
  const parts = shortages.map((s) => {
    const mat = mats.get(s.materialId) ?? {
      id: s.materialId,
      name: s.name,
      category: 'dry',
      unit: 'g' as const,
      costPerUnit: 0,
    };
    return `${s.name}: нужно ${format_base_qty(mat, s.need)}, есть ${format_base_qty(mat, s.have)}`;
  });
  return `не хватает на складе — ${parts.join('; ')}`;
}

export function reverse_order_consumption(state: finance_state, orderId: string): finance_state {
  if (!orderId) return state;
  return {
    ...state,
    stockMovements: state.stockMovements.filter((mv) => mv.orderId !== orderId),
    ...(state.prepUsage?.some((row) => row.orderId === orderId)
      ? { prepUsage: state.prepUsage.filter((row) => row.orderId !== orderId) }
      : {}),
  };
}

/** граммы заготовок по заказу — только для тех, у кого на точке идёт партия */
function record_prep_usage(
  state: finance_state,
  opts: { orderId: string; items: order_stock_item[]; date: string; menu: menu_item[] }
): finance_state {
  const batches = state.prepBatches ?? [];
  if (!batches.length) return state;
  const grams = prep_grams_for_items(state, opts.items, opts.menu);
  const live = new Map(batches.map((b) => [b.recipeId, b]));
  const added: prep_usage[] = [];
  for (const [recipeId, g] of grams) {
    if (!(g > 0) || !live.has(recipeId)) continue;
    added.push({ orderId: opts.orderId, recipeId, grams: Math.round(g * 10) / 10, date: opts.date });
  }
  // строки до последней отметки партии на уровень уже не влияют
  const kept = (state.prepUsage ?? []).filter((row) => {
    const batch = live.get(row.recipeId);
    return batch ? row.date > batch.baseAt : false;
  });
  if (!added.length && kept.length === (state.prepUsage ?? []).length) return state;
  return { ...state, prepUsage: [...kept, ...added] };
}

/** списывает сырьё по техкарте заказа; повторный вызов заменяет прошлый расход этого заказа */
export function apply_order_consumption(
  state: finance_state,
  opts: { orderId: string; items: order_stock_item[]; date?: string; kind?: 'sale' | 'staff'; menu?: menu_item[] }
): finance_state {
  const kind = opts.kind ?? (opts.items.every((i) => i.kind === 'staff') ? 'staff' : 'sale');
  const date = opts.date || new Date().toISOString();
  const next = reverse_order_consumption(state, opts.orderId);
  const walk = walk_order_items(next, opts.items, opts.menu ?? []);
  const cons = walk.raw;
  const added: stock_movement[] = [];
  // последовательный FIFO: каждое списание учитывает предыдущие строки этого заказа
  let cursor: finance_state = next;
  for (const [materialId, qty] of cons) {
    if (qty <= 0) continue;
    const mat = next.materials.find((m) => m.id === materialId);
    if (mat ? material_is_free(mat) : is_free_stock_id(materialId)) continue;
    const total = fifo_consume_cost(cursor, materialId, qty);
    const short = walk.cut.get(materialId);
    const base_note = kind === 'staff' ? `персонал ${opts.orderId.slice(0, 8)}` : `заказ ${opts.orderId.slice(0, 8)}`;
    const mv: stock_movement = {
      id: new_id('mv'),
      date,
      type: kind,
      materialId,
      qty,
      total,
      orderId: opts.orderId,
      note:
        short && short.actual < short.recipe
          ? `${base_note} · по факту ${Math.round(short.actual)} из ${Math.round(short.recipe)} г`
          : base_note,
    };
    added.push(mv);
    cursor = { ...cursor, stockMovements: [...cursor.stockMovements, mv] };
  }
  return record_prep_usage(
    { ...next, stockMovements: [...next.stockMovements, ...added] },
    { orderId: opts.orderId, items: opts.items, date, menu: opts.menu ?? [] }
  );
}

/**
 * подтягивает расход из факта заказов за месяц.
 * не трогает списания по конкретным заказам (orderId) — дописывает только разницу.
 */
export function apply_fact_consumption(
  state: finance_state,
  month: string,
  fact_sales: Record<string, Record<string, sales_cell>>
): finance_state {
  const needed = consumption_from_sales_map(state, fact_sales);
  const already = new Map<string, number>();
  for (const mv of state.stockMovements) {
    if (!mv.date.startsWith(month)) continue;
    if (mv.type !== 'sale' && mv.type !== 'staff') continue;
    if (!mv.orderId) continue;
    already.set(mv.materialId, (already.get(mv.materialId) ?? 0) + mv.qty);
  }
  const note = sales_consumption_note(month);
  const kept = state.stockMovements.filter((mv) => !(mv.type === 'sale' && !mv.orderId && mv.note === note));
  const [y, mo] = month.split('-').map(Number);
  const last_day = new Date(y, mo, 0).getDate();
  const date = `${month}-${String(last_day).padStart(2, '0')}T21:00:00.000Z`;
  const added: stock_movement[] = [];
  let cursor: finance_state = { ...state, stockMovements: kept };
  for (const [materialId, qty] of needed) {
    const rest = Math.max(0, qty - (already.get(materialId) ?? 0));
    if (rest <= 0) continue;
    const mv: stock_movement = {
      id: new_id('mv'),
      date,
      type: 'sale',
      materialId,
      qty: rest,
      total: fifo_consume_cost(cursor, materialId, rest),
      note,
    };
    added.push(mv);
    cursor = { ...cursor, stockMovements: [...cursor.stockMovements, mv] };
  }
  return { ...state, stockMovements: [...kept, ...added] };
}

/** @deprecated используйте apply_fact_consumption — план не равен расходу склада */
export function apply_sales_consumption(state: finance_state, month: string): finance_state {
  const m = state.monthsData.find((x) => x.month === month);
  if (!m) return state;
  return apply_fact_consumption(state, month, m.sales);
}

/** расчётный расход сырья по плану продаж месяца */
export function consumption_by_sales(state: finance_state, m: month_data): Map<string, number> {
  return consumption_from_sales_map(state, m.sales, m.retailSales);
}
