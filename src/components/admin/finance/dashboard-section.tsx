'use client';

import { useEffect, useMemo, useState, type ReactNode, type SyntheticEvent } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  break_even_revenue,
  compute_month_tax,
  DEFAULT_PLAN_KPIS,
  days_in_month,
  each_day,
  format_period,
  format_rub,
  month_fixed_totals,
  moscow_today,
  period_other_flows,
  merge_payroll_with_sellers,
  new_id,
  PAYROLL_KINDS,
  payroll_totals,
  project_month_net,
  resolve_month_payroll,
  set_month_payroll,
  stock_levels,
  warehouse_money,
  sales_cogs_by_card,
  summarize_period,
  custom_payroll_rate,
  custom_taxes_of,
  tax_label,
  tax_regime_of,
  type plan_metric_id,
  type plan_metric_target,
  type month_summary,
  type payroll_kind,
  type payroll_line,
  type sales_cell,
} from '@/lib/finance/model';
import type { section_props } from '@/components/admin/finance/use-finance';
import ModelSection from '@/components/admin/finance/model-section';
import StoreRhythmCard from '@/components/admin/finance/store-rhythm-card';
import type { store_rhythm } from '@/lib/customer-analytics';
import type { retention_report } from '@/lib/guest-rank';
import type { seller, store_spot } from '@/lib/types';
import { seller_month_pay } from '@/lib/staff-schedule';
import { useHydrated } from '@/lib/use-hydrated';
import {
  get_spots,
  seller_spot_labels,
  seller_works_at,
  subscribe_spot_store,
} from '@/lib/spot-store';
import {
  BusinessStatusCard,
  Card,
  EmptyState,
  MenuSelect,
  NumInput,
  RentabilityCard,
  btn_secondary,
  cell_input_class,
  field_class,
  type business_tone,
} from '@/components/admin/finance/ui';
import { download_csv, to_csv } from '@/lib/csv-export';
import {
  format_plan_metric,
  month_plan_ratio,
  resolve_approved_plan,
  scale_plan_metrics,
} from '@/lib/finance/plan-tracking';

const PIE_COLORS = ['#FF6B6B', '#20181B', '#F4A261', '#2A9D8F', '#E9C46A', '#7C6FF7', '#9CA3AF'];

type day_row = { day: string; revenue: number; orders: number; cups?: number };

type analytics_flavor_row = {
  key: string;
  name: string;
  cups: number;
  revenue: number;
};

type analytics_snapshot = {
  avg_check: number;
  avg_cups_per_order: number;
  unique_customers: number;
  returned_customers_30d: number;
  returned_customers_30d_rate: number | null;
  flavors: analytics_flavor_row[];
  highlights: {
    taro: number;
    mango_marakuya: number;
    combos: number;
  };
  promo_taro_20: {
    orders: number;
    customers: number;
    customers_with_3_plus_orders: number;
  };
  writeoffs: {
    sum: number;
    count: number;
  };
};

type fact_response = {
  month: string;
  from?: string;
  to?: string;
  orders: number;
  revenue: number;
  cups?: number;
  sales: Record<string, Record<string, sales_cell>>;
  by_day?: day_row[];
  rhythm?: store_rhythm;
  returns?: retention_report | null;
  spot_id?: string | null;
  spot_label?: string;
  spots_count?: number;
  avg_revenue_per_spot?: number;
  avg_orders_per_spot?: number;
  by_spot?: { spot_id: string | null; label: string; revenue: number; orders: number }[];
  money?: {
    cash: number;
    card: number;
    online: number;
    bonus_orders: number;
    discount: number;
    staff_list: number;
    staff_paid: number;
    unpaid: number;
    unpaid_orders: number;
    paid_orders: number;
    identified_orders: number;
  };
  analytics?: analytics_snapshot | null;
};

function sales_qs(params: Record<string, string | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) q.set(k, v);
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

export type pulse_stats = {
  orders_today: number;
  revenue_today: number;
  items_today: number;
  avg_check_week: number;
};

const month_title = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
];

function useMoscowToday() {
  return moscow_today();
}

function day_word(n: number) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 14) return 'дней';
  if (mod10 === 1) return 'день';
  if (mod10 >= 2 && mod10 <= 4) return 'дня';
  return 'дней';
}

/** пока выручка ниже месячной безубыточности — не показываем «плюс» от доли фиксов */
function break_even_gap_label(revenue: number, break_even: number): string | undefined {
  const be = Math.round(Number(break_even) || 0);
  if (!(be > 0)) return undefined;
  const rev = Math.round(Number(revenue) || 0);
  const gap = be - rev;
  if (gap > 0) return `ещё ${format_rub(gap)} до безубыточности`;
  if (gap < 0) return `+${format_rub(-gap)} сверх безубыточности`;
  return 'безубыточность достигнута';
}

function month_status(input: {
  month_name: string;
  revenue: number;
  profit: number;
  /** уже на весь месяц, второй раз не растягивать */
  projected_profit?: number;
  /** цель чистой из плана — «очень охуенно» только при перевыполнении */
  net_target?: number;
  salary: number;
  break_even: number;
  elapsed: number;
  days: number;
  recent_daily: number;
  prev_daily: number | null;
}): { tone: business_tone; detail: string } {
  const elapsed = Math.max(1, input.elapsed);
  const closed = elapsed >= input.days;
  const projected_revenue = closed ? input.revenue : (input.revenue / elapsed) * input.days;
  const projected_profit =
    input.projected_profit != null
      ? input.projected_profit
      : closed
        ? input.profit
        : (input.profit / elapsed) * input.days;
  const gap = input.salary > 0 && input.break_even > 0 ? (projected_revenue - input.break_even) / input.break_even : null;
  const net_target = Math.max(0, Math.round(Number(input.net_target) || 0));

  let tone: business_tone;
  if (gap != null) {
    if (gap < -0.03) tone = 'minus';
    else if (gap <= 0.03) tone = 'zero';
    else if (gap < 0.15) tone = 'plus';
    else tone = 'ok';
  } else if (projected_profit < -1000) {
    tone = 'minus';
  } else if (Math.abs(projected_profit) <= 1000) {
    tone = 'zero';
  } else {
    const margin = projected_revenue > 0 ? projected_profit / projected_revenue : 0;
    tone = margin < 0.08 ? 'plus' : 'ok';
  }
  // запредельно — только когда ориентир/факт чистой бьёт цель из вкладки «план»
  if (net_target > 0 && projected_profit >= net_target) tone = 'great';
  if (input.salary <= 0 && (tone === 'great' || tone === 'ok')) tone = 'plus';

  let trend = '';
  if (input.prev_daily != null && input.prev_daily > 0) {
    if (input.recent_daily > input.prev_daily * 1.08) trend = 'последняя неделя быстрее · ';
    else if (input.recent_daily < input.prev_daily * 0.92) trend = 'последняя неделя тише · ';
  }

  const when = closed
    ? `${input.month_name} закрывается`
    : `по темпу ${elapsed} ${day_word(elapsed)} ${input.month_name}`;
  const wage = input.salary > 0 ? '' : ' · без фот';
  const plan =
    tone === 'great' && net_target > 0
      ? ` · план ${format_rub(net_target)} перевыполнен`
      : '';
  return { tone, detail: `${trend}${when}${wage}${plan}` };
}

function pct(rate: number | null | undefined) {
  return rate != null ? `${rate}%` : '—';
}

function ru_day(ymd: string) {
  const [y, m, d] = ymd.split('-');
  if (!y || !m || !d) return ymd;
  return `${d}.${m}.${y}`;
}

function habit_label(avg: number | null | undefined) {
  if (avg == null) return '—';
  const per_week = avg / (30 / 7);
  if (per_week >= 1.5) return `${Math.round(per_week * 10) / 10}× в неделю`;
  return `${avg}× в месяц`;
}

function Ask({ what, why }: { what: string; why: string }) {
  const [open, set_open] = useState(false);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label="что это"
        aria-expanded={open}
        onClick={() => set_open((v) => !v)}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-neutral-300 text-[10px] font-bold leading-none text-neutral-500 hover:border-neutral-500 hover:text-neutral-800"
      >
        ?
      </button>
      {open ? (
        <>
          <button
            type="button"
            aria-label="закрыть"
            className="fixed inset-0 z-20 cursor-default"
            onClick={() => set_open(false)}
          />
          <span className="absolute right-0 top-6 z-30 w-72 rounded-2xl border border-neutral-200 bg-white p-3 text-left shadow-lg">
            <span className="block text-[11px] font-semibold text-neutral-800">что это</span>
            <span className="mt-0.5 block text-[11px] font-normal leading-snug text-neutral-600">{what}</span>
            <span className="mt-2 block text-[11px] font-semibold text-neutral-800">зачем</span>
            <span className="mt-0.5 block text-[11px] font-normal leading-snug text-neutral-600">{why}</span>
          </span>
        </>
      ) : null}
    </span>
  );
}

function MetricCard({
  title,
  what,
  why,
  value,
  sub,
}: {
  title: string;
  what: string;
  why: string;
  value: string;
  sub: string;
}) {
  return (
    <section className="rounded-3xl border border-neutral-200/80 bg-white p-4 shadow-soft">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-heading-soft text-sm text-neutral-900">{title}</h2>
        <Ask what={what} why={why} />
      </div>
      <p className="mt-2 font-heading-soft text-3xl tabular-nums text-neutral-900">{value}</p>
      <p className="mt-1 text-[12px] leading-snug text-neutral-500">{sub}</p>
    </section>
  );
}

