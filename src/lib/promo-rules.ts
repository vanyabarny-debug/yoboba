import type {
  guest_purchases,
  promo_banner,
  promo_cmp,
  promo_pos,
  promo_rule,
  promo_then,
  promo_when,
} from '@/lib/types';
import type { pos_discount } from '@/lib/pos-pricing';

export type { guest_purchases, promo_cmp, promo_pos, promo_rule, promo_then, promo_when };

export type promo_eval_cart = {
  menu_id: string;
  quantity: number;
  category?: string;
};

export type promo_eval_input = {
  guest: { purchases?: guest_purchases | null } | null;
  cart: promo_eval_cart[];
  now?: Date;
};

export type promo_hit = {
  promo: promo_banner;
  rule: promo_rule;
  discount: pos_discount | null;
  student: boolean;
  script: { title: string; body: string } | null;
  line_indices: number[];
};

export function empty_promo_pos(): promo_pos {
  return { auto: true, menu_ids: [], categories: [], rules: [] };
}

export function normalize_promo_pos(raw: unknown): promo_pos | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Partial<promo_pos>;
  const rules = Array.isArray(o.rules)
    ? o.rules
        .map((rule, i) => normalize_rule(rule, i))
        .filter((r): r is promo_rule => Boolean(r))
    : [];
  return {
    auto: o.auto !== false,
    menu_ids: Array.isArray(o.menu_ids) ? o.menu_ids.map(String).filter(Boolean) : [],
    categories: Array.isArray(o.categories) ? o.categories.map(String).filter(Boolean) : [],
    rules,
  };
}

function normalize_rule(raw: unknown, index: number): promo_rule | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<promo_rule>;
  const when = Array.isArray(o.when) ? o.when.map(normalize_when).filter((w): w is promo_when => Boolean(w)) : [];
  const then = Array.isArray(o.then) ? o.then.map(normalize_then).filter((t): t is promo_then => Boolean(t)) : [];
  if (!then.length) return null;
  return {
    id: typeof o.id === 'string' && o.id ? o.id : `rule-${index + 1}`,
    when: when.length ? when : [{ type: 'always' }],
    then,
  };
}

function normalize_when(raw: unknown): promo_when | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as promo_when;
  switch (o.type) {
    case 'always':
    case 'guest_is_new':
      return { type: o.type };
    case 'guest_orders':
      return { type: 'guest_orders', op: norm_cmp(o.op), count: num(o.count) };
    case 'guest_cups':
      return { type: 'guest_cups', op: norm_cmp(o.op), count: num(o.count) };
    case 'guest_bought_menu':
      return {
        type: 'guest_bought_menu',
        menu_ids: Array.isArray(o.menu_ids) ? o.menu_ids.map(String) : [],
        op: norm_cmp(o.op),
        count: num(o.count),
      };
    case 'guest_bought_category':
      return {
        type: 'guest_bought_category',
        categories: Array.isArray(o.categories) ? o.categories.map(String) : [],
        op: norm_cmp(o.op),
        count: num(o.count),
      };
    case 'days_since_first':
      return { type: 'days_since_first', op: o.op === 'gte' ? 'gte' : 'lte', days: num(o.days) };
    case 'days_since_last':
      return { type: 'days_since_last', op: o.op === 'gte' ? 'gte' : 'lte', days: num(o.days) };
    case 'cart_has_menu':
      return { type: 'cart_has_menu', menu_ids: Array.isArray(o.menu_ids) ? o.menu_ids.map(String) : [] };
    case 'cart_has_category':
      return {
        type: 'cart_has_category',
        categories: Array.isArray(o.categories) ? o.categories.map(String) : [],
      };
    case 'cart_qty':
      return { type: 'cart_qty', op: o.op === 'lte' ? 'lte' : 'gte', qty: num(o.qty) };
    case 'weekday':
      return {
        type: 'weekday',
        days: Array.isArray(o.days) ? o.days.map(num).filter((d) => d >= 1 && d <= 7) : [],
      };
    default:
      return null;
  }
}

function normalize_then(raw: unknown): promo_then | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as promo_then;
  switch (o.type) {
    case 'discount_pct':
      return {
        type: 'discount_pct',
        value: Math.min(100, Math.max(0, num(o.value))),
        target: o.target === 'matching' ? 'matching' : 'check',
      };
    case 'discount_rub':
      return {
        type: 'discount_rub',
        value: Math.max(0, num(o.value)),
        target: o.target === 'matching' ? 'matching' : 'check',
      };
    case 'student':
      return { type: 'student' };
    case 'script':
      return {
        type: 'script',
        title: String(o.title || '').trim() || 'напоминание',
        body: String(o.body || '').trim(),
      };
    default:
      return null;
  }
}

