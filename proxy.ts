import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { AUTO_COOKIE, langFromAcceptLanguage, langFromCountry } from './lib/i18n/core';

// Pages des invités : pas de session à vérifier, seulement la langue devinée (navigateur, puis pays)
const GUEST_PATHS = ['/rsvp', '/guestbook', '/merci', '/accueil', '/photos', '/mariage'];

function withAutoLang(request: NextRequest, response: NextResponse) {
  if (request.cookies.has(AUTO_COOKIE)) return response;
  const lang = langFromAcceptLanguage(request.headers.get('accept-language'))
    ?? langFromCountry(request.headers.get('x-vercel-ip-country'))
    ?? 'fr';
  response.cookies.set(AUTO_COOKIE, lang, { path: '/', maxAge: 60 * 60 * 24 * 30, sameSite: 'lax' });
  return response;
}

// Protège l'espace des mariés côté serveur et rafraîchit la session Supabase.
export async function proxy(request: NextRequest) {
  if (GUEST_PATHS.some((p) => request.nextUrl.pathname === p || request.nextUrl.pathname.startsWith(`${p}/`))) {
    return withAutoLang(request, NextResponse.next({ request }));
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  // getUser() valide le jeton auprès de Supabase (contrairement à getSession())
  const { data: { user } } = await supabase.auth.getUser();
  const { pathname, search } = request.nextUrl;

  if (!user && (pathname.startsWith('/dashboard') || pathname.startsWith('/admin'))) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  if (user && (pathname === '/login' || pathname === '/register')) {
    const url = request.nextUrl.clone();
    url.pathname = '/dashboard';
    url.search = '';
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    '/dashboard/:path*', '/admin/:path*', '/admin', '/login', '/register',
    '/rsvp/:path*', '/guestbook', '/merci/:path*', '/accueil', '/photos', '/mariage/:path*',
  ],
};
