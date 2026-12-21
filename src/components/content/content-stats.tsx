'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  days_between,
  iso_day,
  shift_day,
  shoot_state,
  type content_item,
} from '@/lib/content-plan';
import { utc } from '@/components/content/content-ui';

type pulse = {
  days: { day: string; orders: number }[];
  drinks: { id: string; name: string; cups: number; prev: number }[];
};

function day_of(iso: string) {
  return iso ? iso_day(new Date(iso)) : '';
}

function median(list: number[]) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function days_word(n: number) {
  const a = Math.abs(Math.round(n)) % 100;
  const b = a % 10;
  if (a >= 11 && a <= 14) return 'дней';
  if (b === 1) return 'день';
  if (b >= 2 && b <= 4) return 'дня';
  return 'дней';
}

function fmt_days(n: number | null) {
  if (n == null) return '—';
  const r = n < 10 ? Math.round(n * 10) / 10 : Math.round(n);
  return `${String(r).replace('.', ',')} ${days_word(r)}`;
}

function monday(day: string) {
  const wd = (utc(day).getUTCDay() + 6) % 7;
  return shift_day(day, -wd);
}

function Delta({ now, prev }: { now: number; prev: number }) {
  if (!prev && !now) return null;
  const diff = now - prev;
  if (!diff) return <span className="text-neutral-400">как раньше</span>;
  return (
    <span className={diff > 0 ? 'text-emerald-600' : 'text-accent'}>
      {diff > 0 ? '↑' : '↓'} {Math.abs(diff)}
    </span>
  );
}

function Big({ value, label, sub }: { value: string; label: string; sub?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white px-4 py-3.5">
      <p className="text-[12px] text-neutral-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-neutral-900">{value}</p>
      {sub ? <p className="mt-0.5 text-[12px]">{sub}</p> : null}
    </div>
  );
}

