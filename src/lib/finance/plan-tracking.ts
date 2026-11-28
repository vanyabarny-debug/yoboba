import {
  days_in_month,
  format_rub,
  type approved_business_plan,
  type plan_fantasy,
  type plan_metric_format,
  type plan_metric_id,
  type plan_metric_target,
} from '@/lib/finance/model';

export const PLAN_METRIC_META: Record<
  plan_metric_id,
  { label: string; format: plan_metric_format; lowerIsBetter?: boolean }
> = {
  revenue: { label: 'выручка', format: 'rub' },
  orders: { label: 'заказы', format: 'number' },
  cups: { label: 'стаканы', format: 'number' },
  avg_check: { label: 'средний чек', format: 'rub' },
  avg_cups_per_order: { label: 'стаканов в заказе', format: 'number' },
  net_profit: { label: 'чистая', format: 'rub' },
  unique_customers: { label: 'уникальные клиенты', format: 'number' },
  returned_customers_30d: { label: 'вернувшиеся за 30 дней', format: 'number' },
  returned_customers_30d_rate: { label: 'возвратность 30 дней', format: 'percent' },
  writeoffs_sum: { label: 'списания', format: 'rub', lowerIsBetter: true },
  taro_cups: { label: 'таро', format: 'number' },
  mango_marakuya_cups: { label: 'манго-маракуйя', format: 'number' },
  combos: { label: 'комбо', format: 'number' },
  promo_taro_20_orders: { label: 'таро -20% заказы', format: 'number' },
  promo_taro_20_customers: { label: 'таро -20% клиенты', format: 'number' },
  promo_taro_20_customers_with_3_plus_orders: {
    label: 'таро -20% клиенты 3+',
    format: 'number',
  },
};

export function make_plan_metric(id: plan_metric_id, value: number): plan_metric_target {
  const meta = PLAN_METRIC_META[id];
  return {
    id,
    label: meta.label,
    value: Math.round(Number(value) || 0),
    format: meta.format,
    lowerIsBetter: meta.lowerIsBetter,
  };
}

export function format_plan_metric(metric: plan_metric_target | plan_metric_id, value?: number) {
  const data =
    typeof metric === 'string'
      ? make_plan_metric(metric, Math.round(Number(value) || 0))
      : metric;
  if (data.format === 'rub') return format_rub(Math.round(data.value));
  if (data.format === 'percent') return `${Math.round(data.value)}%`;
  return Math.round(data.value).toLocaleString('ru-RU');
}

export function month_plan_ratio(month: string, from: string, to: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const month_from = `${month}-01`;
  const month_to = `${month}-${String(days_in_month(month)).padStart(2, '0')}`;
  const start = from > month_from ? from : month_from;
  const end = to < month_to ? to : month_to;
  if (start > end) return null;
  const start_at = Date.parse(`${start}T00:00:00Z`);
  const end_at = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(start_at) || !Number.isFinite(end_at)) return null;
  const covered_days = Math.round((end_at - start_at) / 86_400_000) + 1;
  return Math.max(0, Math.min(1, covered_days / days_in_month(month)));
}

export function scale_plan_metrics(metrics: plan_metric_target[], ratio: number) {
  if (!(ratio >= 0)) return metrics;
  const non_scaled = new Set<plan_metric_id>([
    'avg_check',
    'avg_cups_per_order',
    'returned_customers_30d_rate',
  ]);
  return metrics.map((metric) =>
    non_scaled.has(metric.id)
      ? { ...metric }
      : { ...metric, value: Math.round(metric.value * ratio) }
  );
}

export function resolve_approved_plan(
  plans: approved_business_plan[] | undefined,
  month: string,
  spot_id = ''
) {
  const list = plans ?? [];
  const exact = list.find((plan) => plan.month === month && (plan.spotId || '') === spot_id);
  if (exact) return exact;
  return list.find((plan) => plan.month === month && !(plan.spotId || ''));
}

export function upsert_approved_plan(
  plans: approved_business_plan[] | undefined,
  next: approved_business_plan
) {
  const list = plans ?? [];
  const filtered = list.filter(
    (plan) => !(plan.month === next.month && (plan.spotId || '') === (next.spotId || ''))
  );
  return [next, ...filtered].sort((a, b) => b.month.localeCompare(a.month) || b.createdAt.localeCompare(a.createdAt));
}

export function toggle_plan_kpi(list: plan_metric_id[] | undefined, metric: plan_metric_id) {
  const current = list ?? [];
  return current.includes(metric) ? current.filter((id) => id !== metric) : [...current, metric];
}

