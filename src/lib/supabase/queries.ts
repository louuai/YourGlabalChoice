import { cache } from 'react';
import { createClient } from './server';
import { isSupabaseConfigured } from './env';
import type { SessionUser } from '@/types';

/**
 * THE AUTHORITATIVE SESSION LOOKUP
 *
 * Sprint 2 read `role` and `agency_id` out of `user.user_metadata`. That was
 * a privilege-escalation hole: `user_metadata` is supplied by the browser at
 * signup, so anyone could register with `{"role":"admin"}` and the app would
 * have believed them.
 *
 * Authorization now comes from `public.profiles`, which only the database
 * writes (via the on_auth_user_created trigger, which hardcodes
 * role='student') and only an admin can change (via assign_role()).
 *
 * Two calls, deliberately:
 *   1. `auth.getUser()` — contacts the Auth server and validates the JWT.
 *      `getSession()` would be faster but only decodes the cookie, which is
 *      exactly what an attacker controls.
 *   2. the profile read — subject to RLS, so it can only ever return the
 *      caller's own row.
 *
 * `cache()` dedupes both across a single render pass.
 */
async function readSessionUser(): Promise<SessionUser | null> {
  if (!isSupabaseConfigured) return null;

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return null;

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, full_name, phone, avatar_url, role, agency_id')
    .eq('id', user.id)
    .single();

  // A signed-in user with no profile row is an inconsistent state (the signup
  // trigger should always create one). Fail closed: no profile, no session.
  if (profileError || !profile) return null;

  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    avatarUrl: profile.avatar_url,
    role: profile.role,
    phone: profile.phone,
    agencyId: profile.agency_id,
  };
}

export const getSessionUser = cache(readSessionUser);

/**
 * The same read, DELIBERATELY UNCACHED.
 *
 * `cache()` memoises for the whole render pass, which is exactly what you want
 * when a dozen components each ask who is signed in. It is exactly what you do
 * NOT want in the one place that changes the answer mid-request: partner
 * self-registration promotes a `student` to `partner` inside the sign-in
 * action, and the cached value from three lines earlier would still say
 * `student` — sending a brand-new partner to the public homepage.
 *
 * Use this only after writing to `profiles`. Everywhere else, `getSessionUser`
 * is correct and cheaper.
 */
export const getSessionUserFresh = readSessionUser;