function rub_or_dash(n: number | null | undefined) {
  return n != null ? `${Math.round(n).toLocaleString('ru-RU')} ₽` : '—';
}

function one_decimal(n: number | null | undefined) {
  return n != null ? n.toLocaleString('ru-RU', { maximumFractionDigits: 1, minimumFractionDigits: 0 }) : '—';
}

function build_analyst_report(params: {
  fact: fact_response;
  period: string;
  from: string;
  to: string;
}): { text: string; csv: string } | null {
  const analytics = params.fact.analytics;
  if (!analytics) return null;
  const top_flavors = analytics.flavors.slice(0, 10);
  const lines = [
    `Период: ${params.period} (${ru_day(params.from)}-${ru_day(params.to)})`,
    `Точка: ${params.fact.spot_label || 'все точки'}`,
    `Заказы: ${params.fact.orders}`,
    `Стаканы: ${params.fact.cups ?? 0}`,
    `Выручка: ${format_rub(params.fact.revenue)}`,
    `Средний чек: ${format_rub(analytics.avg_check)}`,
    `Среднее стаканов в заказе: ${one_decimal(analytics.avg_cups_per_order)}`,
    `Уникальные клиенты: ${analytics.unique_customers}`,
    `Вернувшиеся за 30 дней: ${analytics.returned_customers_30d}${
      analytics.returned_customers_30d_rate != null ? ` (${analytics.returned_customers_30d_rate}%)` : ''
    }`,
    `Таро: ${analytics.highlights.taro}`,
    `Манго-маракуйя: ${analytics.highlights.mango_marakuya}`,
    `Комбо: ${analytics.highlights.combos}`,
    `Списания: ${format_rub(analytics.writeoffs.sum)}${analytics.writeoffs.count ? ` (${analytics.writeoffs.count} шт.)` : ''}`,
    `Таро -20% по факту скидки: ${analytics.promo_taro_20.orders} заказов, ${analytics.promo_taro_20.customers} клиентов, ${analytics.promo_taro_20.customers_with_3_plus_orders} уже на 3+ заказах`,
    `Топ вкусов: ${top_flavors.length ? top_flavors.map((row) => `${row.name} - ${row.cups}`).join(', ') : 'нет данных'}`,
  ];
  const csv_rows: Record<string, string | number | null>[] = [
    { block: 'сводка', metric: 'период', value: `${params.period} (${params.from}..${params.to})` },
    { block: 'сводка', metric: 'точка', value: params.fact.spot_label || 'все точки' },
    { block: 'сводка', metric: 'заказы', value: params.fact.orders },
    { block: 'сводка', metric: 'стаканы', value: params.fact.cups ?? 0 },
    { block: 'сводка', metric: 'выручка', value: params.fact.revenue },
    { block: 'сводка', metric: 'средний чек', value: analytics.avg_check },
    { block: 'сводка', metric: 'среднее стаканов в заказе', value: analytics.avg_cups_per_order },
    { block: 'клиенты', metric: 'уникальные', value: analytics.unique_customers },
    { block: 'клиенты', metric: 'вернувшиеся за 30 дней', value: analytics.returned_customers_30d },
    { block: 'клиенты', metric: 'вернувшиеся за 30 дней, %', value: analytics.returned_customers_30d_rate },
    { block: 'хиты', metric: 'таро', value: analytics.highlights.taro },
    { block: 'хиты', metric: 'манго-маракуйя', value: analytics.highlights.mango_marakuya },
    { block: 'хиты', metric: 'комбо', value: analytics.highlights.combos },
    { block: 'списания', metric: 'сумма', value: analytics.writeoffs.sum },
    { block: 'списания', metric: 'кол-во', value: analytics.writeoffs.count },
    { block: 'акция таро -20%', metric: 'заказы', value: analytics.promo_taro_20.orders },
    { block: 'акция таро -20%', metric: 'клиенты', value: analytics.promo_taro_20.customers },
    {
      block: 'акция таро -20%',
      metric: 'клиенты с 3+ заказами',
      value: analytics.promo_taro_20.customers_with_3_plus_orders,
    },
    ...top_flavors.map((row) => ({
      block: 'вкусы',
      metric: row.name,
      value: row.cups,
    })),
  ];
  return {
    text: lines.join('\n'),
    csv: to_csv(csv_rows, [
      { key: 'block', label: 'Блок' },
      { key: 'metric', label: 'Метрика' },
      { key: 'value', label: 'Значение' },
    ]),
  };
}

function AnalystReportCard({
  fact,
  period,
  from,
  to,
}: {
  fact: fact_response | null;
  period: string;
  from: string;
  to: string;
}) {
  const [copy_state, set_copy_state] = useState<'idle' | 'done' | 'error'>('idle');
  const report = useMemo(() => (fact ? build_analyst_report({ fact, period, from, to }) : null), [fact, period, from, to]);
  const analytics = fact?.analytics;

  async function copy_report() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.text);
      set_copy_state('done');
      window.setTimeout(() => set_copy_state('idle'), 1600);
    } catch {
      set_copy_state('error');
      window.setTimeout(() => set_copy_state('idle'), 1600);
    }
  }

  function export_report() {
    if (!report) return;
    download_csv(`analytics-${from}-${to}.csv`, report.csv);
  }

  return (
    <Card
      title="отчёт аналитику"
      hint={`готовая сводка за ${period}`}
      actions={
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn_secondary} onClick={copy_report} disabled={!report}>
            {copy_state === 'done' ? 'скопировано' : copy_state === 'error' ? 'не вышло' : 'скопировать'}
          </button>
          <button type="button" className={btn_secondary} onClick={export_report} disabled={!report}>
            csv
          </button>
        </div>
      }
    >
      {fact && analytics ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              title="деньги"
              what="выручка, заказы и средний чек за выбранный период"
              why="это базовая картина дня или диапазона, которую аналитик сравнивает с акциями и трафиком"
              value={format_rub(fact.revenue)}
              sub={`${fact.orders} заказов · ср. чек ${format_rub(analytics.avg_check)}`}
            />
            <MetricCard
              title="стаканы"
              what="сколько напитков реально продали, включая разложенные комбо"
              why="так видно, что растёт: чек, трафик или просто среднее число напитков в заказе"
              value={`${fact.cups ?? 0}`}
              sub={`ср. ${one_decimal(analytics.avg_cups_per_order)} стакана в заказе`}
            />
            <MetricCard
              title="клиенты"
              what="сколько людей купили за период и сколько из них уже возвращались в течение 30 дней"
              why="это быстрый индикатор, держит ли точка людей, а не только случайный трафик"
              value={`${analytics.unique_customers}`}
              sub={`вернувшихся ${analytics.returned_customers_30d}${analytics.returned_customers_30d_rate != null ? ` · ${analytics.returned_customers_30d_rate}%` : ''}`}
            />
            <MetricCard
              title="списания"
              what="сколько сырья потеряли по явным списаниям за выбранный период"
              why="помогает видеть, где рост продаж съедается потерями продукта"
              value={format_rub(analytics.writeoffs.sum)}
              sub={analytics.writeoffs.count ? `${analytics.writeoffs.count} движений списания` : 'списаний нет'}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.3fr_0.7fr]">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wide text-neutral-400">топ вкусов</p>
              {analytics.flavors.length ? (
                <ul className="mt-2 divide-y divide-neutral-100">
                  {analytics.flavors.slice(0, 8).map((row) => (
                    <li key={row.key} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                      <span className="truncate text-neutral-800">{row.name}</span>
                      <span className="shrink-0 tabular-nums text-neutral-600">{row.cups} ст.</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-neutral-400">за период нет продаж по вкусам</p>
              )}
            </div>
            <div className="space-y-3">
              <div className="rounded-2xl bg-neutral-50 p-3">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-neutral-400">хиты</p>
                <ul className="mt-2 space-y-2 text-sm text-neutral-700">
                  <li>таро: {analytics.highlights.taro}</li>
                  <li>манго-маракуйя: {analytics.highlights.mango_marakuya}</li>
                  <li>комбо: {analytics.highlights.combos}</li>
                </ul>
              </div>
              <div className="rounded-2xl bg-amber-50 p-3">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-amber-800">акция таро -20%</p>
                <p className="mt-2 text-sm text-amber-900">
                  {analytics.promo_taro_20.orders} заказов · {analytics.promo_taro_20.customers} клиентов
                </p>
                <p className="mt-1 text-[12px] text-amber-700">
                  из них {analytics.promo_taro_20.customers_with_3_plus_orders} уже на 3+ заказах
                </p>
                <p className="mt-1 text-[11px] text-amber-600">считается по факту скидки на таро, без utm-меток</p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <EmptyState>нет данных для отчёта</EmptyState>
      )}
    </Card>
  );
}

