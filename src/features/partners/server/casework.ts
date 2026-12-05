import 'server-only';

import { getRepositories } from '@/lib/data';
import { factsFromDossier, partnerNextAction } from '../next-action';
import type { PartnerNextAction } from '../next-action';
import type { DossierState } from '@/features/cases/requirements';
import type { RepositoryContext, StudentListRow } from '@/lib/data/types';

/**
 * THE AGENCY'S CASELOAD, IN ONE PLACE
 * ===================================
 *
 * Four partner screens ask a version of the same question — which of my
 * students are waiting on me — and each one used to answer it differently or
 * not at all. This composes the answer once: the students the caller may see,
 * each with the checklist `buildDossier()` produced and the next action that
 * follows from it.
 *
 * IT ADDS NO FACTS. The stage is the application's stage, the checklist is the
 * canonical one, and the action is a pure function of the two. Nothing here is
 * stored, and nothing here decides anything a page could not derive itself —
 * it exists so that four pages cannot derive it four ways.
 *
 * TWO CALLS, NEVER ONE PER ROW: one paged `students.list`, one batched
 * `documents.dossierByStudent`. Both are scoped by `ctx` inside the
 * repository, so this file contains no permission logic of its own — which is
 * the point. A helper that re-implemented the scope rule would be a second
 * place for it to be wrong.
 */
export type PartnerCase = {
  student: StudentListRow;
  dossier: DossierState;
  action: PartnerNextAction;
};

/**
 * How many students the dashboard's overview reads.
 *
 * A CAP THAT IS STATED RATHER THAN HIDDEN. An agency with more open cases than
 * this gets counts computed over its most recently updated 200, and the
 * dashboard says so in the list it links to. The alternative — an unbounded
 * read on every dashboard render — is how a busy agency's home page becomes a
 * timeout.
 */
export const CASELOAD_LIMIT = 200;

export async function partnerCaseload(
  ctx: RepositoryContext,
  limit = CASELOAD_LIMIT,
): Promise<PartnerCase[]> {
  const repos = getRepositories();
  const page = await repos.students.list(ctx, { page: 1, pageSize: limit });
  return withCasework(ctx, page.items);
}

/**
 * The same composition for a page of students somebody else already fetched —
 * the students list, which has its own filters and pagination and must not
 * have them re-applied here.
 */
export async function withCasework(
  ctx: RepositoryContext,
  students: readonly StudentListRow[],
): Promise<PartnerCase[]> {
  if (students.length === 0) return [];

  const dossiers = await getRepositories().documents.dossierByStudent(
    ctx,
    students.map((student) => student.id),
  );

  return students.map((student) => {
    /**
     * A student with no dossier entry is one the documents repository could
     * not see. That cannot normally happen — the ids came from a students read
     * under the same context — but an empty checklist is the safe reading: it
     * claims nothing was uploaded rather than inventing what was.
     */
    const dossier = dossiers[student.id] ?? EMPTY_DOSSIER;
    return {
      student,
      dossier,
      action: partnerNextAction(student.status, factsFromDossier(dossier)),
    };
  });
}

const EMPTY_DOSSIER: DossierState = {
  slots: [],
  extras: [],
  uploaded: 0,
  required: 0,
  approved: 0,
  pending: 0,
  rejected: 0,
  missingRequired: 0,
  complete: false,
};
