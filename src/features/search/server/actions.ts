'use server';

import { requireUser } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { SEARCH_MIN_LENGTH, SEARCH_RESULT_LIMIT } from '@/features/students/filters';
import type { StudentSearchHit } from '@/lib/data/types';
import type { ActionResult } from '@/types';

/**
 * LIVE SEARCH — THE SERVER SIDE
 * =============================
 *
 * One action, called on a debounce while somebody types.
 *
 * WHAT IT DOES NOT DO, and these are the whole security argument:
 *
 *   · It does not take a role, an agency, or a user id. All three come from
 *     the session. A browser can change the term and nothing else.
 *   · It does not send students to the browser to be filtered there. The
 *     repository applies the scope and returns at most eight narrow rows, so
 *     what never matched never left the database.
 *   · It does not widen anything for the sake of a nicer dropdown. A partner
 *     searching reaches their own agency's students, because that is what
 *     every other partner read already reaches; a partner typing a passport
 *     number matches nothing, because `student_identity` has no partner
 *     policy at all.
 *
 * A GUESSED IDENTIFIER TELLS NOBODY ANYTHING. A partner typing another
 * agency's student's name, reference or passport gets the same empty result as
 * a partner typing nonsense — the two are indistinguishable, which is the
 * point: existence is not confirmable.
 */
export async function searchStudents(
  term: string,
): Promise<ActionResult<{ hits: StudentSearchHit[]; term: string }>> {
  const user = await requireUser();

  const needle = typeof term === 'string' ? term.trim().slice(0, 100) : '';
  /**
   * The empty answer for a too-short term is returned WITHOUT touching the
   * repository — a single character matches most of the database, and the
   * cheapest query is the one not run.
   */
  if (needle.length < SEARCH_MIN_LENGTH) return { ok: true, data: { hits: [], term: needle } };

  try {
    const hits = await getRepositories().students.search(
      repositoryContext(user),
      needle,
      SEARCH_RESULT_LIMIT,
    );
    /**
     * THE TERM COMES BACK WITH THE RESULTS, and the browser drops any answer
     * whose term is not the one currently in the box. Responses to "lo" and
     * "lou" can arrive in either order; without this the slower, staler one
     * wins and the dropdown shows results for something nobody typed.
     */
    return { ok: true, data: { hits, term: needle } };
  } catch {
    return { ok: false, error: 'search.errors.unavailable' };
  }
}
