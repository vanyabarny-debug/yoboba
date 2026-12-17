'use client';

import { useEffect, useState } from 'react';
import LiveCarts from '@/components/admin/live-carts';
import OnlineCounter from '@/components/admin/online-counter';
import type { period_stats, traffic_report, traffic_row } from '@/lib/site-visits';

function num(value: number) {
  return value.toLocaleString('ru-RU');
}

function share(value: number) {
  return `${Math.round(value * 100)}%`;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-card border border-surface bg-white p-4 shadow-soft">
      <p className="text-sm text-neutral-500">{label}</p>
      <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-accent">{value}</p>
      {note ? <p className="mt-1 text-xs text-neutral-400">{note}</p> : null}
    </div>
  );
}

function PeriodCard({ title, stats }: { title: string; stats: period_stats }) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
      <p className="text-sm font-semibold text-neutral-900">{title}</p>
      <dl className="mt-3 space-y-1.5 text-sm">
        <Row k="гости" v={num(stats.visitors)} />
        <Row k="просмотры" v={num(stats.views)} />
        <Row k="заходы" v={num(stats.sessions)} />
        <Row k="впервые" v={num(stats.fresh)} />
        <Row k="вернулись" v={num(stats.returning)} />
        <Row k="смотрели из аккаунта" v={share(stats.signed_share)} />
      </dl>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-neutral-500">{k}</dt>
      <dd className="font-mono tabular-nums text-neutral-900">{v}</dd>
    </div>
  );
}

function Bars({ rows, empty }: { rows: traffic_row[]; empty: string }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  if (!rows.length) return <p className="text-sm text-neutral-400">{empty}</p>;
  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <div key={row.name} className="grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-2 text-sm">
          <span className="truncate text-neutral-700">{row.name}</span>
          <span className="h-2 overflow-hidden rounded-full bg-neutral-100">
            <span className="block h-full rounded-full bg-accent" style={{ width: `${(row.count / max) * 100}%` }} />
          </span>
          <span className="text-right font-mono tabular-nums text-neutral-500">{num(row.count)}</span>
        </div>
      ))}
    </div>
  );
}

export default function SiteTrafficPanel() {
  const [report, set_report] = useState<traffic_report | null>(null);
  const [error, set_error] = useState('');

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const res = await fetch('/api/admin/visits', { credentials: 'same-origin', cache: 'no-store' });
        const body = (await res.json()) as traffic_report & { error?: string };
        if (stop) return;
        if (!res.ok) {
          set_error(body.error || 'не удалось открыть посещаемость');
          return;
        }
        set_error('');
        set_report(body);
      } catch {
        if (!stop) set_error('не удалось открыть посещаемость');
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, []);

  if (error) return <p className="text-sm text-red-500">{error}</p>;
  if (!report) return <p className="text-sm text-neutral-500">загрузка…</p>;

  const peak = Math.max(1, ...report.series.map((day) => day.visitors));
  const hour_peak = Math.max(1, ...report.hours);
  const device_total = report.devices.mobile + report.devices.desktop;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-neutral-900">посещаемость</h2>
        <p className="text-sm text-neutral-500">
          гости сайта: сколько зашли, откуда, с телефона или компьютера. имена и телефоны сюда не пишутся.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="на сайте сейчас" value={num(report.online)} note="были активны последние 3 минуты" />
        <Stat label="гости сегодня" value={num(report.today.visitors)} note={`новые ${num(report.today.fresh)} · вернулись ${num(report.today.returning)}`} />
        <Stat label="просмотры сегодня" value={num(report.today.views)} note={`${num(report.today.sessions)} заходов`} />
        <Stat label="из аккаунта" value={share(report.today.signed_share)} note="доля просмотров вошедших гостей" />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <PeriodCard title="сегодня" stats={report.today} />
        <PeriodCard title="7 дней" stats={report.week} />
        <PeriodCard title="30 дней" stats={report.month} />
      </div>

      <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
        <p className="text-sm font-semibold text-neutral-900">гости по дням</p>
        <p className="mb-3 text-xs text-neutral-400">14 дней, уникальные гости</p>
        <div className="flex h-28 items-end gap-1">
          {report.series.map((day) => (
            <div key={day.day} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <span
                className="w-full rounded-t bg-accent/80"
                style={{ height: `${Math.max(4, (day.visitors / peak) * 96)}px` }}
                title={`${day.day}: ${day.visitors}`}
              />
              <span className="text-[10px] text-neutral-400">{day.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
          <p className="mb-3 text-sm font-semibold text-neutral-900">страницы за 7 дней</p>
          <Bars rows={report.pages} empty="открытий ещё не было" />
        </div>
        <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
          <p className="mb-3 text-sm font-semibold text-neutral-900">откуда пришли</p>
          <Bars rows={report.sources} empty="источников ещё нет" />
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
          <p className="mb-3 text-sm font-semibold text-neutral-900">телефон и компьютер</p>
          <p className="-mt-2 mb-3 text-xs text-neutral-400">просмотры за 7 дней</p>
          <Bars
            rows={
              device_total
                ? [
                    { name: 'телефон', count: report.devices.mobile },
                    { name: 'компьютер', count: report.devices.desktop },
                  ]
                : []
            }
            empty="устройств ещё нет"
          />
        </div>
        <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
          <p className="mb-3 text-sm font-semibold text-neutral-900">город на сайте</p>
          <Bars rows={report.cities} empty="город гости ещё не выбирали" />
        </div>
        <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200">
          <p className="mb-3 text-sm font-semibold text-neutral-900">часы сегодня</p>
          <div className="flex h-24 items-end gap-px">
            {report.hours.map((count, hour) => (
              <span
                key={hour}
                className="flex-1 rounded-t bg-accent/70"
                style={{ height: `${Math.max(count ? 4 : 0, (count / hour_peak) * 88)}px` }}
                title={`${hour}:00 · ${count}`}
              />
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-neutral-400">
            <span>0</span>
            <span>6</span>
            <span>12</span>
            <span>18</span>
            <span>23</span>
          </div>
        </div>
      </div>

      <div className="space-y-3 border-t border-neutral-200/80 pt-5">
        <div>
          <h2 className="text-lg font-semibold text-neutral-900">корзины на сайте</h2>
          <p className="text-sm text-neutral-500">
            это уже считалось раньше: кто на сайте положил напиток в корзину за последние 5 минут.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <OnlineCounter />
          <LiveCarts />
        </div>
      </div>
    </section>
  );
}
