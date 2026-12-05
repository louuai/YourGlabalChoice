import { isSupabaseConfigured } from '@/lib/supabase/env';

/**
 * THE MOCK-DATA FLAG, ON ITS OWN
 *
 * This module exists so that asking "are we on fixtures?" does not drag the
 * fixtures themselves into the bundle.
 *
 * WHY IT IS SEPARATE FROM ./index.ts
 *
 * `./index.ts` imports `./mock/repositories` at module scope, because that is
 * what `getRepositories()` returns. ES imports are eager, so *any* consumer of
 * the barrel — even one that only wants this boolean — pulls the entire mock
 * data layer into its compilation.
 *
 * `src/middleware.ts` was such a consumer, and middleware compiles for the
 * Edge runtime. That made the mock repositories part of an Edge bundle, and
 * their `node:crypto` import unresolvable there. The result was a build
 * failure on every page the middleware matcher covers, `/fr` included.
 *
 * Note that `import 'server-only'` did not catch this and could not: it guards
 * the client boundary, and middleware is legitimately server code. The guard
 * was satisfied while the bundler still had no `node:crypto` to give.
 *
 * So: anything that runs in the Edge runtime, or is unsure which runtime it
 * will be compiled for, imports the flag from here. Only real server code that
 * genuinely needs data imports from `./index.ts`.
 *
 * This file must stay free of Node built-ins and of any import that reaches
 * the repositories. It reads two environment variables and nothing else.
 */

/**
 * Mock data is enabled only when BOTH are true:
 *   · NEXT_PUBLIC_USE_MOCK_DATA === 'true'  — explicit opt-in, never a default
 *   · Supabase is NOT configured            — real credentials always win
 *
 * The second condition is what makes it safe. The moment real Supabase
 * credentials are present, mocks are unreachable no matter what the flag says,
 * so a stray environment variable in a deployment cannot serve fixtures to a
 * real user. There is no configuration in which both are live.
 */
export const usingMockData =
  process.env.NEXT_PUBLIC_USE_MOCK_DATA === 'true' && !isSupabaseConfigured;
