import { NextResponse } from 'next/server';
import { content_actor } from '@/lib/content-plan-server';
import { read_json_store, write_json_store } from '@/lib/data-store';
import { clean_layout, empty_layout, type board_layout } from '@/lib/studio/menu-layout';

const store_key = 'menu-board-layout';

async function can_access() {
  return Boolean(await content_actor());
}

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await can_access())) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }
  const layout = await read_json_store<board_layout>(store_key, empty_layout);
  return NextResponse.json({ layout: clean_layout(layout) });
}

export async function PUT(request: Request) {
  if (!(await can_access())) {
    return NextResponse.json({ error: 'доступ запрещён' }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { layout?: unknown } | null;
  const layout = clean_layout(body?.layout);
  await write_json_store(store_key, layout);
  return NextResponse.json({ layout });
}
