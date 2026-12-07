'use client';

import { empty_promo_pos, THEN_OPTIONS, WHEN_OPTIONS } from '@/lib/promo-rules';
import type { menu_item, promo_pos, promo_rule, promo_then, promo_when } from '@/lib/types';

type props = {
  value?: promo_pos;
  on_change: (next: promo_pos) => void;
  categories: string[];
  items: menu_item[];
};

function new_id() {
  return `rule-${Date.now().toString(36)}`;
}

function default_when(type: promo_when['type']): promo_when {
  switch (type) {
    case 'guest_orders':
    case 'guest_cups':
      return { type, op: 'eq', count: 0 };
    case 'guest_bought_menu':
      return { type, menu_ids: [], op: 'eq', count: 0 };
    case 'guest_bought_category':
      return { type, categories: [], op: 'eq', count: 0 };
    case 'days_since_first':
    case 'days_since_last':
      return { type, op: 'lte', days: 7 };
    case 'cart_has_menu':
      return { type, menu_ids: [] };
    case 'cart_has_category':
      return { type, categories: [] };
    case 'cart_qty':
      return { type, op: 'gte', qty: 1 };
    case 'weekday':
      return { type, days: [1, 2, 3, 4, 5] };
    case 'guest_is_new':
      return { type: 'guest_is_new' };
    default:
      return { type: 'always' };
  }
}

function default_then(type: promo_then['type']): promo_then {
  switch (type) {
    case 'discount_pct':
      return { type, value: 20, target: 'matching' };
    case 'discount_rub':
      return { type, value: 50, target: 'check' };
    case 'student':
      return { type: 'student' };
    default:
      return {
        type: 'script',
        title: 'расскажи об акции',
        body: 'гостю первый напиток — расскажи про скидку 20% на таро в течение 7 дней.',
      };
  }
}

export default function PromoPosRules({ value, on_change, categories, items }: props) {
  const pos = value ?? empty_promo_pos();

  function patch(next: Partial<promo_pos>) {
    on_change({ ...pos, ...next });
  }

  function set_rule(index: number, rule: promo_rule) {
    const rules = pos.rules.slice();
    rules[index] = rule;
    patch({ rules });
  }

  return (
    <div className="space-y-3 rounded-xl border border-surface p-3">
      <p className="text-xs font-medium text-neutral-500">касса</p>
      <p className="text-[11px] leading-snug text-neutral-400">
        условия складываются через «и». пример: новый гость + в чеке таро + не больше 7 дней с первой покупки → скидка 20% на напитки акции. отдельно: первый стакан → команда кассиру, пока не нажмёт «рассказал».
      </p>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={pos.auto}
          onChange={(e) => patch({ auto: e.target.checked })}
        />
        применять автоматически, если условия совпали
      </label>

      <label className="block space-y-1">
        <span className="text-xs text-neutral-500">напитки акции</span>
        <select
          multiple
          value={pos.menu_ids ?? []}
          onChange={(e) =>
            patch({
              menu_ids: [...e.target.selectedOptions].map((o) => o.value),
            })
          }
          className="h-28 w-full rounded-xl border border-surface px-2 py-1.5 text-sm"
        >
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-1">
        <span className="text-xs text-neutral-500">или категории</span>
        <select
          multiple
          value={pos.categories ?? []}
          onChange={(e) =>
            patch({
              categories: [...e.target.selectedOptions].map((o) => o.value),
            })
          }
          className="h-24 w-full rounded-xl border border-surface px-2 py-1.5 text-sm capitalize"
        >
          {categories.map((c) => (
            <option key={c} value={c} className="capitalize">
              {c}
            </option>
          ))}
        </select>
      </label>

      <div className="space-y-2">
        {pos.rules.map((rule, index) => (
          <div key={rule.id} className="space-y-2 rounded-xl bg-surface/50 p-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-neutral-600">правило {index + 1}</p>
              <button
                type="button"
                className="text-xs text-neutral-400 hover:text-neutral-800"
                onClick={() => patch({ rules: pos.rules.filter((_, i) => i !== index) })}
              >
                убрать
              </button>
            </div>

            <p className="text-[11px] text-neutral-400">если</p>
            {rule.when.map((cond, wi) => (
              <WhenRow
                key={`${rule.id}-w-${wi}`}
                cond={cond}
                categories={categories}
                items={items}
                on_change={(next) => {
                  const when = rule.when.slice();
                  when[wi] = next;
                  set_rule(index, { ...rule, when });
                }}
                on_remove={() =>
                  set_rule(index, { ...rule, when: rule.when.filter((_, i) => i !== wi) })
                }
              />
            ))}
            <button
              type="button"
              className="text-xs text-neutral-500 hover:text-neutral-900"
              onClick={() => set_rule(index, { ...rule, when: [...rule.when, { type: 'always' }] })}
            >
              + условие
            </button>

            <p className="text-[11px] text-neutral-400">то</p>
            {rule.then.map((action, ti) => (
              <ThenRow
                key={`${rule.id}-t-${ti}`}
                action={action}
                on_change={(next) => {
                  const then = rule.then.slice();
                  then[ti] = next;
                  set_rule(index, { ...rule, then });
                }}
                on_remove={() =>
                  set_rule(index, { ...rule, then: rule.then.filter((_, i) => i !== ti) })
                }
              />
            ))}
            <button
              type="button"
              className="text-xs text-neutral-500 hover:text-neutral-900"
              onClick={() =>
                set_rule(index, {
                  ...rule,
                  then: [...rule.then, default_then('discount_pct')],
                })
              }
            >
              + действие
            </button>
          </div>
        ))}
        <button
          type="button"
          className="text-sm text-neutral-600 hover:text-neutral-900"
          onClick={() =>
            patch({
              rules: [
                ...pos.rules,
                {
                  id: new_id(),
                  when: [{ type: 'guest_is_new' }],
                  then: [default_then('script')],
                },
              ],
            })
          }
        >
          + правило
        </button>
      </div>
    </div>
  );
}