export function summarize_manual_fantasy(fantasy: plan_fantasy) {
  const orders = Math.max(0, Math.round(fantasy.traffic * (fantasy.conversionPct / 100)));
  const cups = Math.max(0, Math.round(orders * Math.max(0, fantasy.avgCupsPerOrder || 0)));
  const revenue = Math.max(0, Math.round(orders * Math.max(0, fantasy.avgCheck || 0)));
  const cogs = Math.round(revenue * (fantasy.cogsPct / 100));
  const tax = Math.round(revenue * (fantasy.taxPct / 100));
  const fixed =
    fantasy.rent +
    fantasy.payroll +
    fantasy.otherFixed +
    fantasy.marketing +
    fantasy.equipment +
    fantasy.writeoffs;
  const net_profit = Math.round(revenue - cogs - tax - fixed);
  const returned_rate =
    fantasy.uniqueCustomers > 0
      ? Math.round((Math.min(fantasy.returnedCustomers30d, fantasy.uniqueCustomers) / fantasy.uniqueCustomers) * 100)
      : 0;
  return {
    orders,
    cups,
    revenue,
    cogs,
    tax,
    fixed,
    net_profit,
    returned_rate,
  };
}

export function build_manual_plan_metrics(fantasy: plan_fantasy) {
  const summary = summarize_manual_fantasy(fantasy);
  const metrics = [
    make_plan_metric('revenue', summary.revenue),
    make_plan_metric('orders', summary.orders),
    make_plan_metric('cups', summary.cups),
    make_plan_metric('avg_check', fantasy.avgCheck),
    make_plan_metric('avg_cups_per_order', Math.round(fantasy.avgCupsPerOrder * 10) / 10),
    make_plan_metric('net_profit', summary.net_profit),
    make_plan_metric('unique_customers', fantasy.uniqueCustomers),
    make_plan_metric('returned_customers_30d', fantasy.returnedCustomers30d),
    make_plan_metric('returned_customers_30d_rate', summary.returned_rate),
    make_plan_metric('writeoffs_sum', fantasy.writeoffs),
    make_plan_metric('taro_cups', fantasy.taroCups),
    make_plan_metric('mango_marakuya_cups', fantasy.mangoMarakuyaCups),
    make_plan_metric('combos', fantasy.combos),
    make_plan_metric('promo_taro_20_orders', fantasy.promoTaro20Orders),
    make_plan_metric('promo_taro_20_customers', fantasy.promoTaro20Customers),
    make_plan_metric(
      'promo_taro_20_customers_with_3_plus_orders',
      fantasy.promoTaro20CustomersWith3PlusOrders
    ),
  ];
  return { summary, metrics };
}

export function build_model_plan_metrics(input: {
  revenue: number;
  cups: number;
  avgCupsPerOrder: number;
  netProfit: number;
  uniqueCustomers: number;
  returnedCustomers30d: number;
  returnedCustomers30dRate: number | null;
  writeoffsSum: number;
  taroCups: number;
  mangoMarakuyaCups: number;
  combos: number;
  promoTaro20Orders: number;
  promoTaro20Customers: number;
  promoTaro20CustomersWith3PlusOrders: number;
}) {
  const orders =
    input.avgCupsPerOrder > 0 ? Math.max(0, Math.round(input.cups / input.avgCupsPerOrder)) : 0;
  const avgCheck = orders > 0 ? Math.round(input.revenue / orders) : 0;
  return [
    make_plan_metric('revenue', input.revenue),
    make_plan_metric('orders', orders),
    make_plan_metric('cups', input.cups),
    make_plan_metric('avg_check', avgCheck),
    make_plan_metric('avg_cups_per_order', Math.round(input.avgCupsPerOrder * 10) / 10),
    make_plan_metric('net_profit', input.netProfit),
    make_plan_metric('unique_customers', input.uniqueCustomers),
    make_plan_metric('returned_customers_30d', input.returnedCustomers30d),
    make_plan_metric('returned_customers_30d_rate', input.returnedCustomers30dRate ?? 0),
    make_plan_metric('writeoffs_sum', input.writeoffsSum),
    make_plan_metric('taro_cups', input.taroCups),
    make_plan_metric('mango_marakuya_cups', input.mangoMarakuyaCups),
    make_plan_metric('combos', input.combos),
    make_plan_metric('promo_taro_20_orders', input.promoTaro20Orders),
    make_plan_metric('promo_taro_20_customers', input.promoTaro20Customers),
    make_plan_metric(
      'promo_taro_20_customers_with_3_plus_orders',
      input.promoTaro20CustomersWith3PlusOrders
    ),
  ];
}
