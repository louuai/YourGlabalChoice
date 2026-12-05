/**
 * SUPABASE ENVIRONMENT
 *
 * KEY NAMING
 *
 * Supabase moved from `anon` / `service_role` keys to `publishable` / `secret`
 * keys. Both are read here, publishable first, so a project on either naming
 * works without editing code:
 *
 *   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY   (current)
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY          (legacy fallback)
 *
 * Both are public by design — they are embedded in the client bundle and are
 * safe there precisely because Row Level Security is what actually protects
 * the data. They are not secrets, and treating them as secrets would give a
 * false sense of where the security boundary is.
 *
 * WHAT IS NOT HERE
 *
 * The service-role / secret key is deliberately absent from this module and
 * from `src/` entirely. It bypasses RLS, so a single accidental import into a
 * component would hand every row in the database to the browser. If a
 * privileged server-only operation ever needs it, it belongs in a route
 * handler or server action that reads `process.env` directly at the point of
 * use — never in a module that a client component could reach.
 */

function readPublicKey(): string | undefined {
  // Read as separate literal accesses, not via a computed key: Next inlines
  // `process.env.NEXT_PUBLIC_*` at build time only for statically analysable
  // property access, and a dynamic lookup would silently yield undefined in
  // the browser.
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    undefined
  );
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || undefined;

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `[supabase] Missing environment variable "${name}". Copy .env.example to .env.local and fill it in.`,
    );
  }
  return value;
}

export const supabaseEnv = {
  get url() {
    return required('NEXT_PUBLIC_SUPABASE_URL', url);
  },
  /**
   * The public API key. Named `publishableKey` after the current Supabase
   * terminology; `anonKey` remains as an alias so existing call sites keep
   * working.
   */
  get publishableKey() {
    return required('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', readPublicKey());
  },
  get anonKey() {
    return this.publishableKey;
  },
};

/**
 * True when Supabase credentials are present.
 *
 * Used to fail closed: without configuration, getSessionUser() returns null
 * and every guard redirects to sign-in. It is NOT an auth bypass.
 *
 * This is also the switch that disables mock mode — see `lib/data/env.ts`.
 * The moment real credentials exist, fixtures become unreachable no matter
 * what `NEXT_PUBLIC_USE_MOCK_DATA` says, so a stray flag in a deployment
 * cannot serve invented students to a real user.
 */
export const isSupabaseConfigured = Boolean(url && readPublicKey());