export default function ContentStats() {
  const [items, set_items] = useState<content_item[] | null>(null);
  const [shoot_days, set_shoot_days] = useState<string[]>([]);
  const [pulse, set_pulse] = useState<pulse | null>(null);
  const today = iso_day(new Date());

  useEffect(() => {
    let stop = false;
    void fetch('/api/content-plan', { credentials: 'same-origin', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { items?: content_item[]; shoot_days?: string[] } | null) => {
        if (stop || !body) return;
        set_items(body.items ?? []);
        set_shoot_days(body.shoot_days ?? []);
      })
      .catch(() => {});
    void fetch('/api/content-plan/pulse', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: pulse | null) => !stop && body && set_pulse(body))
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, []);

  const stats = useMemo(() => {
    const list = items ?? [];
    const from28 = shift_day(today, -27);
    const from56 = shift_day(today, -55);
    const pub = list.filter((i) => i.published_at).map((i) => ({ i, day: day_of(i.published_at) }));
    const now4 = pub.filter((p) => p.day >= from28).length;
    const prev4 = pub.filter((p) => p.day >= from56 && p.day < from28).length;

    const weeks: { start: string; published: number; shot: number }[] = [];
    const this_week = monday(today);
    for (let w = 7; w >= 0; w--) weeks.push({ start: shift_day(this_week, -7 * w), published: 0, shot: 0 });
    const week_of = (day: string) => weeks.find((w) => day >= w.start && day < shift_day(w.start, 7));
    for (const p of pub) {
      const w = week_of(p.day);
      if (w) w.published += 1;
    }
    for (const i of list) {
      const w = i.shot_at ? week_of(day_of(i.shot_at)) : null;
      if (w) w.shot += 1;
    }

    const cycle = median(pub.filter((p) => p.day >= from56).map((p) => days_between(day_of(p.i.created_at), p.day)));
    const phase = (a: (i: content_item) => string, b: (i: content_item) => string) =>
      median(
        list
          .filter((i) => a(i) && b(i) && day_of(b(i)) >= from56)
          .map((i) => Math.max(0, (new Date(b(i)).getTime() - new Date(a(i)).getTime()) / 86_400_000))
      );
    const plan_shot = phase((i) => i.planned_at, (i) => i.shot_at);
    const shot_edit = phase((i) => i.shot_at, (i) => i.edited_at);
    const edit_pub = phase((i) => i.edited_at, (i) => i.published_at);

    const past_shoot = shoot_days.filter((d) => d >= from28 && d <= today);
    const shot_on_days = list.filter((i) => i.shot_at && past_shoot.includes(day_of(i.shot_at))).length;
    const per_day = past_shoot.length ? shot_on_days / past_shoot.length : null;
    const idle_days = past_shoot.filter((d) => !list.some((i) => i.shot_at && day_of(i.shot_at) === d)).length;

    const shoot = list.filter((i) => i.stage === 'shoot');
    const pipe = {
      ideas: list.filter((i) => i.stage === 'ref').length,
      wait: shoot.filter((i) => ['wait', 'today'].includes(shoot_state(i, today))).length,
      late: shoot.filter((i) => shoot_state(i, today) === 'late').length,
      edit: shoot.filter((i) => shoot_state(i, today) === 'edit').length,
      review: shoot.filter((i) => shoot_state(i, today) === 'review').length,
      ready: shoot.filter((i) => shoot_state(i, today) === 'ready').length,
    };
    const pace_month = Math.round((now4 / 28) * 30);
    const next_shoot = shoot_days.filter((d) => d >= today).sort()[0] || '';
    return { now4, prev4, weeks, cycle, plan_shot, shot_edit, edit_pub, per_day, idle_days, past_shoot, pipe, pace_month, next_shoot, pub };
  }, [items, shoot_days, today]);

  if (!items) return <p className="py-16 text-center text-sm text-neutral-400"> </p>;

  const max_week = Math.max(1, ...stats.weeks.map((w) => Math.max(w.published, w.shot)));
  const guests = pulse?.days ?? [];
  const max_guest = Math.max(1, ...guests.map((d) => d.orders));
  const pub_days = new Set(stats.pub.map((p) => p.day));
  const g_now = guests.slice(-28).reduce((s, d) => s + d.orders, 0);
  const g_prev = guests.slice(0, 28).reduce((s, d) => s + d.orders, 0);
  const g_delta = g_prev ? Math.round(((g_now - g_prev) / g_prev) * 100) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-3 pt-4 pb-16">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Big value={String(stats.now4)} label="вышло за 4 недели" sub={<Delta now={stats.now4} prev={stats.prev4} />} />
        <Big
          value={fmt_days(stats.cycle)}
          label="от идеи до поста"
          sub={<span className="text-neutral-400">в среднем</span>}
        />
        <Big
          value={stats.per_day == null ? '—' : String(Math.round(stats.per_day * 10) / 10).replace('.', ',')}
          label="роликов за съёмку"
          sub={
            <span className="text-neutral-400">
              {stats.past_shoot.length} съёмок{stats.idle_days ? ` · ${stats.idle_days} впустую` : ''}
            </span>
          }
        />
      </div>

      <div className="rounded-2xl bg-white px-4 pt-4 pb-3">
        <div className="flex items-baseline justify-between">
          <p className="text-[12px] text-neutral-400">по неделям</p>
          <p className="flex gap-3 text-[11px] text-neutral-400">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-neutral-200" />
              снято
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-neutral-900" />
              вышло
            </span>
          </p>
        </div>
        <div className="mt-3 flex h-28 items-end gap-2">
          {stats.weeks.map((w) => (
            <div key={w.start} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <div className="relative flex w-full flex-1 items-end justify-center">
                <div className="absolute bottom-0 w-full rounded-md bg-neutral-200" style={{ height: `${(w.shot / max_week) * 100}%` }} />
                <div
                  className="relative w-1/2 rounded-md bg-neutral-900"
                  style={{ height: `${(w.published / max_week) * 100}%`, minHeight: w.published ? 4 : 0 }}
                />
              </div>
              <span className="text-[10px] tabular-nums text-neutral-400">{utc(w.start).getUTCDate()}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-neutral-500">
          {stats.pace_month ? `в таком темпе ~${stats.pace_month} роликов в месяц` : 'пока ни одного опубликованного ролика'}
        </p>
      </div>

      <div className="rounded-2xl bg-white px-4 py-3.5">
        <p className="text-[12px] text-neutral-400">где ролик проводит время</p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          {[
            { label: 'план → съёмка', value: stats.plan_shot },
            { label: 'съёмка → монтаж', value: stats.shot_edit },
            { label: 'монтаж → пост', value: stats.edit_pub },
          ].map((p) => (
            <div key={p.label}>
              <p className="text-base font-semibold tabular-nums">{fmt_days(p.value)}</p>
              <p className="text-[11px] text-neutral-400">{p.label}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-1.5 rounded-2xl bg-white px-4 py-3.5 text-[13px] text-neutral-600">
        <span>идей {stats.pipe.ideas}</span>
        <span>снять {stats.pipe.wait}</span>
        {stats.pipe.late ? <span className="font-medium text-accent">просрочено {stats.pipe.late}</span> : null}
        <span>монтаж {stats.pipe.edit}</span>
        <span>проверка {stats.pipe.review}</span>
        <span>готово {stats.pipe.ready}</span>
        {stats.next_shoot ? (
          <span className="text-neutral-400">
            съёмка{' '}
            {stats.next_shoot === today
              ? 'сегодня'
              : utc(stats.next_shoot).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' })}
          </span>
        ) : null}
      </div>

      {guests.length ? (
        <div className="rounded-2xl bg-white px-4 pt-4 pb-3">
          <div className="flex items-baseline justify-between">
            <p className="text-[12px] text-neutral-400">гости по дням</p>
            <p className="text-[12px] tabular-nums text-neutral-500">
              {g_now} за 4 недели
              {g_delta != null ? (
                <span className={g_delta >= 0 ? 'ml-1.5 text-emerald-600' : 'ml-1.5 text-accent'}>
                  {g_delta >= 0 ? '+' : ''}
                  {g_delta}%
                </span>
              ) : null}
            </p>
          </div>
          <div className="mt-3 flex h-20 items-end gap-[2px]">
            {guests.map((d) => (
              <div key={d.day} className="flex h-full flex-1 flex-col justify-end gap-[3px]" title={`${d.day}: ${d.orders}`}>
                <div
                  className={`w-full rounded-[2px] ${d.day >= shift_day(today, -27) ? 'bg-neutral-800' : 'bg-neutral-200'}`}
                  style={{ height: `${(d.orders / max_guest) * 100}%`, minHeight: d.orders ? 2 : 0 }}
                />
                <span className={`mx-auto h-1 w-1 rounded-full ${pub_days.has(d.day) ? 'bg-accent' : 'bg-transparent'}`} />
              </div>
            ))}
          </div>
          <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-neutral-400">
            <span className="h-1 w-1 rounded-full bg-accent" />
            вышел ролик
          </p>
        </div>
      ) : null}

      {pulse?.drinks.length ? (
        <div className="rounded-2xl bg-white px-4 py-3.5">
          <p className="text-[12px] text-neutral-400">что пьют · 4 недели</p>
          <div className="mt-2 divide-y divide-neutral-100">
            {pulse.drinks.map((d) => (
              <div key={d.id || d.name} className="flex items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate text-neutral-800">{d.name}</span>
                <span className="w-12 text-right tabular-nums text-neutral-500">{d.cups}</span>
                <span className={`w-6 text-right text-[12px] ${d.cups > d.prev ? 'text-emerald-600' : d.cups < d.prev ? 'text-accent' : 'text-neutral-300'}`}>
                  {d.cups > d.prev ? '↑' : d.cups < d.prev ? '↓' : '·'}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
