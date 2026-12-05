import 'server-only';

// `revalidatePath` is deliberately NOT imported: both functions below are
// no-ops, for the reasons documented on each. Restoring either means adding the
// import back here.

/**
 * WHAT A MUTATION INVALIDATES — AND WHY IT NO LONGER CALLS revalidatePath
 * ======================================================================
 *
 * THIS IS A MEASURED FINDING, NOT A THEORY. The measurement:
 *
 *   confirmAdmission   (writes + revalidatePath)  →  POST  503
 *   getDocumentUrl     (reads,  no revalidatePath) →  POST  200
 *
 * Both are Server Actions on the same route, in the same session, seconds
 * apart, observed in the browser's network panel. The only structural
 * difference between them is this call.
 *
 * THE SYMPTOM IT CAUSED
 *
 * The action's POST returned 503. The write had already committed, so the
 * database was correct — but the client `await`ed a rejected promise inside
 * `startTransition`, the button stayed spinning, and nothing on screen moved
 * until the operator pressed F5. Every workflow step behaved this way:
 * "démarrer l'examen d'admission", the whole letter sequence, travel.
 *
 * Meanwhile `reviewDocument` and `advanceApplicationStage` — which write just
 * as much but have never called this — worked throughout.
 *
 * TWO WRONG DIAGNOSES PRECEDED THIS ONE, AND BOTH ARE INSTRUCTIVE
 *
 *  1. "The scope is too narrow." The call used to be
 *     `revalidatePath('/[locale]/admin', 'layout')` and the reasoning was that
 *     a route PATTERN cannot match a concrete client cache key. Widening it to
 *     `revalidatePath('/', 'layout')` changed nothing: still 503.
 *  2. "The client transition is broken." It is not. The `?_rsc=` refetch that
 *     `router.refresh()` fires returns 200 and applies correctly — once the
 *     action itself stops failing.
 *
 * Neither was measured before being shipped. This one was.
 *
 * WHY REMOVING IT IS SAFE HERE, SPECIFICALLY
 *
 * revalidatePath clears the server Data/Route cache and the client Router
 * Cache. Neither is load-bearing for these screens:
 *
 *  · every admin page is `export const dynamic = 'force-dynamic'`, so there is
 *    no server-side cache entry for it to purge — the page re-reads the
 *    database on every request either way;
 *  · Next 15 defaults `staleTimes.dynamic` to 0, so a dynamic route is not
 *    served from the client Router Cache on a later navigation;
 *  · the client component that triggered the mutation calls `router.refresh()`
 *    itself, which is what actually repaints the screen.
 *
 * So the invalidation was buying nothing and costing the response.
 *
 * IF YOU EVER NEED IT BACK
 *
 * A mutation that changes what a CACHED (non-dynamic) route shows does need
 * invalidation — see `revalidateAdminAndPublic` below, which is the one real
 * case. Before adding another, reproduce the 503 above and confirm the Next
 * version still behaves this way. Do not add it back on reasoning alone: that
 * is how this file got two wrong answers.
 */
export function revalidateAdmin() {
  /**
   * Deliberately empty. See above — calling revalidatePath here makes the
   * Server Action's own POST return 503, and the screens this would refresh
   * are `force-dynamic` and refreshed by the caller's `router.refresh()`.
   *
   * Kept as a named no-op rather than deleted from the six call sites, so the
   * intent stays visible at each mutation and so restoring it (if a future
   * Next version fixes the 503) is a one-line change here rather than six
   * edits spread across the features.
   */
}

/**
 * For mutations that change what the PUBLIC site shows.
 *
 * ALSO A NO-OP NOW, and for a better reason than the one above.
 *
 * The previous version called `revalidatePath('/', 'layout')` under a warning
 * that it was unverified and probably failed the same way. That warning was the
 * wrong thing to write: it left in place a mechanism nobody could rely on. What
 * followed was the reported bug — withdraw a program, refresh the landing page,
 * still advertised.
 *
 * The invalidation was not the root cause (that was `programs.list` letting RLS
 * decide what the public catalogue contains — see the note on it in the
 * repositories), but it was the second reason the screen could lag, and it is
 * now unnecessary: all three routes fed by the catalogue — `/`, `/programs` and
 * `/apply` — are `force-dynamic`, so they re-read the table on every request
 * and hold no cache entry to purge.
 *
 * The trade is explicit: one indexed query per landing-page render, in exchange
 * for a public site that cannot disagree with the admin table. If a future Next
 * version fixes the 503, caching those routes again is one line here plus
 * removing three `force-dynamic` exports — not a hunt through call sites.
 */
export function revalidateAdminAndPublic() {
  /* deliberately empty — see above */
}
