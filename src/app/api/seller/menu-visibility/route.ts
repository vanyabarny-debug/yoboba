import { NextResponse } from 'next/server';
import { staff_actor } from '@/lib/staff-actor';
import { current_seller_access } from '@/lib/seller-access-server';
import { read_published_menu, write_published_menu } from '@/lib/menu-catalog-server';
import { store_version, upgrade_menu_store } from '@/lib/menu-store';
import {
  cashier_menu_items,
  cashier_menu_row,
  is_menu_hide_reason,
} from '@/lib/menu-visibility';

export const dynamic = 'force-dynamic';

async function catalog() {
  return upgrade_menu_store(await read_published_menu());
}

function payload(store: ReturnType<typeof upgrade_menu_store>) {
  const items = cashier_menu_items(store.items)
    .map(cashier_menu_row)
    .sort((a, b) => {
      const cat = a.category.localeCompare(b.category, 'ru');
      return cat || a.name.localeCompare(b.name, 'ru');
    });
  return { items, categories: store.categories, store };
}

export async function GET() {
  const access = await current_seller_access();
  if (!access?.stock) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }
  return NextResponse.json(payload(await catalog()), {
    headers: { 'cache-control': 'private, no-store, max-age=0' },
  });
}

export async function POST(request: Request) {
  const access = await current_seller_access();
  if (!access?.stock) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }
  const actor = await staff_actor();
  if (!actor) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'некорректный json' }, { status: 400 });
  }

  const row = body as { id?: unknown; visible?: unknown; reason?: unknown; note?: unknown };
  const id = typeof row.id === 'string' ? row.id.trim() : '';
  if (!id) return NextResponse.json({ error: 'нет позиции' }, { status: 400 });

  const store = await catalog();
  const item = cashier_menu_items(store.items).find((entry) => entry.id === id);
  if (!item) {
    return NextResponse.json({ error: 'позицию нельзя менять с кассы' }, { status: 404 });
  }

  const visible = row.visible !== false;
  if (!visible) {
    const reason = typeof row.reason === 'string' ? row.reason.trim() : '';
    if (!is_menu_hide_reason(reason)) {
      return NextResponse.json({ error: 'укажи причину' }, { status: 400 });
    }
    const note = typeof row.note === 'string' ? row.note.trim() : '';
    if (reason === 'other' && note.length < 2) {
      return NextResponse.json({ error: 'напиши, что случилось' }, { status: 400 });
    }
    const next = {
      ...item,
      is_available: false,
      archived: false,
      hidden_reason: reason,
      hidden_note: reason === 'other' ? note : note || null,
      hidden_at: new Date().toISOString(),
      hidden_by: actor.name,
    };
    await write_published_menu(
      { ...store, version: store_version, items: [next] },
      { partial: true }
    );
  } else {
    const next = {
      ...item,
      is_available: true,
      archived: false,
      hidden_reason: null,
      hidden_note: null,
      hidden_at: null,
      hidden_by: null,
    };
    await write_published_menu(
      { ...store, version: store_version, items: [next] },
      { partial: true }
    );
  }

  return NextResponse.json(payload(await catalog()));
}
