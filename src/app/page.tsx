import { createElement, Suspense } from 'react';
import { create_server_client } from '@/lib/supabase/server';
import { is_supabase_configured } from '@/lib/supabase/config';
import { demo_stories } from '@/lib/demo-data';
import {
  apply_menu_item_badges,
  default_menu_items,
  upgrade_menu_store,
} from '@/lib/menu-store';
import { read_published_menu } from '@/lib/menu-catalog-server';
import { read_finance_state } from '@/lib/finance/finance-server';
import { with_recipe_compositions } from '@/lib/finance/menu-composition';
import { resolve_promo_store, type promo_store } from '@/lib/promo-store';
import { read_published_catalog } from '@/lib/published-catalog';
import {
  default_sidebar_interval_ms,
  default_sidebar_slides,
} from '@/lib/sidebar-ad-store';
import HomeClient from '@/components/home-client';
import { HomeSkeleton } from '@/components/page-skeleton';
import type { story } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function resolve_live_menu() {
  const stored = await read_published_menu();
  const store = upgrade_menu_store(stored);
  try {
    store.items = with_recipe_compositions(store.items, await read_finance_state());
  } catch {
    /* без склада остаётся опубликованный состав */
  }
  return {
    items: apply_menu_item_badges(store.items),
    categories: store.categories,
    demo_mode: !stored?.items?.length,
  };
}

export default async function home_page() {
  const live = await resolve_live_menu();
  const published_promos = await read_published_catalog<promo_store>('promos').catch(() => null);
  const promos = resolve_promo_store(published_promos).promos;

  if (!is_supabase_configured()) {
    return createElement(
      Suspense,
      { fallback: <HomeSkeleton /> },
      createElement(HomeClient, {
        initial_menu: live.items,
        initial_categories: live.categories,
        initial_promos: promos,
        initial_sidebar_slides: default_sidebar_slides,
        initial_sidebar_interval_ms: default_sidebar_interval_ms,
        initial_stories: demo_stories,
        demo_mode: live.demo_mode,
      })
    );
  }

  let stories: story[] = [];
  try {
    const supabase = await create_server_client();
    const { data } = await supabase
      .from('stories')
      .select('*')
      .gt('active_until', new Date().toISOString())
      .order('active_until', { ascending: false });
    stories = (data as story[]) || [];
  } catch (e) {
    console.error('stories fetch failed', e instanceof Error ? e.message : e);
  }

  return createElement(
    Suspense,
    { fallback: <HomeSkeleton /> },
    createElement(HomeClient, {
      initial_menu: live.items.length ? live.items : apply_menu_item_badges(default_menu_items),
      initial_categories: live.categories,
      initial_promos: promos,
      initial_stories: stories,
      demo_mode: false,
    })
  );
}