function norm_cmp(op: unknown): promo_cmp {
  if (op === 'eq' || op === 'lte') return op;
  return 'gte';
}

function num(n: unknown) {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
}

function cmp(left: number, op: promo_cmp, right: number) {
  if (op === 'eq') return left === right;
  if (op === 'lte') return left <= right;
  return left >= right;
}

export function matching_line_indices(
  cart: promo_eval_cart[],
  promo: promo_banner
): number[] {
  const pos = promo.pos;
  const ids = new Set([...(pos?.menu_ids ?? []), ...(promo.menu_id ? [promo.menu_id] : [])]);
  const cats = new Set(
    [...(pos?.categories ?? []), ...(promo.category ? [promo.category] : [])].map((c) =>
      c.trim().toLowerCase()
    )
  );
  if (!ids.size && !cats.size) return cart.map((_, i) => i);
  const expanded = new Set([...ids].flatMap(sibling_menu_ids));
  return cart.flatMap((line, i) => {
    if (expanded.has(line.menu_id) || sibling_menu_ids(line.menu_id).some((id) => ids.has(id))) return [i];
    if (line.category && cats.has(line.category.trim().toLowerCase())) return [i];
    return [];
  });
}

function sibling_menu_ids(id: string) {
  const raw = String(id || '').trim();
  if (!raw) return [] as string[];
  if (raw.endsWith('-led')) return [raw, raw.slice(0, -4)];
  return [raw, `${raw}-led`];
}

function bought_menu_count(purchases: guest_purchases | null | undefined, menu_ids: string[]) {
  const map = purchases?.by_menu ?? {};
  const ids = new Set(menu_ids.flatMap(sibling_menu_ids));
  let n = 0;
  for (const id of ids) n += map[id] ?? 0;
  return n;
}

function bought_category_count(purchases: guest_purchases | null | undefined, categories: string[]) {
  const map = purchases?.by_category ?? {};
  const cats = new Set(categories.map((c) => c.trim().toLowerCase()).filter(Boolean));
  let n = 0;
  for (const [key, qty] of Object.entries(map)) {
    if (cats.has(key.trim().toLowerCase())) n += qty;
  }
  return n;
}

function weekday_moscow(now: Date) {
  const day = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Moscow',
    weekday: 'short',
  }).format(now);
  const map: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  return map[day] ?? ((now.getDay() + 6) % 7) + 1;
}

function when_ok(cond: promo_when, input: promo_eval_input, promo: promo_banner): boolean {
  const purchases = input.guest?.purchases ?? null;
  const cart = input.cart;
  const now = input.now ?? new Date();
  switch (cond.type) {
    case 'always':
      return true;
    case 'guest_is_new':
      return Boolean(input.guest) && (purchases?.orders ?? 0) === 0;
    case 'guest_orders':
      if (!input.guest) return false;
      return cmp(purchases?.orders ?? 0, cond.op, cond.count);
    case 'guest_cups':
      if (!input.guest) return false;
      return cmp(purchases?.cups ?? 0, cond.op, cond.count);
    case 'guest_bought_menu': {
      if (!input.guest) return false;
      const ids = [
        ...(cond.menu_ids.length ? cond.menu_ids : promo.pos?.menu_ids ?? []),
        ...(promo.menu_id ? [promo.menu_id] : []),
      ];
      return cmp(bought_menu_count(purchases, ids), cond.op, cond.count);
    }
    case 'guest_bought_category': {
      if (!input.guest) return false;
      const cats = [
        ...(cond.categories.length ? cond.categories : promo.pos?.categories ?? []),
        ...(promo.category ? [promo.category] : []),
      ];
      return cmp(bought_category_count(purchases, cats), cond.op, cond.count);
    }
    case 'days_since_first': {
      if (!input.guest) return false;
      const days = purchases?.days_since_first ?? 0;
      return cmp(days, cond.op, cond.days);
    }
    case 'days_since_last': {
      if (!input.guest) return false;
      const days = purchases?.days_since_last ?? 0;
      return cmp(days, cond.op, cond.days);
    }
    case 'cart_has_menu': {
      const ids = new Set(
        (cond.menu_ids.length ? cond.menu_ids : promo.pos?.menu_ids ?? []).flatMap(sibling_menu_ids)
      );
      if (promo.menu_id) sibling_menu_ids(promo.menu_id).forEach((id) => ids.add(id));
      return cart.some((l) => ids.has(l.menu_id));
    }
    case 'cart_has_category': {
      const cats = new Set(
        (cond.categories.length ? cond.categories : promo.pos?.categories ?? []).map((c) =>
          c.trim().toLowerCase()
        )
      );
      if (promo.category) cats.add(promo.category.trim().toLowerCase());
      return cart.some((l) => l.category && cats.has(l.category.trim().toLowerCase()));
    }
    case 'cart_qty':
      return cmp(
        cart.reduce((s, l) => s + l.quantity, 0),
        cond.op,
        cond.qty
      );
    case 'weekday':
      return cond.days.includes(weekday_moscow(now));
    default:
      return false;
  }
}

