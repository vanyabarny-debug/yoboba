'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { menu_item } from '@/lib/types';
import {
  add_month,
  apply_tax_regime,
  backfill_opex_months,
  current_month_id,
  each_day,
  moscow_today,
  normalize_finance_state,
  type finance_state,
} from '@/lib/finance/model';
import { ensure_prep_materials } from '@/lib/finance/prep-stations';
import { hydrate_ttk_finance } from '@/lib/finance/ttk-presets';

export type section_props = {
  state: finance_state;
  set_state: (fn: (prev: finance_state) => finance_state) => void;
  month: string;
  set_month: (m: string) => void;
  from: string;
  to: string;
  set_period: (from: string, to: string) => void;
  menu: menu_item[];
  set_menu?: (fn: (prev: menu_item[]) => menu_item[]) => void;
  flush?: () => Promise<void>;
  reload?: () => Promise<void>;
  save_status?: 'idle' | 'dirty' | 'saving' | 'saved' | 'error';
  compact?: boolean;
  /** '' = все точки; иначе id точки */
  spot_id?: string;
};

export type finance_bundle = {
  state: finance_state | null;
  set_state: (fn: (prev: finance_state) => finance_state) => void;
  month: string;
  set_month: (m: string) => void;
  from: string;
  to: string;
  set_period: (from: string, to: string) => void;
  menu: menu_item[];
  set_menu: (fn: (prev: menu_item[]) => menu_item[]) => void;
  flush: () => Promise<void>;
  reload: () => Promise<void>;
  error: string;
  save_status: 'idle' | 'dirty' | 'saving' | 'saved' | 'error';
  months: string[];
  loading: boolean;
};

const pending_key = 'yoboba-finance-pending';

function stash_pending(state: finance_state, base: number | null) {
  try {
    sessionStorage.setItem(pending_key, JSON.stringify({ at: Date.now(), state, base }));
  } catch {
    /* квота браузера — тогда остаётся обычное сохранение */
  }
}

function read_pending(): { state: finance_state; base: number | null } | null {
  try {
    const raw = sessionStorage.getItem(pending_key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: finance_state; base?: unknown };
    if (!parsed?.state || typeof parsed.state !== 'object') return null;
    return { state: parsed.state, base: typeof parsed.base === 'number' ? parsed.base : null };
  } catch {
    return null;
  }
}

type finance_body = { state?: unknown; menu?: menu_item[]; error?: string; stamp?: number };

function clear_pending() {
  try {
    sessionStorage.removeItem(pending_key);
  } catch {
    /* уже чисто */
  }
}

