'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import type { ActionResult } from '@/types';

/**
 * Stage transition.
 *
 * Three checks, none of which trusts the caller:
 *   1. `requireRole('admin')` — a partner has no UPDATE policy on applications
 *      in production, so the action refuses before touching a repository.
 *   2. Zod parses the input, so `stage` cannot be an arbitrary string.
 *   3. The repository re-validates the transition against the map.
 *
 * The UI hides invalid buttons, but hiding a button is not a control.
 */
const advanceSchema = z.object({
  applicationId: z.string().min(1),
  stage: z.enum([
    'lead',
    'documents_pending',
    'under_review',
    'admitted',
    'letter_issued',
    'visa_processing',
    'arrived',
    'rejected',
    'withdrawn',
  ]),
});

export async function advanceApplicationStage(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = advanceSchema.safeParse({
    applicationId: formData.get('applicationId'),
    stage: formData.get('stage'),
  });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const repos = getRepositories();
  const result = await repos.applications.advanceStage(
    repositoryContext(user),
    parsed.data.applicationId,
    parsed.data.stage,
    user.id,
  );

  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };
  return { ok: true, data: undefined };
}
