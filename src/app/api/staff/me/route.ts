import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { is_supabase_configured } from '@/lib/supabase/config';
import { find_staff_for_profile, staff_home_path, staff_mark_of } from '@/lib/staff-link-server';
import { apply_staff_cookies } from '@/lib/staff-session';

export const dynamic = 'force-dynamic';

async function account_staff(request: NextRequest) {
  if (!is_supabase_configured()) return null;
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll() {
          // не пишем JWT обратно — nginx режет большой Set-Cookie
        },
      },
    }
  );
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const phone = (user.phone || (user.user_metadata as { phone?: string } | undefined)?.phone || '') as string;
  return find_staff_for_profile({ user_id: user.id, phone });
}

/** аккаунт гостя принадлежит сотруднику? — для входа в рабочую из профиля */
export async function GET(request: NextRequest) {
  const row = await account_staff(request).catch(() => null);
  if (!row) return NextResponse.json({ staff: null });
  return NextResponse.json({ staff: { ...staff_mark_of(row), home: staff_home_path(row) } });
}

/** вход в рабочую без пароля: доказательство — сессия аккаунта (VK / телефон) */
export async function POST(request: NextRequest) {
  const row = await account_staff(request).catch(() => null);
  if (!row) return NextResponse.json({ error: 'аккаунт не привязан к сотруднику' }, { status: 403 });
  const res = NextResponse.json({
    ok: true,
    home: staff_home_path(row),
    seller_id: row.id,
    name: row.name,
    spot_ids: row.spot_ids ?? [],
  });
  if (!(await apply_staff_cookies(res, { role: 'seller', seller_id: row.id, name: row.name }))) {
    return NextResponse.json({ error: 'вход временно недоступен' }, { status: 500 });
  }
  return res;
}
