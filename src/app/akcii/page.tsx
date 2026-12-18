import { createElement } from 'react';
import AkciiPage from '@/components/akcii-page';
import { read_published_catalog } from '@/lib/published-catalog';
import { resolve_promo_store, type promo_store } from '@/lib/promo-store';

export const dynamic = 'force-dynamic';

export default async function akcii_page() {
  const published = await read_published_catalog<promo_store>('promos').catch(() => null);
  return createElement(AkciiPage, { initial_promos: resolve_promo_store(published).promos });
}
