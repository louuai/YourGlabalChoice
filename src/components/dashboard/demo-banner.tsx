/**
 * @deprecated Retired in Sprint 3 along with demo mode.
 *
 * This banner announced that /admin and /partner were open without
 * authentication. Both are now behind real Supabase auth and RLS, so there is
 * nothing to announce. Kept as a no-op so no import dangles; delete it and its
 * usage in dashboard-shell.tsx whenever convenient.
 */
export function DemoBanner() {
  return null;
}
