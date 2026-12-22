'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, createElement, type ReactNode } from 'react';
import { useHydrated } from '@/lib/use-hydrated';
import { create_client } from '@/lib/supabase/client';
import { is_supabase_configured } from '@/lib/supabase/config';
import { get_demo_user, clear_session, create_demo_user } from '@/lib/demo-auth';
import { useRouter } from 'next/navigation';
import { DEFAULT_PREP_MINUTES } from '@/lib/kitchen-queue';
import { normalize_order_item_fields } from '@/lib/order-item-name';
import { format_order_number, moscow_today_iso } from '@/lib/order-number';
import {
  play_drink_ready_chime,
  play_handout_chime,
  play_payment_chime,
  play_start_chime,
  play_task_done_chime,
  play_timer_alarm,
} from '@/lib/order-chime';
import { get_active_spots, get_spots } from '@/lib/spot-store';
import { usePageSwipe } from '@/lib/use-page-swipe';
import type {
  cash_transaction,
  order,
  order_item,
  seller_shift_record,
  store_spot,
} from '@/lib/types';
import CashRegisterModal, { type cash_checkout } from '@/components/seller/cash-register-modal';
import BaristaAnalyticsPanel from '@/components/seller/barista-analytics';
import BaristaLoginSheet from '@/components/seller/barista-login-sheet';
import PosPanel from '@/components/seller/pos-panel';
import RecipesPanel from '@/components/seller/recipes-panel';
import prep_pots_hud from '@/components/seller/prep-pots-hud';
import prep_station_card from '@/components/seller/prep-station-card';
import prep_batches_card, { PrepBatchesSheet, usePrepBatches } from '@/components/seller/prep-batches';
import seller_inventory from '@/components/seller/seller-inventory';
import type { prep_station_view } from '@/lib/finance/prep-stations';
import DrinkCookGuide from '@/components/seller/drink-cook-guide';
import TaskGuide from '@/components/seller/task-guide';
import ShiftTaskCard from '@/components/seller/shift-task-card';
import opening_task_card from '@/components/seller/opening-task-card';
import OpeningTaskGuide from '@/components/seller/opening-task-guide';
import closing_task_card from '@/components/seller/closing-task-card';
import ClosingTaskGuide from '@/components/seller/closing-task-guide';
import { type opening_task } from '@/lib/opening-checklist';
import { type closing_task } from '@/lib/closing-checklist';
import OrderPrepCard, {
  type drink_row,
  type prep_state,
} from '@/components/seller/order-prep-card';
import OrderReviseSheet from '@/components/seller/order-revise-sheet';
import type { day_task_template } from '@/lib/day-task-templates';
import {
  apply_day_templates,
  get_board_tasks,
  mark_appeared,
  miss_due_tasks,
  press_day_task,
  save_day_tasks,
  type day_task,
} from '@/lib/seller-day-tasks';
import { merge_remote_progress, pull_day_progress, push_day_progress } from '@/lib/day-task-progress';
import { shift_closed_message, shift_has_ended, shift_is_open, yesterday_iso } from '@/lib/shift-window';
import {
  advance_task_press,
  blank_task_press,
  decline_task_press,
  read_task_press,
  write_task_press,
  type task_press,
} from '@/lib/task-press';
import { board_tile_grid } from '@/lib/seller-tile-grid';
import { default_seller_access, type seller_access, type seller_right } from '@/lib/seller-access';
import {
  assigned_day_templates,
  assigned_widget_refs,
  card_due,
  task_placed,
  type board_card,
  type placement,
} from '@/lib/management-board';
import DrinkCraft from '@/components/seller/drink-craft';
import BusinessPulse from '@/components/seller/business-pulse';
import CashierRadio from '@/components/seller/cashier-radio';
import { stock_writeoff_card, StockWriteoffSheet } from '@/components/seller/stock-writeoff';
import PushBroadcast from '@/components/push-broadcast';

const seller_panes = [
  { id: 'work', label: 'в работе', right: 'work' },
  { id: 'ready', label: 'готовые', right: 'ready' },
  { id: 'pos', label: 'касса', right: 'pos' },
  { id: 'recipes', label: 'рецепты', right: 'pos' },
  { id: 'stock', label: 'склад', right: 'stock' },
  { id: 'craft', label: 'крафт', right: 'craft' },
  { id: 'analytics', label: 'аналитика', right: 'analytics' },
  { id: 'business', label: 'бизнес', right: 'business' },
  { id: 'push', label: 'рассылка', right: 'push' },
] as const satisfies readonly { id: string; label: string; right: seller_right }[];
type tab = (typeof seller_panes)[number]['id'];

type schedule_line = {
  order_id: string;
  menu_id: string;
  name: string;
  category: string;
  prep_minutes: number;
  start_at: string;
  end_at: string;
  pickup_at: string;
};

type seller_shift = {
  id: string;
  spot_id: string;
  address: string;
  city: string;
  opened_at: string;
  shift_date: string;
};

const shift_key = 'yoboba_seller_shift';
const prep_key = 'yoboba_seller_prep';
const order_start_key = 'yoboba_seller_order_start';
const handed_key = 'yoboba_seller_handed';
const paid_key = 'yoboba_seller_paid';
const NEW_ORDER_BLINK_MS = 2200;

function board_day() {
  return moscow_today_iso();
}

function load_paid_ids(day: string): Set<string> {
  try {
    const raw = localStorage.getItem(paid_key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as { day?: string; ids?: string[] };
    if (parsed.day !== day) return new Set();
    return new Set(parsed.ids || []);
  } catch {
    return new Set();
  }
}

function save_paid_ids(day: string, ids: Set<string>) {
  localStorage.setItem(
    paid_key,
    JSON.stringify({ day, ids: [...ids].slice(-80) })
  );
}

function mark_order_paid_local(id: string, day: string) {
  const ids = load_paid_ids(day);
  ids.add(id);
  save_paid_ids(day, ids);
  return ids;
}

function with_sticky_paid(list: order[], day: string): order[] {
  const paid = load_paid_ids(day);
  return list.map((o) => {
    const already =
      Boolean(o.is_paid) ||
      paid.has(o.id) ||
      o.payment_type === 'bonus' ||
      (o.payment_type === 'online' && Number(o.total_price) === 0);
    return already ? { ...o, is_paid: true } : o;
  });
}

function order_is_paid(o: order) {
  return (
    Boolean(o.is_paid) ||
    o.payment_type === 'bonus' ||
    (o.payment_type === 'online' && Number(o.total_price) === 0)
  );
}

function load_handed(day: string): order[] {
  try {
    const raw = localStorage.getItem(handed_key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { day?: string; orders?: order[] };
    if (parsed.day !== day) return [];
    return parsed.orders || [];
  } catch {
    return [];
  }
}

function save_handed(day: string, list: order[]) {
  localStorage.setItem(
    handed_key,
    JSON.stringify({ day, orders: list.slice(0, 200) })
  );
}

function load_shift(): seller_shift | null {
  try {
    const raw = sessionStorage.getItem(shift_key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<seller_shift>;
    if (!parsed?.spot_id) return null;
    return {
      id: parsed.id || `spot-${parsed.spot_id}-${parsed.shift_date || moscow_today_iso()}`,
      spot_id: parsed.spot_id,
      address: parsed.address || '',
      city: parsed.city || '',
      opened_at: parsed.opened_at || '',
      shift_date: parsed.shift_date || moscow_today_iso(),
    };
  } catch {
    return null;
  }
}

function apply_server_shift(
  current: seller_shift | null,
  server: seller_shift_record
): seller_shift {
  return {
    id: server.id,
    spot_id: server.spot_id,
    address: server.spot_address || current?.address || '',
    city: server.spot_city || current?.city || '',
    opened_at: server.opened_at,
    shift_date: server.shift_date,
  };
}

function save_shift(shift: seller_shift) {
  sessionStorage.setItem(shift_key, JSON.stringify(shift));
}

function load_prep_map(): Record<string, Record<string, prep_state>> {
  try {
    const raw = localStorage.getItem(prep_key) || sessionStorage.getItem(prep_key) || '{}';
    return JSON.parse(raw) as Record<string, Record<string, prep_state>>;
  } catch {
    return {};
  }
}

function save_prep_map(map: Record<string, Record<string, prep_state>>) {
  const raw = JSON.stringify(map);
  localStorage.setItem(prep_key, raw);
  sessionStorage.setItem(prep_key, raw);
}

function load_order_starts(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(order_start_key) || '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

function save_order_starts(map: Record<string, number>) {
  localStorage.setItem(order_start_key, JSON.stringify(map));
}

function expand_drinks(o: order, lines: schedule_line[]): drink_row[] {
  const prep_by_menu = new Map<string, number>();
  for (const l of lines) {
    if (!prep_by_menu.has(l.menu_id)) {
      prep_by_menu.set(l.menu_id, l.prep_minutes || DEFAULT_PREP_MINUTES);
    }
  }
  const rows: drink_row[] = [];
  for (const item of o.items as order['items']) {
    const parts = item.combo_components?.filter((part) => part.menu_id && part.name) ?? [];
    if (parts.length) {
      const sets = Math.max(1, item.quantity);
      let n = 0;
      for (let set = 0; set < sets; set++) {
        for (const part of parts) {
          const copies = Math.max(1, part.quantity ?? 1);
          for (let copy = 0; copy < copies; copy++) {
            const normalized = normalize_order_item_fields({ name: part.name, volume: part.volume });
            rows.push({
              key: `${o.id}:${item.menu_id}:part:${part.menu_id}:${normalized.volume ?? ''}:${n}`,
              name: normalized.name,
              menu_id: part.menu_id,
              prep_minutes: prep_by_menu.get(part.menu_id) || DEFAULT_PREP_MINUTES,
              volume: normalized.volume,
            });
            n += 1;
          }
        }
      }
      continue;
    }
    const normalized = normalize_order_item_fields({ name: item.name, volume: item.volume });
    for (let q = 0; q < item.quantity; q++) {
      rows.push({
        key: `${o.id}:${item.menu_id}:${normalized.volume ?? ''}:${item.temp ?? ''}:${q}`,
        name: normalized.name,
        menu_id: item.menu_id,
        prep_minutes: prep_by_menu.get(item.menu_id) || DEFAULT_PREP_MINUTES,
        volume: normalized.volume,
        temp: item.temp,
      });
    }
  }
  return rows;
}

function all_drinks_done_map(
  drinks: drink_row[],
  existing?: Record<string, prep_state>
): Record<string, prep_state> {
  const next: Record<string, prep_state> = {};
  for (const d of drinks) {
    next[d.key] = {
      started_at: existing?.[d.key]?.started_at ?? null,
      done: true,
      finished_at: existing?.[d.key]?.finished_at ?? Date.now(),
    };
  }
  return next;
}

function sync_prep_to_server(order_id: string, prep: Record<string, prep_state>) {
  void fetch('/api/seller/prep-state', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ order_id, prep }),
  });
}

function clear_prep_on_server(order_id: string) {
  void fetch('/api/seller/prep-state', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ order_id, clear: true }),
  });
}

