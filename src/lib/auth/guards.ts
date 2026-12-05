import 'server-only';

import { redirect } from '@/i18n/navigation';
import { getSessionUser } from '@/lib/supabase/queries';
import { getDevSession, getDevSessionForRequest } from './dev-session';
import { routes } from '@/config/routes';
import type { SessionUser, UserRole } from '@/types';

/**
 * SERVER-SIDE AUTHORIZATION GUARDS
 *
 * `import 'server-only'` at the top is load-bearing: it makes the build fail
 * if any of this is ever pulled into a Client Component, where it would run
 * with no real session and could be trivially bypassed.
 *
 * These guards are the *second* layer, not the only one. Middleware redirects
 * unauthenticated traffic for a good user experience; these enforce the rule
 * for anything that actually touches data; and RLS enforces it a third time
 * in the database, where an attacker calling PostgREST directly still lands.
 *
 * A guard that only redirected would not be enough for Server Actions, which
 * have no page to redirect from — so each one also narrows the return type,
 * making it awkward to use the result without having passed the check.
 */

/** Any authenticated user, or a redirect to sign-in. */
export async function requireUser(redirectTo?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    /**
     * Development only, and inert the moment Supabase is configured — see
     * `getDevSessionForRequest`. It exists because the role-agnostic actions
     * (the notification bell, the header search) have no role to hand to
     * `getDevSession`, and without it every one of them redirects to sign-in
     * in mock mode.
     */
    const dev = await getDevSessionForRequest();
    if (dev) return dev;

    redirect({
      href: redirectTo
        ? `${routes.login}?redirectTo=${encodeURIComponent(redirectTo)}`
        : routes.login,
      locale: 'en',
    });
  }
  return user as SessionUser;
}

/**
 * A user holding one of the given roles.
 *
 * Sends the wrong role to `/` rather than to sign-in: they are authenticated,
 * they simply have no business here, and bouncing them to a login form they
 * have already completed is a confusing dead end.
 */
export async function requireRole(
  roles: UserRole | UserRole[],
  options?: { redirectTo?: string },
): Promise<SessionUser> {
  const allowed = Array.isArray(roles) ? roles : [roles];

  // Development only. Returns null unless mock mode is active, which requires
  // an explicit flag AND the absence of Supabase credentials. Delete this
  // block, and src/lib/auth/dev-session.ts, at integration.
  if (allowed[0] === 'admin' || allowed[0] === 'partner') {
    const dev = getDevSession(allowed[0]);
    if (dev) return dev;
  }

  const user = await requireUser(options?.redirectTo);

  if (!allowed.includes(user.role)) {
    redirect({ href: routes.home, locale: 'en' });
  }
  return user;
}

export const requireAdmin = () => requireRole('admin');
export const requirePartner = () => requireRole('partner');
export const requireStudent = () => requireRole('student');

/**
 * Asserts the caller may act on behalf of a specific agency.
 *
 * Note what this does NOT do: it never reads an agency id from a form field,
 * a URL parameter or a request body and trusts it. The caller passes the id
 * they *claim* to be acting for, and this compares it against the agency on
 * their profile. Admins pass for any agency; a partner passes only for theirs.
 *
 * Returns a boolean rather than redirecting, because Server Actions need to
 * return a typed failure rather than navigate.
 */
export async function requireAgencyAccess(agencyId: string): Promise<boolean> {
  const user = await getSessionUser();
  if (!user) return false;
  if (user.role === 'admin') return true;
  return user.role === 'partner' && user.agencyId === agencyId;
}

/**
 * Non-redirecting variants, for Server Actions and route handlers where the
 * correct response is a typed error rather than a navigation.
 */
export async function getUserOrNull(): Promise<SessionUser | null> {
  return getSessionUser();
}

export async function hasRole(roles: UserRole | UserRole[]): Promise<boolean> {
  const allowed = Array.isArray(roles) ? roles : [roles];
  const user = await getSessionUser();
  return Boolean(user && allowed.includes(user.role));
}

/** Where a signed-in user belongs after authenticating. */
export function homepageForRole(role: UserRole): string {
  switch (role) {
    case 'admin':
      return routes.admin.root;
    case 'partner':
      return routes.partner.root;
    case 'student':
    default:
      return routes.home;
  }
}
