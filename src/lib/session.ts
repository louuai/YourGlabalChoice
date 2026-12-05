import { getSessionUser } from '@/lib/supabase/queries';
import type { SessionUser, UserRole } from '@/types';

/**
 * Dashboard identity.
 *
 * Sprint 2 returned a hardcoded demo identity when Supabase was unconfigured.
 * That is gone: an unauthenticated caller now gets null, and the layout's
 * guard sends them to sign-in. Fail closed, always.
 */
export async function getDashboardUser(
  expectedRole: UserRole,
): Promise<SessionUser | null> {
  const user = await getSessionUser();
  if (!user) return null;
  if (user.role !== expectedRole) return null;
  return user;
}
