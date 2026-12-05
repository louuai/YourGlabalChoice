/**
 * DEMO MODE — RETIRED IN SPRINT 3
 *
 * This previously let /admin and /partner open without authentication when no
 * Supabase project was configured, so the UI could be reviewed before auth
 * existed. Authentication is now real, and an auth bypass that could ever
 * evaluate true is a liability that does not belong in a codebase handling
 * passport scans.
 *
 * The export remains as a permanently-false constant so nothing dangles, and
 * so the history of why it existed is not silently erased. Delete it, and the
 * two references in middleware.ts and lib/session.ts, whenever convenient.
 */
export const isDemoMode = false as const;
