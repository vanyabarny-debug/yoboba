import { NextResponse, type NextRequest } from 'next/server';
import { update_session } from '@/lib/supabase/middleware';
import { createServerClient } from '@supabase/ssr';
import { session_cookie } from '@/lib/session';
import { bind_staff_request } from '@/lib/staff-session';

function is_supabase_live() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  return Boolean(url && key && !url.includes('your-project'));
}

function staff_cookie_allows(path: string, role: string | undefined) {
  if (!role) return false;
  if (path.startsWith('/admin') && path !== '/admin/login') return role === 'admin';
  if (path.startsWith('/seller')) return ['seller', 'admin'].includes(role);
  if (path.startsWith('/barista')) return ['barista', 'admin'].includes(role);
  return false;
}

function copy_cookies(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie.name, cookie.value);
  });
}

function canonical_host_redirect(request: NextRequest): NextResponse | null {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (!configured) return null;
  try {
    const site = new URL(configured);
    if (site.hostname === 'localhost' || site.hostname === '127.0.0.1') return null;
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
    if (!host) return null;
    const hostname = host.split(':')[0]?.toLowerCase();
    if (!hostname || hostname === site.hostname.toLowerCase()) return null;
    // www.yomoyo.su → yomoyo.su (и любые лишние хосты → канон), иначе VK cookies/origin ломаются
    const url = request.nextUrl.clone();
    url.protocol = site.protocol;
    url.host = site.host;
    return NextResponse.redirect(url, 308);
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest) {
  await bind_staff_request(request.cookies);

  const path = request.nextUrl.pathname;
  const code = request.nextUrl.searchParams.get('code');
  const token_hash = request.nextUrl.searchParams.get('token_hash');

  const host_redirect = canonical_host_redirect(request);
  if (host_redirect) return host_redirect;

  // email/magiclink → /auth/callback; VK OAuth держит свой PKCE в cookies
  // на /auth/vk/callback — не перехватывать, иначе Supabase ищет чужой verifier
  // /api/* тоже не трогаем: касса ищет гостя по ?code= (код выдачи), это не OAuth
  const is_vk_oauth =
    path.startsWith('/auth/vk/') || path.startsWith('/api/auth/vk');
  if (
    (code || token_hash) &&
    path !== '/auth/callback' &&
    !is_vk_oauth &&
    !path.startsWith('/api/')
  ) {
    const url = request.nextUrl.clone();
    url.pathname = '/auth/callback';
    return NextResponse.redirect(url);
  }

  if (is_vk_oauth) {
    return NextResponse.next({ request });
  }

  // yoSquad PWA: start_url = /?app=squad (корень), иначе iOS показывает адресную строку
  // при переходе с /admin/login → /seller
  if (path === '/' && request.nextUrl.searchParams.get('app') === 'squad') {
    const role = request.cookies.get(session_cookie)?.value;
    const target =
      role === 'seller' || role === 'barista'
        ? '/seller'
        : role === 'admin'
          ? '/admin'
          : '/admin/login';
    return NextResponse.redirect(new URL(target, request.url));
  }

  if (path === '/' && request.nextUrl.searchParams.get('app') === 'study') {
    return NextResponse.redirect(new URL('/study', request.url));
  }

  const is_brandbook_asset =
    path === '/admin/designer/index.html' || path.startsWith('/admin/designer/assets/');
  const is_admin_route = path.startsWith('/admin') && !is_brandbook_asset;
  const is_barista_route = path.startsWith('/barista');
  const is_seller_route = path.startsWith('/seller');
  const is_staff_area = is_admin_route || is_barista_route || is_seller_route;
  const is_staff_login = path === '/admin/login';

  const session_response = await update_session(request);

  if (!is_staff_area || is_staff_login) {
    return session_response;
  }

  const cookie_role = request.cookies.get(session_cookie)?.value;

  if (staff_cookie_allows(path, cookie_role)) {
    return session_response;
  }

  if (!is_supabase_live()) {
    const redirect = NextResponse.redirect(new URL('/admin/login', request.url));
    copy_cookies(session_response, redirect);
    return redirect;
  }

  try {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll() {},
        },
      }
    );

    const user_result = await Promise.race([
      supabase.auth.getUser(),
      new Promise<{ data: { user: null } }>((resolve) =>
        setTimeout(() => resolve({ data: { user: null } }), 1500)
      ),
    ]);
    const user = user_result.data.user;
    if (!user) {
      const redirect = NextResponse.redirect(new URL('/admin/login', request.url));
      copy_cookies(session_response, redirect);
      return redirect;
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (is_admin_route && profile?.role !== 'admin') {
      const redirect = NextResponse.redirect(new URL('/', request.url));
      copy_cookies(session_response, redirect);
      return redirect;
    }

    if (is_barista_route && !['barista', 'admin'].includes(profile?.role || '')) {
      const redirect = NextResponse.redirect(new URL('/', request.url));
      copy_cookies(session_response, redirect);
      return redirect;
    }

    if (is_seller_route && !['seller', 'admin'].includes(profile?.role || '')) {
      const redirect = NextResponse.redirect(new URL('/', request.url));
      copy_cookies(session_response, redirect);
      return redirect;
    }
  } catch {
    const redirect = NextResponse.redirect(new URL('/admin/login', request.url));
    copy_cookies(session_response, redirect);
    return redirect;
  }

  return session_response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