export function useFinance(): finance_bundle {
  const [state, set_state_raw] = useState<finance_state | null>(null);
  const [menu, set_menu] = useState<menu_item[]>([]);
  const [month, set_month] = useState(current_month_id());
  const [from, set_from] = useState(() => `${moscow_today().slice(0, 8)}01`);
  const [to, set_to] = useState(() => moscow_today());
  const [error, set_error] = useState('');
  const [save_status, set_save_status] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle');
  const dirty_ref = useRef(false);
  const timer_ref = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest_ref = useRef<finance_state | null>(null);
  /** finance_stamp состояния, которое видит вкладка: сервер не затрёт то, что появилось позже */
  const base_ref = useRef<number | null>(null);
  const persist_ref = useRef<() => Promise<boolean>>(async () => false);
  const adopt_ref = useRef<(body: finance_body, repair: boolean) => void>(() => {});
  const chain_ref = useRef(Promise.resolve());
  const inflight_ref = useRef(false);

  const persist = useCallback((): Promise<boolean> => {
    const run = async () => {
      const s = latest_ref.current;
      if (!s || !dirty_ref.current) return true;
      dirty_ref.current = false;
      inflight_ref.current = true;
      set_save_status('saving');
      try {
        const res = await fetch('/api/admin/finance', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ state: s, base: base_ref.current }),
        });
        if (!res.ok) throw new Error('save failed');
        const out = (await res.json().catch(() => ({}))) as { merged?: number; stamp?: number };
        if (!dirty_ref.current) clear_pending();
        set_save_status(dirty_ref.current ? 'dirty' : 'saved');
        if ((out.merged ?? 0) > 0) {
          // в базе были чужие свежие записи — подтягиваем их, чтобы следующее сохранение их видело
          if (!dirty_ref.current) {
            const fresh = await fetch('/api/admin/finance', { credentials: 'same-origin' });
            if (fresh.ok && !dirty_ref.current) adopt_ref.current((await fresh.json()) as finance_body, false);
          }
        } else if (typeof out.stamp === 'number' && out.stamp > 0) {
          base_ref.current = out.stamp;
        }
        return true;
      } catch {
        dirty_ref.current = true;
        set_save_status('error');
        return false;
      } finally {
        inflight_ref.current = false;
      }
    };
    const job = chain_ref.current.then(run, run);
    chain_ref.current = job.then(
      () => {},
      () => {}
    );
    return job;
  }, []);
  useLayoutEffect(() => {
    persist_ref.current = persist;
  });

  const adopt = useCallback((body: finance_body, repair: boolean) => {
    if (body.error) {
      set_error(body.error);
      return;
    }
    const today = moscow_today();
    // hydrate только добивает пустые карты; не форсим пресеты поверх ручных граммовок
    const base = ensure_prep_materials(normalize_finance_state(body.state));
    const s0 = hydrate_ttk_finance(base, false);
    const tax_fixed = apply_tax_regime(s0, s0.taxRegime);
    const tax_changed =
      s0.taxRegime !== tax_fixed.taxRegime ||
      s0.taxRate !== tax_fixed.taxRate ||
      s0.insuranceRate !== tax_fixed.insuranceRate ||
      s0.ndflRate !== tax_fixed.ndflRate ||
      (s0.injuryMonthly ?? 0) !== (tax_fixed.injuryMonthly ?? 0);
    const with_month = add_month(tax_fixed, today.slice(0, 7));
    const s = backfill_opex_months(with_month);
    const opex_changed = JSON.stringify(s.monthsData) !== JSON.stringify(with_month.monthsData);
    latest_ref.current = s;
    base_ref.current = typeof body.stamp === 'number' && body.stamp > 0 ? body.stamp : null;
    set_state_raw(s);
    set_menu(body.menu ?? []);
    // авто-PUT только для налогов/opex — не перезаписывать рецепты «лечением» ТТК
    if (repair && (tax_changed || opex_changed)) {
      dirty_ref.current = true;
      set_save_status('dirty');
      if (timer_ref.current) clearTimeout(timer_ref.current);
      timer_ref.current = setTimeout(() => void persist_ref.current(), 400);
    }
  }, []);
  useLayoutEffect(() => {
    adopt_ref.current = adopt;
  });

  const reload = useCallback(async () => {
    if (timer_ref.current) clearTimeout(timer_ref.current);
    await persist_ref.current();
    if (dirty_ref.current) return;
    const res = await fetch('/api/admin/finance', { credentials: 'same-origin' });
    const body = (await res.json()) as finance_body;
    adopt(body, false);
  }, [adopt]);

  const flush = useCallback(async () => {
    if (timer_ref.current) clearTimeout(timer_ref.current);
    for (let i = 0; i < 3; i++) {
      const ok = await persist_ref.current();
      if (!ok) throw new Error('не сохранилось');
      if (!dirty_ref.current) return;
    }
    if (dirty_ref.current) throw new Error('не сохранилось');
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/finance', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((body: finance_body) => {
        if (cancelled) return;
        const stashed = read_pending();
        if (stashed) {
          const pending = stashed.state;
          const cloud_removed = new Set(
            body.state && typeof body.state === 'object' && Array.isArray((body.state as finance_state).removedMaterialIds)
              ? ((body.state as finance_state).removedMaterialIds ?? [])
              : []
          );
          const kept = cloud_removed.size
            ? {
                ...pending,
                removedMaterialIds: [...new Set([...(pending.removedMaterialIds ?? []), ...cloud_removed])],
                materials: (pending.materials ?? []).filter((m) => !cloud_removed.has(m.id)),
              }
            : pending;
          // несохранённая вкладка начиналась со своего состояния — сравнивать надо с ним, а не со свежим
          adopt({ ...body, state: kept, stamp: stashed.base ?? undefined }, false);
          dirty_ref.current = true;
          set_save_status('dirty');
          void persist_ref.current();
          return;
        }
        adopt(body, true);
      })
      .catch(() => set_error('не удалось загрузить финансы'));
    return () => {
      cancelled = true;
    };
  }, [adopt]);

  const set_state = useCallback(
    (fn: (prev: finance_state) => finance_state) => {
      // не через апдейтер React: он может выполниться позже, и правка не попала бы в сохранение
      const prev = latest_ref.current;
      if (!prev) return;
      const next = fn(prev);
      if (next === prev) return;
      latest_ref.current = next;
      set_state_raw(next);
      dirty_ref.current = true;
      set_save_status('dirty');
      if (timer_ref.current) clearTimeout(timer_ref.current);
      timer_ref.current = setTimeout(() => void persist(), 900);
    },
    [persist]
  );

  useEffect(() => {
    const keep = () => {
      const current = latest_ref.current;
      if (!current) return;
      if (!dirty_ref.current && !inflight_ref.current) return;
      stash_pending(current, base_ref.current);
      if (dirty_ref.current) void persist();
    };
    const on_visibility = () => {
      if (document.visibilityState === 'visible') return;
      keep();
    };
    window.addEventListener('pagehide', keep);
    document.addEventListener('visibilitychange', on_visibility);
    return () => {
      window.removeEventListener('pagehide', keep);
      document.removeEventListener('visibilitychange', on_visibility);
    };
  }, [persist]);

  const set_period = useCallback((next_from: string, next_to: string) => {
    const a = next_from <= next_to ? next_from : next_to;
    const b = next_from <= next_to ? next_to : next_from;
    set_from(a);
    set_to(b);
    set_month(b.slice(0, 7));
    const prev = latest_ref.current;
    if (!prev) return;
    let next = prev;
    for (const d of each_day(a, b)) next = add_month(next, d.slice(0, 7));
    if (next === prev) return;
    latest_ref.current = next;
    set_state_raw(next);
  }, []);

  const months = useMemo(
    () => [...new Set((state?.monthsData ?? []).map((row) => row.month))].sort(),
    [state]
  );

  const set_menu_items = useCallback((fn: (prev: menu_item[]) => menu_item[]) => {
    set_menu(fn);
  }, []);

  return {
    state: state as finance_state | null,
    set_state,
    month,
    set_month,
    from,
    to,
    set_period,
    menu,
    set_menu: set_menu_items,
    flush,
    reload,
    error,
    save_status,
    months,
    loading: !error && !state,
  };
}

export function save_label(status: finance_bundle['save_status']) {
  if (status === 'saving') return 'сохраняю…';
  if (status === 'saved') return 'сохранено';
  if (status === 'dirty') return 'есть изменения';
  if (status === 'error') return 'ошибка сохранения';
  return '';
}
