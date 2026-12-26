'use client';

import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  apply_published_menu_store,
  default_categories,
  get_menu_store,
  guest_visible_categories,
  guest_visible_items,
  normalize_menu_item_images,
  resolve_menu_item_image_url,
  subscribe_menu_store,
} from '@/lib/menu-store';
import { item_in_category } from '@/lib/menu-item-categories';
import { type level_mark } from '@/components/guest-level-mark';
import found_guest_card from '@/components/seller/found-guest-card';
import { format_phone_input, phone_input_to_e164 } from '@/lib/phone';
import { parse_pickup_code_input } from '@/lib/pickup-code';
import { read_json_response } from '@/lib/read-json-response';
import { category_tile_meta_pos } from '@/lib/category-icons';
import { holiday_list_price } from '@/lib/holiday-offer';
import {
  configured_unit_price,
  first_volume_id,
  get_topping_portion_price_value,
  resolve_volume_id,
} from '@/lib/product-details';
import { tile_grid, board_tile_grid } from '@/lib/seller-tile-grid';
import { calc_order_bonus, FREE_DRINK_BONUS_THRESHOLD } from '@/lib/cart-summary';
import { gift_items_label } from '@/lib/gifts';
import { usePageSwipe } from '@/lib/use-page-swipe';
import type {
  gift,
  guest_purchases,
  menu_item,
  order_combo_component,
  order_item,
  promo_banner,
} from '@/lib/types';
import GuestLookupField from '@/components/seller/guest-lookup-field';
import {
  evaluate_promos,
  mark_script_told,
  script_key,
  was_script_told,
  type promo_hit,
} from '@/lib/promo-rules';
import {
  STUDENT_DISCOUNT_LABEL,
  STUDENT_DISCOUNT_PCT,
  frost_applies_to,
  guest_line_price,
} from '@/lib/student-discount';
import { useFrostDiscount } from '@/lib/frost-client';
import {
  cart_total_after_discount,
  discount_from_promo_badge,
  discount_from_sold,
  discounted_unit,
  discount_label,
  discount_pool,
  sold_to_pct,
  type pos_discount,
} from '@/lib/pos-pricing';
import { format_combo_picks, is_combo_item } from '@/lib/combo';
import menu_image from '@/components/menu-image';
import SellerProductSheet from '@/components/seller/seller-product-sheet';
import SellerComboSheet from '@/components/seller/seller-combo-sheet';
import PosQrScanner from '@/components/seller/pos-qr-scanner';
import { FLOATING_CLOSE_BTN_CLASS } from '@/lib/drawer-ui';
import {
  apply_published_promo_store,
  default_promos,
  get_promo_store,
  subscribe_promo_store,
  type promo_store,
} from '@/lib/promo-store';
import { hydrate_catalog } from '@/lib/published-client';

function e164_to_phone_draft(phone: string | null | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  const local = digits.length === 11 && (digits.startsWith('7') || digits.startsWith('8'))
    ? digits.slice(1)
    : digits.slice(-10);
  return format_phone_input(local);
}

function close_x() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

type cart_line = order_item & {
  volume?: string;
  topping?: number;
  combo_picks?: string[];
  combo_components?: order_combo_component[];
};

type stock_shortage_hint = {
  materialId: string;
  name: string;
  need: number;
  have: number;
  stationId: string | null;
  /** сколько просит каждая строка корзины по техкарте; у комбо — по стаканам */
  lines?: { index: number; need: number; parts?: { name: string; need: number }[] }[];
};

/** в чане меньше техкарты — граммы по факту: `${materialId}:${index}` или `${materialId}:${index}:${стакан}` → г */
type prep_fact = {
  station: string;
  rows: stock_shortage_hint[];
  grams: Record<string, string>;
};

type fact_cell = { key: string; index: number; need: number; cup?: string };

/** поля ввода: обычная строка — одно, комбо — по одному на стакан */
function fact_cells(row: stock_shortage_hint): fact_cell[] {
  return (row.lines ?? []).flatMap((l) =>
    l.parts?.length
      ? l.parts.map((p, i) => ({ key: `${row.materialId}:${l.index}:${i}`, index: l.index, need: p.need, cup: p.name }))
      : [{ key: `${row.materialId}:${l.index}`, index: l.index, need: l.need }]
  );
}

/** остаток чана делим пропорционально техкарте, не больше нормы стакана */
function split_prep_grams(rows: stock_shortage_hint[]) {
  const out: Record<string, string> = {};
  for (const row of rows) {
    const cells = fact_cells(row);
    const total = cells.reduce((s, c) => s + c.need, 0);
    let left = Math.max(0, Math.floor(row.have));
    cells.forEach((c, i) => {
      const share = i === cells.length - 1 ? left : Math.floor((row.have * c.need) / (total || 1));
      const grams = Math.max(0, Math.min(Math.floor(c.need), share, left));
      out[c.key] = String(grams);
      left -= grams;
    });
  }
  return out;
}

function fact_total(fact: prep_fact, row: stock_shortage_hint) {
  return fact_cells(row).reduce((s, c) => s + (Number(fact.grams[c.key]) || 0), 0);
}

type props = {
  on_created: () => void;
  on_nav_depth?: (in_products: boolean) => void;
  /** закончилось prep-сырьё — открыть модалку кастрюли */
  on_prep_shortage?: (stationId: string, shortages: stock_shortage_hint[]) => void;
  seller_id?: string;
  seller_name?: string;
  shift_id?: string | null;
  shift_date?: string;
  spot_id?: string | null;
  spot_address?: string | null;
};

type found_customer = {
  id: string;
  name: string | null;
  phone: string | null;
  bonus_balance: number;
  student_claimed?: boolean;
  student_verified?: boolean;
  level?: level_mark | null;
  purchases?: guest_purchases | null;
  staff?: { seller_id: string; name: string; role_title: string } | null;
};


type step = 'categories' | 'products';

function line_label(line: cart_line) {
  const bits = [line.name];
  if (line.combo_picks?.length) bits.push(format_combo_picks(line.combo_picks));
  if (line.volume && !String(line.name).includes(line.volume)) bits.push(`${line.volume} мл`);
  if (line.topping && line.topping > 0) bits.push(`топ. ×${line.topping}`);
  if (line.cheese_cap && line.cheese_cap > 0) bits.push(`шапка ×${line.cheese_cap}`);
  return bits.join(' · ');
}

function combo_key(line: Pick<cart_line, 'combo_components' | 'combo_picks'>) {
  if (line.combo_components?.length) {
    return line.combo_components
      .map((c) => `${c.menu_id}:${c.volume ?? ''}:${c.quantity ?? 1}`)
      .join('|');
  }
  return line.combo_picks?.join('|') ?? '';
}

function cash_entry_id() {
  return `cash-${Date.now()}`;
}

function CartBar({
  count,
  total,
  on_work,
}: {
  count: number;
  total: number;
  on_work: () => void;
}) {
  if (count === 0) return null;
  return (
    <div className="shrink-0">
      <button
        type="button"
        onClick={on_work}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-neutral-900 px-4 py-3.5 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.08)]"
      >
        <span>в работу</span>
        <span className="opacity-40">·</span>
        <span className="tabular-nums">{count} поз.</span>
        <span className="opacity-40">·</span>
        <span className="tabular-nums">{total} ₽</span>
      </button>
    </div>
  );
}

/** прогрев кэша браузера для картинок меню кассы */
function warm_menu_image_cache(list: menu_item[]) {
  if (typeof window === 'undefined') return;
  const urls = [
    ...new Set(
      list
        .map((i) => resolve_menu_item_image_url(i))
        .filter((u) => u && !u.endsWith('.svg'))
    ),
  ];
  for (const url of urls) {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  }
  if ('caches' in window) {
    void caches.open('yoboba-pos-menu-v1').then((cache) => {
      for (const url of urls) {
        void cache.match(url).then((hit) => {
          if (!hit) void cache.add(url).catch(() => {});
        });
      }
    });
  }
}

