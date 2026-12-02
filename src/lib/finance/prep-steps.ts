import {
  base_unit,
  format_base_qty,
  is_prep_recipe_id,
  new_id,
  stock_category_for,
  type material,
  type prep_recipe,
  type prep_step,
  type tech_card,
  type tech_card_size,
} from '@/lib/finance/model';

const COOK_ORDER = ['mixes', 'conc', 'syrups', 'toppings', 'liquids', 'prep', 'retail', 'packaging'] as const;

const HINT_BY_CAT: Record<string, string> = {
  mixes: 'насыпать',
  conc: 'добавить',
  syrups: 'добавить',
  toppings: 'выложить',
  liquids: 'налить',
  packaging: 'взять',
  retail: 'положить',
  prep: 'заготовка',
};

export type cook_step_view = {
  id: string;
  title: string;
  hint: string;
  qty_label: string;
  /** складская позиция, если шаг что-то списывает */
  materialId?: string;
  /** граммы или штуки, которые уйдут со склада */
  qty?: number;
  /** упаковка: в рецепте видна, кассир её здесь не меняет */
  locked?: boolean;
  when?: 'cold' | 'hot';
  /** как собрать заготовку этого шага. пусто, пока бариста сам не раскроет */
  make?: { id: string; title: string; hint: string; qty_label: string }[];
};