function shift_picker({
  spots,
  busy,
  on_pick,
}: {
  spots: store_spot[];
  busy?: boolean;
  on_pick: (spot: store_spot) => void | Promise<void>;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
        <h2 className="text-xl font-bold text-neutral-900">точка работы</h2>
        <p className="text-sm text-neutral-500 mt-1 mb-4">
          смена откроется после чек-листа открытия, не при выборе точки
        </p>
        <ul className="space-y-2">
          {spots.map((spot) => (
            <li key={spot.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void on_pick(spot)}
                className="w-full rounded-2xl border border-neutral-200 px-4 py-3 text-left hover:border-neutral-400 disabled:opacity-50"
              >
                <p className="font-semibold text-neutral-900">{spot.address}</p>
                <p className="text-xs text-neutral-500 capitalize mt-0.5">{spot.city}</p>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function SellerBoard() {
  const router = useRouter();
  const [tab, set_tab] = useState<tab>('work');
  const [rights, set_rights] = useState<seller_access>(default_seller_access);
  /** пока не знаем, кто зашёл: не показываем окно «кто на смене» креатору */
  const [access_ready, set_access_ready] = useState(false);
  const [creator_only, set_creator_only] = useState(false);
  const [orders, set_orders] = useState<order[]>([]);
  const [schedule_lines, set_schedule_lines] = useState<schedule_line[]>([]);
  const [paying, set_paying] = useState<order | null>(null);
  const [seller_id, set_seller_id] = useState('');
  const [seller_name, set_seller_name] = useState('бариста');
  const [shift, set_shift] = useState<seller_shift | null>(null);
  const [shift_spots, set_shift_spots] = useState<store_spot[]>([]);
  const [need_shift, set_need_shift] = useState(false);
  const [need_barista, set_need_barista] = useState(false);
  const [switch_barista_open, set_switch_barista_open] = useState(false);
  const [barista_busy, set_barista_busy] = useState(false);
  const [barista_error, set_barista_error] = useState('');
  const [shift_busy, set_shift_busy] = useState(false);
  const [prep_map, set_prep_map] = useState<Record<string, Record<string, prep_state>>>({});
  const [order_starts, set_order_starts] = useState<Record<string, number>>({});
  const [handed, set_handed] = useState<order[]>([]);
  const [cook, set_cook] = useState<{ order: order; drink_key: string } | null>(null);
  const [revising, set_revising] = useState<order | null>(null);
  const [revise_busy, set_revise_busy] = useState(false);
  const [revise_error, set_revise_error] = useState('');
  const [task_guide_id, set_task_guide_id] = useState<string | null>(null);
  const [task_asking, set_task_asking] = useState(false);
  const [opening_press, set_opening_press] = useState<task_press>(blank_task_press);
  const [closing_press, set_closing_press] = useState<task_press>(blank_task_press);
  const [day_tasks, set_day_tasks] = useState<day_task[]>([]);
  const [clock, set_clock] = useState(() => Date.now());
  const [task_templates, set_task_templates] = useState<day_task_template[] | null>(null);
  const [board, set_board] = useState<{ cards: board_card[]; placements: placement[] } | null>(null);
  const [opening_task_state, set_opening_task_state] = useState<opening_task | null>(null);
  const [opening_guide_open, set_opening_guide_open] = useState(false);
  const [closing_task_state, set_closing_task_state] = useState<closing_task | null>(null);
  const [closing_guide_open, set_closing_guide_open] = useState(false);
  const [fresh_ids, set_fresh_ids] = useState<Set<string>>(new Set());
  const [unread_new, set_unread_new] = useState(0);
  const [pos_depth, set_pos_depth] = useState(false);
  const [recipes_depth, set_recipes_depth] = useState(false);
  const [stock_depth, set_stock_depth] = useState(false);
  const [prep_stations, set_prep_stations] = useState<prep_station_view[]>([]);
  const [prep_open_id, set_prep_open_id] = useState<string | null>(null);
  const [preps_open, set_preps_open] = useState(false);
  const [writeoff_open, set_writeoff_open] = useState(false);
  const prep_batches = usePrepBatches(shift?.spot_id || '');
  const known_ids = useRef<Set<string> | null>(null);
  const pending_blink_ref = useRef<Set<string>>(new Set());
  const seller_ref = useRef({ id: '', name: 'бариста' });
  const schedule_ref = useRef<schedule_line[]>([]);
  const alarm_timer = useRef<number | null>(null);
  const tab_ref = useRef(tab);
  const shift_date_ref = useRef(shift?.shift_date);
  const seller_id_ref = useRef(seller_id);
  const load_gen = useRef(0);
  const load_inflight = useRef<Promise<void> | null>(null);
  const load_queued = useRef(false);
  const empty_board_streak = useRef(0);
  const handed_day_ref = useRef(moscow_today_iso());
  const sales_sync_ref = useRef('');
  const sales_seller_ref = useRef('');
  useLayoutEffect(() => {
    shift_date_ref.current = shift?.shift_date;
    seller_id_ref.current = seller_id;
  });

  useEffect(() => {
    if (sales_seller_ref.current === seller_id) return;
    sales_seller_ref.current = seller_id;
    sales_sync_ref.current = '';
  }, [seller_id]);
  const panes = seller_panes.filter((pane) => rights[pane.right]);
  const tab_index = panes.findIndex((pane) => pane.id === tab);

  const { viewport_ref, page_style, width: board_w, height: board_h } = usePageSwipe({
    index: Math.max(0, tab_index),
    count: Math.max(1, panes.length),
    enabled: !paying && !cook && !revising && !task_guide_id && !need_shift && !need_barista && !switch_barista_open && !prep_open_id && !preps_open && !writeoff_open && !(tab === 'pos' && pos_depth) && !(tab === 'recipes' && recipes_depth) && !(tab === 'stock' && stock_depth),
    on_index: (next) => set_tab(panes[next]?.id ?? panes[0]?.id ?? 'work'),
  });

  useEffect(() => {
    let stop = false;
    fetch('/api/seller/access', { credentials: 'same-origin' })
      .then((res) => res.json())
      .then((body: { access?: seller_access }) => {
        if (stop || !body.access) return;
        const a = body.access;
        if (a.content && !a.work && !a.ready && !a.pos && !a.stock) {
          set_creator_only(true);
          router.replace('/seller/content');
          return;
        }
        set_rights(a);
        set_access_ready(true);
      })
      .catch(() => {
        if (!stop) set_access_ready(true);
      });
    return () => {
      stop = true;
    };
  }, [router]);

  const allowed_panes = seller_panes.filter((pane) => rights[pane.right]);
  if (allowed_panes[0] && !allowed_panes.some((pane) => pane.id === tab)) {
    set_tab(allowed_panes[0].id);
  }

  useEffect(() => {
    tab_ref.current = tab;
  }, [tab]);

  const [depth_tab, set_depth_tab] = useState(tab);
  if (depth_tab !== tab) {
    set_depth_tab(tab);
    if (tab === 'work') set_unread_new(0);
    if (tab !== 'pos') set_pos_depth(false);
    if (tab !== 'recipes') set_recipes_depth(false);
    if (tab !== 'stock') set_stock_depth(false);
  }

  function stop_order_alarm() {
    if (alarm_timer.current != null) {
      window.clearInterval(alarm_timer.current);
      alarm_timer.current = null;
    }
  }

  function start_order_alarm() {
    if (alarm_timer.current != null) return;
    play_timer_alarm();
    alarm_timer.current = window.setInterval(() => play_timer_alarm(), 2000);
  }

  function notify_new_orders(count: number) {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const title = count === 1 ? 'новый заказ' : `новых заказов: ${count}`;
    const body = 'откройте «в работе», чтобы заглушить сигнал';
    try {
      if (Notification.permission === 'granted') {
        new Notification(title, { body, tag: 'yoboba-seller-new-order' });
      } else if (Notification.permission === 'default') {
        void Notification.requestPermission().then((p) => {
          if (p === 'granted') {
            new Notification(title, { body, tag: 'yoboba-seller-new-order' });
          }
        });
      }
    } catch {
      /* ignore */
    }
  }

  const hydrate_prep = useCallback(
    async (list: order[], lines: schedule_line[]) => {
      let remote: Record<string, Record<string, prep_state>> = {};
      try {
        const res = await fetch('/api/seller/prep-state', { credentials: 'same-origin' });
        if (res.ok) {
          const body = (await res.json()) as {
            prep?: Record<string, Record<string, prep_state>>;
          };
          remote = body.prep || {};
        }
      } catch {
        /* local only */
      }

      const local = load_prep_map();
      const merged: Record<string, Record<string, prep_state>> = { ...local, ...remote };

      for (const o of list) {
        const drinks = expand_drinks(
          o,
          lines.filter((l) => l.order_id === o.id)
        );
        if (o.status === 'ready') {
          merged[o.id] = all_drinks_done_map(drinks, merged[o.id]);
        }
      }

      save_prep_map(merged);
      set_prep_map(merged);
    },
    []
  );

  const load_again = useRef<() => Promise<void>>(async () => {});
  const load = useCallback(async () => {
    if (load_inflight.current) {
      load_queued.current = true;
      return;
    }

    const run = async () => {
      const gen = ++load_gen.current;
      let list: order[] = [];
      let lines: schedule_line[] = [];
      let board_ok = false;

      const day = board_day();
      const completed_req = fetch(
        `/api/seller/orders?${new URLSearchParams({ completed: '1', day })}`,
        { credentials: 'same-origin' }
      ).catch(() => null);

      try {
        const sched_res = await fetch('/api/kitchen/schedule', { credentials: 'same-origin' });
        if (sched_res.ok) {
          const body = (await sched_res.json()) as {
            lines?: schedule_line[];
            orders?: order[];
          };
          lines = body.lines ?? [];
          if (Array.isArray(body.orders)) {
            list = body.orders;
            board_ok = true;
          }
        }
      } catch {
        /* fallback */
      }

      if (!board_ok) {
        const merged: order[] = [];
        const seen = new Set<string>();
        try {
          const demo_res = await fetch('/api/orders/demo');
          if (demo_res.ok) {
            const demo_data = (await demo_res.json()) as { orders: order[] };
            for (const o of demo_data.orders || []) {
              if (!seen.has(o.id)) {
                seen.add(o.id);
                merged.push(o);
              }
            }
            board_ok = true;
          }
        } catch {
          /* offline */
        }

        if (is_supabase_configured()) {
          const supabase = create_client();
          const { data } = await supabase
            .from('orders')
            .select('*, profiles:user_id(name, phone)')
            .in('status', ['new', 'preparing', 'ready'])
            .order('created_at', { ascending: false });
          for (const row of (data as Array<
            order & { profiles?: { name?: string; phone?: string } | null }
          >) || []) {
            if (seen.has(row.id)) continue;
            seen.add(row.id);
            const profile = row.profiles;
            merged.push({
              ...row,
              customer_name: row.customer_name || profile?.name || 'гость',
              customer_phone: row.customer_phone || profile?.phone || null,
              is_paid: Boolean(row.is_paid),
            });
          }
          board_ok = true;
        }

        merged.sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        list = merged;
      }

      if (gen !== load_gen.current) return;

      if (list.length === 0 && board_ok) {
        empty_board_streak.current += 1;
      } else if (list.length > 0) {
        empty_board_streak.current = 0;
      }

      if (list.length) {
        try {
          const ids = list.map((o) => o.id).filter(Boolean).slice(0, 80);
          if (ids.some((id) => !list.find((o) => o.id === id)?.prep_alerts?.length)) {
            const alert_res = await fetch(
              `/api/seller/prep-alerts?ids=${encodeURIComponent(ids.join(','))}`,
              { credentials: 'same-origin' }
            );
            if (alert_res.ok) {
              const body = (await alert_res.json()) as { alerts?: Record<string, string[]> };
              const alerts = body.alerts || {};
              list = list.map((o) =>
                alerts[o.id]?.length ? { ...o, prep_alerts: alerts[o.id] } : o
              );
            }
          }
        } catch {
          /* offline */
        }
      }

      if (gen !== load_gen.current) return;

      schedule_ref.current = lines;
      set_schedule_lines(lines);
      set_orders((prev) => {
        // краткий пустой ответ при гонке записи — не мигаем доской и не спамим пушами
        if (
          list.length === 0 &&
          prev.length > 0 &&
          (!board_ok || empty_board_streak.current < 2)
        ) {
          return prev;
        }
        return with_sticky_paid(list, day);
      });

      const prep_done = hydrate_prep(list, lines);
      const completed: order[] = [];
      const seen_done = new Set<string>();
      let from_server = false;
      const completed_res = await completed_req;
      if (completed_res?.ok) {
        from_server = true;
        const body = (await completed_res.json()) as { orders?: order[] };
        for (const o of body.orders || []) {
          if (seen_done.has(o.id)) continue;
          seen_done.add(o.id);
          completed.push(o);
        }
      }
      await prep_done;
      if (gen !== load_gen.current) return;

      for (const o of load_handed(day)) {
        if (seen_done.has(o.id)) continue;
        seen_done.add(o.id);
        completed.push(o);
      }

      completed.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      set_handed(completed);
      save_handed(day, completed);
      const stamp = completed
        .map((order) => order.id)
        .sort()
        .join(',');
      if (stamp && sales_sync_ref.current !== stamp) {
        sales_sync_ref.current = stamp;
        void fetch('/api/seller/prep-stats', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ kind: 'sales', shift_date: day }),
        }).then(async (res) => {
          const body = (await res.json().catch(() => null)) as { skipped?: boolean } | null;
          if (!res.ok || body?.skipped) sales_sync_ref.current = '';
        }).catch(() => {
          sales_sync_ref.current = '';
        });
      }
    };

    const task = run().finally(() => {
      if (load_inflight.current === task) load_inflight.current = null;
      if (load_queued.current) {
        load_queued.current = false;
        void load_again.current();
      }
    });
    load_inflight.current = task;
    await task;
  }, [hydrate_prep]);

  useLayoutEffect(() => {
    load_again.current = load;
  });

  const hydrated = useHydrated();
  const [restored, set_restored] = useState(false);
  if (hydrated && !restored) {
    set_restored(true);
    set_prep_map(load_prep_map());
    set_order_starts(load_order_starts());
    set_handed(load_handed(board_day()));
    const user = get_demo_user();
    if (user && user.id && user.id !== 'pos-terminal') {
      set_seller_id(user.id);
      set_seller_name(user.name);
    }
  }

  useEffect(() => {
    function apply_spots(allowed_ids: string[]) {
      const all = get_active_spots();
      const available =
        allowed_ids.length > 0
          ? all.filter((s) => allowed_ids.includes(s.id))
          : all.length
            ? all
            : get_spots();
      set_shift_spots(available.length ? available : get_spots());
    }

    function begin_shift_flow(allowed_ids?: string[]) {
      const existing = load_shift();
      if (existing) {
        set_shift(existing);
        set_need_shift(false);
        return;
      }
      let ids = allowed_ids;
      if (!ids) {
        try {
          ids = JSON.parse(
            sessionStorage.getItem('yoboba_seller_spot_ids') || '[]'
          ) as string[];
        } catch {
          ids = [];
        }
      }
      apply_spots(ids || []);
      set_need_shift(true);
    }

    const user = get_demo_user();
    if (user && user.id && user.id !== 'pos-terminal') {
      seller_ref.current = { id: user.id, name: user.name };
    }

    void fetch('/api/auth/session', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { seller_id?: string | null; name?: string | null } | null) => {
        if (!body?.seller_id) {
          set_seller_id('');
          set_seller_name('касса');
          seller_ref.current = { id: '', name: 'касса' };
          set_need_barista(true);
          set_need_shift(false);
          return;
        }
        const name = body.name || 'бариста';
        set_seller_id(body.seller_id);
        set_seller_name(name);
        seller_ref.current = { id: body.seller_id, name };
        set_need_barista(false);
        begin_shift_flow();
      })
      .catch(() => {
        begin_shift_flow();
      });

    void load();
    const poll = window.setInterval(() => void load(), 4000);

    if (is_supabase_configured()) {
      const supabase = create_client();
      const channel = supabase
        .channel('seller-orders')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () =>
          void load()
        )
        .subscribe();
      return () => {
        window.clearInterval(poll);
        supabase.removeChannel(channel);
      };
    }
    return () => window.clearInterval(poll);
  }, [load]);

  /* планшет публикует открытый рецепт, телефон сотрудника открывает его сам */
  const cook_device = useRef('');
  const cook_followed = useRef(false);
  const cook_published = useRef(false);
  const cook_dismissed = useRef('');
  const orders_ref = useRef(orders);
  useLayoutEffect(() => {
    orders_ref.current = orders;
  });

  useEffect(() => {
    if (!cook_device.current) {
      try {
        cook_device.current = localStorage.getItem('yoboba_device_id') || '';
        if (!cook_device.current) {
          cook_device.current = `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
          localStorage.setItem('yoboba_device_id', cook_device.current);
        }
      } catch {
        cook_device.current = `d-${Date.now().toString(36)}`;
      }
    }
    if (window.matchMedia('(max-width: 767px)').matches || cook_followed.current) return;
    if (!cook && !cook_published.current) return;
    cook_published.current = Boolean(cook);
    void fetch('/api/seller/cook-live', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        spot_id: shift?.spot_id || '',
        order_id: cook?.order.id || '',
        drink_key: cook?.drink_key || '',
        device: cook_device.current,
      }),
    }).catch(() => {});
  }, [cook, shift?.spot_id]);

  useEffect(() => {
    if (!window.matchMedia('(max-width: 767px)').matches) return;
    let alive = true;
    async function follow() {
      const res = await fetch(`/api/seller/cook-live?spot_id=${encodeURIComponent(shift?.spot_id || '')}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      }).catch(() => null);
      if (!alive || !res?.ok) return;
      const body = (await res.json().catch(() => null)) as {
        cook?: { order_id: string; drink_key: string; device: string } | null;
      } | null;
      const live = body?.cook;
      if (!live || live.device === cook_device.current) {
        if (cook_followed.current) {
          cook_followed.current = false;
          set_cook(null);
        }
        return;
      }
      if (cook_dismissed.current === `${live.order_id}:${live.drink_key}`) return;
      const target = orders_ref.current.find((o) => o.id === live.order_id);
      if (!target) return;
      set_cook((prev) => {
        if (prev && prev.order.id === live.order_id && prev.drink_key === live.drink_key) return prev;
        if (prev && !cook_followed.current) return prev;
        cook_followed.current = true;
        return { order: target, drink_key: live.drink_key };
      });
    }
    void follow();
    const t = window.setInterval(() => void follow(), 2000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [shift?.spot_id]);

  useEffect(() => {
    const ids = orders.map((o) => o.id);
    if (!known_ids.current) {
      known_ids.current = new Set(ids);
      return;
    }
    const newcomers = ids.filter((id) => !known_ids.current!.has(id));
    // только накапливаем — забывание id при мигании доски давало повторные пуши
    for (const id of ids) known_ids.current.add(id);
    if (!newcomers.length) return;

    notify_new_orders(newcomers.length);

    if (tab_ref.current === 'work') {
      // уже на доске — короткое мигание, без будильника
      set_unread_new(0);
      set_fresh_ids((prev) => {
        const next = new Set(prev);
        for (const id of newcomers) next.add(id);
        return next;
      });
      const t = window.setTimeout(() => {
        set_fresh_ids((prev) => {
          const next = new Set(prev);
          for (const id of newcomers) next.delete(id);
          return next;
        });
      }, NEW_ORDER_BLINK_MS);
      return () => window.clearTimeout(t);
    }

    // на другой вкладке — копим бейдж и «ожидание просмотра»
    set_unread_new((n) => n + newcomers.length);
    start_order_alarm();
    for (const id of newcomers) pending_blink_ref.current.add(id);
  }, [orders]);

  // впервые открыли «в работе» с новыми — коротко мигнуть и погасить бейдж
  useEffect(() => {
    if (tab !== 'work') return;
    stop_order_alarm();

    const ids = [...pending_blink_ref.current];
    if (!ids.length) return;
    pending_blink_ref.current.clear();

    const frame = window.requestAnimationFrame(() => {
      set_fresh_ids((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.add(id);
        return next;
      });
    });
    const t = window.setTimeout(() => {
      set_fresh_ids((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
    }, NEW_ORDER_BLINK_MS);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(t);
    };
  }, [tab]);

  useEffect(() => {
    return () => stop_order_alarm();
  }, []);

  // Загрузка задачи открытия — только после выбора точки
  useEffect(() => {
    if (!seller_id || !shift?.spot_id) return;
    const spot_id = shift.spot_id;
    const spot_address = shift.address;
    const needs_server_sync = !shift.opened_at || shift.id.startsWith('spot-');

    async function load_opening_task() {
      try {
        const params = new URLSearchParams({
          seller_id,
          spot_id,
          shift_date: board_day(),
        });
        if (spot_address) params.set('spot_address', spot_address);

        const res = await fetch(
          `/api/seller/opening-task?${params}`,
          { credentials: 'same-origin' }
        );

        if (res.ok) {
          const data = (await res.json()) as { task: opening_task };
          set_opening_task_state(data.task);
          if (data.task.completed_at && needs_server_sync) {
            const day_res = await fetch(
              `/api/seller/shifts?spot_id=${encodeURIComponent(spot_id)}&shift_date=${board_day()}&day=1`,
              { credentials: 'same-origin' }
            );
            if (day_res.ok) {
              const day_body = (await day_res.json()) as { shift?: seller_shift_record | null };
              if (day_body.shift) {
                const next = apply_server_shift(load_shift(), day_body.shift);
                save_shift(next);
                set_shift(next);
              }
            }
          }
        }
      } catch {
        // задача открытия не критична
      }
    }

    void load_opening_task();
    const poll = window.setInterval(() => void load_opening_task(), 30_000);
    return () => window.clearInterval(poll);
  }, [seller_id, shift?.spot_id, shift?.shift_date, shift?.address, shift?.id, shift?.opened_at]);

  // Загрузка задачи закрытия — только после выбора точки
  useEffect(() => {
    if (!seller_id || !shift?.spot_id) return;

    async function load_closing_task() {
      try {
        const params = new URLSearchParams({
          seller_id,
          spot_id: shift!.spot_id,
          shift_date: board_day(),
        });
        if (shift!.address) params.set('spot_address', shift!.address);

        const res = await fetch(
          `/api/seller/closing-task?${params}`,
          { credentials: 'same-origin' }
        );

        if (res.ok) {
          const data = (await res.json()) as { task: closing_task };
          set_closing_task_state(data.task);
        }
      } catch {
        // задача закрытия не критична
      }
    }

    void load_closing_task();
    const poll = window.setInterval(() => void load_closing_task(), 30_000);
    return () => window.clearInterval(poll);
  }, [seller_id, shift?.spot_id, shift?.shift_date, shift?.address]);

  useEffect(() => {
    if (!opening_task_state?.id) return;
    set_opening_press(read_task_press(`opening:${opening_task_state.id}`));
  }, [opening_task_state?.id]);

  useEffect(() => {
    if (!closing_task_state?.id) return;
    set_closing_press(read_task_press(`closing:${closing_task_state.id}`));
  }, [closing_task_state?.id]);

  useEffect(() => {
    let stop = false;
    async function pull() {
      try {
        const res = await fetch('/api/seller/day-tasks', { credentials: 'same-origin' });
        if (!res.ok) return;
        const body = (await res.json()) as { tasks?: day_task_template[] };
        if (!stop && Array.isArray(body.tasks)) set_task_templates(body.tasks);
      } catch {
        /* задачи дня появятся на следующем заходе */
      }
    }
    void pull();
    const id = window.setInterval(() => void pull(), 60_000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    let stop = false;
    async function pull_board() {
      try {
        const res = await fetch('/api/seller/management-board', { credentials: 'same-origin' });
        if (!res.ok) return;
        const body = (await res.json()) as { cards?: board_card[]; store?: { placements?: placement[] } };
        if (stop || !Array.isArray(body.cards)) return;
        set_board({ cards: body.cards, placements: body.store?.placements || [] });
      } catch {
        /* доска задач подтянется следующим запросом */
      }
    }
    void pull_board();
    const id = window.setInterval(() => void pull_board(), 60_000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, []);

  if (!shift?.spot_id && day_tasks.length) set_day_tasks([]);

  useEffect(() => {
    if (!shift?.spot_id) return;
    if (!task_templates || !board || !seller_id) return;
    const spot = shift.spot_id;
    const templates = task_templates;
    const layout = board;
    const person = seller_id;
    const person_rights = rights;
    let cancelled = false;
    async function sync() {
      const today = moscow_today_iso();
      const active = assigned_day_templates(
        templates,
        layout.cards,
        layout.placements,
        spot,
        person,
        person_rights,
        today
      );
      apply_day_templates(spot, active, today);
      const remote = await pull_day_progress(spot, today);
      if (cancelled) return;
      const fresh = apply_day_templates(spot, active, today);
      const merged = remote ? merge_remote_progress(fresh, remote) : { tasks: fresh, ahead: false };
      save_day_tasks(spot, merged.tasks, today);
      const appeared = mark_appeared(spot, merged.tasks, new Date(), today);
      set_day_tasks(appeared);
      if (merged.ahead) void push_day_progress(spot, appeared, today);
      if (handed_day_ref.current !== today) {
        handed_day_ref.current = today;
        set_handed([]);
        save_handed(today, []);
        void load();
      }
    }
    handed_day_ref.current = moscow_today_iso();
    const first = window.setTimeout(() => void sync(), 0);
    const id = window.setInterval(() => void sync(), 15_000);
    return () => {
      cancelled = true;
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [shift?.spot_id, task_templates, board, seller_id, rights, load]);

  useEffect(() => {
    const id = window.setInterval(() => set_clock(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!shift?.spot_id) return;
    const now = new Date(clock);
    const today_iso = moscow_today_iso(now);
    const ended_day = shift_has_ended(today_iso, now)
      ? today_iso
      : !shift_is_open(now)
        ? yesterday_iso(today_iso)
        : null;
    if (!ended_day) return;
    const spot_id = shift.spot_id;
    const tasks = miss_due_tasks(spot_id, ended_day, now);
    void push_day_progress(spot_id, tasks, ended_day);
    const frame =
      ended_day === today_iso ? window.requestAnimationFrame(() => set_day_tasks(tasks)) : null;
    const same_day = ended_day === today_iso;
    void fetch('/api/seller/shift-log', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        action: 'settle',
        spot_id,
        shift_date: ended_day,
        spot_address: shift.address,
        spot_city: shift.city,
        seller_name: seller_name || seller_ref.current.name,
        cards: [
          ...(same_day && opening_task_state
            ? [{
                ref: 'opening',
                title: 'открытие',
                done: Boolean(opening_task_state.completed_at),
                seller_name: opening_task_state.seller_name,
              }]
            : []),
          ...(same_day && closing_task_state
            ? [{
                ref: 'closing',
                title: 'закрытие',
                done: Boolean(closing_task_state.completed_at),
                seller_name: closing_task_state.seller_name,
              }]
            : []),
          ...tasks
            .filter((task) => task.outcome === 'done' || task.outcome === 'missed' || task.phase === 'done')
            .map((task) => ({
              ref: task.template_id || task.id,
              title: task.title,
              done: task.outcome !== 'missed' && task.phase === 'done',
              seller_name: seller_name || seller_ref.current.name,
            })),
        ],
        orders: same_day
          ? [
              ...handed.map((order) => ({
                ref: order.id,
                title: order.order_number ? `заказ ${order.order_number}` : 'заказ',
                handed: true,
                seller_name: seller_name || seller_ref.current.name,
              })),
              ...orders
                .filter((order) => order.status === 'new' || order.status === 'preparing' || order.status === 'ready')
                .map((order) => ({
                  ref: order.id,
                  title: order.order_number ? `заказ ${order.order_number}` : 'заказ',
                  handed: false,
                  seller_name: seller_name || seller_ref.current.name,
                })),
            ]
          : [],
      }),
    });
    return () => {
      if (frame != null) window.cancelAnimationFrame(frame);
    };
  }, [clock, shift?.spot_id, shift?.address, shift?.city, seller_name, opening_task_state, closing_task_state, handed, orders]);

  function press_task(task_id: string) {
    if (!shift?.spot_id) return;
    if (!shift_is_open()) {
      alert(shift_closed_message);
      return;
    }
    const before = day_tasks.find((t) => t.id === task_id);
    const next = press_day_task(shift.spot_id, task_id, moscow_today_iso());
    const pressed = next.find((t) => t.id === task_id);
    if (before?.phase === 'seen' && pressed?.phase === 'running') play_start_chime();
    if (pressed?.phase === 'done') {
      play_task_done_chime();
      set_task_guide_id(null);
      set_task_asking(false);
      void fetch('/api/seller/shift-log', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          spot_id: shift.spot_id,
          shift_date: moscow_today_iso(),
          seller_name: seller_name || seller_ref.current.name,
          ref: pressed.template_id || pressed.id,
          kind: 'card',
          title: pressed.title,
          status: 'пробил',
        }),
      });
    }
    set_day_tasks(next);
    void push_day_progress(shift.spot_id, next, moscow_today_iso());
  }

  function cycle_task(task: day_task) {
    if (!shift?.spot_id) return;
    if (!shift_is_open()) {
      alert(shift_closed_message);
      return;
    }
    if (task.phase === 'running' || task.phase === 'paused') {
      set_task_asking(true);
      set_task_guide_id(task.id);
      return;
    }
    if (task.phase === 'pending' || task.phase === 'seen') {
      press_task(task.id);
      set_task_asking(false);
      set_task_guide_id(task.id);
    }
  }

  function bump_opening() {
    if (!opening_task_state) return;
    if (opening_task_state.completed_at) {
      set_opening_guide_open(true);
      return;
    }
    const id = `opening:${opening_task_state.id}`;
    const next = advance_task_press(read_task_press(id));
    write_task_press(id, next);
    set_opening_press(next);
    set_opening_guide_open(true);
  }

  function decline_opening() {
    if (!opening_task_state) return;
    const id = `opening:${opening_task_state.id}`;
    const next = decline_task_press(read_task_press(id));
    write_task_press(id, next);
    set_opening_press(next);
  }

  function bump_closing() {
    if (!closing_task_state) return;
    if (closing_task_state.completed_at) {
      set_closing_guide_open(true);
      return;
    }
    const id = `closing:${closing_task_state.id}`;
    const next = advance_task_press(read_task_press(id));
    write_task_press(id, next);
    set_closing_press(next);
    set_closing_guide_open(true);
  }

  function decline_closing() {
    if (!closing_task_state) return;
    const id = `closing:${closing_task_state.id}`;
    const next = decline_task_press(read_task_press(id));
    write_task_press(id, next);
    set_closing_press(next);
  }

  const update_prep = useCallback(
    (order_id: string, drink_key: string, patch: Partial<prep_state>) => {
      set_prep_map((prev) => {
        const current = prev[order_id]?.[drink_key];
        if (
          patch.done === true &&
          current?.done === true &&
          patch.started_at === undefined
        ) {
          return prev;
        }
        const order_prep = { ...(prev[order_id] || {}) };
        order_prep[drink_key] = {
          started_at: order_prep[drink_key]?.started_at ?? null,
          done: order_prep[drink_key]?.done ?? false,
          finished_at: order_prep[drink_key]?.finished_at ?? null,
          ...patch,
        };
        const next = { ...prev, [order_id]: order_prep };
        save_prep_map(next);
        sync_prep_to_server(order_id, order_prep);
        return next;
      });
    },
    []
  );

  async function patch_order(id: string, patch: Partial<order>) {
    const res = await fetch('/api/seller/orders', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ id, patch }),
    });
    const body = (await res.json().catch(() => null)) as {
      error?: string;
      order?: order | null;
      warning?: string;
    } | null;
    if (!res.ok) {
      throw new Error(body?.error || 'не удалось обновить заказ');
    }

    if (patch.is_paid) {
      mark_order_paid_local(id, board_day());
    }

    const server = body?.order;
    set_orders((prev) =>
      prev.map((o) => {
        if (o.id !== id) return o;
        const merged = {
          ...o,
          ...(server || {}),
          ...patch,
        };
        if (patch.is_paid || load_paid_ids(board_day()).has(id) || o.is_paid || server?.is_paid) {
          merged.is_paid = true;
        }
        return merged;
      })
    );
  }

  const start_drink = useCallback(
    (order_id: string, drink: drink_row) => {
      update_prep(order_id, drink.key, { started_at: Date.now(), done: false });
      set_order_starts((prev) => {
        if (prev[order_id]) return prev;
        const next = { ...prev, [order_id]: Date.now() };
        save_order_starts(next);
        return next;
      });
      // взяли в работу — больше не мигаем
      set_fresh_ids((prev) => {
        if (!prev.has(order_id)) return prev;
        const next = new Set(prev);
        next.delete(order_id);
        return next;
      });
      pending_blink_ref.current.delete(order_id);
      void patch_order(order_id, { status: 'preparing' }).catch(() => {});
    },
    [update_prep]
  );

  const mark_drink_done = useCallback(
    (
      order_id: string,
      drink: drink_row,
      meta: { actual_ms: number; expected_ms: number; started_at: number }
    ) => {
      const prev = load_prep_map();
      if (prev[order_id]?.[drink.key]?.done) return;

      const order_prep = { ...(prev[order_id] || {}) };
      order_prep[drink.key] = {
        started_at: meta.started_at,
        done: true,
        finished_at: Date.now(),
      };
      const next = { ...prev, [order_id]: order_prep };
      save_prep_map(next);
      set_prep_map(next);
      sync_prep_to_server(order_id, order_prep);

      const o = orders.find((row) => row.id === order_id);
      void fetch('/api/seller/prep-stats', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'prep',
          event: {
            seller_id: seller_ref.current.id || seller_id || 'seller',
            seller_name: seller_ref.current.name || seller_name,
            order_id,
            drink_key: drink.key,
            drink_name: drink.name,
            menu_id: drink.menu_id,
            expected_ms: meta.expected_ms,
            actual_ms: meta.actual_ms,
            started_at: new Date(meta.started_at).toISOString(),
            finished_at: new Date().toISOString(),
            pickup_at: o?.pickup_time || new Date().toISOString(),
            shift_date: board_day(),
          },
        }),
      });

      if (o) {
        const lines = schedule_ref.current.filter((l) => l.order_id === order_id);
        const drinks = expand_drinks(o, lines);
        const all = drinks.length > 0 && drinks.every((d) => next[order_id]?.[d.key]?.done);
        if (all) {
          // готово к оплате/выдаче — остаёмся во «в работе», дублируем во «готовые»
          void patch_order(order_id, { status: 'ready' }).catch(() => {});
        }
      }
    },
    [orders, seller_id, seller_name, shift?.shift_date]
  );

  async function complete_payment(checkout: cash_checkout) {
    if (!paying) return;
    const payment_method = checkout.method;
    const amount_received = checkout.amount_received;
    const total = payment_method === 'bonus' ? 0 : checkout.total;
    const change =
      payment_method === 'cash' && amount_received != null
        ? Math.max(0, amount_received - total)
        : null;

    const sid = seller_id || seller_ref.current.id || 'seller';
    const sname = seller_name || seller_ref.current.name || 'бариста';
    const phone = checkout.staff ? null : checkout.phone || paying.customer_phone || null;

    if (checkout.confirm_student && phone && !checkout.staff) {
      const student_res = await fetch('/api/staff/student-discount', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          phone,
          user_id: checkout.user_id || undefined,
          verified: true,
        }),
      });
      if (!student_res.ok) {
        const body = (await student_res.json().catch(() => null)) as { error?: string } | null;
        alert(body?.error || 'не удалось подтвердить студенческую скидку');
        return;
      }
    }

    try {
      await patch_order(paying.id, {
        items: checkout.items,
        total_price: total,
        ...(phone
          ? {
              customer_phone: phone,
              ...(checkout.user_id ? { user_id: checkout.user_id } : {}),
              ...(checkout.customer_name ? { customer_name: checkout.customer_name } : {}),
            }
          : {}),
        ...(checkout.staff ? { customer_name: sname } : {}),
      });
    } catch (e) {
      alert(e instanceof Error ? e.message : 'не удалось сохранить скидку и телефон');
      return;
    }

    if (payment_method === 'bonus') {
      const redeem_res = await fetch('/api/seller/redeem-bonus', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          phone,
          user_id: checkout.user_id || paying.user_id,
          order_id: paying.id,
        }),
      });
      if (!redeem_res.ok) {
        const body = (await redeem_res.json().catch(() => null)) as { error?: string } | null;
        alert(body?.error || 'не удалось списать бобаллы');
        return;
      }
    }

    const tx: cash_transaction = {
      id: `cash-${Date.now()}`,
      order_id: paying.id,
      seller_id: sid,
      seller_name: sname,
      order_total: total,
      payment_method,
      amount_received: payment_method === 'cash' ? amount_received ?? null : null,
      change_given: change,
      items_summary: checkout.items.map((i) => `${i.name} ×${i.quantity}`).join('; '),
      shift_date: board_day(),
      created_at: new Date().toISOString(),
      spot_id: shift?.spot_id || null,
      spot_address: shift?.address || null,
      shift_id: shift?.id && !shift.id.startsWith('spot-') ? shift.id : null,
    };

    const cash_res = await fetch('/api/cash', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(tx),
    });
    if (!cash_res.ok) {
      const body = (await cash_res.json().catch(() => null)) as { error?: string } | null;
      alert(body?.error || 'не удалось провести оплату в кассе');
      return;
    }

    const patch_payment: Partial<order> = {
      is_paid: true,
      payment_type: payment_method === 'bonus' ? 'bonus' : payment_method,
      status: 'ready',
    };

    try {
      await patch_order(paying.id, patch_payment);
      mark_order_paid_local(paying.id, board_day());
    } catch (e) {
      // касса уже провела оплату — держим «выдать» локально даже если PATCH частично упал
      mark_order_paid_local(paying.id, board_day());
      set_orders((prev) =>
        prev.map((o) => (o.id === paying.id ? { ...o, ...patch_payment } : o))
      );
      console.warn(e);
    }

    const drinks = expand_drinks(
      paying,
      schedule_ref.current.filter((l) => l.order_id === paying.id)
    );
    const done_map = all_drinks_done_map(drinks, prep_map[paying.id]);
    const next = { ...load_prep_map(), [paying.id]: done_map };
    save_prep_map(next);
    set_prep_map(next);
    sync_prep_to_server(paying.id, done_map);

    set_paying(null);
    play_payment_chime();
  }

  async function hand_out(o: order) {
    const started =
      order_starts[o.id] ||
      Object.values(prep_map[o.id] || {})
        .map((p) => p.started_at)
        .filter((n): n is number => typeof n === 'number')
        .sort((a, b) => a - b)[0] ||
      new Date(o.created_at).getTime();

    const sid = seller_id || seller_ref.current.id || 'seller';
    const sname = seller_name || seller_ref.current.name || 'бариста';
    const day = board_day();
    const done: order = { ...o, status: 'completed', is_paid: o.is_paid ?? true };

    play_handout_chime();
    set_handed((prev) => {
      const next = [done, ...prev.filter((x) => x.id !== o.id)].slice(0, 200);
      save_handed(day, next);
      return next;
    });
    set_orders((prev) => prev.filter((row) => row.id !== o.id));
    clear_prep_on_server(o.id);
    const map = load_prep_map();
    delete map[o.id];
    save_prep_map(map);
    set_prep_map(map);

    try {
      await Promise.all([
        fetch('/api/seller/prep-stats', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            kind: 'fulfillment',
            order: done,
            event: {
              seller_id: sid,
              seller_name: sname,
              order_id: o.id,
              started_at: new Date(started).toISOString(),
              finished_at: new Date().toISOString(),
              pickup_at: o.pickup_time,
              shift_date: day,
            },
          }),
        }).then(async (fulfill_res) => {
          if (!fulfill_res.ok) {
            const body = (await fulfill_res.json().catch(() => null)) as { error?: string } | null;
            console.warn(body?.error || 'не удалось записать выдачу в журнал');
          }
        }),
        patch_order(o.id, { status: 'completed' }),
        shift?.spot_id
          ? fetch('/api/seller/shift-log', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({
                spot_id: shift.spot_id,
                shift_date: day,
                seller_name: sname,
                ref: o.id,
                kind: 'order',
                title: o.order_number ? `заказ ${o.order_number}` : 'заказ',
                status: 'выдал',
              }),
            })
          : Promise.resolve(),
      ]);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'не удалось выдать заказ');
      set_orders((prev) => (prev.some((row) => row.id === o.id) ? prev : [o, ...prev]));
      set_handed((prev) => prev.filter((row) => row.id !== o.id));
    }
  }

  function on_final_action(o: order) {
    set_cook(null);
    if (!order_is_paid(o)) {
      set_paying(o);
      return;
    }
    void hand_out(o);
  }

  function drop_order_locally(id: string) {
    set_orders((prev) => prev.filter((row) => row.id !== id));
    set_handed((prev) => {
      const next = prev.filter((row) => row.id !== id);
      save_handed(board_day(), next);
      return next;
    });
    set_prep_map((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      save_prep_map(next);
      return next;
    });
    if (cook?.order.id === id) set_cook(null);
    if (paying?.id === id) set_paying(null);
  }

  function replace_order_locally(next: order) {
    set_orders((prev) => prev.map((row) => (row.id === next.id ? { ...row, ...next } : row)));
    set_handed((prev) => {
      const list = prev.map((row) =>
        row.id === next.id ? { ...row, ...next, status: row.status } : row
      );
      save_handed(board_day(), list);
      return list;
    });
  }

  async function delete_order_card(o: order) {
    if (!window.confirm(`удалить заказ №${format_order_number(o)} из системы?`)) return;
    set_revise_busy(true);
    try {
      const res = await fetch('/api/seller/orders/revise', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'delete', id: o.id }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        window.alert(body.error || 'не удалось удалить заказ');
        return;
      }
      drop_order_locally(o.id);
      set_revising(null);
    } catch {
      window.alert('не удалось удалить заказ');
    } finally {
      set_revise_busy(false);
    }
  }

  async function save_order_card(items: order_item[]) {
    if (!revising) return;
    set_revise_busy(true);
    set_revise_error('');
    try {
      const res = await fetch('/api/seller/orders/revise', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'update', id: revising.id, items }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        order?: order;
        shortages?: { stationId: string | null }[];
      };
      if (!res.ok || !body.order) {
        const station = body.shortages?.find((s) => s.stationId)?.stationId;
        if (station) set_prep_open_id(station);
        set_revise_error(body.error || 'не удалось сохранить заказ');
        return;
      }
      replace_order_locally(body.order);
      set_revising(null);
    } catch {
      set_revise_error('не удалось сохранить заказ');
    } finally {
      set_revise_busy(false);
    }
  }

  const lines_by_order = new Map<string, schedule_line[]>();
  for (const line of schedule_lines) {
    const list = lines_by_order.get(line.order_id) ?? [];
    list.push(line);
    lines_by_order.set(line.order_id, list);
  }

  function drinks_for(o: order) {
    return expand_drinks(o, lines_by_order.get(o.id) ?? []);
  }

  function is_all_done(o: order) {
    if (o.status === 'ready') return true;
    const drinks = drinks_for(o);
    if (!drinks.length) return false;
    return drinks.every((d) => prep_map[o.id]?.[d.key]?.done);
  }

  const in_work = orders
    .filter((o) => o.status === 'new' || o.status === 'preparing' || o.status === 'ready')
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  /** вкладка «готовые» — только уже выданные за смену */
  const handed_out = handed;

  function card_mode_for_work(o: order): 'work' | 'ready' {
    if (o.status === 'ready' || is_all_done(o)) return 'ready';
    return 'work';
  }

  const tabs = panes;

  const { open: open_tasks, done: done_tasks } = get_board_tasks(day_tasks);

  const today = moscow_today_iso();
  const opening_card = board?.cards.find((card) => card.id === 'opening') ?? null;
  const closing_card = board?.cards.find((card) => card.id === 'closing') ?? null;
  const opening_placed = Boolean(
    board &&
      shift?.spot_id &&
      seller_id &&
      opening_card &&
      task_placed(board.cards, board.placements, 'opening', shift.spot_id, seller_id, rights, today)
  );
  const closing_placed = Boolean(
    board &&
      shift?.spot_id &&
      seller_id &&
      closing_card &&
      task_placed(board.cards, board.placements, 'closing', shift.spot_id, seller_id, rights, today)
  );
  const punching = shift_is_open(new Date(clock));
  const day_over = shift_has_ended(today, new Date(clock));
  const show_opening = Boolean(
    punching &&
      opening_placed &&
      opening_card &&
      card_due(opening_card) &&
      opening_task_state &&
      !opening_task_state.completed_at
  );
  const opening_is_done = Boolean(opening_placed && opening_task_state?.completed_at);
  const opening_missed = Boolean(
    day_over && opening_placed && opening_task_state && !opening_task_state.completed_at
  );
  const show_closing = Boolean(
    punching &&
      closing_placed &&
      closing_card &&
      card_due(closing_card) &&
      closing_task_state &&
      !closing_task_state.completed_at
  );
  const closing_is_done = Boolean(closing_placed && closing_task_state?.completed_at);
  const closing_missed = Boolean(
    day_over && closing_placed && closing_task_state && !closing_task_state.completed_at
  );
  const widget_refs =
    board && shift?.spot_id && seller_id
      ? assigned_widget_refs(board.cards, board.placements, shift.spot_id, seller_id, rights)
      : null;
  const stations = widget_refs
    ? prep_stations.filter((station) => widget_refs.includes(station.id))
    : prep_stations;
  // пока виджет заготовок никуда не положили на доске менеджмента — он у всех
  const preps_placed = Boolean(board?.placements.some((row) => row.card_id === 'widget:preps'));
  const show_preps = !widget_refs || !preps_placed || widget_refs.includes('preps');
  const writeoff_placed = Boolean(board?.placements.some((row) => row.card_id === 'widget:writeoff'));
  const show_writeoff = !widget_refs || !writeoff_placed || widget_refs.includes('writeoff');

  const work_board_count =
    in_work.length +
    open_tasks.length +
    stations.length +
    (show_preps ? 1 : 0) +
    (show_writeoff ? 1 : 0) +
    (show_opening ? 1 : 0) +
    (show_closing ? 1 : 0);
  const ready_board_count =
    handed_out.length +
    done_tasks.length +
    (opening_is_done || opening_missed ? 1 : 0) +
    (closing_is_done || closing_missed ? 1 : 0);
  const guided_task = day_tasks.find((t) => t.id === task_guide_id) ?? null;
  /** бейдж «готовые» = число выдач, как в аналитике (задачи смены не считаем) */
  const ready_handout_count = handed_out.length;

  function render_fill_grid(count: number, children: ReactNode) {
    if (count === 0) return null;
    const { cols, rows } = board_tile_grid(
      count,
      Math.max(0, board_w - 16),
      Math.max(0, board_h - 16),
    );
    return (
      <div
        className="grid flex-1 min-h-0 gap-2 overflow-hidden h-full content-start transition-[grid-template-columns,grid-template-rows] duration-500 ease-out"
        style={{
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
        }}
      >
        {children}
      </div>
    );
  }

  function render_work_list() {
    return render_fill_grid(
      work_board_count + 1,
      <>
        {stations.map((s) =>
          createElement(prep_station_card, {
            key: `prep-${s.id}`,
            station: s,
            on_open: () => set_prep_open_id(s.id),
          })
        )}
        {show_writeoff
          ? createElement(stock_writeoff_card, {
              key: 'stock-writeoff',
              on_open: () => set_writeoff_open(true),
            })
          : null}
        {show_preps
          ? createElement(prep_batches_card, {
              key: 'prep-batches',
              preps: prep_batches.preps,
              on_open: () => {
                set_preps_open(true);
                void prep_batches.reload();
              },
            })
          : null}
        {createElement(CashierRadio, {
          key: 'cashier-radio',
          hours: shift_spots.find((spot) => spot.id === shift?.spot_id)?.hours ?? null,
        })}
        {show_opening && opening_task_state
          ? createElement(opening_task_card, {
              key: 'opening-task',
              task: opening_task_state,
              press: opening_press,
              on_open: bump_opening,
            })
          : null}
        {show_closing && closing_task_state
          ? createElement(closing_task_card, {
              key: 'closing-task',
              task: closing_task_state,
              press: closing_press,
              on_open: bump_closing,
            })
          : null}
        {open_tasks.map((t) =>
          createElement(ShiftTaskCard, {
            key: `task-${t.id}`,
            task: t,
            mode: 'work',
            on_open_guide: () => cycle_task(t),
          })
        )}
        {in_work.map((o) =>
          <OrderPrepCard
            key={`work-${o.id}`}
            order={o}
            drinks={drinks_for(o)}
            prep={prep_map[o.id] || {}}
            is_new={fresh_ids.has(o.id)}
            mode={card_mode_for_work(o)}
            on_start_drink={start_drink}
            on_mark_drink_done={mark_drink_done}
            on_final_action={on_final_action}
            on_open_cook={(drink) => set_cook({ order: o, drink_key: drink.key })}
            on_edit={(order) => {
              set_revise_error('');
              set_revising(order);
            }}
            on_delete={(order) => void delete_order_card(order)}
            guide_open={cook?.order.id === o.id}
          />
        )}
      </>
    );
  }

  function render_handed_list() {
    const items = ready_board_count;
    if (items === 0) {
      return (
        <div className="flex-1 flex items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-white/70 text-sm text-neutral-400">
          за смену ещё ничего не выдавали
        </div>
      );
    }
    return render_fill_grid(
      items,
      <>
        {(opening_is_done || opening_missed) && opening_task_state
          ? createElement(opening_task_card, {
              key: 'opening-task-done',
              task: opening_task_state,
              press: opening_press,
              missed: opening_missed,
              on_open: () => set_opening_guide_open(true),
            })
          : null}
        {(closing_is_done || closing_missed) && closing_task_state
          ? createElement(closing_task_card, {
              key: 'closing-task-done',
              task: closing_task_state,
              press: closing_press,
              missed: closing_missed,
              on_open: () => set_closing_guide_open(true),
            })
          : null}
        {done_tasks.map((t) =>
          createElement(ShiftTaskCard, {
            key: `task-done-${t.id}`,
            task: t,
            mode: 'done',
            on_open_guide: () => {
              set_task_asking(false);
              set_task_guide_id(t.id);
            },
          })
        )}
        {handed_out.map((o) =>
          <OrderPrepCard
            key={`handed-${o.id}`}
            order={o}
            drinks={drinks_for(o)}
            prep={prep_map[o.id] ||
              Object.fromEntries(
                drinks_for(o).map((d) => [d.key, { started_at: null, done: true }])
              )}
            mode="done"
            on_start_drink={start_drink}
            on_mark_drink_done={mark_drink_done}
            on_final_action={() => {}}
            on_open_cook={(drink) => set_cook({ order: o, drink_key: drink.key })}
            on_edit={(order) => {
              set_revise_error('');
              set_revising(order);
            }}
            on_delete={(order) => void delete_order_card(order)}
            guide_open={cook?.order.id === o.id}
          />
        )}
      </>
    );
  }

  /** смена точки закрывается только чек-листом; при смене бариста точку оставляем */
  function clear_barista_session_keep_spot() {
    // точка и локальная привязка остаются — следующий бариста продолжит ту же смену точки
  }

  function leave_spot_assignment() {
    sessionStorage.removeItem(shift_key);
    set_shift(null);
    set_need_shift(false);
    set_opening_task_state(null);
    set_closing_task_state(null);
  }

  function sync_from_server_shift(server: seller_shift_record) {
    const next = apply_server_shift(shift, server);
    save_shift(next);
    set_shift(next);
    if (server.closed_at) {
      // точка закрыта чек-листом — локально можно остаться на точке до ухода
    }
  }

  function start_shift_picker(spot_ids: string[]) {
    sessionStorage.setItem('yoboba_seller_spot_ids', JSON.stringify(spot_ids || []));
    const all = get_active_spots();
    const available =
      spot_ids.length > 0
        ? all.filter((s) => spot_ids.includes(s.id))
        : all.length
          ? all
          : get_spots();
    set_shift_spots(available.length ? available : get_spots());
    const existing = load_shift();
    if (existing) {
      set_shift(existing);
      set_need_shift(false);
    } else {
      set_need_shift(true);
    }
  }

  async function submit_barista_login(login: string, password: string) {
    set_barista_busy(true);
    set_barista_error('');
    try {
      const res = await fetch('/api/seller/switch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ login, password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        seller_id?: string;
        name?: string;
        spot_ids?: string[];
        error?: string;
      };
      if (!res.ok || !data.seller_id) {
        set_barista_error(data.error || 'неверный логин или пароль');
        return;
      }
      create_demo_user({
        id: data.seller_id,
        name: data.name || 'бариста',
        role: 'seller',
        force: true,
      });
      set_seller_id(data.seller_id);
      set_seller_name(data.name || 'бариста');
      seller_ref.current = { id: data.seller_id, name: data.name || 'бариста' };
      set_need_barista(false);
      set_switch_barista_open(false);
      start_shift_picker(data.spot_ids || []);
    } catch {
      set_barista_error('ошибка сети');
    } finally {
      set_barista_busy(false);
    }
  }

  async function lock_barista() {
    clear_barista_session_keep_spot();
    await fetch('/api/seller/switch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ action: 'lock' }),
    }).catch(() => {});
    create_demo_user({ id: 'pos-terminal', name: 'касса', role: 'seller', force: true });
    set_seller_id('');
    set_seller_name('касса');
    seller_ref.current = { id: '', name: 'касса' };
    set_need_barista(true);
    set_switch_barista_open(false);
    set_barista_error('');
  }

  if (!access_ready || creator_only) {
    return <div className="min-h-[100dvh] bg-[#f0f1f4]" aria-busy="true" />;
  }

  return (
    <div className="flex h-[calc(100dvh-var(--safe-top)-var(--safe-bottom))] min-h-0 flex-col bg-[#f0f1f4]">
      {(need_barista || switch_barista_open) &&
        <BaristaLoginSheet
          title={switch_barista_open ? 'сменить бариста' : 'кто на смене'}
          subtitle={switch_barista_open
            ? 'войдите логином следующего бариста'
            : 'общий вход в кассу уже есть · теперь ваш логин'}
          busy={barista_busy}
          error={barista_error}
          allow_cancel={switch_barista_open}
          on_cancel={() => {
            set_switch_barista_open(false);
            set_barista_error('');
            if (!need_barista && seller_id && !load_shift()) {
              start_shift_picker(
                (() => {
                  try {
                    return JSON.parse(
                      sessionStorage.getItem('yoboba_seller_spot_ids') || '[]'
                    ) as string[];
                  } catch {
                    return [];
                  }
                })()
              );
            }
          }}
          on_submit={submit_barista_login}
        />}

      {need_shift &&
        !need_barista &&
        createElement(shift_picker, {
          spots: shift_spots,
          busy: shift_busy,
          on_pick: async (spot) => {
            set_shift_busy(true);
            try {
              const sid = seller_id || seller_ref.current.id;
              if (!sid) {
                set_need_barista(true);
                return;
              }
              const day = board_day();
              const res = await fetch('/api/seller/shifts', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({
                  spot_id: spot.id,
                  shift_date: day,
                  seller_id: sid,
                  seller_name: seller_name || seller_ref.current.name || 'бариста',
                }),
              });
              const body = (await res.json().catch(() => null)) as {
                shift?: seller_shift_record | null;
                error?: string;
              } | null;
              if (!res.ok) {
                alert(body?.error || 'не удалось выбрать точку');
                return;
              }
              if (body?.shift?.closed_at) {
                alert('смена на этой точке уже закрыта — повторное открытие нельзя');
                return;
              }
              const next: seller_shift = body?.shift
                ? apply_server_shift(null, {
                    ...body.shift,
                    spot_address: body.shift.spot_address || spot.address,
                    spot_city: body.shift.spot_city || spot.city,
                  })
                : {
                    id: `spot-${spot.id}-${day}`,
                    spot_id: spot.id,
                    address: spot.address,
                    city: spot.city,
                    opened_at: '',
                    shift_date: day,
                  };
              save_shift(next);
              set_shift(next);
              set_need_shift(false);
              if (task_templates && board && seller_id) {
                const active = assigned_day_templates(
                  task_templates,
                  board.cards,
                  board.placements,
                  next.spot_id,
                  seller_id,
                  rights,
                  moscow_today_iso()
                );
                set_day_tasks(mark_appeared(next.spot_id, apply_day_templates(next.spot_id, active)));
              } else {
                set_day_tasks([]);
              }
            } finally {
              set_shift_busy(false);
            }
          },
        })}

      <header className="sticky top-[var(--safe-top)] z-20 shrink-0 border-b border-neutral-200/80 bg-white/95 backdrop-blur-xl">
        <div className="w-full px-2.5 pt-1.5 pb-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-baseline gap-1.5">
              <span className="text-sm text-neutral-500 shrink-0">бариста</span>
              <h1 className="text-sm font-bold text-accent truncate">
                {need_barista ? 'не выбран' : seller_name}
              </h1>
              <span className="text-[10px] text-neutral-400 truncate">
                {shift
                  ? `${shift.address}${shift.opened_at ? '' : ' · ждём открытие'}`
                  : 'точка не выбрана'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {!need_barista ? (
                <button
                  type="button"
                  onClick={() => {
                    clear_barista_session_keep_spot();
                    set_barista_error('');
                    set_switch_barista_open(true);
                  }}
                  className="rounded-lg px-2 py-1 text-[10px] font-medium text-neutral-600"
                >
                  сменить
                </button>
              ) : null}
              <button
                type="button"
                onClick={async () => {
                  if (need_barista) {
                    await clear_session();
                    router.push('/admin/login');
                    return;
                  }
                  await lock_barista();
                }}
                className="rounded-lg px-2 py-1 text-[10px] font-medium text-neutral-500"
              >
                {need_barista ? 'выйти' : 'заблокировать'}
              </button>
            </div>
          </div>

          <div className="mt-1.5 flex gap-0.5 overflow-x-auto rounded-xl bg-surface p-0.5">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => set_tab(t.id)}
                className={`relative shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                  tab === t.id ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500'
                }`}
              >
                {t.label}
                {t.id === 'work' && work_board_count > 0 ? (
                  <span className="ml-0.5 inline-flex min-w-[1rem] justify-center rounded-full bg-neutral-200 px-1 text-[9px] font-bold tabular-nums text-neutral-600">
                    {work_board_count}
                  </span>
                ) : null}
                {t.id === 'work' && unread_new > 0 ? (
                  <span className="absolute -right-0.5 -top-1 inline-flex min-w-[1.05rem] items-center justify-center rounded-full bg-accent px-1 py-0.5 text-[9px] font-bold leading-none tabular-nums text-white shadow-sm">
                    {unread_new}
                  </span>
                ) : null}
                {t.id === 'ready' && ready_handout_count ? (
                  <span className="ml-0.5 text-[9px] text-neutral-400">{ready_handout_count}</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main ref={viewport_ref} className="relative flex-1 min-h-0 w-full overflow-hidden touch-pan-y">
        {panes.map((pane, index) => (
          <div
            key={pane.id}
            className={
              pane.id === 'analytics' || pane.id === 'business'
                ? 'absolute inset-0 overflow-y-auto px-4 py-4'
                : 'absolute inset-0 flex flex-col overflow-hidden px-2 py-2'
            }
            style={page_style(index)}
          >
            {pane.id === 'work' ? render_work_list() : null}
            {pane.id === 'ready' ? render_handed_list() : null}
            {pane.id === 'pos'
              ? <PosPanel
                  on_created={() => {
                    set_tab(rights.work ? 'work' : pane.id);
                    void load();
                  }}
                  on_nav_depth={set_pos_depth}
                  on_prep_shortage={(stationId) => {
                    set_prep_open_id(stationId);
                  }}
                  seller_id={seller_id}
                  seller_name={seller_name}
                  shift_id={shift?.id && !shift.id.startsWith('spot-') ? shift.id : null}
                  shift_date={board_day()}
                  spot_id={shift?.spot_id || null}
                  spot_address={shift?.address || null}
                />
              : null}
            {pane.id === 'recipes' ? <RecipesPanel on_nav_depth={set_recipes_depth} /> : null}
            {pane.id === 'stock'
              ? createElement(seller_inventory, {
                  on_nav_depth: set_stock_depth,
                  active: tab === 'stock',
                  spot_id: shift?.spot_id || '',
                  spot_label: shift?.address || '',
                })
              : null}
            {pane.id === 'craft' ? createElement(DrinkCraft) : null}
            {pane.id === 'analytics'
              ? createElement(BaristaAnalyticsPanel, {
                  seller_id,
                  seller_name,
                  spot_id: shift?.spot_id,
                  shift_id: shift?.id && !shift.id.startsWith('spot-') ? shift.id : undefined,
                  shift_date: board_day(),
                })
              : null}
            {pane.id === 'business' ? createElement(BusinessPulse) : null}
            {pane.id === 'push' ? createElement(PushBroadcast) : null}
          </div>
        ))}
      </main>

      {createElement(prep_pots_hud, {
        cards_external: true,
        open_id: prep_open_id,
        on_open_change: set_prep_open_id,
        on_stations: set_prep_stations,
        spot_id: shift?.spot_id || '',
      })}
      {writeoff_open ? (
        <StockWriteoffSheet spot_id={shift?.spot_id || ''} on_close={() => set_writeoff_open(false)} />
      ) : null}
      {preps_open ? (
        <PrepBatchesSheet
          preps={prep_batches.preps}
          materials={prep_batches.materials}
          catalog={prep_batches.catalog}
          spot_id={shift?.spot_id || ''}
          on_close={() => set_preps_open(false)}
          on_preps={prep_batches.set_preps}
        />
      ) : null}
      <CashRegisterModal
        key={paying?.id ?? 'none'}
        order={paying}
        seller_name={seller_name}
        on_close={() => set_paying(null)}
        on_complete={complete_payment}
        on_gift_redeemed={() => {
          set_paying(null);
          void load();
        }}
      />
      {cook
        ? <DrinkCookGuide
            key={`${cook.order.id}:${cook.drink_key}`}
            order_id={cook.order.id}
            drinks={drinks_for(cook.order).map((d) => ({
              ...d,
              done: Boolean(prep_map[cook.order.id]?.[d.key]?.done),
              started: Boolean(prep_map[cook.order.id]?.[d.key]?.started_at),
            }))}
            start_key={cook.drink_key}
            on_start_drink={(drink) => {
              const st = prep_map[cook.order.id]?.[drink.key];
              if (st?.done || st?.started_at) return;
              start_drink(cook.order.id, drink);
            }}
            on_mark_drink_done={(drink) => {
              if (prep_map[cook.order.id]?.[drink.key]?.done) return;
              const started =
                prep_map[cook.order.id]?.[drink.key]?.started_at || Date.now();
              mark_drink_done(cook.order.id, drink, {
                actual_ms: Math.max(1000, Date.now() - started),
                expected_ms: drink.prep_minutes * 60_000,
                started_at: started,
              });
            }}
            on_close={() => {
              if (cook_followed.current) {
                cook_dismissed.current = `${cook.order.id}:${cook.drink_key}`;
                cook_followed.current = false;
              }
              set_cook(null);
            }}
          />
        : null}
      {revising
        ? createElement(OrderReviseSheet, {
            key: revising.id,
            order: revising,
            busy: revise_busy,
            error: revise_error,
            on_close: () => {
              if (revise_busy) return;
              set_revising(null);
            },
            on_save: (items) => void save_order_card(items),
          })
        : null}
      {guided_task
        ? <TaskGuide
            task={guided_task}
            spot_id={shift?.spot_id || ''}
            asking={task_asking}
            on_press={() => press_task(guided_task.id)}
            on_ask={() => set_task_asking(true)}
            on_decline={() => set_task_asking(false)}
            on_close={() => {
              set_task_guide_id(null);
              set_task_asking(false);
            }}
          />
        : null}
      {opening_guide_open && opening_task_state
        ? <OpeningTaskGuide
            task={opening_task_state}
            press={opening_press}
            seller_id={seller_id || 'seller'}
            seller_name={seller_name || 'бариста'}
            spot_city={shift?.city}
            on_advance={bump_opening}
            on_decline={decline_opening}
            on_close={() => set_opening_guide_open(false)}
            on_update={(updated) => {
              set_opening_task_state(updated);
              if (updated.completed_at) {
                setTimeout(() => set_opening_guide_open(false), 1500);
              }
            }}
            on_shift={(server) => sync_from_server_shift(server)}
          />
        : null}
      {closing_guide_open && closing_task_state
        ? <ClosingTaskGuide
            task={closing_task_state}
            press={closing_press}
            seller_id={seller_id || 'seller'}
            seller_name={seller_name || 'бариста'}
            on_advance={bump_closing}
            on_decline={decline_closing}
            on_close={() => set_closing_guide_open(false)}
            on_update={(updated) => {
              set_closing_task_state(updated);
              if (updated.completed_at) {
                setTimeout(() => set_closing_guide_open(false), 1500);
              }
            }}
            on_shift={(server) => {
              sync_from_server_shift(server);
              if (server.closed_at) {
                // после закрытия — снять точку, без переоткрытия в этот день
                window.setTimeout(() => leave_spot_assignment(), 1600);
              }
            }}
          />
        : null}
    </div>
  );
}