export default function PosPanel({
  on_created,
  on_nav_depth,
  on_prep_shortage,
  seller_id = 'seller',
  seller_name = 'бариста',
  shift_id = null,
  shift_date,
  spot_id = null,
  spot_address = null,
}: props) {
  const frost_pct = useFrostDiscount();
  const [items, set_items] = useState<menu_item[]>([]);
  const [categories, set_categories] = useState<string[]>(default_categories);
  const [step, set_step] = useState<step>('categories');
  const [category, set_category] = useState<string>('');
  const [cart, set_cart] = useState<cart_line[]>([]);
  const [phone_draft, set_phone_draft] = useState('');
  const [code_draft, set_code_draft] = useState('');
  const [active_pickup_code, set_active_pickup_code] = useState<string | null>(null);
  const [scanner_open, set_scanner_open] = useState(false);
  const [customer, set_customer] = useState<found_customer | null>(null);
  const [lookup_gifts, set_lookup_gifts] = useState<gift[]>([]);
  const [gift_busy, set_gift_busy] = useState<string | null>(null);
  const [lookup_busy, set_lookup_busy] = useState(false);
  const [busy, set_busy] = useState(false);
  const [error, set_error] = useState<string | null>(null);
  const [prep_fact, set_prep_fact] = useState<prep_fact | null>(null);
  const [pay_method, set_pay_method] = useState<'cash' | 'card'>('cash');
  const [pay_with_bonus, set_pay_with_bonus] = useState(false);
  const [lookup_mode, set_lookup_mode] = useState<'phone' | 'qr'>('phone');
  const [promo_sheet_open, set_promo_sheet_open] = useState(false);
  const [script_hit, set_script_hit] = useState<promo_hit | null>(null);
  const [confirm_student, set_confirm_student] = useState(false);
  const [confirm_open, set_confirm_open] = useState(false);
  const [selected, set_selected] = useState<menu_item | null>(null);
  const [sheet_open, set_sheet_open] = useState(false);
  /** индекс позиции в корзине: правка опций или замена на другое блюдо */
  const [edit_index, set_edit_index] = useState<number | null>(null);
  const [replace_index, set_replace_index] = useState<number | null>(null);
  const [staff_drink, set_staff_drink] = useState(false);
  /** себестоимость за штуку по индексу корзины — подставляется при «себе» */
  const [staff_costs, set_staff_costs] = useState<number[] | null>(null);
  const [staff_costs_busy, set_staff_costs_busy] = useState(false);
  const [discount, set_discount] = useState<pos_discount | null>(null);
  const [discount_open, set_discount_open] = useState(false);
  /** черновик поля «продано за» — пока кассир печатает, скидка считается из него */
  const [sold_draft, set_sold_draft] = useState('');
  const [pct_draft, set_pct_draft] = useState('');
  const [promos, set_promos] = useState<promo_banner[]>(() => default_promos);
  const [selected_promo_id, set_selected_promo_id] = useState<string | null>(null);

  function open_confirm(_mode: 'order' | 'gift' = 'order') {
    set_confirm_open(true);
  }

  function close_confirm() {
    set_confirm_open(false);
  }

  useEffect(() => {
    on_nav_depth?.(step === 'products');
  }, [step, on_nav_depth]);

  useEffect(() => {
    function apply(store: ReturnType<typeof get_menu_store>) {
      const available = guest_visible_items(normalize_menu_item_images(store.items));
      set_items(available);
      set_categories(guest_visible_categories(store.categories, available));
      warm_menu_image_cache(available);
    }
    apply(get_menu_store());
    const unsub = subscribe_menu_store(() => apply(get_menu_store()));
    void fetch('/api/menu', { cache: 'no-store' })
      .then((r) => r.json())
      .then((body: { store?: ReturnType<typeof get_menu_store> | null }) => {
        if (!body.store?.items?.length) return;
        const synced = apply_published_menu_store(body.store);
        apply(synced ?? body.store);
      })
      .catch(() => {});
    return unsub;
  }, []);

  useEffect(() => {
    function apply(store = get_promo_store()) {
      set_promos(store.promos);
    }
    apply();
    const unsub = subscribe_promo_store(() => apply());
    void hydrate_catalog<promo_store>('promos').then((store) => {
      if (!store?.promos?.length) return;
      const synced = apply_published_promo_store(store);
      apply(synced ?? store);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!staff_drink || !cart.length) {
      set_staff_costs(null);
      set_staff_costs_busy(false);
      return;
    }
    let cancelled = false;
    set_staff_costs_busy(true);
    const payload = {
      spot_id: spot_id || undefined,
      items: cart.map((line) => ({
        menu_id: line.menu_id,
        name: line.name,
        price: line.price,
        ...(line.volume ? { volume: line.volume } : {}),
        ...(line.combo_components?.length ? { combo_components: line.combo_components } : {}),
      })),
    };
    void fetch('/api/seller/staff-costs', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((r) => r.json())
      .then((body: { costs?: number[]; error?: string }) => {
        if (cancelled) return;
        if (!Array.isArray(body.costs)) {
          set_staff_costs(cart.map(() => 0));
          return;
        }
        set_staff_costs(body.costs);
      })
      .catch(() => {
        if (!cancelled) set_staff_costs(cart.map(() => 0));
      })
      .finally(() => {
        if (!cancelled) set_staff_costs_busy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [staff_drink, cart, spot_id]);


  const lookup_seq = useRef(0);
  const lookup_key = useRef('');
  const [looked_up_key, set_looked_up_key] = useState('');
  const skip_phone_lookup = useRef(false);

  const lookup_guest = useCallback(async (opts: { code?: string | null; phone_e164?: string | null }) => {
    const seq = ++lookup_seq.current;
    const code = opts.code ? parse_pickup_code_input(opts.code) : null;
    const e164 = opts.phone_e164 || null;
    const key = code ? `c:${code}` : e164 ? `p:${e164}` : '';
    lookup_key.current = key;
    set_looked_up_key(key);

    if (!code && !e164) {
      if (seq !== lookup_seq.current) return;
      set_lookup_busy(false);
      set_customer(null);
      set_confirm_student(false);
      set_lookup_gifts([]);
      set_active_pickup_code(null);
      return;
    }

    set_lookup_busy(true);
    try {
      if (code) {
        const orders_res = await fetch(
          `/api/seller/orders?code=${encodeURIComponent(code)}`,
          { credentials: 'same-origin' }
        );
        const orders_body = await read_json_response<{
          customer?: found_customer | null;
          phone?: string | null;
          error?: string;
        }>(orders_res);
        const gifts_res = await fetch(
          `/api/seller/gifts?code=${encodeURIComponent(code)}`,
          { credentials: 'same-origin' }
        );
        const gifts_body = await read_json_response<{ gifts?: gift[]; error?: string }>(
          gifts_res
        );

        if (seq !== lookup_seq.current) return;
        if (!orders_res.ok || !orders_body.customer) {
          set_customer(null);
          set_confirm_student(false);
          set_lookup_gifts([]);
          set_active_pickup_code(null);
          set_error(
            orders_body.error ||
              (orders_res.status === 403
                ? 'нет доступа кассира'
                : 'гость по коду не найден — пусть обновит «мой код»')
          );
          return;
        }
        set_error(null);
        set_customer(orders_body.customer);
        set_confirm_student(false);
        set_active_pickup_code(code);
        set_lookup_gifts(gifts_body.gifts || []);
        const phone = orders_body.customer.phone || orders_body.phone || null;
        if (phone) {
          skip_phone_lookup.current = true;
          set_phone_draft(e164_to_phone_draft(phone));
        }
        return;
      }

      if (!e164) return;
      const [orders_res, gifts_res] = await Promise.all([
        fetch(`/api/seller/orders?phone=${encodeURIComponent(e164)}`, {
          credentials: 'same-origin',
        }),
        fetch(`/api/seller/gifts?phone=${encodeURIComponent(e164)}`, {
          credentials: 'same-origin',
        }),
      ]);
      const orders_body = await read_json_response<{ customer?: found_customer | null }>(
        orders_res
      );
      const gifts_body = await read_json_response<{ gifts?: gift[] }>(gifts_res);
      if (seq !== lookup_seq.current) return;
      set_error(null);
      set_customer(orders_body.customer || null);
      set_confirm_student(false);
      set_lookup_gifts(gifts_body.gifts || []);
      set_active_pickup_code(null);
    } catch (e) {
      if (seq !== lookup_seq.current) return;
      set_customer(null);
      set_confirm_student(false);
      set_lookup_gifts([]);
      set_active_pickup_code(null);
      set_error(e instanceof Error ? e.message : 'ошибка поиска гостя');
    } finally {
      if (seq === lookup_seq.current) set_lookup_busy(false);
    }
  }, []);

  useEffect(() => {
    if (!confirm_open) return;
    const t = window.setTimeout(() => {
      if (skip_phone_lookup.current) {
        skip_phone_lookup.current = false;
        return;
      }
      const code = parse_pickup_code_input(code_draft);
      const e164 = phone_input_to_e164(phone_draft);
      const key = code ? `c:${code}` : e164 ? `p:${e164}` : '';
      if (key === lookup_key.current) return;
      void lookup_guest({
        code: code ? code_draft : null,
        phone_e164: code ? null : e164,
      });
    }, 350);
    return () => window.clearTimeout(t);
  }, [phone_draft, code_draft, confirm_open, lookup_guest]);

  const filtered = useMemo(() => {
    if (!category) return [];
    return items.filter((i) => item_in_category(i, category));
  }, [items, category]);

  // свайп в товарах всегда возвращает к категориям (не листает категории)
  const { viewport_ref, page_style, width: board_w, height: board_h } = usePageSwipe({
    index: 0,
    count: 1,
    enabled: step === 'products' && !sheet_open && !confirm_open,
    on_index: () => {},
    on_edge_back: () => {
      set_step('categories');
      set_category('');
    },
  });

  const apply_student =
    !staff_drink && (Boolean(customer?.student_verified) || confirm_student);
  const priced_lines = cart.map((line, index) => {
    const menu = items.find((i) => i.id === line.menu_id);
    if (staff_drink) {
      return {
        unit: staff_costs?.[index] ?? 0,
        qty: line.quantity,
      };
    }
    return {
      unit: guest_line_price(
        line.price,
        { category: menu?.category, menu_id: line.menu_id, name: menu?.name ?? line.name },
        apply_student,
        frost_pct
      ),
      qty: line.quantity,
    };
  });
  const total = cart_total_after_discount(priced_lines, discount, staff_drink);
  const menu_bar_total = cart.reduce((s, line) => {
    const menu = items.find((i) => i.id === line.menu_id);
    const unit = guest_line_price(
      line.price,
      { category: menu?.category, menu_id: line.menu_id, name: menu?.name ?? line.name },
      apply_student,
      frost_pct
    );
    return s + unit * line.quantity;
  }, 0);
  const frost_wins =
    !staff_drink &&
    frost_pct > 0 &&
    (!apply_student || frost_pct > STUDENT_DISCOUNT_PCT) &&
    cart.some((line) => {
      const menu = items.find((i) => i.id === line.menu_id);
      return frost_applies_to({
        category: menu?.category,
        menu_id: line.menu_id,
        name: menu?.name ?? line.name,
      });
    });
  const bar_total = staff_drink ? total : menu_bar_total;
  const ticket_label = discount_label(discount, staff_drink);
  const count = cart.reduce((s, i) => s + i.quantity, 0);
  const bonus_preview = calc_order_bonus(
    cart.map((line) => ({
      menu_id: line.menu_id,
      quantity: line.quantity,
      category: items.find((i) => i.id === line.menu_id)?.category,
    }))
  );

  const promo_eval_cart = cart.map((line) => ({
    menu_id: line.menu_id,
    quantity: line.quantity,
    category: items.find((i) => i.id === line.menu_id)?.category,
  }));
  const auto_applied = useRef<string | null>(null);
  const script_shown = useRef<string | null>(null);

  useEffect(() => {
    if (staff_drink) return;
    const hits = evaluate_promos(promos, { guest: customer, cart: promo_eval_cart });
    const discount_hit = hits.find((h) => h.discount && h.promo.pos?.auto !== false);
    const key = discount_hit ? `${discount_hit.promo.id}:${discount_hit.rule.id}` : null;
    if (key && auto_applied.current !== key && discount_hit?.discount) {
      auto_applied.current = key;
      set_selected_promo_id(discount_hit.promo.id);
      set_discount(discount_hit.discount);
      if (discount_hit.student) set_confirm_student(true);
    }
    if (!key) auto_applied.current = null;

    const next_script = hits.find((h) => {
      if (!h.script) return false;
      const sk = script_key(customer?.id, h.promo.id, h.rule.id);
      return !was_script_told(sk);
    });
    if (next_script?.script) {
      const sk = script_key(customer?.id, next_script.promo.id, next_script.rule.id);
      if (script_shown.current !== sk) {
        script_shown.current = sk;
        set_script_hit(next_script);
      }
    }
  }, [staff_drink, promos, customer, cart, items]);

  function open_category(c: string) {
    set_category(c);
    set_step('products');
  }

  function back_to_categories() {
    set_step('categories');
    set_category('');
  }

  function cancel_replace() {
    set_replace_index(null);
    set_edit_index(null);
    set_sheet_open(false);
    set_selected(null);
  }

  function open_item(item: menu_item) {
    if (replace_index != null && is_combo_item(item)) {
      // замена на комбо — сначала выбрать напитки
      set_edit_index(null);
      set_selected(item);
      set_sheet_open(true);
      return;
    }
    if (replace_index != null) {
      const qty = cart[replace_index]?.quantity ?? 1;
      add_configured(item, qty, { volume: resolve_volume_id(item), topping: 0 });
      return;
    }
    set_edit_index(null);
    set_selected(item);
    set_sheet_open(true);
  }

  function open_cart_line(index: number) {
    const line = cart[index];
    if (!line) return;
    const item = items.find((i) => i.id === line.menu_id);
    if (!item) return;
    set_edit_index(index);
    set_replace_index(null);
    set_selected(item);
    set_sheet_open(true);
  }

  function start_replace_from_sheet() {
    const idx = edit_index;
    if (idx == null) return;
    set_replace_index(idx);
    set_edit_index(null);
    set_sheet_open(false);
    set_selected(null);
    close_confirm();
    set_step('categories');
    set_category('');
  }

  function build_line(
    item: menu_item,
    qty: number,
    options?: {
      volume?: string;
      topping: number;
      cheese_cap?: number;
      temp?: 'cold' | 'hot';
      combo_picks?: string[];
      combo_components?: order_combo_component[];
    }
  ): cart_line {
    const volume = resolve_volume_id(item, options?.volume);
    const topping = options?.topping ?? 0;
    const cheese_cap = is_combo_item(item) ? 0 : Math.max(0, options?.cheese_cap ?? 0);
    const temp = options?.temp;
    const unit = is_combo_item(item)
      ? Math.max(0, Math.round(item.price))
      : configured_unit_price(item, volume, topping) + cheese_cap * get_topping_portion_price_value();
    // объём/температура/топпинг — отдельные поля; в name не вшиваем, иначе 500/650 = «разные напитки»
    const name_bits = [item.name];
    if (temp === 'cold') name_bits.push('холодный');
    if (temp === 'hot') name_bits.push('горячий');
    if (topping > 0) name_bits.push(`+топ.${topping}`);
    if (cheese_cap > 0) name_bits.push(cheese_cap > 1 ? `+шапка ×${cheese_cap}` : '+шапка');
    return {
      menu_id: item.id,
      name: name_bits.join(' '),
      price: unit,
      quantity: qty,
      volume: is_combo_item(item) ? undefined : volume,
      topping: is_combo_item(item) ? 0 : topping,
      ...(cheese_cap ? { cheese_cap } : {}),
      ...(temp && !is_combo_item(item) ? { temp } : {}),
      ...(options?.combo_picks?.length ? { combo_picks: options.combo_picks } : {}),
      ...(options?.combo_components?.length ? { combo_components: options.combo_components } : {}),
    };
  }

  function add_configured(
    item: menu_item,
    qty: number,
    options?: {
      volume?: string;
      topping: number;
      cheese_cap?: number;
      temp?: 'cold' | 'hot';
      combo_picks?: string[];
      combo_components?: order_combo_component[];
    }
  ) {
    const line = build_line(item, qty, options);

    if (replace_index != null) {
      const idx = replace_index;
      set_cart((prev) => {
        if (idx < 0 || idx >= prev.length) return prev;
        const next = [...prev];
        next[idx] = line;
        return next;
      });
      set_replace_index(null);
      set_edit_index(null);
      open_confirm('order');
      return;
    }

    if (edit_index != null) {
      const idx = edit_index;
      set_cart((prev) => {
        if (idx < 0 || idx >= prev.length) return prev;
        const next = [...prev];
        next[idx] = line;
        return next;
      });
      set_edit_index(null);
      return;
    }

    set_cart((prev) => {
      const key_match = (r: cart_line) =>
        r.menu_id === line.menu_id &&
        (r.volume ?? '') === (line.volume ?? '') &&
        (r.topping ?? 0) === (line.topping ?? 0) &&
        (r.cheese_cap ?? 0) === (line.cheese_cap ?? 0) &&
        combo_key(r) === combo_key(line);
      const idx = prev.findIndex(key_match);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + qty };
        return next;
      }
      return [...prev, line];
    });
  }

  function change_qty(index: number, delta: number) {
    set_cart((prev) =>
      prev
        .map((r, i) => (i === index ? { ...r, quantity: r.quantity + delta } : r))
        .filter((r) => r.quantity > 0)
    );
  }

  function enter_staff_mode() {
    set_discount(null);
    set_discount_open(false);
    set_sold_draft('');
    set_pct_draft('');
    set_pay_with_bonus(false);
    set_confirm_student(false);
    set_selected_promo_id(null);
  }

  function toggle_staff() {
    set_staff_drink((prev) => {
      const next = !prev;
      if (next) enter_staff_mode();
      return next;
    });
  }

  const staff_guest = customer?.staff ?? null;
  const [auto_staff_for, set_auto_staff_for] = useState('');
  if (staff_guest && customer && auto_staff_for !== customer.id) {
    set_auto_staff_for(customer.id);
    enter_staff_mode();
    set_staff_drink(true);
  } else if (!staff_guest && auto_staff_for) {
    set_auto_staff_for('');
  }

  function promo_title_one_line(promo: promo_banner) {
    return promo.title.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function apply_promo(promo: promo_banner) {
    set_selected_promo_id(promo.id);
    set_staff_drink(false);
    set_promo_sheet_open(false);

    const hits = evaluate_promos([promo], { guest: customer, cart: promo_eval_cart });
    const hit = hits[0];
    if (hit?.discount) {
      set_discount(hit.discount);
      set_discount_open(hit.discount.kind === 'rub');
      set_pct_draft(hit.discount.kind === 'pct' ? String(hit.discount.value) : '');
      set_sold_draft('');
    } else {
      const from_badge = discount_from_promo_badge(promo.badge);
      if (from_badge) {
        set_discount(from_badge);
        set_pct_draft(String(from_badge.value));
      }
    }
    if (hit?.student) set_confirm_student(true);
    if (hit?.script) {
      const sk = script_key(customer?.id, promo.id, hit.rule.id);
      if (!was_script_told(sk)) set_script_hit(hit);
    }

    if (promo.menu_id) {
      const item = items.find((row) => row.id === promo.menu_id);
      if (item) {
        open_item(item);
        if (cart.length) open_confirm('order');
        return;
      }
    }
    if (promo.category && categories.includes(promo.category)) open_category(promo.category);
    if (cart.length) open_confirm('order');
  }

  function toggle_line_discount(index: number) {
    set_discount((prev) => {
      if (!prev || prev.scope !== 'lines') return prev;
      const has = prev.lines.includes(index);
      const lines = has ? prev.lines.filter((i) => i !== index) : [...prev.lines, index];
      if (prev.kind === 'pct') {
        const next = { ...prev, lines };
        set_sold_draft(String(cart_total_after_discount(priced_lines, next, false)));
        return next;
      }
      if (prev.kind === 'rub' && sold_draft !== '') {
        return (
          discount_from_sold(priced_lines, Number(sold_draft) || 0, {
            scope: 'lines',
            lines,
          }) || { ...prev, lines, value: 0 }
        );
      }
      return { ...prev, lines };
    });
  }

  function apply_discount_pct(raw: string) {
    const clean = raw.replace(',', '.').replace(/[^\d.]/g, '');
    set_pct_draft(clean);
    const scope = discount?.scope ?? 'check';
    const lines = discount?.lines ?? [];
    const pct = Math.min(100, Math.max(0, Number(clean) || 0));
    const next: pos_discount = { scope, kind: 'pct', value: pct, lines };
    set_discount(next);
    set_sold_draft(clean ? String(cart_total_after_discount(priced_lines, next, false)) : '');
  }

  function apply_sold_amount(raw: string, scope?: pos_discount['scope'], lines?: number[]) {
    const digits = raw.replace(/[^\d]/g, '');
    set_sold_draft(digits);
    const next_scope = scope ?? discount?.scope ?? 'check';
    const next_lines = lines ?? discount?.lines ?? [];
    const pool = discount_pool(priced_lines, { scope: next_scope, kind: 'rub', value: 0, lines: next_lines });
    set_pct_draft(digits ? String(sold_to_pct(pool, Number(digits))) : '');
    if (!digits) {
      set_discount({
        scope: next_scope,
        kind: 'rub',
        value: 0,
        lines: next_lines,
      });
      return;
    }
    set_discount(
      discount_from_sold(priced_lines, Number(digits), {
        scope: next_scope,
        lines: next_lines,
      }) || {
        scope: next_scope,
        kind: 'rub',
        value: 0,
        lines: next_lines,
      }
    );
  }

  function toggle_other_amount() {
    set_discount_open((on) => {
      const next = !on;
      if (next) {
        set_sold_draft(String(menu_bar_total || ''));
        set_discount({
          scope: 'check',
          kind: 'rub',
          value: 0,
          lines: [],
        });
        set_pct_draft('');
      } else {
        set_discount(null);
        set_sold_draft('');
        set_pct_draft('');
        set_selected_promo_id(null);
      }
      return next;
    });
  }

  async function redeem_gift(gift_id: string) {
    if (gift_busy) return;
    set_gift_busy(gift_id);
    set_error(null);
    try {
      const res = await fetch('/api/seller/gifts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ gift_id, pickup_minutes: 8 }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        set_error(body.error || 'не удалось выдать подарок');
        return;
      }
      set_lookup_gifts((prev) => prev.filter((g) => g.id !== gift_id));
      close_confirm();
      on_created();
    } catch {
      set_error('не удалось выдать подарок');
    } finally {
      set_gift_busy(null);
    }
  }

  async function submit(prep?: Record<number, Record<string, number>>) {
    if (!cart.length || busy) return;
    const phone = staff_drink ? '' : phone_input_to_e164(phone_draft);
    const pickup_code = staff_drink ? null : active_pickup_code || parse_pickup_code_input(code_draft);
    if (!staff_drink && phone_draft.trim() && !phone) {
      set_error('введите телефон полностью');
      return;
    }
    if (!staff_drink && code_draft.trim() && !pickup_code && !phone) {
      set_error('введите код из 6 цифр');
      return;
    }

    const can_bonus =
      !staff_drink &&
      (Boolean(phone) || Boolean(pickup_code)) &&
      customer != null &&
      customer.bonus_balance >= FREE_DRINK_BONUS_THRESHOLD;
    if (pay_with_bonus && !can_bonus) {
      set_error('нельзя списать бобаллы: нужен гость с балансом ≥ 250 бб');
      return;
    }

    set_busy(true);
    set_error(null);
    try {
      const res = await fetch('/api/seller/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          items: cart.map(({ menu_id, name, price, quantity, volume, cheese_cap, combo_picks, combo_components }, index) => ({
            menu_id,
            name,
            price,
            quantity,
            volume,
            ...(cheese_cap ? { cheese_cap } : {}),
            ...(combo_picks?.length ? { combo_picks } : {}),
            ...(combo_components?.length ? { combo_components } : {}),
            ...(prep?.[index] ? { prep_grams: prep[index] } : {}),
          })),
          customer_phone: staff_drink ? undefined : phone || undefined,
          pickup_code: staff_drink ? undefined : pickup_code || undefined,
          customer_name: staff_drink ? staff_guest?.name || seller_name : customer?.name || undefined,
          ...(staff_drink && staff_guest ? { staff_name: staff_guest.name } : {}),
          seller_name,
          pickup_minutes: 10,
          is_paid: true,
          payment_type: staff_drink ? 'cash' : pay_with_bonus ? 'bonus' : pay_method,
          redeem_bonus: pay_with_bonus && !staff_drink,
          staff: staff_drink,
          discount: staff_drink ? undefined : discount,
          confirm_student:
            !staff_drink &&
            confirm_student &&
            Boolean(customer) &&
            !customer?.student_verified,
          spot_id: spot_id || undefined,
        }),
      });
      if (!res.ok) {
        const body = await read_json_response<{
          error?: string;
          shortages?: stock_shortage_hint[];
        }>(res).catch(() => null);
        const shortages = Array.isArray(body?.shortages) ? body.shortages : [];
        const station =
          shortages.find((s) => s.stationId)?.stationId ||
          shortages.map((s) => s.stationId).find(Boolean) ||
          null;
        const fact_rows = shortages.filter((s) => s.stationId && s.need > 0 && s.lines?.length);
        if (station && fact_rows.length) {
          set_prep_fact({ station, rows: fact_rows, grams: split_prep_grams(fact_rows) });
          return;
        }
        if (station && on_prep_shortage) {
          on_prep_shortage(station, shortages);
        }
        throw new Error(body?.error || 'не удалось создать заказ');
      }
      const created = await read_json_response<{
        order?: { id: string; total_price: number; items?: order_item[] };
        bonus_balance?: number;
      }>(res);
      const order = created.order;
      if (typeof created.bonus_balance === 'number' && customer) {
        set_customer({ ...customer, bonus_balance: created.bonus_balance });
      }

      if (!staff_drink && !pay_with_bonus && order) {
        const order_total =
          Number(order.total_price) || total;
        const items_summary =
          (order.items || cart)
            .map((i) => `${i.name} ×${i.quantity}`)
            .join('; ') || cart.map((l) => `${l.name} ×${l.quantity}`).join('; ');
        void fetch('/api/cash', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            id: cash_entry_id(),
            order_id: order.id,
            seller_id,
            seller_name,
            order_total,
            payment_method: pay_method,
            amount_received: order_total,
            change_given: 0,
            items_summary,
            shift_date: shift_date || undefined,
            spot_id,
            spot_address,
            shift_id,
          }),
        });
      }

      if (pay_with_bonus && order) {
        void fetch('/api/cash', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            id: cash_entry_id(),
            order_id: order.id,
            seller_id,
            seller_name,
            order_total: 0,
            payment_method: 'bonus',
            amount_received: null,
            change_given: null,
            items_summary: cart.map((l) => `${l.name} ×${l.quantity}`).join('; '),
            shift_date: shift_date || undefined,
            spot_id,
            spot_address,
            shift_id,
          }),
        });
      }

      set_cart([]);
      set_phone_draft('');
      set_code_draft('');
      set_active_pickup_code(null);
      set_customer(null);
      set_confirm_student(false);
      set_pay_with_bonus(false);
      set_pay_method('cash');
      set_lookup_mode('phone');
      set_script_hit(null);
      set_staff_drink(false);
      set_staff_costs(null);
      set_selected_promo_id(null);
      set_discount(null);
      set_discount_open(false);
      set_sold_draft('');
      set_pct_draft('');
      close_confirm();
      set_step('categories');
      set_category('');
      on_created();
    } catch (e) {
      set_error(e instanceof Error ? e.message : 'ошибка');
    } finally {
      set_busy(false);
    }
  }

  function make_by_fact() {
    if (!prep_fact) return;
    const prep: Record<number, Record<string, number>> = {};
    for (const row of prep_fact.rows) {
      for (const c of fact_cells(row)) {
        const grams = Math.max(0, Math.min(c.need, Number(prep_fact.grams[c.key]) || 0));
        const prev = prep[c.index]?.[row.materialId] ?? 0;
        prep[c.index] = { ...prep[c.index], [row.materialId]: prev + grams };
      }
    }
    set_prep_fact(null);
    void submit(prep);
  }

  const prep_fact_over = prep_fact
    ? prep_fact.rows.some((row) => fact_total(prep_fact, row) > Math.floor(row.have))
    : false;

  const prep_fact_modal = prep_fact ? (
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="закрыть"
        className="absolute inset-0 bg-black/40"
        onClick={() => set_prep_fact(null)}
      />
      <div className="relative w-full max-w-md rounded-t-3xl bg-white px-5 pb-5 pt-4 shadow-xl sm:rounded-3xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-neutral-200 sm:hidden" />
        <div className="space-y-4">
          {prep_fact.rows.map((row) => {
            const used = fact_total(prep_fact, row);
            const over = used > Math.floor(row.have);
            return (
              <div key={row.materialId}>
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-base font-bold text-neutral-900">{row.name}</h3>
                  <span className={`text-sm tabular-nums ${over ? 'text-rose-600' : 'text-neutral-400'}`}>
                    {Math.round(used)} из {Math.floor(row.have)} г
                  </span>
                </div>
                <ul className="mt-2 space-y-1.5">
                  {fact_cells(row).map((c, i, all) => {
                    const key = c.key;
                    const line = cart[c.index];
                    const combo_head = c.cup != null && all[i - 1]?.index !== c.index;
                    return (
                      <li key={key} className="flex flex-col gap-1.5">
                        {combo_head ? (
                          <span className="truncate text-xs font-semibold text-neutral-500">
                            {line ? line_label(line) : 'комбо'}
                            {line && line.quantity > 1 ? ` ×${line.quantity}` : ''}
                          </span>
                        ) : null}
                      <div className="flex items-center gap-2">
                        <span className={`min-w-0 flex-1 truncate text-sm text-neutral-700 ${c.cup != null ? 'pl-3' : ''}`}>
                          {c.cup != null ? c.cup : line ? line_label(line) : 'позиция'}
                          {c.cup == null && line && line.quantity > 1 ? ` ×${line.quantity}` : ''}
                        </span>
                        <input
                          value={prep_fact.grams[key] ?? ''}
                          onChange={(e) => {
                            const value = e.target.value.replace(/[^\d]/g, '').slice(0, 5);
                            set_prep_fact((prev) => (prev ? { ...prev, grams: { ...prev.grams, [key]: value } } : prev));
                          }}
                          onFocus={(e) => e.currentTarget.select()}
                          inputMode="numeric"
                          className="w-16 rounded-xl bg-neutral-100 px-2 py-2 text-right text-base font-semibold tabular-nums outline-none focus:ring-2 focus:ring-neutral-900/10"
                        />
                        <span className="w-14 text-xs tabular-nums text-neutral-400">/ {Math.round(c.need)} г</span>
                      </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
        <button
          type="button"
          disabled={prep_fact_over || busy}
          onClick={make_by_fact}
          className="mt-5 w-full rounded-2xl bg-neutral-900 py-3.5 text-sm font-semibold text-white disabled:opacity-40"
        >
          по факту
        </button>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => {
              const fact = prep_fact;
              set_prep_fact(null);
              on_prep_shortage?.(fact.station, fact.rows);
            }}
            className="flex-1 rounded-2xl py-3 text-sm text-neutral-600"
          >
            доварить
          </button>
          <button
            type="button"
            onClick={() => set_prep_fact(null)}
            className="flex-1 rounded-2xl py-3 text-sm text-neutral-400"
          >
            отмена
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const confirm_modal = confirm_open ? (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6">
      <button
        type="button"
        aria-label="закрыть"
        className="absolute inset-0 bg-black/40"
        onClick={() => close_confirm()}
      />
      <div className="relative w-full max-w-md">
        <button
          type="button"
          aria-label="закрыть"
          onClick={() => close_confirm()}
          className={FLOATING_CLOSE_BTN_CLASS}
        >
          {close_x()}
        </button>
        <div className="relative overflow-hidden rounded-t-3xl bg-white shadow-xl sm:rounded-3xl">
        <div className="px-5 pt-5 pb-3 border-b border-neutral-100">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-neutral-200 sm:hidden" />
          <h3 className="text-lg font-bold text-neutral-900">
            {staff_drink ? staff_guest?.name || 'себе' : cart.length ? 'всё верно?' : 'выдача по номеру'}
          </h3>
          <p className="text-sm text-neutral-500 mt-0.5">
            {staff_drink
              ? staff_costs_busy
                ? 'считаем себестоимость…'
                : 'по себестоимости · спишется со склада'
              : cart.length
                ? 'заказ уйдёт в работу'
                : 'код, телефон, бобаллы и подарки'}
          </p>
        </div>

        <div className="px-5 py-4 space-y-3 max-h-[50vh] overflow-y-auto">
          <ul className="space-y-2">
            {cart.map((line, index) => {
              const marked = discount?.scope === 'lines' && discount.lines.includes(index);
              const charged = discounted_unit(priced_lines, index, discount, staff_drink) * line.quantity;
              return (
              <li
                key={`${line.menu_id}-${index}`}
                className={`flex items-start justify-between gap-2 text-sm ${
                  marked ? 'rounded-xl bg-accent/10 px-2 py-1 -mx-2' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    className="font-medium text-neutral-900 truncate text-left w-full"
                    onClick={() => {
                      if (discount?.scope === 'lines') toggle_line_discount(index);
                    }}
                  >
                    {line_label(line)}
                  </button>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => change_qty(index, -1)}
                      className="h-7 w-7 rounded-lg bg-neutral-100"
                    >
                      −
                    </button>
                    <span className="w-5 text-center tabular-nums text-xs font-semibold">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => change_qty(index, 1)}
                      className="h-7 w-7 rounded-lg bg-neutral-100"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => open_cart_line(index)}
                      className="ml-1 rounded-lg border border-neutral-200 bg-white px-2 py-1 text-[11px] font-semibold text-neutral-700"
                    >
                      изменить
                    </button>
                  </div>
                </div>
                <span className="shrink-0 tabular-nums font-semibold text-neutral-800">
                  {charged} ₽
                </span>
              </li>
              );
            })}
          </ul>

          <div className="rounded-2xl bg-white border border-neutral-200 px-4 py-3 flex items-baseline justify-between gap-3">
            <span className="text-sm text-neutral-500">
              {ticket_label
                ? ticket_label
                : frost_wins
                  ? `морозная скидка −${frost_pct}%`
                  : apply_student
                    ? STUDENT_DISCOUNT_LABEL
                    : 'итого'}
            </span>
            <span className="flex items-baseline gap-3">
              {!staff_drink && cart.length ? (
                <button
                  type="button"
                  onClick={toggle_other_amount}
                  className={`bg-transparent p-0 text-sm transition-colors ${
                    discount_open
                      ? 'text-neutral-900'
                      : 'text-neutral-400 hover:text-neutral-800 active:text-neutral-900'
                  }`}
                >
                  другая сумма
                </button>
              ) : null}
              <span className="text-xl font-bold tabular-nums text-neutral-900">
                {pay_with_bonus ? '0 ₽' : `${total} ₽`}
              </span>
            </span>
          </div>

          {discount_open && !staff_drink ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-xs text-neutral-500">
                  по меню {menu_bar_total.toLocaleString('ru-RU')} ₽
                </span>
                <span className="text-neutral-300">·</span>
                <label className="flex items-center gap-1.5">
                  <span className="text-xs text-neutral-500">продано за</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder={String(menu_bar_total || 0)}
                    className="w-20 rounded-lg border border-neutral-200 px-2 py-1 text-sm tabular-nums"
                    value={sold_draft}
                    onChange={(e) => apply_sold_amount(e.target.value)}
                  />
                  <span className="text-xs text-neutral-500">₽</span>
                </label>
                <span className="text-neutral-300">·</span>
                <label className="flex items-center gap-1.5">
                  <span className="text-xs text-neutral-500">%</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0"
                    className="w-14 rounded-lg border border-neutral-200 px-2 py-1 text-sm tabular-nums"
                    value={pct_draft}
                    onChange={(e) => apply_discount_pct(e.target.value)}
                  />
                </label>
              </div>
              {discount && discount.value > 0 ? (
                <p className="text-xs text-amber-700">
                  скидка {(menu_bar_total - total).toLocaleString('ru-RU')} ₽
                  {menu_bar_total > 0 ? ` · ${sold_to_pct(menu_bar_total, total)}%` : ''}
                </p>
              ) : null}
              <label className="flex items-center gap-1.5 text-xs text-neutral-500">
                <input
                  type="checkbox"
                  checked={discount?.scope === 'lines'}
                  onChange={(e) => {
                    const on_lines = e.target.checked;
                    const scope = on_lines ? 'lines' : 'check';
                    const lines = on_lines ? discount?.lines ?? [] : [];
                    if (discount?.kind === 'pct') {
                      const next: pos_discount = { ...discount, scope, lines };
                      set_discount(next);
                      set_sold_draft(String(cart_total_after_discount(priced_lines, next, false)));
                    } else if (sold_draft !== '') {
                      apply_sold_amount(sold_draft, scope, lines);
                    } else {
                      set_discount({
                        scope,
                        kind: 'rub',
                        value: 0,
                        lines,
                      });
                    }
                  }}
                  className="rounded"
                />
                только на отмеченные позиции
              </label>
              {discount?.scope === 'lines' ? (
                <p className="text-[11px] text-neutral-400">нажмите позиции в чеке</p>
              ) : null}
            </div>
          ) : null}

          {!staff_drink && customer && customer.bonus_balance >= FREE_DRINK_BONUS_THRESHOLD ? (
            <label className="flex items-start gap-3 rounded-xl border border-accent/30 bg-accent/10 px-3 py-3">
              <input
                type="checkbox"
                checked={pay_with_bonus}
                onChange={(e) => set_pay_with_bonus(e.target.checked)}
                className="mt-0.5 rounded"
              />
              <span className="min-w-0 text-xs font-semibold leading-snug text-accent">
                списать {FREE_DRINK_BONUS_THRESHOLD} бб · напиток бесплатно
                <span className="mt-0.5 block font-medium text-neutral-600">
                  у гостя {customer.bonus_balance} бб
                </span>
              </span>
            </label>
          ) : !staff_drink && bonus_preview > 0 ? (
            <p className="text-xs text-neutral-500">
              начислим{' '}
              <span className="font-semibold tabular-nums text-accent">
                +{bonus_preview}
              </span>{' '}
              бобаллов
              {customer ? (
                <span className="text-neutral-400"> · сейчас {customer.bonus_balance} бб</span>
              ) : null}
            </p>
          ) : null}

          {staff_drink && staff_guest && customer ? (
            createElement(found_guest_card, { customer, pickup_code: active_pickup_code })
          ) : null}

          {!staff_drink ? (
            <>
          <GuestLookupField
            mode={lookup_mode}
            on_mode={(next) => {
              set_lookup_mode(next);
              if (next === 'phone' && code_draft) {
                set_code_draft('');
                set_active_pickup_code(null);
              }
            }}
            phone={phone_draft}
            on_phone={(value) => {
              set_phone_draft(format_phone_input(value));
              if (code_draft) {
                set_code_draft('');
                set_active_pickup_code(null);
              }
            }}
            code={code_draft}
            on_code={(value) => {
              const digits = value.replace(/\D/g, '').slice(0, 6);
              set_code_draft(digits);
              set_active_pickup_code(null);
              set_error(null);
            }}
            on_scan={() => set_scanner_open(true)}
          />
          {customer ? (
            createElement(found_guest_card, {
              customer,
              pickup_code: active_pickup_code,
            })
          ) : null}

          <p
            className={`min-h-[1.125rem] text-xs leading-snug ${
              !lookup_busy && code_draft.length === 6 && !customer ? 'text-accent' : 'text-neutral-400'
            }`}
          >
            {lookup_busy
              ? code_draft.length === 6
                ? 'ищем гостя по коду…'
                : 'ищем гостя с этим телефоном…'
              : code_draft.length === 6 &&
                !customer &&
                looked_up_key === `c:${parse_pickup_code_input(code_draft) || ''}`
                ? error || 'гость по коду не найден — пусть обновит «мой код» в приложении'
                : phone_input_to_e164(phone_draft) &&
                    !customer &&
                    looked_up_key === `p:${phone_input_to_e164(phone_draft)}`
                  ? 'гостя с этим телефоном нет в базе — карточку создадим при оплате'
                  : ''}
          </p>

          {!lookup_busy && customer && !customer.student_verified ? (
            <label className="flex items-start gap-3 rounded-xl border border-accent/30 bg-accent/10 px-3 py-3">
              <input
                type="checkbox"
                checked={confirm_student}
                onChange={(e) => set_confirm_student(e.target.checked)}
                className="mt-0.5 rounded"
              />
              <span className="min-w-0 text-xs font-semibold leading-snug text-accent">
                подтвердить студенческую скидку −30%
                <span className="mt-0.5 block font-medium text-neutral-600">
                  {customer.student_claimed
                    ? 'гость отметил «я студент» в профиле'
                    : 'скидка останется в карточке клиента'}
                </span>
              </span>
            </label>
          ) : null}

          {lookup_gifts.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs text-neutral-500">оплаченные подарки на этот номер</p>
              {lookup_gifts.map((g) => (
                <div
                  key={g.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-neutral-800">
                      {gift_items_label(g.items)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      от {g.sender_name}
                      {g.message ? ` · ${g.message}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={gift_busy === g.id}
                    onClick={() => void redeem_gift(g.id)}
                    className="shrink-0 rounded-lg bg-neutral-900 px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
                  >
                    {gift_busy === g.id ? '…' : 'в работу'}
                  </button>
                </div>
              ))}
            </div>
          ) : null}
            </>
          ) : null}

          {cart.length ? (
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm text-neutral-700">
                <input
                  type="checkbox"
                  checked={staff_drink}
                  onChange={toggle_staff}
                  className="rounded"
                />
                {staff_guest ? 'сотрудник · себестоимость' : 'себе · себестоимость'}
              </label>
              {!staff_drink ? (
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <button
                    type="button"
                    onClick={() => set_promo_sheet_open(true)}
                    className="bg-transparent p-0 text-sm text-neutral-400 transition-colors hover:text-neutral-800 active:text-neutral-900"
                  >
                    акции
                  </button>
                  {selected_promo_id ? (
                    <button
                      type="button"
                      onClick={() => {
                        set_selected_promo_id(null);
                        set_discount(null);
                        set_discount_open(false);
                        set_pct_draft('');
                        set_sold_draft('');
                        auto_applied.current = null;
                      }}
                      className="bg-transparent p-0 text-xs text-neutral-500 transition-colors hover:text-neutral-900"
                    >
                      {promo_title_one_line(
                        promos.find((p) => p.id === selected_promo_id) || {
                          id: '',
                          title: 'акция',
                          image_url: '',
                          is_active: true,
                        }
                      )}
                      {' · '}снять
                    </button>
                  ) : null}
                </div>
              ) : null}
              {!staff_drink && !pay_with_bonus ? (
                <div className="flex text-sm">
                  <button
                    type="button"
                    onClick={() => set_pay_method('cash')}
                    className={`flex-1 py-1.5 text-center transition-colors ${
                      pay_method === 'cash'
                        ? 'font-semibold text-neutral-900'
                        : 'text-neutral-400 hover:text-neutral-700'
                    }`}
                  >
                    наличные
                  </button>
                  <span className="self-center text-neutral-300">|</span>
                  <button
                    type="button"
                    onClick={() => set_pay_method('card')}
                    className={`flex-1 py-1.5 text-center transition-colors ${
                      pay_method === 'card'
                        ? 'font-semibold text-neutral-900'
                        : 'text-neutral-400 hover:text-neutral-700'
                    }`}
                  >
                    карта
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {error ? <p className="text-sm text-neutral-700">{error}</p> : null}
        </div>

        <div className="px-5 py-4 border-t border-neutral-100 flex gap-2">
          <button
            type="button"
            onClick={() => close_confirm()}
            className="flex-1 rounded-xl border border-neutral-200 bg-white py-3.5 text-sm font-medium"
          >
            отмена
          </button>
          <button
            type="button"
            disabled={!cart.length || busy || (staff_drink && staff_costs_busy)}
            onClick={() => void submit()}
            className="flex-[1.4] rounded-xl bg-accent py-3.5 text-sm font-semibold text-white disabled:opacity-40"
          >
            {busy ? 'создаём…' : staff_drink && staff_costs_busy ? 'считаем…' : 'верно'}
          </button>
        </div>
      </div>
      </div>
    </div>
  ) : null;

  const promo_sheet = promo_sheet_open ? (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-6">
      <button
        type="button"
        aria-label="закрыть"
        className="absolute inset-0 bg-black/40"
        onClick={() => set_promo_sheet_open(false)}
      />
      <div className="relative w-full max-w-md overflow-hidden rounded-t-3xl bg-white shadow-xl sm:rounded-3xl">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h3 className="text-lg font-bold text-neutral-900">акции</h3>
          <button
            type="button"
            onClick={() => set_promo_sheet_open(false)}
            className="text-sm text-neutral-400 transition-colors hover:text-neutral-800"
          >
            закрыть
          </button>
        </div>
        <div className="max-h-[60vh] space-y-1 overflow-y-auto px-3 pb-5">
          {promos.length ? (
            promos.map((promo) => {
              const active = selected_promo_id === promo.id;
              return (
                <button
                  key={promo.id}
                  type="button"
                  onClick={() => apply_promo(promo)}
                  className={`flex w-full items-baseline justify-between gap-3 rounded-2xl px-3 py-3 text-left transition-colors ${
                    active
                      ? 'bg-neutral-900 text-white'
                      : 'bg-transparent text-neutral-800 hover:bg-neutral-100 active:bg-neutral-200'
                  }`}
                >
                  <span className="min-w-0 text-sm font-medium leading-snug">
                    {promo_title_one_line(promo)}
                  </span>
                  {promo.badge ? (
                    <span className={`shrink-0 text-xs ${active ? 'text-white/70' : 'text-neutral-400'}`}>
                      {promo.badge}
                    </span>
                  ) : null}
                </button>
              );
            })
          ) : (
            <p className="px-2 py-6 text-center text-sm text-neutral-400">акций пока нет</p>
          )}
        </div>
      </div>
    </div>
  ) : null;

  const script_overlay = script_hit?.script ? (
    <div className="fixed inset-0 z-[90] flex flex-col bg-red-600 text-white">
      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-8 text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">
          команда
        </p>
        <h2 className="text-3xl font-bold leading-tight">{script_hit.script.title}</h2>
        <p className="max-w-sm text-base leading-relaxed text-white/95">{script_hit.script.body}</p>
        <p className="text-sm text-white/70">{promo_title_one_line(script_hit.promo)}</p>
      </div>
      <button
        type="button"
        onClick={() => {
          mark_script_told(script_key(customer?.id, script_hit.promo.id, script_hit.rule.id));
          const hits = evaluate_promos(promos, { guest: customer, cart: promo_eval_cart });
          const next = hits.find((h) => {
            if (!h.script) return false;
            return !was_script_told(script_key(customer?.id, h.promo.id, h.rule.id));
          });
          if (next?.script) {
            script_shown.current = script_key(customer?.id, next.promo.id, next.rule.id);
            set_script_hit(next);
          } else {
            set_script_hit(null);
          }
        }}
        className="m-5 rounded-2xl bg-white py-4 text-base font-semibold text-red-700 transition-colors hover:bg-red-50 active:bg-red-100"
      >
        рассказал
      </button>
    </div>
  ) : null;

  const scanner_modal = <PosQrScanner
    open={scanner_open}
    on_close={() => set_scanner_open(false)}
    on_scan={(code: string) => {
      skip_phone_lookup.current = true;
      set_code_draft(code);
      set_active_pickup_code(code);
      set_error(null);
      void lookup_guest({ code });
    }}
  />;

  const editing_line =
    edit_index != null && cart[edit_index] ? cart[edit_index] : null;
  const sheet_mode =
    replace_index != null ? 'replace' : edit_index != null ? 'edit' : 'add';
  const replace_label =
    replace_index != null && cart[replace_index]
      ? line_label(cart[replace_index])
      : null;

  const replace_banner =
    replace_index != null ? (
      <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-accent/30 bg-accent/10 px-3 py-2.5">
        <p className="min-w-0 flex-1 text-xs font-semibold leading-snug text-accent">
          выберите блюдо вместо «{replace_label}»
        </p>
        <button
          type="button"
          onClick={cancel_replace}
          className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-700 border border-neutral-200"
        >
          отмена
        </button>
      </div>
    ) : null;

  const combo_selected = selected && is_combo_item(selected);
  const sheet = combo_selected
    ? createElement(SellerComboSheet, {
        combo: selected,
        all_items: items,
        open: sheet_open,
        qty: editing_line?.quantity ?? (replace_index != null ? cart[replace_index]?.quantity : 1) ?? 1,
        initial_picks: editing_line?.combo_components?.length
          ? editing_line.combo_components
              .map((c) => items.find((i) => i.id === c.menu_id))
              .filter(Boolean) as menu_item[]
          : undefined,
        on_close: () => {
          set_sheet_open(false);
          set_selected(null);
          set_edit_index(null);
        },
        on_confirm: ({ combo, qty, combo_picks, combo_components }) => {
          add_configured(combo, qty, {
            topping: 0,
            combo_picks,
            combo_components,
          });
        },
      })
    : createElement(SellerProductSheet, {
        item: selected,
        all_items: items,
        open: sheet_open,
        customer_bonus: customer?.bonus_balance ?? null,
        mode: sheet_mode,
        initial: editing_line
          ? {
              volume: editing_line.volume ?? first_volume_id(selected),
              topping: editing_line.topping ?? 0,
              cheese_cap: editing_line.cheese_cap ?? 0,
              qty: editing_line.quantity,
            }
          : replace_index != null && cart[replace_index]
            ? { qty: cart[replace_index].quantity, volume: first_volume_id(selected), topping: 0 }
            : null,
        on_close: () => {
          set_sheet_open(false);
          set_selected(null);
          set_edit_index(null);
        },
        on_add: add_configured,
        on_start_replace: edit_index != null ? start_replace_from_sheet : undefined,
      });

  if (step === 'categories') {
    const { cols, rows } = tile_grid(categories.length);
    return (
      <div className="flex flex-col flex-1 min-h-0 h-full gap-2 overflow-hidden">
        {replace_banner}
        {promos.length ? (
          <div className="flex shrink-0 items-baseline justify-between px-0.5">
            <button
              type="button"
              onClick={() => set_promo_sheet_open(true)}
              className="bg-transparent p-0 text-sm text-neutral-400 transition-colors hover:text-neutral-800 active:text-neutral-900"
            >
              акции
            </button>
            {selected_promo_id ? (
              <span className="max-w-[14rem] truncate text-xs text-neutral-500">
                {promo_title_one_line(promos.find((p) => p.id === selected_promo_id)!)}
              </span>
            ) : null}
          </div>
        ) : null}
        <div
          className="grid flex-1 min-h-0 gap-1.5 overflow-hidden"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          }}
        >
          {categories.map((c) => {
            const meta = category_tile_meta_pos(c);
            return (
              <button
                key={c}
                type="button"
                onClick={() => open_category(c)}
                className="flex h-full min-h-0 flex-col items-center justify-center gap-2 rounded-xl border px-2 py-2 transition overflow-hidden active:brightness-95"
                style={{ backgroundColor: meta.bg, borderColor: meta.border, color: meta.fg }}
              >
                {meta.icon({ className: 'h-8 w-8 sm:h-10 sm:w-10 shrink-0' })}
                <span className="text-[11px] sm:text-xs font-semibold leading-snug text-center capitalize px-1 line-clamp-2">
                  {meta.label}
                </span>
              </button>
            );
          })}
        </div>

        <CartBar
          count={count}
          total={bar_total}
          on_work={() => open_confirm('order')}
        />
        <button
          type="button"
          onClick={() => open_confirm('gift')}
          className="shrink-0 py-1 text-center text-xs font-medium text-neutral-500"
        >
          выдать подарок — код или телефон
        </button>
        {confirm_modal}
        {promo_sheet}
        {script_overlay}
        {prep_fact_modal}
        {scanner_modal}
        {sheet}
      </div>
    );
  }

  const { cols: prod_cols, rows: prod_rows } = board_tile_grid(
    filtered.length || 1,
    Math.max(0, board_w - 8),
    Math.max(0, board_h - 48),
  );

  return (
    <div className="flex flex-col flex-1 min-h-0 h-full gap-2 overflow-hidden">
      {replace_banner}
      <div ref={viewport_ref} className="relative flex-1 min-h-0 overflow-hidden touch-pan-y">
        <div className="flex h-full min-h-0 flex-col gap-2" style={page_style(0)}>
          <div className="flex items-center gap-2 shrink-0 px-0.5">
            <button
              type="button"
              onClick={back_to_categories}
              className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs text-neutral-600"
            >
              ←
            </button>
            <h2 className="min-w-0 flex-1 text-sm font-semibold text-neutral-800 capitalize truncate">
              {category}
            </h2>
            {promos.length ? (
              <button
                type="button"
                onClick={() => set_promo_sheet_open(true)}
                className="shrink-0 bg-transparent p-0 text-sm text-neutral-400 transition-colors hover:text-neutral-800 active:text-neutral-900"
              >
                акции
              </button>
            ) : null}
          </div>

          <div
            className="grid flex-1 min-h-0 gap-1.5 overflow-hidden"
            style={{
              gridTemplateColumns: `repeat(${prod_cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${prod_rows}, minmax(0, 1fr))`,
            }}
          >
            {filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => open_item(item)}
                className={`flex h-full min-h-0 flex-col items-stretch justify-between gap-1 rounded-xl border bg-white px-2 py-2 text-left active:bg-neutral-50 transition overflow-hidden ${
                  replace_index != null
                    ? 'border-neutral-900'
                    : 'border-neutral-200'
                }`}
              >
                <div className="relative mx-auto flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
                  {createElement(menu_image, {
                    item,
                    className: 'h-full w-full max-h-full opacity-90',
                    variant: 'fill',
                    fit: 'contain',
                  })}
                </div>
                <div className="shrink-0 space-y-0.5">
                  <span className="block text-[11px] sm:text-xs font-medium leading-snug text-neutral-800 line-clamp-2">
                    {item.name}
                  </span>
                  <span className="block text-xs font-semibold tabular-nums text-neutral-900">
                    {guest_line_price(
                      holiday_list_price(item),
                      { category: item.category, id: item.id, name: item.name },
                      false,
                      frost_pct
                    )}{' '}
                    ₽
                  </span>
                </div>
              </button>
            ))}
            {filtered.length === 0 ? (
              <p className="col-span-full self-center text-sm text-neutral-400 text-center">
                в разделе пока пусто
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <CartBar
        count={count}
        total={bar_total}
        on_work={() => open_confirm('order')}
      />
      {confirm_modal}
      {promo_sheet}
      {script_overlay}
      {prep_fact_modal}
      {scanner_modal}
      {sheet}
    </div>
  );
}
