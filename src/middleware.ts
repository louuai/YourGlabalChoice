import { NextResponse, type NextRequest } from 'next/server';
import createIntlMiddleware from 'next-intl/middleware';
import { routing, locales } from '@/i18n/routing';
import { updateSession } from '@/lib/supabase/middleware';
import { authOnlyPrefixes, protectedPrefixes, routeRoles, routes } from '@/config/routes';
import type { UserRole } from '@/types';
// Deliberately NOT '@/lib/data': that barrel imports the mock repositories at
// module scope, which would put the whole data layer — and its Node built-ins
// — into this Edge bundle. './env' is the runtime-agnostic flag alone.
import { usingMockData } from '@/lib/data/env';

const intlMiddleware = createIntlMiddleware(routing);

/**
 * MIDDLEWARE
 *
 * Three jobs, in order: negotiate locale, refresh the Supabase session, then
 * gate protected routes.
 *
 * WHAT THIS IS AND IS NOT
 * Middleware is a user-experience layer. It sends an unauthenticated visitor
 * to sign-in instead of letting them load a dashboard shell that will fail to
 * fetch anything. It is NOT the security boundary — it runs before the page,
 * can be bypassed by anyone calling the database directly, and cannot protect
 * a Server Action at all.
 *
 * The actual boundaries are, in order of authority:
 *   1. RLS in PostgreSQL — the only one an attacker cannot route around
 *   2. server-side guards in lib/auth/guards.ts — for pages and actions
 *   3. this file — so the right thing happens in a browser
 *
 * Role checks here read the role that `updateSession` resolved from
 * `public.profiles`, not from a cookie or a JWT claim the client could forge.
 */
function stripLocale(pathname: string) {
  const segments = pathname.split('/');
  const maybeLocale = segments[1];
  if (maybeLocale && (locales as readonly string[]).includes(maybeLocale)) {
    return `/${segments.slice(2).join('/')}`.replace(/\/$/, '') || '/';
  }
  return pathname;
}

export async function middleware(request: NextRequest) {
  // 1. Locale negotiation first — it may rewrite or redirect.
  const intlResponse = intlMiddleware(request);

  // 2. Refresh the session onto that same response object, and resolve the
  //    caller's authoritative role. Returning a different response would drop
  //    the refreshed auth cookies.
  const { user, role } = await updateSession(request, intlResponse as NextResponse);

  // Development only: with mock repositories active there is no auth server to
  // sign in against, so route gating would make the dashboards unreachable.
  // `usingMockData` is false whenever Supabase is configured, so this cannot
  // apply to a deployed environment. Guards still run and still resolve a
  // session — see src/lib/auth/dev-session.ts.
  if (usingMockData) return intlResponse;

  const path = stripLocale(request.nextUrl.pathname);
  const isProtected = protectedPrefixes.some((p) => path === p || path.startsWith(`${p}/`));
  const isAuthOnly = authOnlyPrefixes.some((p) => path === p || path.startsWith(`${p}/`));

  // 3a. Unauthenticated traffic to a protected area -> sign in.
  if (isProtected && !user) {
    const url = request.nextUrl.clone();
    url.pathname = routes.login;
    url.searchParams.set('redirectTo', request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  // 3b. Authenticated but wrong role -> their own home, not the login form
  //     they have already completed.
  if (isProtected && user) {
    const section = Object.keys(routeRoles).find(
      (prefix) => path === prefix || path.startsWith(`${prefix}/`),
    ) as keyof typeof routeRoles | undefined;

    // Widened deliberately: indexing by a union key gives a union of tuples,
    // and `.includes()` would narrow its argument to `never`.
    const allowed: readonly UserRole[] = section ? routeRoles[section] : [];

    if (section && (!role || !allowed.includes(role))) {
      const url = request.nextUrl.clone();
      url.pathname = role === 'admin' ? routes.admin.root
        : role === 'partner' ? routes.partner.root
        : routes.home;
      url.search = '';
      return NextResponse.redirect(url);
    }
  }

  // 3c. Already signed in, visiting sign-in/register -> their dashboard.
  if (isAuthOnly && user) {
    const url = request.nextUrl.clone();
    url.pathname = role === 'admin' ? routes.admin.root
      : role === 'partner' ? routes.partner.root
      : routes.home;
    url.search = '';
    return NextResponse.redirect(url);
  }

  return intlResponse;
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