export function evaluate_promo(promo: promo_banner, input: promo_eval_input): promo_hit[] {
  const pos = promo.pos;
  if (!pos?.rules?.length) return [];
  const hits: promo_hit[] = [];
  for (const rule of pos.rules) {
    if (!rule.when.every((cond) => when_ok(cond, input, promo))) continue;
    const lines = matching_line_indices(input.cart, promo);
    let discount: pos_discount | null = null;
    let student = false;
    let script: { title: string; body: string } | null = null;
    for (const action of rule.then) {
      if (action.type === 'student') student = true;
      if (action.type === 'script' && !script) script = { title: action.title, body: action.body };
      if (action.type === 'discount_pct' || action.type === 'discount_rub') {
        const matching = action.target === 'matching';
        if (matching && !lines.length) continue;
        discount = {
          scope: matching ? 'lines' : 'check',
          kind: action.type === 'discount_pct' ? 'pct' : 'rub',
          value: action.value,
          lines: matching ? lines : [],
        };
      }
    }
    hits.push({ promo, rule, discount, student, script, line_indices: lines });
  }
  return hits;
}

export function evaluate_promos(promos: promo_banner[], input: promo_eval_input): promo_hit[] {
  return promos.flatMap((promo) => evaluate_promo(promo, input));
}

const TOLD_KEY = 'yoboba_promo_scripts_told';

export function script_key(guest_id: string | null | undefined, promo_id: string, rule_id: string) {
  return `${guest_id || 'anon'}:${promo_id}:${rule_id}`;
}

export function was_script_told(key: string) {
  if (typeof window === 'undefined') return false;
  try {
    const raw = JSON.parse(localStorage.getItem(TOLD_KEY) || '{}') as Record<string, unknown>;
    return Boolean(raw[key]);
  } catch {
    return false;
  }
}

export function mark_script_told(key: string) {
  if (typeof window === 'undefined') return;
  try {
    const raw = JSON.parse(localStorage.getItem(TOLD_KEY) || '{}') as Record<string, string>;
    raw[key] = new Date().toISOString();
    localStorage.setItem(TOLD_KEY, JSON.stringify(raw));
  } catch {
    /* ignore */
  }
}

export const WHEN_OPTIONS: { type: promo_when['type']; label: string }[] = [
  { type: 'always', label: 'всегда' },
  { type: 'guest_is_new', label: 'гость без покупок (первый раз)' },
  { type: 'guest_orders', label: 'число заказов гостя' },
  { type: 'guest_cups', label: 'число стаканов гостя' },
  { type: 'guest_bought_menu', label: 'сколько раз покупал напиток' },
  { type: 'guest_bought_category', label: 'сколько раз покупал категорию' },
  { type: 'days_since_first', label: 'дней с первой покупки' },
  { type: 'days_since_last', label: 'дней с последней покупки' },
  { type: 'cart_has_menu', label: 'в чеке есть напиток' },
  { type: 'cart_has_category', label: 'в чеке есть категория' },
  { type: 'cart_qty', label: 'позиций в чеке' },
  { type: 'weekday', label: 'день недели' },
];

export const THEN_OPTIONS: { type: promo_then['type']; label: string }[] = [
  { type: 'discount_pct', label: 'скидка %' },
  { type: 'discount_rub', label: 'скидка ₽' },
  { type: 'student', label: 'студенческая −30%' },
  { type: 'script', label: 'команда кассиру' },
];
