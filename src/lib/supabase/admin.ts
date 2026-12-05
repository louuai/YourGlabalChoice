import 'server-only';

import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { supabaseEnv } from './env';

/**
 * THE SERVICE-ROLE CLIENT — THE ONE THING IN THIS CODEBASE THAT IGNORES RLS
 * =========================================================================
 *
 * `env.ts` says the secret key is "deliberately absent from this module and
 * from `src/` entirely", and that if a privileged operation ever needs it, it
 * "belongs in a route handler or server action that reads `process.env`
 * directly at the point of use". Two operations now need it, so here is why
 * this file exists instead of two copies of it:
 *
 *   · `import 'server-only'` FAILS THE BUILD if a Client Component imports
 *     this, transitively or otherwise. That is a stronger guarantee than a
 *     convention about where the read happens, and it is checked by the
 *     compiler rather than by review.
 *   · The key is still read at the point of use — inside the function, per
 *     call — never captured at module scope, so importing this module does not
 *     by itself pull the secret anywhere.
 *   · One place to audit. Two hand-rolled clients would eventually differ in
 *     the flags below, and the one that forgot `persistSession: false` would
 *     be the one that wrote an admin session into a cookie jar.
 *
 * WHAT IT IS FOR, AND WHAT IT IS NOT FOR
 *
 * It exists to create ACCOUNTS, which is the one thing the Auth API refuses to
 * do for anyone but a service role: an admin cannot mint a colleague's login
 * with the publishable key, and a self-registering agency has no session yet
 * to act with.
 *
 * IT IS NOT A SHORTCUT AROUND AUTHORIZATION. Every caller is already behind
 * `requireRole('admin')` or is acting on the account it has just created, and
 * role assignment still goes through `assign_role()` — which re-derives the
 * caller's role inside the database and writes an audit row. Reading or
 * writing business data with this client would be a bug: it would be a query
 * no policy has ever seen.
 *
 * ABSENT KEY IS A SUPPORTED STATE, not a crash. `SUPABASE_SERVICE_ROLE_KEY` is
 * empty in `.env.example` and in any environment nobody has configured yet, so
 * this returns null and each caller degrades in its own honest way — partner
 * self-registration falls back to finishing at first sign-in, and the admin's
 * "create a partner account" form says the server cannot do it rather than
 * failing with a stack trace.
 */
export function createAdminClient() {
  // Read per call, never at module scope: importing this file must not be
  // enough to have the secret in a captured constant somewhere.
  const secret =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  if (!secret) return null;

  return createClient<Database>(supabaseEnv.url, secret, {
    auth: {
      // No cookies, no refresh loop, no session written anywhere. This client
      // is used for one call and thrown away; a persisted service-role session
      // is a service-role session waiting to be reused by accident.
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/** Whether the server is configured to create accounts. */
export function canCreateAccounts(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY);
}