function WhenRow({
  cond,
  categories,
  items,
  on_change,
  on_remove,
}: {
  cond: promo_when;
  categories: string[];
  items: menu_item[];
  on_change: (next: promo_when) => void;
  on_remove: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <select
        value={cond.type}
        onChange={(e) => on_change(default_when(e.target.value as promo_when['type']))}
        className="rounded-lg border border-surface bg-white px-2 py-1 text-xs"
      >
        {WHEN_OPTIONS.map((o) => (
          <option key={o.type} value={o.type}>
            {o.label}
          </option>
        ))}
      </select>
      {cond.type === 'guest_orders' || cond.type === 'guest_cups' ? (
        <>
          <Op value={cond.op} on_change={(op) => on_change({ ...cond, op })} />
          <input
            type="number"
            min={0}
            value={cond.count}
            onChange={(e) => on_change({ ...cond, count: Number(e.target.value) || 0 })}
            className="w-16 rounded-lg border border-surface px-2 py-1 text-xs"
          />
        </>
      ) : null}
      {cond.type === 'guest_bought_menu' ? (
        <>
          <select
            value={cond.menu_ids[0] || ''}
            onChange={(e) =>
              on_change({ ...cond, menu_ids: e.target.value ? [e.target.value] : [] })
            }
            className="min-w-[8rem] rounded-lg border border-surface bg-white px-2 py-1 text-xs"
          >
            <option value="">из напитков акции</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <Op value={cond.op} on_change={(op) => on_change({ ...cond, op })} />
          <input
            type="number"
            min={0}
            value={cond.count}
            onChange={(e) => on_change({ ...cond, count: Number(e.target.value) || 0 })}
            className="w-16 rounded-lg border border-surface px-2 py-1 text-xs"
          />
          <span className="text-xs text-neutral-400">раз</span>
        </>
      ) : null}
      {cond.type === 'guest_bought_category' ? (
        <>
          <select
            value={cond.categories[0] || ''}
            onChange={(e) =>
              on_change({ ...cond, categories: e.target.value ? [e.target.value] : [] })
            }
            className="min-w-[8rem] rounded-lg border border-surface bg-white px-2 py-1 text-xs capitalize"
          >
            <option value="">из категорий акции</option>
            {categories.map((c) => (
              <option key={c} value={c} className="capitalize">
                {c}
              </option>
            ))}
          </select>
          <Op value={cond.op} on_change={(op) => on_change({ ...cond, op })} />
          <input
            type="number"
            min={0}
            value={cond.count}
            onChange={(e) => on_change({ ...cond, count: Number(e.target.value) || 0 })}
            className="w-16 rounded-lg border border-surface px-2 py-1 text-xs"
          />
          <span className="text-xs text-neutral-400">раз</span>
        </>
      ) : null}
      {cond.type === 'days_since_first' || cond.type === 'days_since_last' ? (
        <>
          <Op
            value={cond.op}
            allow_eq={false}
            on_change={(op) => {
              if (op === 'eq') return;
              on_change({ ...cond, op });
            }}
          />
          <input
            type="number"
            min={0}
            value={cond.days}
            onChange={(e) => on_change({ ...cond, days: Number(e.target.value) || 0 })}
            className="w-16 rounded-lg border border-surface px-2 py-1 text-xs"
          />
          <span className="text-xs text-neutral-400">дн</span>
        </>
      ) : null}
      {cond.type === 'cart_qty' ? (
        <>
          <Op
            value={cond.op}
            allow_eq={false}
            on_change={(op) => {
              if (op === 'eq') return;
              on_change({ ...cond, op });
            }}
          />
          <input
            type="number"
            min={0}
            value={cond.qty}
            onChange={(e) => on_change({ ...cond, qty: Number(e.target.value) || 0 })}
            className="w-16 rounded-lg border border-surface px-2 py-1 text-xs"
          />
        </>
      ) : null}
      {cond.type === 'cart_has_menu' ? (
        <select
          value={cond.menu_ids[0] || ''}
          onChange={(e) => on_change({ ...cond, menu_ids: e.target.value ? [e.target.value] : [] })}
          className="min-w-[8rem] rounded-lg border border-surface bg-white px-2 py-1 text-xs"
        >
          <option value="">из напитков акции</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      ) : null}
      {cond.type === 'cart_has_category' ? (
        <select
          value={cond.categories[0] || ''}
          onChange={(e) =>
            on_change({ ...cond, categories: e.target.value ? [e.target.value] : [] })
          }
          className="min-w-[8rem] rounded-lg border border-surface bg-white px-2 py-1 text-xs capitalize"
        >
          <option value="">из категорий акции</option>
          {categories.map((c) => (
            <option key={c} value={c} className="capitalize">
              {c}
            </option>
          ))}
        </select>
      ) : null}
      {cond.type === 'weekday' ? (
        <div className="flex flex-wrap gap-1">
          {['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((label, i) => {
            const day = i + 1;
            const on = cond.days.includes(day);
            return (
              <button
                key={day}
                type="button"
                onClick={() =>
                  on_change({
                    ...cond,
                    days: on ? cond.days.filter((d) => d !== day) : [...cond.days, day],
                  })
                }
                className={`rounded px-1.5 py-0.5 text-[11px] ${
                  on ? 'bg-neutral-900 text-white' : 'text-neutral-400 hover:text-neutral-800'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : null}
      <button type="button" onClick={on_remove} className="text-xs text-neutral-300 hover:text-neutral-700">
        ×
      </button>
    </div>
  );
}

function ThenRow({
  action,
  on_change,
  on_remove,
}: {
  action: promo_then;
  on_change: (next: promo_then) => void;
  on_remove: () => void;
}) {
  return (
    <div className="flex flex-wrap items-start gap-1.5">
      <select
        value={action.type}
        onChange={(e) => on_change(default_then(e.target.value as promo_then['type']))}
        className="rounded-lg border border-surface bg-white px-2 py-1 text-xs"
      >
        {THEN_OPTIONS.map((o) => (
          <option key={o.type} value={o.type}>
            {o.label}
          </option>
        ))}
      </select>
      {action.type === 'discount_pct' || action.type === 'discount_rub' ? (
        <>
          <input
            type="number"
            min={0}
            value={action.value}
            onChange={(e) => on_change({ ...action, value: Number(e.target.value) || 0 })}
            className="w-16 rounded-lg border border-surface px-2 py-1 text-xs"
          />
          <select
            value={action.target}
            onChange={(e) =>
              on_change({ ...action, target: e.target.value === 'matching' ? 'matching' : 'check' })
            }
            className="rounded-lg border border-surface bg-white px-2 py-1 text-xs"
          >
            <option value="matching">на напитки акции</option>
            <option value="check">на весь чек</option>
          </select>
        </>
      ) : null}
      {action.type === 'script' ? (
        <div className="min-w-[12rem] flex-1 space-y-1">
          <input
            value={action.title}
            onChange={(e) => on_change({ ...action, title: e.target.value })}
            placeholder="заголовок команды"
            className="w-full rounded-lg border border-surface px-2 py-1 text-xs"
          />
          <textarea
            value={action.body}
            onChange={(e) => on_change({ ...action, body: e.target.value })}
            rows={3}
            placeholder="что сказать гостю"
            className="w-full rounded-lg border border-surface px-2 py-1 text-xs"
          />
        </div>
      ) : null}
      <button type="button" onClick={on_remove} className="text-xs text-neutral-300 hover:text-neutral-700">
        ×
      </button>
    </div>
  );
}

function Op({
  value,
  on_change,
  allow_eq = true,
}: {
  value: 'eq' | 'gte' | 'lte';
  on_change: (op: 'eq' | 'gte' | 'lte') => void;
  allow_eq?: boolean;
}) {
  return (
    <select
      value={value}
      onChange={(e) => on_change(e.target.value as 'eq' | 'gte' | 'lte')}
      className="rounded-lg border border-surface bg-white px-2 py-1 text-xs"
    >
      {allow_eq ? <option value="eq">=</option> : null}
      <option value="gte">≥</option>
      <option value="lte">≤</option>
    </select>
  );
}
