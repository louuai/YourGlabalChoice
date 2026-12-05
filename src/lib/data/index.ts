import 'server-only';

import { mockRepositories } from './mock/repositories';
import { supabaseRepositories } from './supabase/repositories';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import { usingMockData } from './env';
import type { Repositories, RepositoryContext } from './types';
import type { SessionUser } from '@/types';

/**
 * REPOSITORY FACTORY
 *
 * One switch, one place. When the Supabase project exists, add the real
 * implementations and return them here — every page keeps working unchanged.
 *
 * IMPORTING FROM HERE PULLS IN THE DATA LAYER
 *
 * `mockRepositories` is imported at module scope, so this module is only for
 * code that actually needs data. Anything that merely wants to know whether
 * fixtures are in use — middleware especially, which compiles for the Edge
 * runtime — must import `usingMockData` from './env' instead. See the comment
 * there for what went wrong when middleware imported it from here.
 *
 * The re-export below keeps existing server-side call sites working; it is a
 * type-and-value passthrough, not a second definition.
 */
export { usingMockData };

export function getRepositories(): Repositories {
  // Mock mode requires an explicit flag AND the absence of Supabase
  // credentials. The moment real credentials exist this is false, so a stray
  // NEXT_PUBLIC_USE_MOCK_DATA in a deployment cannot serve fixtures to a real
  // user. See lib/data/env.ts.
  if (usingMockData) return mockRepositories;

  if (isSupabaseConfigured) return supabaseRepositories;

  // Neither configured. Throwing is deliberate: falling back to mocks would
  // mean a misconfigured production deployment quietly serving invented
  // students, which is worse than an error page.
  throw new Error(
    'No repository implementation available. Configure Supabase, or set NEXT_PUBLIC_USE_MOCK_DATA=true for local development.',
  );
}

/** Narrows a session to the context repositories scope their reads by. */
export function repositoryContext(user: SessionUser): RepositoryContext {
  return {
    role: user.role === 'admin' ? 'admin' : 'partner',
    agencyId: user.agencyId,
    /**
     * WHO, not just what kind of. Two admins share a role and an agency and
     * still have different notifications; nothing else in this context can
     * tell them apart. In production the database answers this itself through
     * `auth.uid()` — this is what lets the mock reach the same answer.
     */
    userId: user.id,
  };
}

export type { RepositoryContext, Repositories } from './types';
