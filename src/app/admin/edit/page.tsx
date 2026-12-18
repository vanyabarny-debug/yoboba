import { createElement, Suspense } from 'react';
import HomeClient from '@/components/home-client';
import { HomeSkeleton } from '@/components/page-skeleton';
import { default_categories, apply_menu_item_badges, default_menu_items } from '@/lib/menu-store';
import { resolve_promo_store, type promo_store } from '@/lib/promo-store';
import { read_published_catalog } from '@/lib/published-catalog';
import {
  default_sidebar_interval_ms,
  default_sidebar_slides,
} from '@/lib/sidebar-ad-store';
import { demo_stories } from '@/lib/demo-data';

export const dynamic = 'force-dynamic';

export default async function admin_edit_page() {
  const published = await read_published_catalog<promo_store>('promos').catch(() => null);
  return createElement(
    Suspense,
    { fallback: <HomeSkeleton /> },
    createElement(HomeClient, {
      initial_menu: apply_menu_item_badges(default_menu_items),
      initial_categories: default_categories,
      initial_promos: resolve_promo_store(published).promos,
      initial_sidebar_slides: default_sidebar_slides,
      initial_sidebar_interval_ms: default_sidebar_interval_ms,
      initial_stories: demo_stories,
      demo_mode: true,
      admin_edit_mode: true,
    })
  );
}
