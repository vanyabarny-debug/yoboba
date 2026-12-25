'use client';

import { createElement, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { create_client } from '@/lib/supabase/client';
import { useRouter, useSearchParams } from 'next/navigation';
import { holiday_offer_live } from '@/lib/holiday-offer';
import { optimized_image_url } from '@/lib/optimized-image';
import MenuGrid from '@/components/menu-grid';
import MenuGridAdmin from '@/components/admin/menu-grid-admin';
import ProductDrawer from '@/components/product-drawer';
import ProductDrawerAdmin from '@/components/admin/product-drawer-admin';
import ComboBuilder from '@/components/combo-builder';
import { drink_temp_label, type drink_temp } from '@/components/menu-temp-marks';
import CartDrawer, {
  cart_line_key,
  cart_line_pay_price,
  cart_line_unit_price,
  type cart_line,
} from '@/components/cart-drawer';
import { build_combo_components, format_combo_picks, is_combo_item } from '@/lib/combo';
import cart_fab from '@/components/cart-fab';
import pickup_code_fab from '@/components/pickup-code-fab';
import PickupCodeSheet from '@/components/pickup-code-sheet';
import TopBar from '@/components/top-bar';
import SiteFooter from '@/components/site-footer';
import PromoBanners from '@/components/promo-banners';
import KimryThermometer from '@/components/kimry-thermometer';
import { useFrostDiscount } from '@/lib/frost-client';
import PromoStoryViewer from '@/components/promo-story-viewer';
import { is_promo_video_url } from '@/components/promo-image-with-title';
import NewsTicker from '@/components/news-ticker';
import NewsTickerEditSheet from '@/components/admin/news-ticker-edit-sheet';
import PromoEditSheet from '@/components/admin/promo-edit-sheet';
import CategoryNav from '@/components/category-nav';
import CategoryEditSheet from '@/components/admin/category-edit-sheet';
import SidebarEditSheet from '@/components/admin/sidebar-edit-sheet';
import TopBarEditSheet from '@/components/admin/top-bar-edit-sheet';
import BrandEditSheet from '@/components/admin/brand-edit-sheet';
import CoffeeBannerEditSheet from '@/components/admin/coffee-banner-edit-sheet';
import EditPencil from '@/components/admin/edit-pencil';
import {
  get_news_ticker_settings,
  publish_news_ticker_now,
  save_news_ticker_settings,
  type news_ticker_settings,
} from '@/lib/news-ticker-store';
import { admin_sheet } from '@/components/admin/admin-sheet';
import { AdminHeader } from '@/components/admin/admin-shell';
import { AdminSpotProvider } from '@/components/admin/admin-spot-context';
import location_modal from '@/components/location-modal';
import OrderGateModal from '@/components/order-gate-modal';
import PhoneGateModal from '@/components/phone-gate-modal';
import PickupSlotPicker from '@/components/pickup-slot-picker';
import GiftSheet from '@/components/gift-sheet';
import gift_inbox_banner from '@/components/gift-inbox-banner';
import { claim_gift_pickup, fetch_gift_by_id, fetch_my_gifts, type gift_actor } from '@/lib/gifts';
import { add_to_cart, clear_cart, get_cart_items, upsert_cart_item } from '@/lib/cart';
import SiteHeader from '@/components/site-header';
import {
  delete_promo,
  get_promo_store,
  new_promo_id,
  subscribe_promo_store,
  upsert_promo,
  default_promos,
} from '@/lib/promo-store';
import SidebarAd from '@/components/sidebar-ad';
import {
  default_sidebar_interval_ms,
  default_sidebar_slides,
  delete_sidebar_slide,
  get_sidebar_ad_store,
  new_sidebar_slide_id,
  subscribe_sidebar_ad_store,
  upsert_sidebar_slide,
} from '@/lib/sidebar-ad-store';
import type {
  gift,
  menu_item,
  order_combo_component,
  order_item,
  promo_banner,
  sidebar_ad_slide,
  story,
} from '@/lib/types';
import { get_auth_state, sign_out } from '@/lib/auth';
import { create_order } from '@/lib/orders';
import { format_order_number } from '@/lib/order-number';
import { normalize_phone } from '@/lib/phone';
import { configured_unit_price, first_volume_id, resolve_volume_id } from '@/lib/product-details';
import {
  get_demo_user,
  set_demo_user,
  clear_session,
  type demo_user,
} from '@/lib/demo-auth';
import { peek_header_user, remember_header_user } from '@/lib/header-user';
import { item_in_category } from '@/lib/menu-item-categories';
import { FREE_DRINK_BONUS_THRESHOLD } from '@/lib/cart-summary';
import { get_location, is_city_served, resolve_spot, set_location, get_selected_spot, type user_location } from '@/lib/location';
import { subscribe_spot_store } from '@/lib/spot-store';
import type { store_spot } from '@/lib/types';
import {
  add_category,
  apply_published_heading_styles,
  apply_published_menu_store,
  delete_category,
  delete_menu_item,
  get_menu_store,
  new_item_id,
  publish_menu_now,
  rename_category,
  reset_menu_store,
  subscribe_menu_store,
  upsert_menu_item,
  default_categories,
  store_version,
  type menu_store,
} from '@/lib/menu-store';
import {
  delete_top_bar_link,
  get_site_content_store,
  new_top_bar_link_id,
  set_lang_link,
  subscribe_site_content_store,
  upsert_page,
  upsert_top_bar_link,
  type top_bar_link,
} from '@/lib/site-content-store';
import {
  get_brand_settings,
  save_brand_settings,
  subscribe_brand_settings,
  type brand_settings,
} from '@/lib/brand-store';
import { desktop_category_heading_offset } from '@/components/menu-grid';
import { useHydrated } from '@/lib/use-hydrated';

const guest_cart_key = 'yoboba_guest_cart';
const sticky_ad_gap = 10;

function load_guest_cart(): cart_line[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(guest_cart_key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function save_guest_cart(lines: cart_line[]) {
  localStorage.setItem(guest_cart_key, JSON.stringify(lines));
}

function merge_cart_line(
  lines: cart_line[],
  item: menu_item,
  qty: number,
    options?: {
      volume?: string;
      topping?: number;
      cheese_cap?: number;
      temp?: drink_temp;
      replace_key?: string;
      combo_picks?: string[];
      combo_components?: order_combo_component[];
    }
  ): cart_line[] {
  const combo = is_combo_item(item);
  const volume = combo ? undefined : resolve_volume_id(item, options?.volume);
  const topping = combo ? 0 : (options?.topping ?? 0);
  const cheese_cap = combo ? 0 : (options?.cheese_cap ?? 0);
  const temp = combo ? undefined : options?.temp;
  const combo_picks = options?.combo_picks;
  const combo_components = options?.combo_components;
  const combo_key = combo_picks?.join('|') ?? '';
  const next_qty = Math.max(1, qty);

  // правка из корзины: жёстко заменить позицию (qty абсолютный, не +=)
  if (options?.replace_key) {
    const key = options.replace_key;
    let removed = false;
    let base = lines.filter((l, i) => {
      if (removed) return true;
      const k = l.key || cart_line_key(l, i);
      if (k === key || l.key === key) {
        removed = true;
        return false;
      }
      return true;
    });

    // ключ не совпал (гонка setState) — убираем первую позицию этого товара
    if (!removed) {
      let done = false;
      base = lines.filter((l) => {
        if (done) return true;
        if (l.item.id === item.id && !l.item.id.startsWith('topping-')) {
          done = true;
          return false;
        }
        return true;
      });
    }

    const topping_prefix = `topping-${item.category}-`;
    base = base.filter((l) => !l.item.id.startsWith(topping_prefix));

    return [
      ...base,
      {
        key,
        item,
        quantity: next_qty,
        volume,
        topping,
        ...(cheese_cap ? { cheese_cap } : {}),
        ...(temp ? { temp } : {}),
        ...(combo_picks?.length ? { combo_picks } : {}),
        ...(combo_components?.length ? { combo_components } : {}),
      },
    ];
  }

  // та же конфигурация уже в корзине — увеличить qty
  const same = lines.findIndex(
    (l) =>
      l.item.id === item.id &&
      (l.volume ?? '') === (volume ?? '') &&
      (l.temp ?? '') === (temp ?? '') &&
      (l.topping ?? 0) === topping &&
      (l.cheese_cap ?? 0) === cheese_cap &&
      (l.combo_picks?.join('|') ?? '') === combo_key &&
      !l.item.id.startsWith('topping-')
  );
  if (same >= 0) {
    const next = [...lines];
    next[same] = {
      ...next[same],
      key: next[same].key || `line-${item.id}-${same}`,
      quantity: next[same].quantity + next_qty,
    };
    return next;
  }

  return [
    ...lines,
    {
      key: `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      item,
      quantity: next_qty,
      volume,
      topping,
      ...(cheese_cap ? { cheese_cap } : {}),
      ...(temp ? { temp } : {}),
      ...(combo_picks?.length ? { combo_picks } : {}),
      ...(combo_components?.length ? { combo_components } : {}),
    },
  ];
}

type pending_order_action =
  | { type: 'add'; item: menu_item; qty: number }
  | { type: 'checkout' }
  | { type: 'gift' }
  | { type: 'claim_gift' };

function gift_items_from_lines(lines: cart_line[]): order_item[] {
  return lines.map((l) => {
    const bits = [l.item.name];
    if (l.volume) bits.push(`${l.volume} мл`);
    if (l.temp) bits.push(drink_temp_label(l.temp));
    if (l.topping && l.topping > 0) bits.push(`топ. ×${l.topping}`);
    if (l.cheese_cap && l.cheese_cap > 0) bits.push(l.cheese_cap > 1 ? `+шапка ×${l.cheese_cap}` : '+шапка');
    if (l.combo_picks?.length) bits.push(format_combo_picks(l.combo_picks));
    return {
      menu_id: l.item.id,
      name: bits.join(' · '),
      price: cart_line_unit_price(l),
      quantity: l.quantity,
      ...(l.volume ? { volume: l.volume } : {}),
      ...(l.temp ? { temp: l.temp } : {}),
      ...(l.cheese_cap ? { cheese_cap: l.cheese_cap } : {}),
      ...(l.combo_picks?.length ? { combo_picks: l.combo_picks } : {}),
      ...(l.combo_components?.length ? { combo_components: l.combo_components } : {}),
    };
  });
}

export default function HomeClient({
  initial_menu,
  initial_categories = default_categories,
  initial_promos = default_promos,
  initial_sidebar_slides = default_sidebar_slides,
  initial_sidebar_interval_ms = default_sidebar_interval_ms,
  demo_mode = false,
  admin_edit_mode = false,
}: {
  initial_menu: menu_item[];
  initial_categories?: string[];
  initial_promos?: promo_banner[];
  initial_sidebar_slides?: sidebar_ad_slide[];
  initial_sidebar_interval_ms?: number;
  initial_stories: story[];
  demo_mode?: boolean;
  admin_edit_mode?: boolean;
}) {
  const router = useRouter();
  const search_params = useSearchParams();
  const [menu, set_menu] = useState(
    initial_menu.filter((i) => i.is_available !== false && i.archived !== true)
  );
  const [categories, set_categories] = useState(initial_categories);
  const [selected, set_selected] = useState<menu_item | null>(null);
  const [combo_building, set_combo_building] = useState<menu_item | null>(null);
  const [combo_edit_picks, set_combo_edit_picks] = useState<menu_item[] | undefined>(undefined);
  const [drawer_open, set_drawer_open] = useState(false);
  const [product_from_cart, set_product_from_cart] = useState(false);
  const [from_cart_upsell, set_from_cart_upsell] = useState(false);
  const [editing_line_key, set_editing_line_key] = useState<string | null>(null);
  const editing_line_key_ref = useRef<string | null>(null);
  const [edit_initial, set_edit_initial] = useState<{
    qty: number;
    volume: string;
    topping: number;
    temp?: drink_temp;
  }>({ qty: 1, volume: '500', topping: 0 });
  const [cart_open, set_cart_open] = useState(false);
  const [pickup_code_open, set_pickup_code_open] = useState(false);
  const [cart_lines, set_cart_lines] = useState<cart_line[]>(() => load_guest_cart());
  const [user, set_user] = useState<demo_user | null>(null);
  const [user_id, set_user_id] = useState<string | null>(null);
  const [is_anonymous, set_is_anonymous] = useState(false);
  const [bonus, set_bonus] = useState(0);
  const [redeem_bonus, set_redeem_bonus] = useState(false);
  const [city, set_city] = useState('москва');
  const [selected_spot, set_selected_spot] = useState<store_spot | null>(null);
  const [location_open, set_location_open] = useState(false);
  const [order_gate_open, set_order_gate_open] = useState(false);
  const [phone_gate_open, set_phone_gate_open] = useState(false);
  const [pickup_picker_open, set_pickup_picker_open] = useState(false);
  /** снимок корзины на момент открытия слотов — без нового массива на каждый рендер родителя */
  const [slot_cart_lines, set_slot_cart_lines] = useState<
    { menu_id: string; name: string; quantity: number }[]
  >([]);
  const [as_gift, set_as_gift] = useState(false);
  const [gift_open, set_gift_open] = useState(false);
  const [gift_items, set_gift_items] = useState<order_item[]>([]);
  const [gift_from_cart, set_gift_from_cart] = useState(false);
  const [gift_pick_mode, set_gift_pick_mode] = useState(false);
  const [inbox_gifts, set_inbox_gifts] = useState<gift[]>([]);
  const [claiming_gift, set_claiming_gift] = useState<gift | null>(null);
  const [pending_action, set_pending_action] = useState<pending_order_action | null>(null);
  const [saved_location, set_saved_location] = useState<user_location | null>(null);
  const [address_confirmed, set_address_confirmed] = useState(false);
  const [active_category, set_active_category] = useState<string | null>(null);
  const [promos, set_promos] = useState(initial_promos);
  const [sidebar_slides, set_sidebar_slides] = useState(initial_sidebar_slides);
  const [sidebar_interval_ms, set_sidebar_interval_ms] = useState(initial_sidebar_interval_ms);
  const [header_h, set_header_h] = useState(72);
  const [nav_h, set_nav_h] = useState(56);
  const [editing_promo, set_editing_promo] = useState<promo_banner | null>(null);
  const [story_index, set_story_index] = useState<number | null>(null);
  const [editing_slide, set_editing_slide] = useState<sidebar_ad_slide | null>(null);
  const [editing_link, set_editing_link] = useState<top_bar_link | null>(null);
  const [editing_category, set_editing_category] = useState<string | null>(null);
  const [editing_lang, set_editing_lang] = useState(false);
  const [editing_brand, set_editing_brand] = useState<false | 'logo' | 'tagline'>(false);
  const [editing_coffee_banner, set_editing_coffee_banner] = useState(false);
  const [brand_cfg, set_brand_cfg] = useState<brand_settings>(() => get_brand_settings());
  useEffect(() => {
    set_brand_cfg(get_brand_settings());
    return subscribe_brand_settings(() => set_brand_cfg(get_brand_settings()));
  }, []);
  const [editing_ticker, set_editing_ticker] = useState(false);
  const [ticker_settings, set_ticker_settings] =
    useState<news_ticker_settings | null>(null);
  const [lang_draft, set_lang_draft] = useState({ label: 'язык', href: '/yazyk' });
  const [order_toast, set_order_toast] = useState('');
  const [order_error, set_order_error] = useState('');
  const header_ref = useRef<HTMLDivElement>(null);
  const nav_ref = useRef<HTMLDivElement>(null);
  const skip_cart_reload_until_ref = useRef(0);
  const cart_hydrated_ref = useRef(false);
  const cart_cleared_until_ref = useRef(0);
  const claim_started_ref = useRef('');

  const is_admin_edit = admin_edit_mode;
  const is_staff_admin = !admin_edit_mode && user?.role === 'admin';
  const is_logged_in = demo_mode
    ? Boolean(user && user.role === 'user' && !user.is_guest)
    : Boolean(
        user_id &&
          !is_anonymous &&
          user &&
          user.role === 'user' &&
          !user.is_guest
      );

  /* eslint-disable react-hooks/set-state-in-effect -- до первой отрисовки, иначе мигнёт шапка гостя */
  useLayoutEffect(() => {
    const cached = peek_header_user();
    if (!cached) return;
    set_user(cached);
    set_user_id(cached.id);
    set_is_anonymous(false);
    set_bonus(cached.bonus_balance);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */
  const student_verified = Boolean(user?.student_verified);
  const frost_pct = useFrostDiscount();
  const cart_count = cart_lines.reduce((s, l) => s + l.quantity, 0);
  const cart_total = cart_lines.reduce(
    (s, l) => s + cart_line_pay_price(l, student_verified, frost_pct) * l.quantity,
    0
  );
  const active_promos = promos.filter((p) => p.is_active);

  const hydrated = useHydrated();
  const [params_for, set_params_for] = useState<{
    search_params: typeof search_params;
    menu: typeof menu;
    is_admin_edit: boolean;
  } | null>(null);
  if (
    hydrated &&
    (params_for?.search_params !== search_params ||
      params_for.menu !== menu ||
      params_for.is_admin_edit !== is_admin_edit)
  ) {
    set_params_for({ search_params, menu, is_admin_edit });
    const category = search_params.get('category');
    const cart = search_params.get('cart');
    const gift_param = search_params.get('gift');
    const as_gift_param = search_params.get('as_gift');
    const combo_id = search_params.get('combo') || search_params.get('menu');

    if (category) set_active_category(category);

    if (cart === '1') {
      set_cart_open(true);
    }
    if (gift_param === '1') {
      set_gift_pick_mode(true);
    }
    if (as_gift_param === '1') {
      set_as_gift(true);
    }
    if (combo_id && !is_admin_edit) {
      const item = menu.find((i) => i.id === combo_id);
      if (item && is_combo_item(item)) {
        set_combo_edit_picks(undefined);
        set_combo_building(item);
      } else if (item) {
        set_selected(item);
        set_product_from_cart(false);
        set_drawer_open(true);
      }
    }
  }

  useEffect(() => {
    if (!search_params.get('category')) return;
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [search_params, menu, is_admin_edit]);

  function has_profile_phone() {
    return Boolean(normalize_phone(user?.phone));
  }

  function gift_actor_from_user(): gift_actor | null {
    const id = user?.id || user_id;
    if (!id || !is_logged_in) return null;
    return {
      id,
      name: (user?.name || '').trim() || 'гость',
      phone: normalize_phone(user?.phone),
    };
  }

  function begin_gift_flow(items: order_item[], from_cart: boolean) {
    if (items.length === 0) return;
    set_gift_items(items);
    set_gift_from_cart(from_cart);
    set_cart_open(false);
    set_drawer_open(false);

    if (!is_logged_in) {
      const return_url = from_cart ? '/?cart=1&as_gift=1' : '/?gift=1';
      router.push(`/login?returnUrl=${encodeURIComponent(return_url)}`);
      return;
    }
    if (!has_profile_phone()) {
      set_pending_action({ type: 'gift' });
      set_phone_gate_open(true);
      return;
    }
    set_gift_open(true);
  }

  async function proceed_gift_claim(pickup_time: string, pickup_label?: string) {
    const actor = gift_actor_from_user();
    const current = claiming_gift;
    if (!actor || !current) {
      set_order_error('войдите, чтобы забрать подарок');
      return;
    }
    const { order, error } = await claim_gift_pickup({
      id: current.id,
      pickup_time,
      actor,
    });
    if (error) {
      set_order_error(error.message);
      return;
    }
    set_claiming_gift(null);
    set_inbox_gifts((prev) => prev.filter((g) => g.id !== current.id));
    const num = order ? format_order_number(order) : '';
    const label = pickup_label || new Date(pickup_time).toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
    });
    set_order_toast(
      num ? `подарок в работе · № ${num} к ${label}` : `подарок в работе · к ${label}`
    );
    window.setTimeout(() => set_order_toast(''), 4500);
    if (order?.id) {
      const { set_active_order_id } = await import('@/lib/active-order-store');
      set_active_order_id(order.id);
      router.push(`/orders/${order.id}`);
    }
  }

  function slot_lines_from_cart(lines: cart_line[]) {
    return lines.map((l) => ({
      menu_id: l.item.id,
      name: l.item.name,
      quantity: l.quantity,
    }));
  }

  function slot_lines_from_gift(next: gift) {
    return next.items.map((l) => ({
      menu_id: l.menu_id,
      name: l.name,
      quantity: l.quantity,
    }));
  }

  function start_claim_gift(next: gift) {
    set_claiming_gift(next);
    if (!is_logged_in) {
      router.push(`/login?returnUrl=${encodeURIComponent(`/?claim_gift=${next.id}`)}`);
      return;
    }
    if (!has_profile_phone()) {
      set_pending_action({ type: 'claim_gift' });
      set_phone_gate_open(true);
      return;
    }
    set_slot_cart_lines(slot_lines_from_gift(next));
    set_pickup_picker_open(true);
  }

  function open_pickup_picker() {
    if (cart_lines.length === 0) return;
    set_slot_cart_lines(slot_lines_from_cart(cart_lines));
    set_pickup_picker_open(true);
  }

  async function handle_pickup_confirm(pickup_at: string, label: string) {
    set_pickup_picker_open(false);
    if (claiming_gift) {
      await proceed_gift_claim(pickup_at, label);
      return;
    }
    await proceed_checkout(pickup_at, label);
  }

  const proceed_checkout = useCallback(async (pickup_time: string, pickup_label?: string) => {
    if (cart_lines.length === 0) return;

    const uid = user_id;
    if (!uid) {
      set_order_error('войдите, чтобы оформить заказ');
      redirect_to_login();
      return;
    }

    const items = cart_lines.map((l) => {
      const bits = [
        l.combo_picks && l.combo_picks.length > 0
          ? `${l.item.name}: ${format_combo_picks(l.combo_picks)}`
          : l.item.name,
      ];
      if (l.volume) bits.push(`${l.volume} мл`);
      if (l.temp) bits.push(drink_temp_label(l.temp));
      if (l.cheese_cap && l.cheese_cap > 0) bits.push(l.cheese_cap > 1 ? `+шапка ×${l.cheese_cap}` : '+шапка');
      return {
        menu_id: l.item.id,
        name: bits.join(' · '),
        price: cart_line_unit_price(l),
        quantity: l.quantity,
        ...(l.volume ? { volume: l.volume } : {}),
        ...(l.temp ? { temp: l.temp } : {}),
        ...(l.cheese_cap ? { cheese_cap: l.cheese_cap } : {}),
        ...(l.combo_picks?.length ? { combo_picks: l.combo_picks } : {}),
        ...(l.combo_components?.length ? { combo_components: l.combo_components } : {}),
      };
    });
    const total_price = cart_lines.reduce((s, l) => s + cart_line_unit_price(l) * l.quantity, 0);
    const want_redeem = redeem_bonus && bonus >= FREE_DRINK_BONUS_THRESHOLD;

    if (demo_mode) {
      const res = await fetch('/api/orders/demo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          items,
          pickup_time,
          customer_name: user?.name || 'гость',
          customer_phone: user?.phone || null,
          redeem_bonus: want_redeem,
          client_bonus: bonus,
        }),
      });
      const body = (await res.json()) as {
        order?: import('@/lib/types').order;
        error?: string;
        bonus_balance?: number;
        bonus_redeemed?: number;
        bonus_earned?: number;
      };
      if (!res.ok) {
        set_order_error(body.error || 'не удалось оформить заказ');
        return;
      }
      if (typeof body.bonus_balance === 'number') {
        set_bonus(body.bonus_balance);
        const u = get_demo_user();
        if (u) set_demo_user({ ...u, bonus_balance: body.bonus_balance });
      } else if (want_redeem) {
        const next = Math.max(0, bonus - FREE_DRINK_BONUS_THRESHOLD);
        set_bonus(next);
        const u = get_demo_user();
        if (u) set_demo_user({ ...u, bonus_balance: next });
      } else if (body.bonus_earned) {
        const next = bonus + body.bonus_earned;
        set_bonus(next);
        const u = get_demo_user();
        if (u) set_demo_user({ ...u, bonus_balance: next });
      }
      set_redeem_bonus(false);
      set_order_error('');
      set_cart_lines([]);
      save_guest_cart([]);
      set_cart_open(false);
      const num = body.order ? format_order_number(body.order) : '';
      const label = pickup_label || new Date(pickup_time).toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
      });
      set_order_toast(
        want_redeem
          ? num
            ? `заказ № ${num} бесплатно за бобаллы — заберите в ${label}`
            : `заказ бесплатно за бобаллы — заберите в ${label}`
          : num
            ? `заказ № ${num} — заберите в ${label}`
            : `заказ отправлен — заберите в ${label}`
      );
      window.setTimeout(() => set_order_toast(''), 4500);
      if (body.order?.id) {
        const { set_active_order_id } = await import('@/lib/active-order-store');
        set_active_order_id(body.order.id);
        void (async () => {
          const { ensure_order_notify_permission, notify_order_status } = await import(
            '@/lib/order-notify'
          );
          const ok = await ensure_order_notify_permission();
          if (ok && body.order) await notify_order_status(body.order);
        })();
        router.push(`/orders/${body.order.id}`);
      }
      return;
    }

    const { data, error, meta } = await create_order({
      user_id: uid,
      items,
      total_price,
      payment_type: want_redeem ? 'bonus' : 'cash',
      pickup_time,
      redeem_bonus: want_redeem,
    });

    if (error) {
      set_order_error(error.message);
      return;
    }

    if (typeof meta?.bonus_balance === 'number') {
      set_bonus(meta.bonus_balance);
    } else if (want_redeem) {
      set_bonus((b) => Math.max(0, b - FREE_DRINK_BONUS_THRESHOLD));
    } else if (meta?.bonus_earned) {
      set_bonus((b) => b + meta.bonus_earned);
    }

    set_redeem_bonus(false);
    set_order_error('');
    set_cart_lines([]);
    set_cart_open(false);
    const num = data ? format_order_number(data) : '';
    const label = pickup_label || new Date(pickup_time).toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
    });
    set_order_toast(
      want_redeem
        ? num
          ? `заказ № ${num} бесплатно за бобаллы — заберите в ${label}`
          : `заказ бесплатно за бобаллы — заберите в ${label}`
        : num
          ? `заказ № ${num} — заберите в ${label}`
          : `заказ отправлен — заберите в ${label}`
    );
    window.setTimeout(() => set_order_toast(''), 4500);
    if (data?.id) {
      const { set_active_order_id } = await import('@/lib/active-order-store');
      set_active_order_id(data.id);
      void (async () => {
        const { ensure_order_notify_permission, notify_order_status } = await import(
          '@/lib/order-notify'
        );
        const { subscribe_to_push } = await import('@/components/pwa-register');
        const ok = await ensure_order_notify_permission();
        if (ok) {
          try {
            await subscribe_to_push(uid);
          } catch {
            /* ignore */
          }
          await notify_order_status(data);
        }
      })();
      router.push(`/orders/${data.id}`);
    }
  }, [cart_lines, user_id, demo_mode, user?.name, user?.phone, redeem_bonus, bonus, router]);

  function needs_checkout_gate() {
    if (demo_mode) return false;
    const loc = get_location();
    return !(loc && is_city_served(loc.city));
  }

  function redirect_to_login() {
    const return_url = cart_lines.length > 0 ? '/?cart=1' : '/';
    router.push(`/login?returnUrl=${encodeURIComponent(return_url)}`);
  }

  function open_order_gate(action: pending_order_action) {
    set_pending_action(action);
    set_order_gate_open(true);
  }

  useEffect(() => {
    const el = header_ref.current;
    if (!el) return;

    function measure() {
      if (header_ref.current) {
        set_header_h(Math.round(header_ref.current.getBoundingClientRect().height));
      }
    }

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  useEffect(() => {
    const el = nav_ref.current;
    if (!el) return;

    function measure() {
      if (nav_ref.current) {
        set_nav_h(Math.round(nav_ref.current.getBoundingClientRect().height));
      }
    }

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const [place_restored, set_place_restored] = useState(false);
  if (hydrated && !place_restored) {
    set_place_restored(true);
    const loc = get_location();
    const spot = get_selected_spot();
    if (loc) {
      set_city(loc.city);
      set_saved_location(loc);
    } else if (spot) {
      set_city(spot.city);
    }
    set_selected_spot(spot);
  }

  useEffect(() => {
    function refresh_user() {
      if (!demo_mode) return;
      const u = get_demo_user();
      if (u?.role === 'admin' || u?.role === 'seller') {
        set_user(u);
        set_bonus(0);
      } else if (u) {
        set_user(u);
        if (u.role === 'user' && !u.is_guest) {
          set_bonus(u.bonus_balance);
          remember_header_user(u);
        }
      } else {
        set_user(null);
        remember_header_user(null);
      }
      set_cart_lines(load_guest_cart());
    }

    const frame = requestAnimationFrame(refresh_user);
    window.addEventListener('focus', refresh_user);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('focus', refresh_user);
    };
  }, [demo_mode]);

  useEffect(() => {
    function reload_spot() {
      const spot = get_selected_spot();
      set_selected_spot(spot);
      if (!get_location() && spot) set_city(spot.city);
    }
    reload_spot();
    return subscribe_spot_store(reload_spot);
  }, []);

  useEffect(() => {
    if (!demo_mode) return;

    function reload_sidebar() {
      const store = get_sidebar_ad_store();
      set_sidebar_slides(store.slides);
      set_sidebar_interval_ms(store.interval_ms);
    }

    reload_sidebar();
    return subscribe_sidebar_ad_store(reload_sidebar);
  }, [demo_mode]);

  useEffect(() => {
    function reload_promos() {
      set_promos(get_promo_store().promos);
    }

    if (admin_edit_mode) reload_promos();
    return subscribe_promo_store(reload_promos);
  }, [admin_edit_mode]);

  useEffect(() => {
    if (!admin_edit_mode) return;
    publish_menu_now();
    publish_news_ticker_now();
  }, [admin_edit_mode]);

  useEffect(() => {
    if (!demo_mode) return;

    function reload_menu() {
      const store = get_menu_store();
      set_categories(store.categories);
      set_menu(store.items.filter((i) => i.is_available !== false && i.archived !== true));
    }

    reload_menu();
    return subscribe_menu_store(reload_menu);
  }, [demo_mode, admin_edit_mode]);

  useEffect(() => {
    if (admin_edit_mode) return;
    let cancelled = false;
    void fetch('/api/menu', { cache: 'no-store' })
      .then((r) => r.json())
      .then((body: { store?: menu_store | null }) => {
        const store = body.store;
        if (cancelled || !store?.items?.length) return;
        if (typeof store.version === 'number' && store.version < store_version) return;
        const applied = apply_published_menu_store(store) ?? store;
        apply_published_heading_styles(applied.category_heading_styles);
        set_categories(applied.categories);
        set_menu(applied.items.filter((i) => i.is_available !== false && i.archived !== true));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [admin_edit_mode]);

  const lang_live = demo_mode && is_admin_edit;
  const [lang_for, set_lang_for] = useState(false);
  if (hydrated && lang_for !== lang_live) {
    set_lang_for(lang_live);
    if (lang_live) set_lang_draft(get_site_content_store().lang_link);
  }

  useEffect(() => {
    if (!lang_live) return;
    return subscribe_site_content_store(() => {
      set_lang_draft(get_site_content_store().lang_link);
    });
  }, [lang_live]);

  const [menu_props_for, set_menu_props_for] = useState({
    demo_mode,
    initial_menu,
    initial_categories,
    admin_edit_mode,
  });
  if (
    menu_props_for.demo_mode !== demo_mode ||
    menu_props_for.initial_menu !== initial_menu ||
    menu_props_for.initial_categories !== initial_categories ||
    menu_props_for.admin_edit_mode !== admin_edit_mode
  ) {
    set_menu_props_for({ demo_mode, initial_menu, initial_categories, admin_edit_mode });
    if (!demo_mode) {
      set_categories(initial_categories);
      set_menu(initial_menu.filter((i) => i.is_available !== false && i.archived !== true));
    }
  }

  useEffect(() => {
    save_guest_cart(cart_lines);
  }, [cart_lines]);

  function add_to_local_cart(
    item: menu_item,
    qty: number,
    options?: {
      volume?: string;
      topping?: number;
      cheese_cap?: number;
      temp?: drink_temp;
      replace_key?: string;
      combo_picks?: string[];
      combo_components?: order_combo_component[];
    }
  ) {
    set_cart_lines((prev) => merge_cart_line(prev, item, qty, options));
  }

  /** подтянуть позиции с сервера, не стирая локальную корзину */
  const load_prod_cart = useCallback(async (_uid: string) => {
    const { data, error } = await get_cart_items(_uid);
    if (error) {
      console.warn('cart load:', error.message);
      return;
    }

    const catalog = new Map(
      get_menu_store().items.map((item) => [item.id, item] as const)
    );

    set_cart_lines((prev) => {
      if (Date.now() < cart_cleared_until_ref.current) {
        return prev;
      }

      const rows = data || [];
      const hydrated: cart_line[] = [];

      for (const row of rows) {
        const menu_id = row.menu_id;
        if (!menu_id || row.quantity <= 0) continue;
        const prev_line = prev.find((l) => l.item.id === menu_id);
        const joined = row.menu as menu_item | null;
        const item = catalog.get(menu_id) || prev_line?.item || joined;
        if (!item) continue;
        hydrated.push({
          item,
          quantity: row.quantity,
          key: prev_line?.key || `srv-${menu_id}`,
          volume: prev_line?.volume,
          topping: prev_line?.topping ?? 0,
          combo_picks: prev_line?.combo_picks,
          combo_components: prev_line?.combo_components,
        });
      }

      // пустой/битый ответ сервера не должен обнулять локальную корзину
      if (hydrated.length === 0) {
        return prev;
      }

      const by_id = new Map(hydrated.map((l) => [l.item.id, l]));

      // оптимистичные локальные позиции, которых ещё нет на сервере
      if (Date.now() < skip_cart_reload_until_ref.current) {
        for (const line of prev) {
          if (!by_id.has(line.item.id)) by_id.set(line.item.id, line);
        }
      }

      return [...by_id.values()];
    });
  }, []);

  const sync_guest_cart_to_server = useCallback(async (uid: string) => {
    const local = load_guest_cart();
    if (!local.length) return;

    for (const line of local) {
      const { error } = await add_to_cart(uid, line.item, line.quantity);
      if (error) {
        console.warn('cart sync:', error.message);
        return;
      }
    }
  }, []);

  useEffect(() => {
    if (demo_mode) return;

    async function load_user(opts?: { refresh_cart?: boolean }) {
      const auth = await get_auth_state();

      if (auth.is_permanent && auth.user_id) {
        const name = (auth.profile?.name || '').trim();
        const shown =
          name && name !== 'аккаунт' && name !== 'профиль'
            ? name
            : `id${auth.user_id.slice(0, 6)}`;

        set_user_id(auth.user_id);
        set_is_anonymous(false);
        set_bonus(auth.profile?.bonus_balance || 0);
        set_user({
          id: auth.profile?.id || auth.user_id,
          phone: auth.profile?.phone || '',
          name: shown,
          bonus_balance: auth.profile?.bonus_balance || 0,
          avatar_emoji: auth.profile?.avatar_emoji || '',
          avatar_bg: auth.profile?.avatar_bg ?? null,
          avatar_url: auth.profile?.avatar_url || null,
          is_guest: false,
          role: 'user',
          student_claimed: auth.profile?.student_claimed === true,
          student_verified: auth.profile?.student_verified === true,
        });
        remember_header_user({
          id: auth.profile?.id || auth.user_id,
          phone: auth.profile?.phone || '',
          name: shown,
          bonus_balance: auth.profile?.bonus_balance || 0,
          avatar_emoji: auth.profile?.avatar_emoji || '',
          avatar_bg: auth.profile?.avatar_bg ?? null,
          avatar_url: auth.profile?.avatar_url || null,
          is_guest: false,
          role: 'user',
          student_claimed: auth.profile?.student_claimed === true,
          student_verified: auth.profile?.student_verified === true,
        });

        const should_hydrate = opts?.refresh_cart || !cart_hydrated_ref.current;
        if (should_hydrate) {
          cart_hydrated_ref.current = true;
          const local = load_guest_cart();
          if (local.length > 0) {
            set_cart_lines(local);
          }
          await sync_guest_cart_to_server(auth.user_id);
          skip_cart_reload_until_ref.current = Date.now() + 2500;
          await load_prod_cart(auth.user_id);
        }
        return;
      }

      cart_hydrated_ref.current = false;
      set_user_id(null);
      set_is_anonymous(false);
      set_user(null);
      set_bonus(0);
      remember_header_user(null);
      set_cart_lines(load_guest_cart());
    }

    void load_user({ refresh_cart: true });

    const supabase = create_client();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      void load_user();
    });

    function on_focus() {
      void load_user({ refresh_cart: false });
    }
    window.addEventListener('focus', on_focus);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener('focus', on_focus);
    };
  }, [demo_mode, load_prod_cart, sync_guest_cart_to_server]);

  useEffect(() => {
    if (demo_mode || !user_id) return;
    const supabase = create_client();
    const channel = supabase
      .channel(`cart-${user_id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cart_items', filter: `user_id=eq.${user_id}` },
        () => {
          if (Date.now() < skip_cart_reload_until_ref.current) return;
          void load_prod_cart(user_id);
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [demo_mode, user_id, load_prod_cart]);

  const has_gift_actor = !is_admin_edit && gift_actor_from_user() !== null;
  if (!has_gift_actor && inbox_gifts.length) set_inbox_gifts([]);

  useEffect(() => {
    if (is_admin_edit || !is_logged_in) return;
    const actor = gift_actor_from_user();
    if (!actor) return;
    let cancelled = false;
    void fetch_my_gifts(actor).then(({ inbox }) => {
      if (!cancelled) set_inbox_gifts(inbox.filter((g) => g.status === 'paid' || g.status === 'claimed'));
    });
    return () => {
      cancelled = true;
    };
  }, [is_admin_edit, is_logged_in, user_id, user?.id, user?.phone]);

  useEffect(() => {
    if (is_admin_edit) return;
    const id = search_params.get('claim_gift');
    if (!id) return;
    const actor = gift_actor_from_user();
    if (!actor) return;
    let cancelled = false;
    void fetch_gift_by_id(id, actor).then(({ gift }) => {
      if (cancelled || !gift || gift.status !== 'paid') return;
      if (claim_started_ref.current === gift.id) return;
      claim_started_ref.current = gift.id;
      start_claim_gift(gift);
    });
    return () => {
      cancelled = true;
    };
  }, [is_admin_edit, search_params, is_logged_in, user_id, user?.phone]);

  async function execute_add(
    item: menu_item,
    qty: number,
    options?: {
      volume?: string;
      topping?: number;
      cheese_cap?: number;
      temp?: drink_temp;
      replace_key?: string;
      combo_picks?: string[];
      combo_components?: order_combo_component[];
    }
  ) {
    add_to_local_cart(item, qty, options);

    if (demo_mode && !user_id) return;
    if (!user_id) return;

    // блокируем realtime/reload до завершения записи
    skip_cart_reload_until_ref.current = Date.now() + 4000;

    if (options?.replace_key) {
      await upsert_cart_item(user_id, item.id, qty);
      return;
    }

    const topping = options?.topping ?? 0;
    const server_item: menu_item = {
      ...item,
      price: configured_unit_price(item, options?.volume, topping),
    };

    const { error } = await add_to_cart(user_id, server_item, qty);
    if (error) {
      console.warn('cart:', error.message);
    }
  }

  async function handle_add(
    item: menu_item,
    qty: number,
    options?: {
      volume?: string;
      topping?: number;
      cheese_cap?: number;
      temp?: drink_temp;
      replace_key?: string;
      combo_picks?: string[];
      combo_components?: order_combo_component[];
    }
  ) {
    // replace_key только явно из drawer при «Изменить» — иначе upsell/quick-add
    // накладывается на редактируемую строку и удваивает qty
    const replace_key = options?.replace_key || undefined;
    await execute_add(item, qty, {
      volume: options?.volume,
      topping: options?.topping,
      cheese_cap: options?.cheese_cap,
      temp: options?.temp,
      replace_key,
      combo_picks: options?.combo_picks,
      combo_components: options?.combo_components,
    });
    if (replace_key) {
      editing_line_key_ref.current = null;
      set_editing_line_key(null);
      set_product_from_cart(false);
    }
  }

  async function handle_update_qty(line_key: string, quantity: number) {
    set_cart_lines((prev) =>
      prev.map((l, i) => (cart_line_key(l, i) === line_key ? { ...l, quantity } : l))
    );

    if (demo_mode && !user_id) return;
    if (!user_id) return;

    const line = cart_lines.find((l, i) => cart_line_key(l, i) === line_key);
    if (!line) return;
    skip_cart_reload_until_ref.current = Date.now() + 4000;
    const { error } = await upsert_cart_item(user_id, line.item.id, quantity);
    if (error) console.warn('cart qty:', error.message);
  }

  async function handle_remove(line_key: string) {
    const line = cart_lines.find((l, i) => cart_line_key(l, i) === line_key);
    set_cart_lines((prev) => prev.filter((l, i) => cart_line_key(l, i) !== line_key));

    if (demo_mode && !user_id) return;
    if (!user_id || !line) return;
    skip_cart_reload_until_ref.current = Date.now() + 4000;
    const { error } = await upsert_cart_item(user_id, line.item.id, 0);
    if (error) console.warn('cart remove:', error.message);
  }

  async function handle_clear_cart() {
    set_cart_lines([]);
    save_guest_cart([]);
    cart_cleared_until_ref.current = Date.now() + 5000;

    if (demo_mode && !user_id) return;
    if (!user_id) return;

    skip_cart_reload_until_ref.current = Date.now() + 5000;
    const { error } = await clear_cart(user_id);
    if (error) console.warn('cart clear:', error.message);
  }

  function handle_location_confirm(loc: user_location) {
    set_location(loc);
    set_city(loc.city);
    set_saved_location(loc);
    set_selected_spot(resolve_spot(loc));
  }

  async function handle_gate_location_confirmed(loc: user_location) {
    handle_location_confirm(loc);
    set_address_confirmed(true);
    set_order_gate_open(false);
    const action = pending_action;
    set_pending_action(null);
    if (!action) return;

    if (action.type === 'add') {
      await execute_add(action.item, action.qty);
      set_drawer_open(false);
      return;
    }

    if (!has_profile_phone()) {
      set_phone_gate_open(true);
      return;
    }

    if (action.type === 'gift') {
      set_gift_open(true);
      return;
    }
    if (action.type === 'claim_gift') {
      if (claiming_gift) set_slot_cart_lines(slot_lines_from_gift(claiming_gift));
      set_pickup_picker_open(true);
      return;
    }

    open_pickup_picker();
  }

  function handle_phone_saved(phone: string) {
    set_phone_gate_open(false);
    set_user((prev) => (prev ? { ...prev, phone } : prev));
    const action = pending_action;
    set_pending_action(null);
    if (action?.type === 'gift') {
      set_gift_open(true);
      return;
    }
    if (action?.type === 'claim_gift') {
      if (claiming_gift) set_slot_cart_lines(slot_lines_from_gift(claiming_gift));
      set_pickup_picker_open(true);
      return;
    }
    open_pickup_picker();
  }

  function open_menu_item(item: menu_item, from_cart = false) {
    if (is_combo_item(item) && !is_admin_edit) {
      set_combo_edit_picks(undefined);
      set_combo_building(item);
      set_drawer_open(false);
      set_selected(null);
      return;
    }
    set_selected(item);
    set_product_from_cart(from_cart);
    set_drawer_open(true);
  }

  function handle_edit_line(line: cart_line, line_key?: string) {
    const key =
      line_key ||
      line.key ||
      `line-${line.item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    set_cart_lines((prev) => {
      let assigned = false;
      return prev.map((l, i) => {
        const k = cart_line_key(l, i);
        if (line.key && (l.key === line.key || k === line.key)) {
          return { ...l, key };
        }
        if (line_key && (k === line_key || l.key === line_key)) {
          return { ...l, key };
        }
        if (
          !line.key &&
          !line_key &&
          !assigned &&
          l.item.id === line.item.id &&
          (l.volume ?? '') === (line.volume ?? '') &&
          (l.topping ?? 0) === (line.topping ?? 0)
        ) {
          assigned = true;
          return { ...l, key };
        }
        return l;
      });
    });

    set_cart_open(false);

    if (is_combo_item(line.item)) {
      const by_name = new Map(menu.map((m) => [m.name, m]));
      const picks = (line.combo_picks ?? [])
        .map((name) => by_name.get(name))
        .filter((m): m is menu_item => Boolean(m));
      editing_line_key_ref.current = key;
      set_editing_line_key(key);
      set_combo_edit_picks(picks);
      set_combo_building(line.item);
      return;
    }

    set_selected(line.item);
    set_product_from_cart(true);
    editing_line_key_ref.current = key;
    set_editing_line_key(key);
    set_edit_initial({
      qty: line.quantity,
      volume: line.volume ?? first_volume_id(line.item),
      topping: line.topping ?? 0,
      temp: line.temp,
    });
    set_drawer_open(true);
  }

  function handle_open_from_cart(item: menu_item) {
    set_selected(item);
    set_product_from_cart(false);
    set_from_cart_upsell(true);
    editing_line_key_ref.current = null;
    set_editing_line_key(null);
    set_edit_initial({ qty: 1, volume: first_volume_id(item), topping: 0 });
    set_drawer_open(true);
  }

  function handle_product_close() {
    const reopen_cart = from_cart_upsell;
    set_drawer_open(false);
    set_product_from_cart(false);
    set_from_cart_upsell(false);
    editing_line_key_ref.current = null;
    set_editing_line_key(null);
    set_selected(null);
    if (reopen_cart) set_cart_open(true);
  }

  function handle_return_to_cart() {
    set_drawer_open(false);
    set_product_from_cart(false);
    set_from_cart_upsell(false);
    editing_line_key_ref.current = null;
    set_editing_line_key(null);
    set_selected(null);
    set_cart_open(true);
  }

  async function handle_checkout() {
    if (cart_lines.length === 0) return;

    if (as_gift) {
      begin_gift_flow(gift_items_from_lines(cart_lines), true);
      return;
    }

    if (demo_mode) {
      if (!is_logged_in && !user_id) {
        set_cart_open(false);
        redirect_to_login();
        return;
      }
      if (needs_checkout_gate()) {
        set_cart_open(false);
        open_order_gate({ type: 'checkout' });
        return;
      }
      open_pickup_picker();
      return;
    }

    if (!is_logged_in) {
      set_cart_open(false);
      redirect_to_login();
      return;
    }

    if (needs_checkout_gate()) {
      set_cart_open(false);
      open_order_gate({ type: 'checkout' });
      return;
    }

    if (!has_profile_phone()) {
      set_cart_open(false);
      set_phone_gate_open(true);
      return;
    }

    set_cart_open(false);
    open_pickup_picker();
  }

  function handle_order_gate_login() {
    set_order_gate_open(false);
    set_pending_action({ type: 'checkout' });
    redirect_to_login();
  }

  function handle_go_home() {
    set_active_category(null);
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function scroll_to_promos() {
    set_active_category(null);
    requestAnimationFrame(() => {
      const el = document.getElementById('promos');
      if (el) {
        const top = el.getBoundingClientRect().top + window.scrollY - 120;
        window.scrollTo({ top, behavior: 'smooth' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  function handle_sidebar_click(slide: sidebar_ad_slide) {
    if (slide.menu_id) {
      const item = menu.find((i) => i.id === slide.menu_id);
      if (item) {
        open_menu_item(item);
        return;
      }
    }
    if (slide.category) {
      set_active_category(slide.category);
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      return;
    }
    if (slide.link_url && slide.link_url !== '/') {
      router.push(slide.link_url);
    }
  }

  const is_frost_promo = (p: promo_banner) =>
    !is_promo_video_url(p.image_url) && /морозн|термометр/i.test(p.title);
  const is_combo_promo = (p: promo_banner) =>
    p.menu_id === 'combo-druzhba' || p.category === 'комбо' || /комбо|двойн|с друзьями/i.test(p.title);
  const is_creator_promo = (p: promo_banner) => p.id === 'promo-19' || /креатор/i.test(p.title);

  const story_promos = active_promos
    .filter((p) => !is_frost_promo(p) && !is_combo_promo(p))
    .map((p) => (is_creator_promo(p) ? { ...p, link_url: '/study/creator', cta_label: 'хочу работать' } : p));

  function handle_promo_click(promo: promo_banner) {
    if (is_frost_promo(promo)) {
      window.dispatchEvent(new Event('yoboba:open-thermometer'));
      return;
    }
    if (is_combo_promo(promo)) {
      perform_promo_action(promo);
      return;
    }
    const idx = story_promos.findIndex((p) => p.id === promo.id);
    set_story_index(idx >= 0 ? idx : 0);
  }

  function perform_promo_action(promo: promo_banner) {
    set_story_index(null);
    if (promo.menu_id) {
      const item = menu.find((i) => i.id === promo.menu_id);
      if (item) {
        open_menu_item(item);
        return;
      }
    }
    if (promo.category) {
      set_active_category(promo.category);
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      return;
    }
    if (promo.link_url && promo.link_url !== '/') {
      if (promo.link_url.startsWith('/')) {
        router.push(promo.link_url);
      } else {
        window.open(promo.link_url, '_blank', 'noopener,noreferrer');
      }
    }
  }

  function handle_login() {
    router.push('/login?returnUrl=/');
  }

  function handle_logout() {
    if (demo_mode) {
      clear_session().then(() => {
        set_user(null);
        set_user_id(null);
        set_bonus(0);
        remember_header_user(null);
        set_address_confirmed(false);
        set_cart_lines(load_guest_cart());
        if (admin_edit_mode) router.push('/admin/login');
      });
      return;
    }
    sign_out();
    set_user_id(null);
    set_is_anonymous(false);
    set_user(null);
    set_bonus(0);
    remember_header_user(null);
    set_address_confirmed(false);
    set_cart_lines(load_guest_cart());
  }

  function handle_admin_add_item(category: string) {
    const created: menu_item = {
      id: new_item_id(),
      name: 'новое блюдо',
      price: 0,
      image_url: null,
      category,
      categories: [category],
      is_available: true,
      recommendations: [],
      prep_minutes: 2,
    };
    upsert_menu_item(created);
    set_selected(created);
    set_drawer_open(true);
  }

  function handle_admin_delete_item(id: string) {
    delete_menu_item(id);
    if (selected?.id === id) {
      set_drawer_open(false);
      set_selected(null);
    }
  }

  function handle_admin_add_category() {
    const name = prompt('название новой категории');
    if (!name?.trim()) return;
    add_category(name.trim());
  }

  return (
    <div
      className="min-h-screen bg-page"
      style={{ '--site-header-h': `${header_h}px` } as React.CSSProperties}
    >
      {is_admin_edit &&
        createElement(
          AdminSpotProvider,
          null,
          createElement(AdminHeader, {
            actions: createElement(
              'span',
              { className: 'flex items-center gap-3' },
              createElement(
                'a',
                { href: '/', className: 'text-neutral-400 hover:text-neutral-700' },
                'на сайт'
              ),
              createElement(
                'button',
                {
                  type: 'button',
                  onClick: () => {
                    if (confirm('сбросить меню к дефолту?')) reset_menu_store();
                  },
                  className: 'text-neutral-400 hover:text-neutral-700',
                },
                'сброс'
              )
            ),
          })
        )}

      <div className="hidden min-[1024px]:block bg-page border-b border-surface/70">
        {createElement(TopBar, is_admin_edit ? {
          edit_mode: true,
          on_edit_link: set_editing_link,
          on_add_link: () =>
            set_editing_link({ id: '', label: 'новый раздел', href: '/', is_active: true }),
          on_edit_lang: () => {
            set_lang_draft(get_site_content_store().lang_link);
            set_editing_lang(true);
          },
        } : {})}
      </div>

      <div
        ref={header_ref}
        data-site-header
        className="sticky mobile-sticky-top z-40 bg-page"
      >
        {createElement(SiteHeader, {
          city,
          spot_address: selected_spot?.address,
          user_name: is_admin_edit ? 'админ' : user?.role === 'admin' ? null : user?.name,
          avatar_emoji: is_admin_edit ? '🛠️' : user?.avatar_emoji,
          avatar_bg: is_admin_edit ? null : user?.avatar_bg,
          avatar_url: is_admin_edit ? null : user?.avatar_url,
          user_id: user?.id,
          bonus,
          is_logged_in: is_admin_edit ? false : is_logged_in,
          show_admin: is_staff_admin,
          edit_mode: is_admin_edit,
          on_edit_logo: is_admin_edit ? () => set_editing_brand('logo') : undefined,
          on_edit_tagline: is_admin_edit ? () => set_editing_brand('tagline') : undefined,
          on_home: handle_go_home,
          spot: selected_spot,
          on_city_click: () => set_location_open(true),
          on_login: handle_login,
          on_logout: handle_logout,
          on_admin: () => router.push('/admin'),
        })}
      </div>

      {active_category === null &&
        createElement(PromoBanners, is_admin_edit ? {
          promos,
          on_promo_click: () => {},
          edit_mode: true,
          on_edit_promo: set_editing_promo,
          on_add_promo: () =>
            set_editing_promo({ id: '', title: 'новая акция', image_url: '', is_active: true }),
        } : {
          promos,
          on_promo_click: handle_promo_click,
        })}

      {!is_admin_edit && createElement(KimryThermometer)}

      {(() => {
        const coffee_items = menu.filter(
          (i) => i.is_available !== false && i.archived !== true && i.category === 'кофе и не бабл-ти'
        );
        const min_coffee_price = coffee_items.length
          ? Math.min(...coffee_items.map((i) => i.price))
          : 220;
        return (
          <div className="page-shell relative pb-3 min-[1024px]:pb-4">
            <button
              type="button"
              onClick={() => {
                set_active_category(null);
                requestAnimationFrame(() => {
                  const el = document.getElementById(`cat-${encodeURIComponent('кофе и не бабл-ти')}`);
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                });
              }}
              className="group relative flex w-full flex-col items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-r from-[#1c1310] via-[#32211a] to-[#1a110e] px-5 py-6 sm:py-8 text-center text-white shadow-[0_8px_22px_rgba(28,19,16,0.24)] ring-1 ring-white/10 transition-transform active:scale-[0.99]"
            >
              {brand_cfg.coffee_banner_bg && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={brand_cfg.coffee_banner_bg}
                    alt=""
                    style={{
                      objectPosition: `${brand_cfg.coffee_banner_pos_x ?? 50}% ${brand_cfg.coffee_banner_pos_y ?? 50}%`,
                      transform: `scale(${brand_cfg.coffee_banner_zoom ?? 1})`,
                      transformOrigin: `${brand_cfg.coffee_banner_pos_x ?? 50}% ${brand_cfg.coffee_banner_pos_y ?? 50}%`,
                    }}
                    className="pointer-events-none absolute inset-0 size-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-black/45" />
                </>
              )}
              <span
                style={{ fontFamily: '"Montserrat Alternates", var(--font-inter), system-ui, sans-serif' }}
                className="relative z-10 block text-[30px] sm:text-[44px] font-black leading-[1.05] tracking-[-0.02em]"
              >
                кофе от{' '}
                <span className="text-[#f5c77a] tabular-nums">{min_coffee_price} ₽</span>
              </span>
              <span className="relative z-10 mt-2 block text-[16px] sm:text-[22px] font-bold leading-tight text-white/85">
                и не только
              </span>
            </button>
            {is_admin_edit && (
              <EditPencil
                label="фон плашки про кофе"
                onClick={() => set_editing_coffee_banner(true)}
                className="absolute right-6 top-2.5 z-20"
              />
            )}
          </div>
        );
      })()}
      <div className={is_admin_edit ? undefined : 'hidden min-[1024px]:block'}>
        {createElement(NewsTicker, is_admin_edit ? {
          edit_mode: true,
          on_edit: () => {
            set_ticker_settings(get_news_ticker_settings());
            set_editing_ticker(true);
          },
        } : {})}
      </div>
      {!is_admin_edit && gift_pick_mode ? (
        <div className="page-shell pb-3 min-[1024px]:pb-4">
          <div className="rounded-[12px] bg-[#ffe14d] px-4 py-3 text-sm font-medium text-neutral-900">
            положите напиток в корзину и отметьте «это подарок»
          </div>
        </div>
      ) : null}
      {!is_admin_edit &&
        createElement(gift_inbox_banner, {
          gifts: inbox_gifts,
          on_claim: start_claim_gift,
        })}

      <section className="menu-sheet">
        <div ref={nav_ref} className="menu-sheet-head">
          <div className="menu-sheet-nav-box">
            {createElement(CategoryNav, is_admin_edit ? {
              categories,
              active: active_category,
              cart_count: 0,
              cart_total: 0,
              on_change: set_active_category,
              on_cart_click: () => {},
              edit_mode: true,
              on_edit_category: set_editing_category,
              on_add_category: handle_admin_add_category,
            } : {
              categories,
              active: active_category,
              cart_count,
              cart_total,
              items: menu,
              on_change: set_active_category,
              on_cart_click: () => set_cart_open(true),
              on_item_click: (item: menu_item) => {
                editing_line_key_ref.current = null;
                set_editing_line_key(null);
                set_edit_initial({ qty: 1, volume: first_volume_id(item), topping: 0 });
                open_menu_item(item);
              },
            })}
          </div>
        </div>

        <main className={`menu-sheet-main py-5 sm:py-6 ${cart_count > 0 ? 'pb-[calc(8rem+var(--safe-bottom))]' : 'pb-[calc(7rem+var(--safe-bottom))]'} sm:pb-28`}>
            <div className="page-shell min-[1024px]:flex min-[1024px]:gap-6 min-[1024px]:pr-1">
              <div className="min-w-0 min-[1024px]:flex-[4]">
              {is_admin_edit
                ? createElement(MenuGridAdmin, {
                    items: menu,
                    categories,
                    active_category: active_category ?? undefined,
                    on_item_click: (item) => {
                      set_selected(item);
                      set_product_from_cart(false);
                      set_drawer_open(true);
                    },
                    on_update_item: upsert_menu_item,
                    on_add_item: handle_admin_add_item,
                    on_delete_item: handle_admin_delete_item,
                  })
                : createElement(MenuGrid, {
                    items: menu,
                    categories,
                    active_category: active_category ?? undefined,
                    promos,
                    inline_promos: true,
                    student_verified,
                    on_promo_click: handle_promo_click,
                    on_item_click: (item: menu_item) => {
                      open_menu_item(item);
                    },
                    on_quick_add: (item: menu_item) => {
                      if (is_combo_item(item)) {
                        open_menu_item(item);
                        return;
                      }
                      void handle_add(item, 1);
                    },
                  })}
            </div>
            <aside
              className="sticky-ad-slide hidden min-[1024px]:block min-w-[200px] max-w-[280px] min-[1024px]:flex-[1.2] shrink-0 sticky z-10 self-start"
              style={{
                top: header_h + nav_h + sticky_ad_gap,
                marginTop: active_category === null ? desktop_category_heading_offset : 0,
              }}
            >
              {createElement(SidebarAd, is_admin_edit ? {
                slides: sidebar_slides,
                on_slide_click: () => {},
                edit_mode: true,
                on_edit_slide: set_editing_slide,
                on_add_slide: () =>
                  set_editing_slide({ id: '', title: 'новый баннер', image_url: '', is_active: true }),
              } : {
                slides: sidebar_slides,
                interval_ms: sidebar_interval_ms,
                on_slide_click: handle_sidebar_click,
              })}
            </aside>
            </div>
          </main>
      </section>

      {!is_admin_edit ? <SiteFooter /> : null}

      {is_admin_edit
        ? createElement(ProductDrawerAdmin, {
            item: selected,
            open: drawer_open,
            on_close: handle_product_close,
            on_save: upsert_menu_item,
            on_delete: handle_admin_delete_item,
          })
        : createElement(ProductDrawer, {
            item: selected,
            all_items: menu,
            open: drawer_open,
            on_close: handle_product_close,
            on_add: handle_add,
            edit_mode: product_from_cart,
            editing_line_key: editing_line_key,
            initial_qty: edit_initial.qty,
            initial_volume: edit_initial.volume,
            initial_topping: edit_initial.topping,
            initial_temp: edit_initial.temp,
            return_to_cart: product_from_cart,
            on_return_to_cart: handle_return_to_cart,
            skip_fly: from_cart_upsell,
            student_verified,
          })}

      {!is_admin_edit &&
        createElement(ComboBuilder, {
          combo: combo_building,
          all_items: menu,
          open: Boolean(combo_building),
          initial_picks: combo_edit_picks,
          on_close: () => {
            set_combo_building(null);
            set_combo_edit_picks(undefined);
            if (editing_line_key) {
              editing_line_key_ref.current = null;
              set_editing_line_key(null);
              set_cart_open(true);
            }
          },
          student_verified,
          on_confirm: (combo, picks) => {
            const replace_key = editing_line_key || undefined;
            void handle_add(combo, 1, {
              combo_picks: picks.map((p) => p.name),
              combo_components: build_combo_components(combo, picks, menu),
              ...(replace_key ? { replace_key } : {}),
            });
            set_combo_building(null);
            set_combo_edit_picks(undefined);
            editing_line_key_ref.current = null;
            set_editing_line_key(null);
            set_cart_open(true);
          },
        })}

      {!is_admin_edit && createElement(CartDrawer, {
        open: cart_open,
        lines: cart_lines,
        all_items: menu,
        bonus,
        redeem_bonus,
        on_redeem_bonus_change: set_redeem_bonus,
        on_close: () => set_cart_open(false),
        on_update_qty: handle_update_qty,
        on_remove: handle_remove,
        on_add: handle_add,
        on_open_item: handle_open_from_cart,
        on_edit: handle_edit_line,
        on_checkout: handle_checkout,
        on_clear: handle_clear_cart,
        pickup_spot: selected_spot,
        on_pickup_change: () => set_location_open(true),
        as_gift,
        student_verified,
        on_as_gift_change: (value: boolean) => {
          set_as_gift(value);
          if (value) set_redeem_bonus(false);
        },
      })}

      {!is_admin_edit &&
        createElement(pickup_code_fab, {
          on_click: () => set_pickup_code_open(true),
          hidden: cart_open || drawer_open || pickup_code_open || gift_open,
        })}

      {!is_admin_edit &&
        createElement(cart_fab, {
          count: cart_count,
          total: cart_total,
          on_click: () => set_cart_open(true),
          hidden: cart_open || drawer_open || pickup_code_open,
        })}

      {!is_admin_edit &&
        createElement(PickupCodeSheet, {
          open: pickup_code_open,
          is_logged_in,
          demo_mode,
          user_id: user_id || user?.id || null,
          user_name: user?.name || null,
          user_phone: user?.phone || null,
          bonus,
          on_close: () => set_pickup_code_open(false),
          on_need_login: () => {
            set_pickup_code_open(false);
            handle_login();
          },
        })}

      {!is_admin_edit && story_index !== null &&
        createElement(PromoStoryViewer, {
          promos: story_promos,
          start_index: story_index,
          open: true,
          on_close: () => set_story_index(null),
          on_action: perform_promo_action,
        })}

      {is_admin_edit && createElement(NewsTickerEditSheet, {
        open: editing_ticker,
        settings: ticker_settings,
        on_close: () => {
          set_editing_ticker(false);
          set_ticker_settings(null);
        },
        on_save: (settings) => {
          save_news_ticker_settings(settings);
          set_ticker_settings(settings);
        },
      })}

      {is_admin_edit && createElement(PromoEditSheet, {
        promo: editing_promo,
        categories,
        on_close: () => set_editing_promo(null),
        on_save: (promo, page) => {
          upsert_promo({ ...promo, id: promo.id || new_promo_id() });
          if (page) upsert_page(page);
        },
        on_delete: delete_promo,
      })}

      {is_admin_edit && createElement(SidebarEditSheet, {
        slide: editing_slide,
        categories,
        on_close: () => set_editing_slide(null),
        on_save: (slide) => {
          upsert_sidebar_slide({ ...slide, id: slide.id || new_sidebar_slide_id() });
        },
        on_delete: delete_sidebar_slide,
      })}

      {is_admin_edit && createElement(TopBarEditSheet, {
        link: editing_link,
        on_close: () => set_editing_link(null),
        on_save: (link, page) => {
          upsert_top_bar_link({ ...link, id: link.id || new_top_bar_link_id() });
          if (page) upsert_page(page);
        },
        on_delete: delete_top_bar_link,
      })}

      {is_admin_edit && createElement(CategoryEditSheet, {
        category: editing_category,
        item_count: editing_category
          ? menu.filter((i) => item_in_category(i, editing_category)).length
          : 0,
        on_close: () => set_editing_category(null),
        on_rename: (old_name, new_name) => {
          rename_category(old_name, new_name);
          if (active_category === old_name) set_active_category(new_name.trim().toLowerCase());
        },
        on_delete: (name) => {
          delete_category(name);
          if (active_category === name) set_active_category(null);
        },
      })}

      {is_admin_edit && createElement(BrandEditSheet, {
        open: editing_brand !== false,
        focus: editing_brand === false ? 'all' : editing_brand,
        on_close: () => set_editing_brand(false),
        on_save: save_brand_settings,
      })}

      {is_admin_edit && createElement(CoffeeBannerEditSheet, {
        open: editing_coffee_banner,
        brand: brand_cfg,
        min_coffee_price: (() => {
          const prices = menu
            .filter((i) => i.is_available && item_in_category(i, 'кофе и не бабл-ти'))
            .map((i) => i.price);
          return prices.length > 0 ? Math.min(...prices) : 220;
        })(),
        on_close: () => set_editing_coffee_banner(false),
        on_save: (next) => {
          save_brand_settings(next);
          set_brand_cfg(next);
        },
      })}

      {is_admin_edit && createElement(
        admin_sheet,
        { open: editing_lang, title: 'кнопка «язык»', on_close: () => set_editing_lang(false) },
        (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              set_lang_link(lang_draft);
              set_editing_lang(false);
            }}
            className="space-y-3"
          >
            <input
              value={lang_draft.label}
              onChange={(e) => set_lang_draft({ ...lang_draft, label: e.target.value })}
              placeholder="подпись"
              className="w-full rounded-xl border border-surface px-3 py-2 text-sm"
              required
            />
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => set_editing_lang(false)}
                className="flex-1 rounded-pill border border-surface py-2.5 text-sm"
              >
                отмена
              </button>
              <button
                type="submit"
                className="flex-1 rounded-pill bg-accent text-accent-foreground py-2.5 text-sm font-medium"
              >
                сохранить
              </button>
            </div>
          </form>
        )
      )}

      {!is_admin_edit && createElement(OrderGateModal, {
        open: order_gate_open,
        store_city: city,
        saved_location,
        on_close: () => {
          set_order_gate_open(false);
          set_pending_action(null);
        },
        on_location_confirmed: handle_gate_location_confirmed,
        on_login: handle_order_gate_login,
      })}

      {!is_admin_edit && createElement(GiftSheet, {
        open: gift_open,
        items: gift_items,
        actor: gift_actor_from_user(),
        on_close: () => set_gift_open(false),
        on_need_login: () => {
          set_gift_open(false);
          const return_url = gift_from_cart ? '/?cart=1&as_gift=1' : '/?gift=1';
          router.push(`/login?returnUrl=${encodeURIComponent(return_url)}`);
        },
        on_done: (gift) => {
          set_gift_open(false);
          set_gift_pick_mode(false);
          set_as_gift(false);
          if (gift_from_cart) {
            set_cart_lines([]);
            save_guest_cart([]);
          }
          set_order_toast(
            gift.status === 'paid' ? 'подарок отправлен' : 'подарок создан — завершите оплату'
          );
          window.setTimeout(() => set_order_toast(''), 4500);
        },
      })}

      {!is_admin_edit && createElement(PhoneGateModal, {
        open: phone_gate_open,
        on_close: () => set_phone_gate_open(false),
        on_saved: handle_phone_saved,
      })}

      {!is_admin_edit && createElement(PickupSlotPicker, {
        open: pickup_picker_open,
        cart_lines: slot_cart_lines,
        on_close: () => {
          set_pickup_picker_open(false);
          set_claiming_gift(null);
        },
        on_confirm: handle_pickup_confirm,
      })}

      {!is_admin_edit && createElement(location_modal, {
        open: location_open,
        on_close: () => set_location_open(false),
        on_confirm: handle_location_confirm,
      })}

      {order_toast && (
        <div className="fixed bottom-[calc(1.5rem+var(--safe-bottom))] left-1/2 -translate-x-1/2 z-[70] px-5 py-3 rounded-2xl bg-neutral-900 text-white text-sm shadow-lg min-[1024px]:bottom-6">
          {order_toast}
        </div>
      )}

      {order_error && (
        <div className="fixed bottom-[calc(1.5rem+var(--safe-bottom))] left-1/2 -translate-x-1/2 z-[70] px-5 py-3 rounded-2xl bg-red-600 text-white text-sm shadow-lg min-[1024px]:bottom-6 max-w-[90vw] text-center">
          {order_error}
        </div>
      )}
    </div>
  );
}
