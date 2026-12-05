import 'server-only';

/**
 * ONE MOCK STORE PER PROCESS — NOT ONE PER MODULE GRAPH
 * =====================================================
 *
 * THE BUG THIS FIXES
 *
 * In mock mode an admin would run a workflow step — generate the contract,
 * sign it for YCG, mark it sent — the Server Action would succeed, the page
 * would refresh, and the panel would still show the previous state. Clicking
 * the same control again failed with `alreadyGenerated` / `alreadySigned`:
 * proof the write had landed somewhere the page could not see.
 *
 * It had. Next.js compiles the React Server Components graph and the graph
 * that Server Actions imported by Client Components run in as SEPARATE module
 * layers, and a module reachable from both is INSTANTIATED TWICE. Measured on
 * this repository, with a `Math.random()` stamp at the top of
 * `mock/repositories.ts`:
 *
 *     [DIAG] mock.listByStudent   instance=0zghrj  genAt=null      <- page render
 *     [DIAG] mock.generateForCase instance=w3yq7x                  <- server action
 *     [DIAG] mock.listByStudent   instance=0zghrj  genAt=null      <- refresh, still null
 *
 * Two instances, therefore two copies of every fixture array. The action
 * mutated one; every page render read the other. `router.refresh()` was doing
 * its job — it fetched a genuinely fresh render, of genuinely stale data.
 *
 * This is mock-mode-only by construction: it is a defect of holding mutable
 * state in module scope, and the Supabase implementation holds none. It did
 * however affect EVERY mock-mode mutation — letters, contracts, payments,
 * documents, stage changes — not only the contract.
 *
 * THE FIX
 *
 * Anchor the fixtures on `globalThis`, which is one object per process no
 * matter how many times a module is evaluated. The same well-worn remedy as
 * the single Prisma client in dev, for exactly the same cause.
 *
 * WHAT THIS IS NOT
 *
 * Not a cache, and not persistence. The store still lives in memory and still
 * resets when the dev server restarts, which is the point of fixtures. All
 * that changes is that both module instances now mutate the same arrays.
 */

declare global {
  // `globalThis` augmentation requires `var`; `let`/`const` do not attach.
  var __ycgMockStore: Map<string, unknown> | undefined;
}

const store = (globalThis.__ycgMockStore ??= new Map<string, unknown>());

/**
 * True in the module instance that actually built the fixtures.
 *
 * Collections are shared by `mockSingleton`, but a few of them are seeded by
 * statements rather than by an initialiser — `MOCK_STUDENTS.push(...)` for the
 * workflow cases, and the payment-ledger seed at the end of `fixtures.ts`. A
 * second instance must not run those again: it would push the same rows into
 * the shared arrays a second time. They are guarded on this flag.
 */
export const MOCK_STORE_IS_PRIMARY = !store.has('__claimed');
store.set('__claimed', true);

/**
 * Returns the process-wide instance of a fixture collection, building it on
 * first use. `key` must be unique within the mock layer.
 */
export function mockSingleton<T>(key: string, create: () => T): T {
  if (!store.has(key)) store.set(key, create());
  return store.get(key) as T;
}
