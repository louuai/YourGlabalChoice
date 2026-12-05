import type { NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { Database } from '@/types/database';
import { isSupabaseConfigured } from './env';
import type { UserRole } from '@/types';

/**
 * Refreshes the auth cookie on every request and resolves the caller's
 * authoritative role.
 *
 * The returned `response` MUST be the one middleware ultimately returns,
 * otherwise the refreshed cookies are dropped and the user is silently signed
 * out on the next navigation.
 *
 * TWO CALLS, ON PURPOSE
 *   `auth.getUser()` validates the JWT against the Auth server. `getSession()`
 *   would be cheaper but only decodes the cookie — and the cookie is exactly
 *   what an attacker controls.
 *
 *   The role then comes from `public.profiles` rather than from a JWT claim,
 *   because claims are minted at sign-in: a user demoted five minutes ago
 *   would still carry `admin` in their token until it expired. Reading the
 *   table means a revocation takes effect on the next request.
 *
 *   That is one extra query per protected navigation. For a platform where the
 *   wrong answer exposes another agency's passport scans, that is a trade
 *   worth making — and it is the same query the page will make anyway, so in
 *   practice it is served from the same connection.
 */
export async function updateSession(request: NextRequest, response: NextResponse) {
  if (!isSupabaseConfigured) return { response, user: null, role: null as UserRole | null };

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          });
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { response, user: null, role: null as UserRole | null };

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  return { response, user, role: (profile?.role ?? null) as UserRole | null };
}