function barista_title(name: string) {
  return name
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parse_prep_steps(raw: unknown): prep_step[] | undefined {
  if (!Array.isArray(raw) || !raw.length) return undefined;
  const steps: prep_step[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const s = row as Partial<prep_step>;
    const title = String(s.title || '').trim();
    if (!title && !s.materialId) continue;
    const qty = Number(s.qty);
    const when = s.when === 'cold' || s.when === 'hot' ? s.when : undefined;
    const qty_label = String(s.qty_label || '').trim();
    steps.push({
      id: String(s.id || new_id('step')),
      title,
      ...(s.hint ? { hint: String(s.hint).trim() } : {}),
      ...(s.materialId ? { materialId: String(s.materialId) } : {}),
      qty: Number.isFinite(qty) && qty > 0 ? qty : 0,
      ...(qty_label ? { qty_label } : {}),
      ...(when ? { when } : {}),
    });
  }
  return steps.length ? steps : undefined;
}

function hint_for(mat: material) {
  if (is_prep_recipe_id(mat.id) || mat.category === 'prep') return 'заготовка';
  const cat = stock_category_for(mat);
  const n = mat.name.toLowerCase();
  if (/сироп|концентр/.test(n)) return 'добавить';
  if (/лёд|лед/.test(n)) return 'засыпать';
  return HINT_BY_CAT[cat] || 'добавить';
}

function step_from_material(mat: material, qty: number): prep_step {
  return {
    id: new_id('step'),
    title: barista_title(mat.name),
    hint: hint_for(mat),
    materialId: mat.id,
    qty,
  };
}

/** порции топпингов — не масштабировать с объёмом (тапиока 50 остаётся 50) */
const LOCKED_COOK_PORTION_IDS = new Set([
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

function qty_stays(mat: material | undefined) {
  if (mat && is_prep_recipe_id(mat.id)) return false;
  if (!mat) return true;
  if (base_unit(mat.unit) === 'pcs' || mat.category === 'packaging') return true;
  if (LOCKED_COOK_PORTION_IDS.has(mat.id)) return true;
  return false;
}

/** базовый объём для граммовок в общих этапах */
export function card_steps_base_ml(card: tech_card): number {
  const base = card.sizes['500'];
  if (base?.volume > 0) return base.volume;
  const first = Object.keys(card.sizes)
    .filter((k) => /^\d+$/.test(k))
    .sort((a, b) => Number(a) - Number(b))[0];
  if (first) return Number(first) || 500;
  return 500;
}

/** общие этапы техкарты; если пусто — поднимаем из размера (наследие) */
export function get_card_steps(card: tech_card): prep_step[] | undefined {
  if (card.steps?.length) return card.steps;
  const preferred =
    card.sizes['500'] ??
    Object.keys(card.sizes)
      .sort((a, b) => (Number(a) || 0) - (Number(b) || 0) || a.localeCompare(b))
      .map((k) => card.sizes[k])[0];
  return preferred?.steps?.length ? preferred.steps : undefined;
}

function decorate_steps(steps: prep_step[], materials: material[]): prep_step[] {
  return steps.map((s) => {
    const mat = s.materialId ? materials.find((m) => m.id === s.materialId) : undefined;
    // не trim'аем значение целиком — иначе в инпуте нельзя набрать пробел между словами
    const title = s.title ?? '';
    const hint = s.hint ?? '';
    return {
      ...s,
      title: title.trim() ? title : mat ? barista_title(mat.name) : 'шаг',
      hint: hint.trim() ? hint : mat ? hint_for(mat) : 'сделать',
    };
  });
}

/** этапы из состава размера (когда общих ещё нет) */
export function steps_from_size_ingredients(size: tech_card_size, materials: material[]): prep_step[] {
  const by_id = new Map(materials.map((m) => [m.id, m]));
  const rows: { mat: material; qty: number; pack: boolean }[] = [];
  for (const [id, qty] of Object.entries(size.ingredients || {})) {
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const mat = by_id.get(id);
    if (!mat) continue;
    rows.push({ mat, qty, pack: false });
  }
  for (const [id, qty] of Object.entries(size.packaging || {})) {
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const mat = by_id.get(id);
    if (!mat) continue;
    rows.push({ mat, qty, pack: true });
  }
  rows.sort((a, b) => {
    const ia = COOK_ORDER.indexOf(stock_category_for(a.mat) as (typeof COOK_ORDER)[number]);
    const ib = COOK_ORDER.indexOf(stock_category_for(b.mat) as (typeof COOK_ORDER)[number]);
    const ca = ia < 0 ? 99 : ia;
    const cb = ib < 0 ? 99 : ib;
    if (ca !== cb) return ca - cb;
    if (a.pack !== b.pack) return a.pack ? 1 : -1;
    return a.mat.name.localeCompare(b.mat.name, 'ru');
  });
  return rows.map((r) => step_from_material(r.mat, r.qty));
}

export function scale_prep_steps(
  steps: prep_step[],
  from_ml: number,
  to_ml: number,
  materials: material[]
): prep_step[] {
  const by_id = new Map(materials.map((m) => [m.id, m]));
  const k = from_ml > 0 ? to_ml / from_ml : 1;
  if (Math.abs(k - 1) < 0.001) return decorate_steps(steps, materials);
  return decorate_steps(
    steps.map((s) => {
      const mat = s.materialId ? by_id.get(s.materialId) : undefined;
      const qty =
        s.qty > 0 && !qty_stays(mat) ? Math.round(s.qty * k * 10) / 10 : s.qty;
      return { ...s, qty };
    }),
    materials
  );
}

/** этапы для редактора: общие, без пересчёта объёма */
export function resolved_card_prep_steps(card: tech_card, materials: material[]): prep_step[] {
  const saved = get_card_steps(card);
  if (saved?.length) return decorate_steps(saved, materials);
  const base_key = card.sizes['500']
    ? '500'
    : Object.keys(card.sizes).sort((a, b) => (Number(a) || 0) - (Number(b) || 0))[0];
  const base = base_key ? card.sizes[base_key] : undefined;
  return base ? steps_from_size_ingredients(base, materials) : [];
}

/** этапы для кассира под выбранный объём */
export function resolved_prep_steps_for_volume(
  card: tech_card,
  size_key: string,
  materials: material[],
  size?: tech_card_size
): prep_step[] {
  const saved = get_card_steps(card);
  const volume = size?.volume || Number(size_key) || card_steps_base_ml(card);
  // ручной 650: граммы из sizes['650'], а не слепой ×1.3 от шагов 500
  if (size?.manual && size.ingredients && Object.keys(size.ingredients).length > 0) {
    const overlaid = saved?.length
      ? decorate_steps(
          saved.flatMap((s) => {
            if (!s.materialId) return [s];
            const q = size.ingredients[s.materialId];
            if (!(q > 0)) return [];
            return [{ ...s, qty: q }];
          }),
          materials
        )
      : steps_from_size_ingredients(size, materials);
    const have = new Set(overlaid.map((s) => s.materialId).filter((id): id is string => Boolean(id)));
    const extra: prep_step[] = [];
    for (const [id, qty] of Object.entries(size.ingredients)) {
      if (!(qty > 0) || have.has(id)) continue;
      const mat = materials.find((m) => m.id === id);
      if (!mat || stock_category_for(mat) === 'packaging') continue;
      extra.push(step_from_material(mat, qty));
    }
    return extra.length ? [...overlaid, ...extra] : overlaid;
  }
  if (saved?.length) {
    return scale_prep_steps(saved, card_steps_base_ml(card), volume, materials);
  }
  if (size) return steps_from_size_ingredients(size, materials);
  return [];
}

/** @deprecated используйте resolved_prep_steps_for_volume / resolved_card_prep_steps */
export function resolved_prep_steps(size: tech_card_size, materials: material[]): prep_step[] {
  if (size.steps?.length) return decorate_steps(size.steps, materials);
  return steps_from_size_ingredients(size, materials);
}

function prep_yield_g(prep: prep_recipe) {
  if (prep.yieldG > 0) return prep.yieldG;
  return Object.values(prep.ingredients).reduce((sum, qty) => sum + (qty > 0 ? qty : 0), 0);
}

/** шаги заготовки на граммы, которые кладут в этот стакан */
export function attach_prep_howto(
  views: cook_step_view[],
  source: prep_step[],
  preps: prep_recipe[],
  materials: material[]
): cook_step_view[] {
  const by_id = new Map(materials.map((m) => [m.id, m]));
  return views.map((view, index) => {
    const src = source[index];
    const prep = src?.materialId ? preps.find((row) => row.id === src.materialId) : undefined;
    if (!prep) return view;
    const yield_g = prep_yield_g(prep);
    const k = yield_g > 0 && src.qty > 0 ? src.qty / yield_g : 0;
    const raw: prep_step[] = prep.steps?.length
      ? prep.steps
      : Object.entries(prep.ingredients)
          .filter(([, qty]) => qty > 0)
          .map(([id, qty]) => {
            const mat = by_id.get(id);
            return {
              id,
              title: mat ? barista_title(mat.name) : id,
              hint: mat ? hint_for(mat) : 'добавить',
              materialId: id,
              qty,
            };
          });
    if (!raw.length) return view;
    const make = raw.map((step) => {
      const qty = k > 0 ? Math.round(step.qty * k * 10) / 10 : step.qty;
      const mat = step.materialId ? by_id.get(step.materialId) : undefined;
      const unit = unit_label_for_material(mat) || 'г';
      const plain =
        qty > 0
          ? `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(qty)} ${unit}`
          : '';
      return {
        id: step.id,
        title: step.title.trim() || (mat ? barista_title(mat.name) : 'шаг'),
        hint: step.hint?.trim() || (mat ? hint_for(mat) : 'добавить'),
        qty_label: step.qty_label || (mat && qty > 0 ? format_base_qty(mat, qty) : plain),
      };
    });
    return { ...view, make };
  });
}

export function cook_steps_view(steps: prep_step[], materials: material[]): cook_step_view[] {
  const by_id = new Map(materials.map((m) => [m.id, m]));
  return steps.map((s) => {
    const mat = s.materialId ? by_id.get(s.materialId) : undefined;
    const unit = unit_label_for_material(mat) || 'г';
    const plain =
      s.qty > 0
        ? `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(Math.round(s.qty * 10) / 10)} ${unit}`
        : '';
    return {
      id: s.id,
      title: s.title,
      hint: s.hint || 'добавить',
      qty_label: s.qty_label || (mat && s.qty > 0 ? format_base_qty(mat, s.qty) : plain),
      ...(s.materialId ? { materialId: s.materialId, qty: s.qty } : {}),
      ...(mat && stock_category_for(mat) === 'packaging' ? { locked: true } : {}),
      ...(s.when ? { when: s.when } : {}),
    };
  });
}

export function ingredients_from_steps(
  steps: prep_step[],
  materials: material[]
): { ingredients: Record<string, number>; packaging: Record<string, number>; saw_pack: boolean } {
  const by_id = new Map(materials.map((m) => [m.id, m]));
  const ingredients: Record<string, number> = {};
  const packaging: Record<string, number> = {};
  let saw_pack = false;
  for (const s of steps) {
    if (!s.materialId) continue;
    const q = Number(s.qty);
    // 0 г оставляем — только что добавленная позиция в редакторе
    if (!Number.isFinite(q) || q < 0) continue;
    const mat = by_id.get(s.materialId);
    // нет карточки в переданном списке — грамм всё равно оставляем, иначе шаг есть, а склад его не видит
    if (!mat) {
      ingredients[s.materialId] = (ingredients[s.materialId] || 0) + q;
      continue;
    }
    const cat = stock_category_for(mat);
    if (cat === 'packaging') {
      saw_pack = true;
      packaging[s.materialId] = (packaging[s.materialId] || 0) + q;
    } else {
      ingredients[s.materialId] = (ingredients[s.materialId] || 0) + q;
    }
  }
  return { ingredients, packaging, saw_pack };
}

export function apply_steps_to_size(
  size: tech_card_size,
  steps: prep_step[],
  materials: material[]
): tech_card_size {
  const { ingredients, packaging, saw_pack } = ingredients_from_steps(steps, materials);
  return {
    ...size,
    ingredients,
    packaging: saw_pack ? packaging : { ...size.packaging },
    steps,
  };
}

/**
 * этап говорит «положить N г», а в составе базового размера этой позиции нет.
 * касса списывает только состав — без дописи стакан уходит со склада без тапиоки и чая.
 * уже записанные граммы не трогаем.
 */
export function backfill_step_ingredients(card: tech_card): tech_card {
  const steps = card.steps ?? [];
  if (!steps.length) return card;
  const base_key = card.sizes['500']
    ? '500'
    : Object.keys(card.sizes)
        .filter((k) => /^\d+$/.test(k))
        .sort((a, b) => Number(a) - Number(b))[0];
  const base = base_key ? card.sizes[base_key] : undefined;
  if (!base_key || !base) return card;
  const add = new Map<string, number>();
  for (const step of steps) {
    if (!step.materialId || !(step.qty > 0)) continue;
    add.set(step.materialId, (add.get(step.materialId) ?? 0) + step.qty);
  }
  if (!add.size) return card;
  const ingredients = { ...base.ingredients };
  let changed = false;
  for (const [id, qty] of add) {
    if (ingredients[id] == null) {
      ingredients[id] = Math.round(qty * 10) / 10;
      changed = true;
    }
  }
  if (!changed) return card;
  return {
    ...card,
    sizes: {
      ...card.sizes,
      [base_key]: { ...base, ingredients },
    },
  };
}

/** пишет общие этапы на карту и синхронизирует состав базового размера */
export function apply_steps_to_card(
  card: tech_card,
  steps: prep_step[],
  materials: material[]
): tech_card {
  const base_key = card.sizes['500']
    ? '500'
    : Object.keys(card.sizes).sort((a, b) => (Number(a) || 0) - (Number(b) || 0))[0];
  if (!base_key || !card.sizes[base_key]) {
    return { ...card, steps: steps.length ? steps : undefined };
  }
  const { ingredients, packaging, saw_pack } = ingredients_from_steps(steps, materials);
  const base = card.sizes[base_key];
  const next_base: tech_card_size = {
    volume: base.volume || Number(base_key) || card_steps_base_ml(card),
    ingredients,
    packaging: saw_pack ? packaging : { ...base.packaging },
  };
  // авто-650 пересчитается через effective_card_size; ручной 650 не трогаем
  return {
    ...card,
    steps: steps.length ? steps : undefined,
    sizes: { ...card.sizes, [base_key]: next_base },
  };
}

/**
 * ингредиенты → этапы (и обратно через apply_steps_to_card).
 * действия без materialId сохраняем; граммы по складу обновляем.
 * qty 0 оставляем — только что добавленная строка в UI.
 */
export function apply_ingredients_to_card(
  card: tech_card,
  ingredients: Record<string, number>,
  materials: material[]
): tech_card {
  const by_id = new Map(materials.map((m) => [m.id, m]));
  const existing = get_card_steps(card) ?? [];
  const assigned = new Set<string>();
  const next: prep_step[] = [];
  const kept = Object.fromEntries(
    Object.entries(ingredients).filter(([, q]) => Number.isFinite(Number(q)) && Number(q) >= 0)
  );

  for (const s of existing) {
    if (!s.materialId) {
      next.push(s);
      continue;
    }
    const mat = by_id.get(s.materialId);
    if (mat && stock_category_for(mat) === 'packaging') {
      next.push(s);
      continue;
    }
    if (assigned.has(s.materialId)) continue;
    if (!(s.materialId in kept)) continue;
    const q = Number(kept[s.materialId]) || 0;
    next.push({ ...s, qty: q });
    assigned.add(s.materialId);
  }

  for (const [id, raw] of Object.entries(kept)) {
    if (assigned.has(id)) continue;
    const q = Number(raw) || 0;
    const mat = by_id.get(id);
    if (!mat || stock_category_for(mat) === 'packaging') continue;
    next.push(step_from_material(mat, q));
    assigned.add(id);
  }

  const synced = apply_steps_to_card(card, next, materials);
  const base_key = synced.sizes['500']
    ? '500'
    : Object.keys(synced.sizes).sort((a, b) => (Number(a) || 0) - (Number(b) || 0))[0];
  if (!base_key || !synced.sizes[base_key]) return synced;
  return {
    ...synced,
    sizes: {
      ...synced.sizes,
      [base_key]: {
        ...synced.sizes[base_key],
        ingredients: { ...kept },
      },
    },
  };
}

/** упаковка → этапы упаковки + состав; съедобные этапы не трогаем */
export function apply_packaging_to_card(
  card: tech_card,
  packaging: Record<string, number>,
  materials: material[]
): tech_card {
  const by_id = new Map(materials.map((m) => [m.id, m]));
  const existing = get_card_steps(card) ?? [];
  const assigned = new Set<string>();
  const next: prep_step[] = [];

  for (const s of existing) {
    if (!s.materialId) {
      next.push(s);
      continue;
    }
    const mat = by_id.get(s.materialId);
    if (!mat || stock_category_for(mat) !== 'packaging') {
      next.push(s);
      continue;
    }
    if (assigned.has(s.materialId)) continue;
    const q = Number(packaging[s.materialId]);
    if (Number.isFinite(q) && q > 0) {
      next.push({ ...s, qty: q });
      assigned.add(s.materialId);
    }
  }

  for (const [id, raw] of Object.entries(packaging)) {
    if (assigned.has(id)) continue;
    const q = Number(raw);
    if (!(q > 0)) continue;
    const mat = by_id.get(id);
    if (!mat || stock_category_for(mat) !== 'packaging') continue;
    next.push(step_from_material(mat, q));
    assigned.add(id);
  }

  const with_steps = apply_steps_to_card(card, next, materials);
  const base_key = with_steps.sizes['500']
    ? '500'
    : Object.keys(with_steps.sizes).sort((a, b) => (Number(a) || 0) - (Number(b) || 0))[0];
  if (!base_key || !with_steps.sizes[base_key]) return with_steps;
  return {
    ...with_steps,
    sizes: {
      ...with_steps.sizes,
      [base_key]: {
        ...with_steps.sizes[base_key],
        packaging: { ...packaging },
      },
    },
  };
}

export function scale_steps(steps: prep_step[] | undefined, k: number): prep_step[] | undefined {
  if (!steps?.length) return steps;
  return steps.map((s) => ({
    ...s,
    id: new_id('step'),
    qty: s.qty > 0 ? Math.round(s.qty * k * 10) / 10 : 0,
  }));
}

export function clone_size_with_steps(size: tech_card_size): tech_card_size {
  return {
    volume: size.volume,
    ingredients: { ...size.ingredients },
    packaging: { ...size.packaging },
    ...(size.manual ? { manual: true } : {}),
  };
}

export function unit_label_for_material(mat: material | undefined) {
  if (!mat) return '';
  const b = base_unit(mat.unit);
  if (b === 'pcs') return 'шт';
  if (b === 'g') return 'г';
  return 'мл';
}

export type public_recipe = {
  menu_id: string;
  name: string;
  sizes: Record<
    string,
    {
      key: string;
      volume: number;
      label: string;
      steps: cook_step_view[];
    }
  >;
};

/**
 * кассир поправил граммы размера.
 * базовый размер переписывает этапы — с него считается авто-650.
 * отдельный размер помечается ручным и списывается как есть.
 */
export function save_cashier_recipe(
  card: tech_card,
  sizeKey: string,
  lines: { materialId: string; qty: number }[],
  materials: material[]
): tech_card {
  const by_id = new Map(materials.map((m) => [m.id, m]));
  const ingredients: Record<string, number> = {};
  for (const line of lines) {
    const id = String(line.materialId || '').trim();
    const qty = Math.round((Number(line.qty) || 0) * 10) / 10;
    const mat = by_id.get(id);
    if (!id || !(qty > 0) || (mat && stock_category_for(mat) === 'packaging')) continue;
    ingredients[id] = Math.round(((ingredients[id] || 0) + qty) * 10) / 10;
  }
  const base_key = card.sizes['500']
    ? '500'
    : Object.keys(card.sizes).sort((a, b) => (Number(a) || 0) - (Number(b) || 0))[0];
  if (!base_key || sizeKey === base_key || !/^\d+$/.test(sizeKey)) {
    return apply_ingredients_to_card(card, ingredients, materials);
  }
  const existing = card.sizes[sizeKey];
  const volume = existing?.volume || Number(sizeKey) || 0;
  return {
    ...card,
    sizes: {
      ...card.sizes,
      [sizeKey]: {
        volume,
        ingredients,
        packaging: { ...(existing?.packaging || {}) },
        manual: true,
      },
    },
  };
}

export function pick_recipe_size(recipe: public_recipe | undefined, volume?: string) {
  if (!recipe) return null;
  const keys = Object.keys(recipe.sizes);
  if (!keys.length) return null;
  if (volume && recipe.sizes[volume]) return recipe.sizes[volume];
  if (volume && /^\d+$/.test(volume)) {
    const want = Number(volume);
    return keys
      .map((k) => recipe.sizes[k])
      .reduce((best, cur) =>
        Math.abs(cur.volume - want) < Math.abs(best.volume - want) ? cur : best
      );
  }
  return recipe.sizes[keys.sort((a, b) => (Number(a) || 0) - (Number(b) || 0))[0]];
}
