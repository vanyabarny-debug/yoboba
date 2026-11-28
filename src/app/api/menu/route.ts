import { NextResponse } from 'next/server';
import { upgrade_menu_store } from '@/lib/menu-store';
import { read_published_menu } from '@/lib/menu-catalog-server';
import { read_finance_state } from '@/lib/finance/finance-server';
import { with_recipe_compositions } from '@/lib/finance/menu-composition';

export const dynamic = 'force-dynamic';

/** только чтение: запись на каждый просмотр затирала свежие правки админки устаревшим снимком */
export async function GET() {
  const store = upgrade_menu_store(await read_published_menu());
  try {
    store.items = with_recipe_compositions(store.items, await read_finance_state());
  } catch {
    /* меню остаётся как опубликовано, если склад не прочитался */
  }
  return NextResponse.json(
    { store },
    { headers: { 'cache-control': 'private, no-store, max-age=0' } }
  );
}
