import 'server-only';

import { usingMockData } from '@/lib/data';
import { MOCK_AGENCIES, MOCK_PARTNER_AGENCY_ID } from '@/lib/data/mock/fixtures';
import type { SessionUser } from '@/types';

/**
 * DEVELOPMENT SESSION
 * ===================
 *
 * Sprint 3 removed the demo auth bypass, correctly: an authentication hole
 * does not belong in a codebase that will hold passport scans. But that left
 * the dashboards unreachable, because signing in requires a Supabase project
 * that does not exist yet.
 *
 * This is the narrowest possible answer. It is NOT a bypass:
 *
 *   · It is gated on `usingMockData`, which requires an explicit env flag AND
 *     the absence of Supabase credentials. Configure Supabase and this code
 *     cannot execute, whatever the flag says.
 *   · It never weakens a guard. `requireRole` still runs and still redirects;
 *     it simply has a session to evaluate.
 *   · It grants a session to a *local developer running the app*, not to a
 *     remote visitor — there is no network path that reaches it in a deployed
 *     environment, because a deployed environment has Supabase configured.
 *   · The dashboard shows a permanent "Development data" badge whenever it is
 *     active, so nobody mistakes fixtures for real records.
 *
 * When Supabase is connected, delete this file and the two call sites in
 * `getSessionUser`. Nothing else refers to it.
 *
 * The role comes from whatever the guard is already asking for, so both
 * dashboards are reviewable without editing code and without plumbing the
 * request path into the data layer.
 *
 * HONEST FRAMING: this is a development bypass. It differs from the one
 * removed in Sprint 3 in two ways that matter — it requires an explicit
 * opt-in flag rather than activating by default, and it is unreachable once
 * Supabase credentials exist. It is still a bypass, and it must be deleted at
 * integration rather than left to rot.
 */

const DEV_ADMIN: SessionUser = {
  id: '11110000-0000-4000-8000-000000000001',
  email: 'admin@example.test',
  fullName: 'Development Admin',
  avatarUrl: null,
  phone: null,
  role: 'admin',
  agencyId: null,
};

const DEV_PARTNER: SessionUser = {
  id: '22220000-0000-4000-8000-000000000002',
  email: 'partner@example.test',
  fullName: `Development Partner · ${MOCK_AGENCIES[0]?.name ?? 'Agency'}`,
  avatarUrl: null,
  phone: null,
  role: 'partner',
  agencyId: MOCK_PARTNER_AGENCY_ID,
};

/** Returns a development session for the requested role, or null. */
export function getDevSession(role: 'admin' | 'partner'): SessionUser | null {
  if (!usingMockData) return null;
  return role === 'admin' ? DEV_ADMIN : DEV_PARTNER;
}

/**
 * The same shim for a caller that has no role to ask for.
 *
 * WHY IT IS NEEDED. `requireRole('admin')` says which dashboard it is
 * guarding, so the block above can answer. `requireUser()` does not: the bell
 * and the header search belong to BOTH dashboards, and neither is more
 * entitled to its own notifications than the other. Without this, every
 * role-agnostic Server Action redirects to the sign-in page in mock mode —
 * which is exactly what happened the first time one existed.
 *
 * HOW IT DECIDES. The page that invoked the action, from the request headers.
 * A Server Action carries `next-url` (and a `referer` as a fallback), and the
 * path is enough: `/partner/...` is the partner dashboard, `/admin/...` the
 * admin one. It is a guess about WHICH DEVELOPMENT ACCOUNT to hand back, not
 * about what anybody may read — that is still decided by the repository and,
 * in production, by RLS.
 *
 * IT IS INERT OUTSIDE MOCK MODE. `usingMockData` requires an explicit env flag
 * AND the absence of Supabase credentials, so once the project is configured
 * this function returns null whatever any header says. Delete it with the rest
 * of this file at integration.
 */
export async function getDevSessionForRequest(): Promise<SessionUser | null> {
  if (!usingMockData) return null;

  const { headers } = await import('next/headers');
  const store = await headers();
  const path = store.get('next-url') ?? store.get('referer') ?? '';

  if (path.includes('/partner')) return DEV_PARTNER;
  if (path.includes('/admin')) return DEV_ADMIN;
  return null;
}