function ReturnRateCard({ stats }: { stats: retention_report | null | undefined }) {
  const [open, set_open] = useState(false);
  const head = stats?.within_30;
  const drop_labels = ['3 дня', '7 дней', '14 дней', '30 дней'];
  return (
    <Card
      className={open ? 'lg:col-span-2' : ''}
      title="вернулись за 30 дней"
      hint="30 суток после первой покупки, срез на последний день периода сверху. только гости с телефоном, напитки себе не входят"
      actions={
        <button
          type="button"
          onClick={() => set_open((v) => !v)}
          className="rounded-full bg-neutral-900 px-2.5 py-1 text-[11px] font-semibold text-white"
        >
          {open ? 'свернуть' : 'разбор'}
        </button>
      }
    >
      <p className="font-heading-soft text-3xl tabular-nums text-neutral-900">
        {head && head.rate != null ? `${head.rate}%` : '—'}
      </p>
      <p className="mt-1 text-[12px] text-neutral-500">
        {head && head.eligible > 0
          ? `${head.returned} из ${head.eligible} взяли второй раз за 30 дней`
          : 'пока некому считать'}
      </p>
      {open && stats ? (
        <div className="mt-4 space-y-4 border-t border-neutral-100 pt-4">
          <section>
            <h3 className="text-[12px] font-semibold text-neutral-800">как быстро отваливаются</h3>
            <p className="mt-0.5 text-[11px] text-neutral-400">
              вторая покупка в этом окне. у каждого окна свой знаменатель: только те, у кого оно уже закрылось
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {stats.dropoff.map((row, i) => (
                <div key={drop_labels[i]} className="rounded-xl bg-neutral-50 px-2.5 py-2">
                  <p className="text-[11px] font-semibold text-neutral-500">{drop_labels[i]}</p>
                  <p className="mt-0.5 font-heading-soft text-xl tabular-nums text-neutral-900">{pct(row.rate)}</p>
                  <p className="text-[11px] text-neutral-400">
                    {row.eligible ? `${row.returned} из ${row.eligible}` : 'рано считать'}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-[12px] font-semibold text-neutral-800">визиты за всё время</h3>
            <p className="mt-0.5 text-[11px] text-neutral-400">
              среди {head?.eligible ?? 0}, у кого 30 дней после первой покупки уже прошли
            </p>
            <ul className="mt-2 divide-y divide-neutral-100">
              {stats.frequency.map((row) => (
                <li key={row.id} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                  <span className="text-neutral-700">{row.label}</span>
                  <span className="shrink-0 tabular-nums text-neutral-900">
                    {row.people}
                    <span className="ml-2 text-neutral-400">{pct(row.pct)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="text-[12px] font-semibold text-neutral-800">первый напиток и возврат за 30 дней</h3>
            <p className="mt-0.5 text-[11px] text-neutral-400">категории как на сайте, под ними напитки первого визита</p>
            <ul className="mt-2 divide-y divide-neutral-100">
              {stats.families.map((row) => (
                <li key={row.id} className="py-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 text-neutral-800">{row.label}</span>
                    <span className="shrink-0 tabular-nums text-neutral-900">
                      {pct(row.rate)}
                      <span className="ml-2 text-neutral-400">
                        {row.buyers ? `${row.returned} из ${row.buyers}` : 'нет'}
                      </span>
                    </span>
                  </div>
                  {row.drinks.length ? (
                    <p className="mt-0.5 text-[11px] leading-snug text-neutral-400">{row.drinks.join(' · ')}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="text-[12px] font-semibold text-neutral-800">чек и скидка первой покупки</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {(
                [
                  ['вернулись', stats.checks.returned],
                  ['не вернулись', stats.checks.once],
                ] as const
              ).map(([label, row]) => (
                <div key={label} className="rounded-xl bg-neutral-50 px-3 py-2">
                  <p className="text-[11px] font-semibold text-neutral-500">
                    {label} · {row.people}
                  </p>
                  <p className="mt-1 text-sm text-neutral-800">
                    средний чек <span className="tabular-nums font-semibold">{rub_or_dash(row.avg_check)}</span>
                  </p>
                  <p className="text-[12px] text-neutral-500">
                    скидка у {row.discounted} из {row.people}
                    {row.avg_discount != null ? ` · в среднем ${rub_or_dash(row.avg_discount)}` : ''}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-[12px] font-semibold text-neutral-800">через сколько дней вторая покупка</h3>
            <p className="mt-1 text-sm text-neutral-800">
              {stats.speed.people
                ? `в среднем ${stats.speed.avg_days ?? '—'} дн. · середина ${stats.speed.median_days ?? '—'} дн. · ${stats.speed.people} человек`
                : 'пока никто не успел вернуться за 30 дней'}
            </p>
          </section>

          <section>
            <h3 className="text-[12px] font-semibold text-neutral-800">что брали в первый визит</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {(
                [
                  ['не вернулись', stats.first_drinks.once],
                  ['вернулись', stats.first_drinks.returned],
                ] as const
              ).map(([label, rows]) => (
                <div key={label}>
                  <p className="text-[11px] font-semibold text-neutral-500">{label}</p>
                  <ul className="mt-1 space-y-1">
                    {rows.length ? (
                      rows.map((row) => (
                        <li key={row.name} className="flex items-baseline justify-between gap-2 text-sm">
                          <span className="min-w-0 truncate text-neutral-800">{row.name}</span>
                          <span className="shrink-0 tabular-nums text-neutral-400">{row.guests}</span>
                        </li>
                      ))
                    ) : (
                      <li className="text-sm text-neutral-400">нет</li>
                    )}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </Card>
  );
}

/** отчёт о прибыли периода: от выручки к чистой, каждая строка — сколько ушло */
function NetBreakdown({ s, period }: { s: month_summary; period: string }) {
  const rows: { k: string; v: number; hint?: string; strong?: boolean }[] = [
    { k: 'выручка', v: s.revenue, strong: true },
    { k: 'сырьё проданных напитков', v: -s.cogs, hint: 'по техкартам' },
    { k: 'напитки себе и списания', v: -(s.cogs_staff + s.cogs_writeoff) },
    { k: 'эквайринг', v: -s.acquiring, hint: 'комиссия с безнала' },
    { k: 'валовая прибыль', v: s.revenue - s.cogs - s.cogs_staff - s.cogs_writeoff - s.acquiring, strong: true },
    { k: 'фот на руки', v: -s.salary },
    { k: 'постоянные расходы', v: -(s.opex - s.salary), hint: 'аренда, свет, связь… — доля периода' },
    { k: 'непредвиденные', v: -s.other_expense },
    { k: 'прочие доходы', v: s.other_income },
    { k: 'операционная прибыль (EBITDA)', v: s.ebitda, strong: true },
    { k: 'амортизация', v: -s.amortization, hint: 'износ оборудования' },
    { k: 'ндфл', v: -s.ndfl },
    { k: 'страховые взносы', v: -s.insurance },
    { k: 'налог', v: -s.tax },
    { k: 'чистая прибыль', v: s.net_profit, strong: true },
  ];
  return (
    <div className="space-y-1">
      <p className="text-[11px] text-neutral-400">{period} · постоянные расходы и ФОТ — доля дней периода</p>
      <ul className="divide-y divide-neutral-100">
        {rows
          .filter((r) => r.strong || Math.round(r.v) !== 0)
          .map((r) => (
            <li key={r.k} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
              <span className={`min-w-0 ${r.strong ? 'font-semibold text-neutral-900' : 'text-neutral-700'}`}>
                {r.k}
                {r.hint ? <span className="ml-1 text-[11px] text-neutral-400">{r.hint}</span> : null}
              </span>
              <span
                className={`shrink-0 tabular-nums ${r.strong ? 'font-semibold' : ''} ${
                  r.v < 0 ? 'text-red-500' : 'text-neutral-900'
                }`}
              >
                {format_rub(Math.round(r.v))}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

function actual_metric_value(id: plan_metric_id, params: { fact: fact_response | null; live: month_summary }) {
  const { fact, live } = params;
  const analytics = fact?.analytics;
  switch (id) {
    case 'revenue':
      return fact?.revenue ?? live.revenue;
    case 'orders':
      return fact?.orders ?? 0;
    case 'cups':
      return fact?.cups ?? 0;
    case 'avg_check':
      return analytics?.avg_check ?? ((fact?.orders ?? 0) > 0 ? Math.round((fact?.revenue ?? 0) / Math.max(1, fact?.orders ?? 0)) : 0);
    case 'avg_cups_per_order':
      return analytics?.avg_cups_per_order ?? ((fact?.orders ?? 0) > 0 ? Math.round((((fact?.cups ?? 0) / Math.max(1, fact?.orders ?? 0)) * 10)) / 10 : 0);
    case 'net_profit':
      return live.net_profit;
    case 'unique_customers':
      return analytics?.unique_customers ?? 0;
    case 'returned_customers_30d':
      return analytics?.returned_customers_30d ?? 0;
    case 'returned_customers_30d_rate':
      return analytics?.returned_customers_30d_rate ?? 0;
    case 'writeoffs_sum':
      return analytics?.writeoffs.sum ?? 0;
    case 'taro_cups':
      return analytics?.highlights.taro ?? 0;
    case 'mango_marakuya_cups':
      return analytics?.highlights.mango_marakuya ?? 0;
    case 'combos':
      return analytics?.highlights.combos ?? 0;
    case 'promo_taro_20_orders':
      return analytics?.promo_taro_20.orders ?? 0;
    case 'promo_taro_20_customers':
      return analytics?.promo_taro_20.customers ?? 0;
    case 'promo_taro_20_customers_with_3_plus_orders':
      return analytics?.promo_taro_20.customers_with_3_plus_orders ?? 0;
    default:
      return 0;
  }
}

function metric_progress(metric: plan_metric_target, actual: number) {
  const target = Math.max(0, Number(metric.value) || 0);
  if (!(target > 0)) return null;
  if (metric.lowerIsBetter) {
    const overshoot = actual <= target ? 0 : ((actual - target) / target) * 100;
    return {
      pct: Math.round((target / Math.max(target, actual || target)) * 100),
      diff: Math.round(actual - target),
      tone: actual <= target ? 'good' : overshoot > 20 ? 'bad' : 'warn',
      done: actual <= target ? 'в пределах плана' : `перелёт ${Math.round(overshoot)}%`,
    } as const;
  }
  const pct = Math.round((actual / target) * 100);
  return {
    pct,
    diff: Math.round(actual - target),
    tone: pct >= 100 ? 'good' : pct >= 85 ? 'warn' : 'bad',
    done: pct >= 100 ? 'план выполнен' : `выполнение ${pct}%`,
  } as const;
}

function PlanProgressCard({
  plan_metrics,
  kpi_ids,
  fact,
  live,
  hint,
}: {
  plan_metrics: plan_metric_target[];
  kpi_ids: plan_metric_id[];
  fact: fact_response | null;
  live: month_summary;
  hint?: string;
}) {
  if (!plan_metrics.length) return null;
  const summary_ids: plan_metric_id[] = ['revenue', 'orders', 'cups', 'avg_check', 'net_profit', 'writeoffs_sum'];
  const summary = summary_ids
    .map((id) => plan_metrics.find((metric) => metric.id === id))
    .filter((metric): metric is plan_metric_target => Boolean(metric));
  const kpis = (kpi_ids.length ? kpi_ids : DEFAULT_PLAN_KPIS)
    .map((id) => plan_metrics.find((metric) => metric.id === id))
    .filter((metric): metric is plan_metric_target => Boolean(metric));

  return (
    <Card
      title="факт vs план"
      hint={hint ? `утверждённый план месяца против текущего факта · ${hint}` : 'утверждённый план месяца против текущего факта'}
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {kpis.map((metric) => {
          const actual = actual_metric_value(metric.id, { fact, live });
          const progress = metric_progress(metric, actual);
          const tone =
            progress?.tone === 'good'
              ? 'border-emerald-200 bg-emerald-50/70'
              : progress?.tone === 'warn'
                ? 'border-amber-200 bg-amber-50/80'
                : 'border-red-200 bg-red-50/70';
          return (
            <div key={metric.id} className={`rounded-2xl border px-4 py-3 ${tone}`}>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{metric.label}</p>
              <p className="mt-1 font-heading-soft text-2xl tabular-nums text-neutral-900">
                {format_plan_metric(metric.id, actual)}
              </p>
              <p className="mt-1 text-[11px] text-neutral-600">
                план {format_plan_metric(metric)}{progress ? ` · ${progress.done}` : ''}
              </p>
            </div>
          );
        })}
      </div>
      <div className="mt-4 space-y-2">
        {summary.map((metric) => {
          const actual = actual_metric_value(metric.id, { fact, live });
          const progress = metric_progress(metric, actual);
          return (
            <div
              key={metric.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-100 bg-neutral-50/80 px-3 py-2.5"
            >
              <div>
                <p className="text-sm font-medium text-neutral-900">{metric.label}</p>
                <p className="text-[11px] text-neutral-500">
                  факт {format_plan_metric(metric.id, actual)} · план {format_plan_metric(metric)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-medium text-neutral-900">
                  {progress ? `${progress.pct}%` : '—'}
                </p>
                <p className="text-[11px] text-neutral-500">
                  {progress
                    ? `${progress.diff >= 0 ? '+' : ''}${format_plan_metric(metric.id, progress.diff)}`
                    : 'без цели'}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

type key_metric = { k: string; v: string; sub?: string; tone?: 'good' | 'bad' };

/** контрольные доли кофейни: что съедает выручку и насколько далеко до нуля */
function KeyMetricsCard({
  s,
  money,
  orders,
  cups,
  days,
  break_even,
  month_days,
  equipment_total,
}: {
  s: month_summary;
  money: fact_response['money'] | undefined;
  orders: number;
  cups: number;
  days: number;
  break_even: number;
  month_days: number;
  equipment_total: number;
}) {
  const share = (x: number) => (s.revenue > 0 ? `${Math.round((x / s.revenue) * 1000) / 10}%` : '—');
  const food = s.cogs + s.cogs_staff + s.cogs_writeoff;
  const labor = s.salary + s.ndfl + s.insurance;
  const paid_orders = money?.paid_orders ?? orders;
  const avg_check = paid_orders > 0 ? s.revenue / paid_orders : 0;
  const be_day = break_even > 0 ? break_even / Math.max(1, month_days) : 0;
  const rev_day = s.revenue / Math.max(1, days);
  const cup_price = cups > 0 ? s.revenue / cups : 0;
  const be_cups_day = be_day > 0 && cup_price > 0 ? be_day / cup_price : 0;
  const safety = break_even > 0 && rev_day > 0 ? (rev_day - be_day) / rev_day : null;
  const monthly_net = ((s.net_profit + s.amortization) / Math.max(1, days)) * month_days;
  const payback = equipment_total > 0 && monthly_net > 0 ? equipment_total / monthly_net : null;
  const list_total = s.revenue + (money?.discount ?? 0);
  const rows: key_metric[] = [
    { k: 'средний чек', v: format_rub(Math.round(avg_check)), sub: `${paid_orders} оплаченных чеков` },
    {
      k: 'фудкост',
      v: share(food),
      sub: 'сырьё + себе + списания · норма 25–35%',
      tone: s.revenue > 0 ? (food / s.revenue <= 0.35 ? 'good' : 'bad') : undefined,
    },
    {
      k: 'доля фот',
      v: share(labor),
      sub: 'зп + ндфл + взносы · норма до 30%',
      tone: s.revenue > 0 ? (labor / s.revenue <= 0.3 ? 'good' : 'bad') : undefined,
    },
    {
      k: 'prime cost',
      v: share(food + labor),
      sub: 'фудкост + фот · норма до 60–65%',
      tone: s.revenue > 0 ? ((food + labor) / s.revenue <= 0.65 ? 'good' : 'bad') : undefined,
    },
    { k: 'аренда и пост.', v: share(s.opex - s.salary), sub: 'доля постоянных расходов' },
    {
      k: 'скидки',
      v: format_rub(money?.discount ?? 0),
      sub: list_total > 0 ? `${Math.round(((money?.discount ?? 0) / list_total) * 1000) / 10}% от цены меню` : undefined,
    },
    {
      k: 'безнал',
      v: s.revenue > 0 ? `${Math.round((((money?.card ?? 0) + (money?.online ?? 0)) / s.revenue) * 100)}%` : '—',
      sub: s.acquiring > 0 ? `эквайринг ${format_rub(Math.round(s.acquiring))}` : 'укажите % эквайринга в пост. расходах',
    },
    {
      k: 'безубыточность в день',
      v: be_day > 0 ? format_rub(Math.round(be_day)) : '—',
      sub: be_cups_day > 0 ? `≈ ${Math.ceil(be_cups_day)} стаканов · сейчас ${format_rub(Math.round(rev_day))}/день` : undefined,
    },
    {
      k: 'запас прочности',
      v: safety == null ? '—' : `${Math.round(safety * 100)}%`,
      sub: 'насколько выручка выше точки безубыточности',
      tone: safety == null ? undefined : safety >= 0 ? 'good' : 'bad',
    },
    {
      k: 'гости с номером',
      v: orders > 0 && money ? `${Math.round((money.identified_orders / orders) * 100)}%` : '—',
      sub: 'чеков, привязанных к гостю',
    },
    {
      k: 'окупаемость техники',
      v: payback == null ? '—' : `${Math.round(payback * 10) / 10} мес`,
      sub: equipment_total > 0 ? `${format_rub(equipment_total)} вложено · по текущему темпу` : 'оборудование не внесено',
    },
    {
      k: 'не оплачено',
      v: format_rub(money?.unpaid ?? 0),
      sub: money?.unpaid_orders ? `${money.unpaid_orders} чеков в долг` : 'долгов нет',
      tone: money?.unpaid ? 'bad' : undefined,
    },
  ];
  return (
    <Card
      title="ключевые метрики"
      hint="доли от выручки периода · ориентиры для кофейни у дома"
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {rows.map((r) => (
          <div key={r.k} className="rounded-2xl bg-neutral-50 px-3 py-2.5">
            <p className="text-[11px] font-medium text-neutral-500">{r.k}</p>
            <p
              className={`mt-0.5 font-heading-soft text-lg tabular-nums ${
                r.tone === 'good' ? 'text-emerald-700' : r.tone === 'bad' ? 'text-red-500' : 'text-neutral-900'
              }`}
            >
              {r.v}
            </p>
            {r.sub ? <p className="mt-0.5 text-[11px] leading-snug text-neutral-400">{r.sub}</p> : null}
          </div>
        ))}
      </div>
    </Card>
  );
}

function Kpi({
  label,
  value,
  sub,
  bar,
  on_click,
  open,
  expand,
  className = '',
}: {
  label: string;
  value: string;
  /** строка под суммой, напр. безубыточность у выручки */
  sub?: string;
  bar: string;
  on_click?: () => void;
  open?: boolean;
  expand?: ReactNode;
  className?: string;
}) {
  const wide = open && expand;
  const head = (
    <>
      <div className="h-1" style={{ background: bar }} />
      <div className="px-4 py-3.5">
        <p className="text-[12px] font-semibold text-neutral-700">{label}</p>
        <p className="mt-1 font-heading-soft text-xl tabular-nums text-neutral-900 sm:text-2xl">{value}</p>
        {sub ? <p className="mt-1 text-[11px] font-medium tabular-nums text-neutral-500">{sub}</p> : null}
      </div>
    </>
  );
  return (
    <div
      className={`overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-soft ${
        wide ? 'col-span-2 md:col-span-3 xl:col-span-6' : ''
      } ${className}`}
    >
      {on_click ? (
        <button type="button" onClick={on_click} aria-expanded={open} className="w-full text-left">
          {head}
        </button>
      ) : (
        head
      )}
      {wide ? <div className="border-t border-neutral-100 px-4 py-3">{expand}</div> : null}
    </div>
  );
}

function FotEditor({
  lines,
  ndfl,
  ndfl_rate,
  tax_toggle_label = 'ндфл',
  people,
  pay_month,
  sellers_loading,
  sellers_error,
  on_retry_sellers,
  spot_labels,
  on_change,
}: {
  lines: payroll_line[];
  ndfl: number;
  ndfl_rate: number;
  /** подпись чекбокса облагаемой выплаты */
  tax_toggle_label?: string;
  /** активные сотрудники для выбора */
  people: Pick<seller, 'id' | 'name' | 'role_title' | 'salary_net' | 'with_ndfl' | 'shift_rate' | 'schedule'>[];
  /** месяц для расчёта оклада по графику; без него — фикс из карточки */
  pay_month?: string;
  sellers_loading?: boolean;
  sellers_error?: string;
  on_retry_sellers?: () => void;
  /** sellerId → подпись точек */
  spot_labels?: Record<string, string>;
  on_change: (lines: payroll_line[]) => void;
}) {
  function patch(id: string, next: Partial<payroll_line>) {
    on_change(lines.map((l) => (l.id === id ? { ...l, ...next } : l)));
  }
  function remove(id: string) {
    on_change(lines.filter((l) => l.id !== id));
  }
  function person_label(p: { name: string; role_title?: string }) {
    const role = (p.role_title || '').trim();
    return role ? `${role} ${p.name}` : p.name;
  }
  function person_pay(p: (typeof people)[number]) {
    return pay_month ? seller_month_pay(p, pay_month) : Math.max(0, Math.round(Number(p.salary_net) || 0));
  }
  function assign_person(line_id: string, seller_id: string) {
    if (!seller_id) {
      patch(line_id, { sellerId: undefined, name: '' });
      return;
    }
    const p = people.find((x) => x.id === seller_id);
    if (!p) return;
    const amount = person_pay(p);
    patch(line_id, {
      sellerId: p.id,
      name: person_label(p),
      withNdfl: p.with_ndfl != null ? Boolean(p.with_ndfl) : amount > 0,
    });
  }
  function add_payment(seller_id?: string) {
    const p = seller_id ? people.find((x) => x.id === seller_id) : people[0];
    const amount = p ? person_pay(p) : 0;
    on_change([
      ...lines,
      {
        id: new_id('pay'),
        ...(p ? { sellerId: p.id } : {}),
        name: p ? person_label(p) : '',
        amount: p && lines.every((l) => l.sellerId !== p.id) ? amount : 0,
        withNdfl: p ? (p.with_ndfl != null ? Boolean(p.with_ndfl) : amount > 0) : true,
        kind: p && lines.every((l) => l.sellerId !== p.id) ? 'salary' : 'one_time',
        note: '',
      },
    ]);
  }
  const stop = (e: SyntheticEvent) => e.stopPropagation();
  return (
    <div onClick={stop} onKeyDown={stop}>
      <p className="mb-2 text-[11px] text-neutral-400">
        сотрудник · тип · сумма · {tax_toggle_label} · комментарий
      </p>
      {sellers_error ? (
        <p className="mb-2 text-sm text-red-500">
          {sellers_error}{' '}
          {on_retry_sellers ? (
            <button type="button" className="font-medium underline" onClick={on_retry_sellers}>
              ещё раз
            </button>
          ) : null}
        </p>
      ) : null}
      <ul className="divide-y divide-neutral-100">
        {lines.length ? (
          lines.map((line) => {
            const known = Boolean(line.sellerId && people.some((p) => p.id === line.sellerId));
            const person_options = [
              ...(line.sellerId && !known
                ? [{ id: line.sellerId, label: line.name || 'бывший сотрудник' }]
                : []),
              ...people.map((p) => ({
                id: p.id,
                label: person_label(p),
                hint: spot_labels?.[p.id],
              })),
            ];
            return (
              <li key={line.id} className="space-y-2 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <MenuSelect
                    className="min-w-[10rem] flex-1"
                    menu_className="w-full min-w-[14rem]"
                    value={line.sellerId || ''}
                    placeholder="выбрать сотрудника"
                    options={person_options}
                    on_change={(id) => assign_person(line.id, id)}
                  />
                  <MenuSelect
                    className="w-[8.5rem] shrink-0"
                    menu_className="w-[8.5rem]"
                    value={line.kind || 'salary'}
                    options={PAYROLL_KINDS.map((k) => ({ id: k.id, label: k.label }))}
                    on_change={(id) => patch(line.id, { kind: id as payroll_kind })}
                  />
                  <NumInput
                    value={line.amount}
                    min={0}
                    placeholder="₽"
                    className={`${cell_input_class} w-28`}
                    on_change={(v) => patch(line.id, { amount: Math.max(0, Math.round(v)) })}
                  />
                  <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-neutral-600">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-neutral-300 text-accent focus:ring-accent/30"
                      checked={line.withNdfl}
                      onChange={(e) => patch(line.id, { withNdfl: e.target.checked })}
                    />
                    {tax_toggle_label}
                    {ndfl_rate > 0 ? ` ${ndfl_rate}%` : ''}
                  </label>
                  <button
                    type="button"
                    className="shrink-0 px-1 text-xs text-neutral-400 hover:text-red-500"
                    onClick={() => remove(line.id)}
                  >
                    убрать
                  </button>
                </div>
                <input
                  className={`${field_class} w-full py-1.5 text-xs`}
                  placeholder="комментарий к выплате"
                  value={line.note || ''}
                  maxLength={200}
                  onChange={(e) => patch(line.id, { note: e.target.value })}
                />
              </li>
            );
          })
        ) : (
          <li className="py-2 text-sm text-neutral-400">
            {sellers_loading
              ? 'загружаю персонал…'
              : people.length
                ? 'пока нет выплат — нажмите «+ выплата»'
                : 'в персонале пока никого — добавьте сотрудников в разделе точки'}
          </li>
        )}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="text-sm font-medium text-accent hover:underline disabled:cursor-not-allowed disabled:text-neutral-300"
          disabled={!people.length && !sellers_loading}
          onClick={() => add_payment()}
        >
          + выплата
        </button>
        {ndfl > 0 ? (
          <span className="ml-auto text-[11px] tabular-nums text-neutral-400">
            {tax_toggle_label} {format_rub(Math.round(ndfl))}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export default function DashboardSection({
  state,
  set_state,
  from,
  to,
  menu = [],
  spot_id = '',
}: section_props & { pulse?: pulse_stats | null }) {
  const period = format_period(from, to);
  const stock = useMemo(() => stock_levels(state), [state]);
  const warehouse = useMemo(() => warehouse_money(state, to), [state, to]);
  const low = stock.filter((s) => s.low);

  const [drinks_open, set_drinks_open] = useState(false);
  const [fot_open, set_fot_open] = useState(false);
  const [opex_open, set_opex_open] = useState(false);
  const [unexpected_open, set_unexpected_open] = useState(false);
  const [net_open, set_net_open] = useState(false);
  const [mix_with_cogs, set_mix_with_cogs] = useState(false);
  const [fact, set_fact] = useState<fact_response | null>(null);
  const [mtd_fact, set_mtd_fact] = useState<fact_response | null>(null);
  const [sellers, set_sellers] = useState<seller[]>([]);
  const [sellers_loading, set_sellers_loading] = useState(true);
  const [sellers_error, set_sellers_error] = useState('');
  const [sellers_tick, set_sellers_tick] = useState(0);
  const [spots, set_spots] = useState<store_spot[]>([]);
  const today = useMoscowToday();
  /** месяц плашек / фота — по выбранному периоду (конец диапазона) */
  const month_id = useMemo(() => to.slice(0, 7), [to]);
  const month_from = `${month_id}-01`;
  const dim = days_in_month(month_id);
  const month_end = `${month_id}-${String(dim).padStart(2, '0')}`;
  const current_month = today.slice(0, 7);
  const month_is_open = month_id === current_month && today < month_end;
  /** прошедший месяц / закрытый период → точные цифры; открытый текущий → ориентир */
  const period_exact = !month_is_open || to < today;
  const should_project = !period_exact && from.slice(0, 7) === month_id;

  const hydrated = useHydrated();
  const [spots_restored, set_spots_restored] = useState(false);
  if (hydrated && !spots_restored) {
    set_spots_restored(true);
    set_spots(get_spots());
  }

  useEffect(() => subscribe_spot_store(() => set_spots(get_spots())), []);

  const fact_key = `${from}|${to}|${spot_id}`;
  const [fact_for, set_fact_for] = useState(fact_key);
  if (fact_for !== fact_key) {
    set_fact_for(fact_key);
    set_fact(null);
  }

  useEffect(() => {
    let cancelled = false;
    fetch(
      `/api/admin/finance/sales${sales_qs({ from, to, spot_id: spot_id || undefined })}`,
      { credentials: 'same-origin' }
    )
      .then((r) => r.json())
      .then((body: fact_response & { error?: string }) => {
        if (cancelled || body.error) return;
        set_fact(body);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [from, to, spot_id]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/sellers', { credentials: 'same-origin' })
      .then(async (r) => {
        const body = (await r.json()) as { sellers?: seller[]; error?: string };
        if (cancelled) return;
        if (!r.ok) {
          set_sellers([]);
          set_sellers_error(body.error || 'не удалось загрузить персонал');
          return;
        }
        if (!Array.isArray(body.sellers)) {
          set_sellers([]);
          set_sellers_error('некорректный ответ персонала');
          return;
        }
        set_sellers(body.sellers);
      })
      .catch(() => {
        if (cancelled) return;
        set_sellers([]);
        set_sellers_error('не удалось загрузить персонал');
      })
      .finally(() => {
        if (!cancelled) set_sellers_loading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sellers_tick]);

  const mtd_needed = should_project && !(from === month_from && to === today);
  const mtd_key = `${should_project}|${month_from}|${today}|${from}|${to}|${spot_id}`;
  const [mtd_for, set_mtd_for] = useState(mtd_key);
  if (mtd_for !== mtd_key) {
    set_mtd_for(mtd_key);
    set_mtd_fact(null);
  }

  useEffect(() => {
    if (!mtd_needed) return;
    let cancelled = false;
    fetch(
      `/api/admin/finance/sales${sales_qs({ from: month_from, to: today, spot_id: spot_id || undefined })}`,
      { credentials: 'same-origin' }
    )
      .then((r) => r.json())
      .then((body: fact_response & { error?: string }) => {
        if (cancelled || body.error) return;
        set_mtd_fact(body);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mtd_needed, month_from, today, from, to, spot_id]);

  const live = useMemo(
    () =>
      summarize_period(state, from, to, {
        revenue: fact?.revenue ?? 0,
        card_revenue: (fact?.money?.card ?? 0) + (fact?.money?.online ?? 0),
        sales: fact?.sales,
      }),
    [state, from, to, fact]
  );
  const unexpected = useMemo(() => period_other_flows(state, from, to), [state, from, to]);

  const mtd_live = useMemo(() => {
    if (!should_project) return live;
    if (from === month_from && to === today) return live;
    return summarize_period(state, month_from, today, {
      revenue: mtd_fact?.revenue ?? 0,
      card_revenue: (mtd_fact?.money?.card ?? 0) + (mtd_fact?.money?.online ?? 0),
      sales: mtd_fact?.sales,
    });
  }, [should_project, from, month_from, to, today, live, state, mtd_fact]);

  const drink_costs = useMemo(() => {
    const rows: { name: string; qty: number; cost: number }[] = [];
    const source = fact?.sales;
    if (!source) return rows;
    const by_card = sales_cogs_by_card(state, source);
    for (const card of state.techCards) {
      const by_size = source[card.id];
      if (!by_size) continue;
      let qty = 0;
      for (const cell of Object.values(by_size)) {
        if (!cell?.qty) continue;
        qty += cell.qty;
      }
      const cost = by_card.get(card.id) ?? 0;
      if (qty > 0) rows.push({ name: card.name, qty, cost: Math.round(cost) });
    }
    rows.sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name, 'ru'));
    return rows;
  }, [fact, state]);
  const drink_spent = drink_costs.reduce((sum, row) => sum + row.cost, 0);

  const mix = useMemo(() => {
    const rows: { name: string; value: number; revenue: number; cost: number }[] = [];
    const source = fact?.sales;
    if (!source) return rows;
    const by_card = sales_cogs_by_card(state, source);
    for (const card of state.techCards) {
      const by_size = source[card.id];
      if (!by_size) continue;
      let revenue = 0;
      for (const cell of Object.values(by_size)) {
        if (!cell?.qty) continue;
        revenue += (cell.price || 0) * cell.qty;
      }
      const cost = by_card.get(card.id) ?? 0;
      if (revenue <= 0 && cost <= 0) continue;
      const value = mix_with_cogs ? Math.round(revenue - cost) : Math.round(revenue);
      rows.push({
        name: card.name,
        value,
        revenue: Math.round(revenue),
        cost: Math.round(cost),
      });
    }
    rows.sort((a, b) => b.value - a.value);
    return rows;
  }, [fact, state, mix_with_cogs]);

  const unit = useMemo(() => {
    const source = fact?.sales;
    const empty = { fixed: 0, rows: [] as { name: string; qty: number; ingredient: number; net: number }[] };
    if (!source) return empty;
    const by_card = sales_cogs_by_card(state, source);
    const raw: { name: string; qty: number; revenue: number; cost: number }[] = [];
    for (const card of state.techCards) {
      const by_size = source[card.id];
      if (!by_size) continue;
      let qty = 0;
      let revenue = 0;
      for (const cell of Object.values(by_size)) {
        if (!cell?.qty) continue;
        qty += cell.qty;
        revenue += (cell.price || 0) * cell.qty;
      }
      const cost = by_card.get(card.id) ?? 0;
      if (qty <= 0) continue;
      raw.push({ name: card.name, qty, revenue, cost });
    }
    const cups = raw.reduce((sum, row) => sum + row.qty, 0);
    const fixed = cups > 0 ? live.opex / cups : 0;
    const rows = raw
      .map((row) => ({
        name: row.name,
        qty: row.qty,
        ingredient: Math.round(row.cost / row.qty),
        net: Math.round(row.revenue / row.qty - row.cost / row.qty - fixed),
      }))
      .sort((a, b) => b.qty - a.qty);
    return { fixed, rows };
  }, [fact, state, live.opex]);

  const month_md = state.monthsData.find((m) => m.month === month_id);
  const month_name = month_title[Number(month_id.slice(5, 7)) - 1] || 'месяц';
  const elapsed = should_project ? Number(today.slice(8)) || 1 : dim;
  const rhythm_src = should_project
    ? from === month_from && to === today
      ? fact?.rhythm
      : mtd_fact?.rhythm
    : fact?.rhythm;
  const guest_returns = fact?.returns ?? mtd_fact?.returns ?? null;
  const month_proj = should_project
    ? project_month_net(state, {
        month_id,
        today,
        mtd: mtd_live,
        weekday_avg_revenue: rhythm_src?.weekday.map((b) => b.avg_revenue) ?? null,
      })
    : null;
  const margin_pct = live.revenue > 0 ? (live.revenue - live.cogs) / live.revenue : 0;
  const period_days = Math.max(1, each_day(from, to).length);
  const staff_wo_monthly =
    period_days > 0 ? ((live.cogs_staff + live.cogs_writeoff) / period_days) * dim : 0;
  const break_even = break_even_revenue(state, month_id, {
    margin_pct,
    staff_writeoff_monthly: staff_wo_monthly,
    acquiring_pct: live.revenue > 0 ? live.acquiring / live.revenue : 0,
  });
  /** в статусе — ориентир чистой к концу месяца (экстраполяция), не недобор до BE */
  const plaque_net = period_exact
    ? Math.round(live.net_profit)
    : (month_proj?.projected_net ?? 0);
  const plaque_revenue = period_exact
    ? live.revenue
    : (month_proj?.projected_revenue ?? live.revenue);
  /** рентабельность только от ориентира/факта чистой — никогда от «до безубыточности» */
  const plaque_rent = period_exact
    ? live.revenue > 0
      ? live.net_profit / live.revenue
      : 0
    : (month_proj?.rentability ??
      (plaque_revenue > 0 ? plaque_net / plaque_revenue : 0));
  const rent_detail = period_exact
    ? period
    : `ориентир к концу ${month_name}`;
  const revenue_be_sub = break_even_gap_label(live.revenue, break_even);
  const month_tot = month_fixed_totals(state, month_id);
  const approved_plan = useMemo(
    () => resolve_approved_plan(state.approvedPlans, month_id, spot_id),
    [state.approvedPlans, month_id, spot_id]
  );
  const plan_ratio = useMemo(() => month_plan_ratio(month_id, from, to), [month_id, from, to]);
  const plan_metrics = useMemo(() => {
    if (!approved_plan) return [] as plan_metric_target[];
    return scale_plan_metrics(approved_plan.metrics, plan_ratio ?? 1);
  }, [approved_plan, plan_ratio]);
  const plan_kpis = useMemo(
    () => (state.planKpis?.length ? state.planKpis : DEFAULT_PLAN_KPIS),
    [state.planKpis]
  );
  const plan_hint = useMemo(() => {
    if (!approved_plan) return '';
    const scope = approved_plan.spotId ? 'по текущей точке' : 'по всем точкам';
    if (plan_ratio != null && plan_ratio < 0.999) {
      return `${scope} · взят план на ${Math.round(plan_ratio * 100)}% месяца`;
    }
    return scope;
  }, [approved_plan, plan_ratio]);

  const trend_days =
    (should_project
      ? from === month_from && to === today
        ? fact?.by_day
        : mtd_fact?.by_day
      : fact?.by_day) ?? [];
  const recent = trend_days.slice(-7);
  const prev = trend_days.slice(-14, -7);
  const avg = (rows: day_row[]) =>
    rows.length ? rows.reduce((s, d) => s + d.revenue, 0) / rows.length : 0;

  const month_pay = month_md ? resolve_month_payroll(state, month_md) : null;
  /** зп по графику считаем только для текущего и будущих месяцев — прошлые не переписываем */
  const pay_month = month_id >= current_month ? month_id : undefined;
  const stored_payroll = month_md?.payroll;
  const month_pay_lines = month_pay?.lines;
  const fot_lines = useMemo(() => {
    const all = merge_payroll_with_sellers(
      stored_payroll ?? month_pay_lines,
      sellers,
      month_id >= current_month ? month_id : undefined
    );
    if (!spot_id) return all;
    const allowed = new Set(
      sellers.filter((s) => seller_works_at(s.spot_ids, spot_id)).map((s) => s.id)
    );
    return all.filter((l) => l.sellerId && allowed.has(l.sellerId));
  }, [stored_payroll, month_pay_lines, sellers, spot_id, month_id, current_month]);
  const sellers_for_fot = useMemo(
    () =>
      sellers.filter(
        (s) => s.is_active !== false && seller_works_at(s.spot_ids, spot_id || null)
      ),
    [sellers, spot_id]
  );
  const seller_spot_label_map = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of sellers) {
      map[s.id] = seller_spot_labels(s.spot_ids, spots);
    }
    return map;
  }, [sellers, spots]);
  const is_custom_tax = state.taxRegime === 'custom';
  const fot_ndfl_rate = is_custom_tax ? 0 : state.ndflRate;
  const fot_ins_rate = is_custom_tax
    ? custom_payroll_rate(custom_taxes_of(state))
    : state.insuranceRate;
  const fot_merged = useMemo(
    () => ({ lines: fot_lines, ...payroll_totals(fot_lines, fot_ndfl_rate, fot_ins_rate) }),
    [fot_lines, fot_ndfl_rate, fot_ins_rate]
  );
  /** плашки ФОТ / пост. / ндфл — сумма за месяц; в чистую периода идёт доля */
  const fot_month = fot_lines.length ? fot_merged.net : month_tot.salary;
  const fot_ndfl_month = fot_lines.length ? fot_merged.ndfl : month_tot.ndfl;
  const fot_payroll_tax_month = is_custom_tax
    ? fot_lines.length
      ? fot_merged.insurance
      : month_tot.insurance
    : fot_ndfl_month;
  const other_opex_month = month_tot.other_opex;

  // подтянуть всех активных сотрудников в ФОТ месяца (даже с зп = 0)
  useEffect(() => {
    if (!sellers.length || !month_id) return;
    const existing = Array.isArray(stored_payroll) ? stored_payroll : [];
    const active = sellers.filter((s) => s.is_active !== false);
    if (!active.length) return;
    const linked = new Set(existing.map((l) => l.sellerId).filter(Boolean));
    const missing = active.some((s) => !linked.has(s.id));
    const merged = merge_payroll_with_sellers(existing, sellers, pay_month);
    const drifted = merged.some((line) => {
      const before = existing.find((l) => l.id === line.id);
      return Boolean(before && (before.amount !== line.amount || before.withNdfl !== line.withNdfl));
    });
    if (!missing && !drifted && existing.some((l) => l.sellerId)) return;
    if (!merged.length) return;
    set_state((prev) => set_month_payroll(prev, month_id, merged));
  }, [sellers, month_id, pay_month, stored_payroll, set_state]);

  const status = fact
    ? month_status({
        month_name,
        revenue: should_project ? mtd_live.revenue : live.revenue,
        profit: should_project ? mtd_live.net_profit : live.net_profit,
        projected_profit: plaque_net,
        net_target: state.businessPlan?.monthlyNetTarget ?? 0,
        salary: fot_month,
        break_even,
        elapsed: period_exact ? dim : elapsed,
        days: dim,
        recent_daily: avg(recent),
        prev_daily: prev.length >= 5 ? avg(prev) : null,
      })
    : null;

  function set_payroll_lines(lines: payroll_line[]) {
    set_state((prev) => set_month_payroll(prev, month_id, lines));
  }
  const days = fact?.from === from && fact?.to === to ? fact.by_day ?? [] : [];
  const n_days = Math.max(1, days.length);
  const regime = tax_regime_of(state);
  const patent_day = regime.kind === 'patent' ? live.tax / n_days : 0;
  const fixed_day =
    (live.opex + live.ndfl + live.insurance + live.amortization + live.other_expense - live.other_income) / n_days +
    patent_day;
  const cogs_rate = live.revenue > 0 ? (live.cogs + live.acquiring) / live.revenue : 0;
  const chart = days.map((d) => {
    const revenue = d.revenue;
    const cogs = revenue * cogs_rate;
    const tax =
      regime.kind === 'patent'
        ? 0
        : compute_month_tax(state, revenue, cogs + fixed_day, { insurance: live.insurance / n_days });
    const same_month = from.slice(0, 7) === to.slice(0, 7);
    return {
      name: same_month ? String(Number(d.day.slice(8))) : `${d.day.slice(8)}.${d.day.slice(5, 7)}`,
      выручка: Math.round(revenue),
      прибыль: Math.round(revenue - cogs - tax - fixed_day),
      стаканы: d.cups ?? 0,
    };
  });
  const cups_period = days.reduce((s, d) => s + (d.cups ?? 0), 0);
  const cups_avg_day = n_days > 0 ? cups_period / n_days : 0;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(12rem,0.75fr)]">
        {status ? (
          <BusinessStatusCard
            tone={status.tone}
            detail={status.detail}
            net={plaque_net}
            net_approx={!period_exact}
            net_label={period_exact ? 'чистая' : 'ориентировочная чистая к концу месяца'}
          />
        ) : (
          <div className="rounded-3xl bg-[#20181B] px-6 py-7 text-white shadow-soft">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/45">статус бизнеса</p>
            <p className="mt-3 font-heading-soft text-3xl text-white/70">считаем месяц</p>
          </div>
        )}
        <RentabilityCard value={plaque_rent} approx={!period_exact} detail={rent_detail} />
      </div>

      {plan_metrics.length ? (
        <PlanProgressCard
          plan_metrics={plan_metrics}
          kpi_ids={plan_kpis}
          fact={fact}
          live={live}
          hint={plan_hint}
        />
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi
          label="выручка"
          value={format_rub(live.revenue)}
          sub={revenue_be_sub}
          bar="#3B82F6"
        />
        <Kpi
          label="на напитки"
          value={format_rub(-drink_spent)}
          bar="#E85D4C"
          on_click={() => {
            set_drinks_open((v) => !v);
            if (!drinks_open) {
              set_fot_open(false);
              set_opex_open(false);
            }
          }}
          open={drinks_open}
          expand={
            drink_costs.length ? (
              <ul className="divide-y divide-neutral-100">
                {drink_costs.map((row) => (
                  <li key={row.name} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 truncate text-neutral-800">{row.name}</span>
                    <span className="shrink-0 tabular-nums text-neutral-400">×{row.qty}</span>
                    <span className="shrink-0 tabular-nums text-neutral-900">{format_rub(row.cost)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-neutral-400">нет продаж с техкартой</p>
            )
          }
        />
        <Kpi
          label="фот"
          value={format_rub(-fot_month)}
          bar="#E07A5F"
          on_click={() => {
            set_fot_open((v) => !v);
            if (!fot_open) {
              set_drinks_open(false);
              set_opex_open(false);
            }
          }}
          open={fot_open}
          expand={
            <FotEditor
              lines={fot_lines}
              ndfl={fot_payroll_tax_month}
              ndfl_rate={is_custom_tax ? fot_ins_rate : state.ndflRate}
              tax_toggle_label={is_custom_tax ? 'налог' : 'ндфл'}
              people={sellers_for_fot}
              pay_month={pay_month}
              sellers_loading={sellers_loading}
              sellers_error={sellers_error}
              on_retry_sellers={() => {
                set_sellers_loading(true);
                set_sellers_error('');
                set_sellers_tick((n) => n + 1);
              }}
              spot_labels={seller_spot_label_map}
              on_change={set_payroll_lines}
            />
          }
        />
        <Kpi
          label="пост. расходы"
          value={format_rub(-other_opex_month)}
          bar="#F4A261"
          on_click={() => {
            set_opex_open((v) => !v);
            if (!opex_open) {
              set_drinks_open(false);
              set_fot_open(false);
            }
          }}
          open={opex_open}
          expand={
            <ModelSection
              state={state}
              set_state={set_state}
              month={month_id}
              from={from}
              to={to}
              set_period={() => {}}
              set_month={() => {}}
              menu={menu}
              embedded
            />
          }
        />
        <Kpi
          label="непредвиденные"
          value={format_rub(-live.other_expense)}
          sub={unexpected.expenses.length ? `${unexpected.expenses.length} трат вне пост. статей` : 'всё в пост. статьях'}
          bar="#B45309"
          on_click={() => set_unexpected_open((v) => !v)}
          open={unexpected_open}
          expand={
            unexpected.expenses.length ? (
              <ul className="divide-y divide-neutral-100">
                {unexpected.expenses.map((row) => (
                  <li key={row.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate text-neutral-800">{row.title}</span>
                      <span className="text-[11px] text-neutral-400">
                        {ru_day(row.ymd)} · {row.channel === 'card' ? 'безнал' : 'нал'}
                        {row.actor ? ` · ${row.actor}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-neutral-900">{format_rub(-row.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-neutral-400">
                за период нет трат вне постоянных статей. сюда падают все «расходы» из операций, кроме закупок
                сырья, оборудования, инкассации и платежей по постоянным статьям
              </p>
            )
          }
        />
        <Kpi
          label="амортизация"
          value={format_rub(-live.amortization)}
          sub={`${format_rub(month_tot.amort)} в месяц · износ техники`}
          bar="#64748B"
        />
        <Kpi label={tax_label(state)} value={format_rub(-live.tax)} bar="#2A9D8F" />
        <Kpi
          label={
            regime.id === 'custom'
              ? 'взносы с ФОТ'
              : live.insurance > 0
                ? 'ндфл + страховые'
                : 'ндфл'
          }
          value={format_rub(-(fot_ndfl_month + month_tot.insurance))}
          bar="#7C6FF7"
        />
        <Kpi
          label="чистая"
          value={format_rub(live.net_profit)}
          sub={live.revenue > 0 ? `${Math.round((live.net_profit / live.revenue) * 100)}% от выручки` : undefined}
          bar="#20181B"
          on_click={() => set_net_open((v) => !v)}
          open={net_open}
          expand={<NetBreakdown s={live} period={period} />}
        />
        <Kpi
          label="закупки"
          value={format_rub(live.cogs_actual > 0 ? live.cogs_actual : warehouse.spent)}
          bar="#FF6B6B"
        />
        <Kpi
          label="на складе"
          value={format_rub(warehouse.on_hand)}
          sub="остатки по цене закупки"
          bar="#8B9DC3"
        />
        <Kpi
          label="потеряно"
          value={format_rub(warehouse.lost)}
          sub="списания + инвентарь"
          bar="#D97706"
        />
        <Kpi
          label="вернулись"
          value={guest_returns?.within_30.rate != null ? `${guest_returns.within_30.rate}%` : '—'}
          sub={
            guest_returns?.within_30.eligible
              ? `${guest_returns.within_30.returned} из ${guest_returns.within_30.eligible} за 30 дней`
              : 'вторая покупка за 30 дней'
          }
          bar="#0f766e"
        />
      </div>

      <KeyMetricsCard
        s={live}
        money={fact?.money}
        orders={fact?.orders ?? 0}
        cups={fact?.cups ?? 0}
        days={period_days}
        break_even={break_even}
        month_days={dim}
        equipment_total={state.equipments.reduce((sum, e) => sum + (Number(e.price) || 0), 0)}
      />

      <AnalystReportCard fact={fact} period={period} from={from} to={to} />

      <p className="text-[11px] text-neutral-400">
        возврат, частота и база — срез на {ru_day(to)}. 30 суток от покупки, не длина периода
      </p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="со 2-го на 3-й"
          what="процент людей, которые после второй покупки возвращаются за третьей и четвёртой. окно — 30 реальных суток после визита, не длина периода сверху. срез на последний день выбранных дат: заказы после него не считаются. гости без телефона и напитки себе не входят."
          why="если 1-ю покупку человек делает на волне любопытства, а 2-ю — по акции, то 3-ю и далее он делает только потому, что продукт ему реально полюбился. это главный маркер здоровья бизнеса."
          value={pct(guest_returns?.to_third?.rate)}
          sub={
            guest_returns?.to_third?.eligible
              ? `${guest_returns.to_third.returned} из ${guest_returns.to_third.eligible} за 30 дней после 2-го${
                  guest_returns.to_fourth?.eligible
                    ? ` · до 4-го ${guest_returns.to_fourth.returned} из ${guest_returns.to_fourth.eligible}`
                    : ''
                }`
              : 'пока рано считать'
          }
        />
        <MetricCard
          title="до 2-й покупки"
          what="сколько в среднем дней проходит между 1-й и 2-й покупкой. цель — сжимать ближе к 3–5 дням."
          why="показывает окно жизни клиента. если в этот период не напомнить о себе, человек забывает дорогу к точке."
          value={
            guest_returns?.speed?.avg_days != null ? `${guest_returns.speed.avg_days} дн.` : '—'
          }
          sub={
            guest_returns?.speed?.people
              ? `середина ${guest_returns.speed.median_days ?? '—'} дн. · ${guest_returns.speed.people} человек`
              : 'ещё никто не вернулся за 30 дней'
          }
        />
        <MetricCard
          title="частота визитов"
          what="сколько раз в месяц один постоянный гость приходит за напитком. постоянный — тот, кто уже был хотя бы дважды и заходил в последние 30 дней."
          why="позволяет прогнозировать выручку и понимать, превратилась ли точка в привычное место для местной молодёжи."
          value={habit_label(guest_returns?.habit?.avg_per_month)}
          sub={
            guest_returns?.habit?.people
              ? `${guest_returns.habit.people} постоянных за последние 30 дней`
              : 'постоянных в этом месяце нет'
          }
        />
        <MetricCard
          title="мёртвая база"
          what="какой процент от всех собранных в crm контактов не появлялся на точке дольше 30 дней. рядом — кто пропал уже дольше 45 дней."
          why="показывает эффективность реактивации: как работают триггерные рассылки и сезонные акции, которые возвращают людей на тёплое меню."
          value={pct(guest_returns?.churn?.rate_30)}
          sub={
            guest_returns?.churn?.contacts
              ? `${guest_returns.churn.silent_30} из ${guest_returns.churn.contacts} дольше 30 дней · дольше 45 дней ${guest_returns.churn.silent_45} из ${guest_returns.churn.contacts}`
              : 'в crm пока нет номеров'
          }
        />
        <Card
          className="sm:col-span-2 xl:col-span-4"
          title="юнит-экономика"
          actions={
            <Ask
              what="чистая с каждого напитка: цена минус сырьё по техкарте (тапиока, джус-боллы, сиропы) и минус аренда с зарплатой этого периода, размазанные поровну на стакан."
              why="чтобы не получилось так, что лимонады или акционные позиции приносят огромный вал чеков, но съедают всю прибыль из-за высокой себестоимости расходников."
            />
          }
        >
          {unit.rows.length ? (
            <>
              <p className="text-[12px] text-neutral-500">
                аренда и зарплата периода: {format_rub(Math.round(unit.fixed))} на стакан · ходовые сверху
              </p>
              <ul className="mt-2 divide-y divide-neutral-100">
                {unit.rows.slice(0, 8).map((row) => (
                  <li key={row.name} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate text-neutral-800">{row.name}</span>
                      <span className="text-[11px] text-neutral-400">
                        {row.qty} ст. · сырьё {row.ingredient} ₽
                      </span>
                    </span>
                    <span
                      className={`shrink-0 tabular-nums ${row.net < 0 ? 'font-semibold text-red-500' : 'text-neutral-900'}`}
                    >
                      {row.net < 0 ? '−' : ''}
                      {Math.abs(row.net).toLocaleString('ru-RU')} ₽
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-neutral-400">нет продаж с техкартой за этот период</p>
          )}
        </Card>
      </div>

      <Card
        title="динамика выручки, чистой и стаканов"
        hint={`по дням · ${period}${
          cups_period > 0
            ? ` · ${cups_period} стаканов (комбо разложены) · ср. ${cups_avg_day.toFixed(1)}/день`
            : ''
        }`}
      >
        {chart.length ? (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chart} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eee" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={chart.length > 16 ? 1 : 0} />
                <YAxis
                  yAxisId="rub"
                  tick={{ fontSize: 11 }}
                  width={56}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000)}к`}
                />
                <YAxis
                  yAxisId="cups"
                  orientation="right"
                  tick={{ fontSize: 11 }}
                  width={36}
                  allowDecimals={false}
                  tickFormatter={(v) => String(Math.round(Number(v)))}
                />
                <Tooltip
                  formatter={(v, name) =>
                    name === 'стаканы'
                      ? [`${Math.round(Number(v))} шт`, 'стаканы']
                      : [format_rub(Number(v)), String(name)]
                  }
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="rub" dataKey="выручка" fill="#FF6B6B" radius={[6, 6, 0, 0]} />
                <Line
                  yAxisId="rub"
                  type="monotone"
                  dataKey="прибыль"
                  stroke="#3B82F6"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
                <Line
                  yAxisId="cups"
                  type="monotone"
                  dataKey="стаканы"
                  stroke="#2A9D8F"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  dot={{ r: 2.5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyState>нет данных</EmptyState>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <StoreRhythmCard rhythm={fact?.rhythm} period={period} />
        <ReturnRateCard stats={guest_returns} />

        <Card
          title={`структура выручки · ${period}`}
          hint={mix_with_cogs ? 'маржа: выручка − себестоимость техкарты' : 'выручка без учёта себестоимости'}
          actions={
            <div className="flex gap-0.5 rounded-full bg-neutral-100 p-0.5">
              {(
                [
                  [false, 'без себест.'],
                  [true, 'с себест.'],
                ] as const
              ).map(([on, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => set_mix_with_cogs(on)}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    mix_with_cogs === on ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        >
          {mix.length ? (
            <div className="flex h-64 items-center gap-4">
              <div className="h-full min-w-0 flex-1">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={mix} dataKey="value" nameKey="name" innerRadius={58} outerRadius={88} paddingAngle={2}>
                      {mix.map((_, i) => (
                        <Cell key={mix[i].name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(v, _n, item) => {
                        const row = item?.payload as { revenue?: number; cost?: number } | undefined;
                        if (mix_with_cogs && row) {
                          return [
                            `${format_rub(Number(v))} (выр. ${format_rub(row.revenue ?? 0)} − ${format_rub(row.cost ?? 0)})`,
                            'маржа',
                          ];
                        }
                        return [format_rub(Number(v)), 'выручка'];
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="w-40 shrink-0 space-y-2 text-xs">
                {mix.slice(0, 6).map((r, i) => (
                  <li key={r.name} className="flex items-start gap-2">
                    <span
                      className="mt-1 h-2 w-2 shrink-0 rounded-full"
                      style={{ background: PIE_COLORS[i % PIE_COLORS.length] }}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-neutral-700">{r.name}</span>
                      <span className="tabular-nums text-neutral-400">{format_rub(r.value)}</span>
                      {mix_with_cogs ? (
                        <span className="mt-0.5 block text-[10px] tabular-nums text-neutral-300">
                          {format_rub(r.revenue)} − {format_rub(r.cost)}
                        </span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <EmptyState>пока нет продаж за этот период</EmptyState>
          )}
        </Card>

        <Card title="склад: что заканчивается" hint="ниже минимума">
          {low.length ? (
            <ul className="space-y-2">
              {low.slice(0, 8).map((s) => (
                <li key={s.material.id} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate text-neutral-800">{s.material.name}</span>
                  <span className="shrink-0 tabular-nums text-red-500">
                    {Math.round(s.qty)}
                    <span className="ml-1 text-[11px] text-neutral-400">/ {Math.round(s.material.minStock ?? 0)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>ничего не заканчивается</EmptyState>
          )}
        </Card>
      </div>
    </div>
  );
}
