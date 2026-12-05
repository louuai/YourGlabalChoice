'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import type { ActionResult } from '@/types';

/**
 * Document review.
 *
 * The rejection-reason rule is enforced in three places on purpose: this
 * schema, the repository, and `documents_rejection_reason_ck` in PostgreSQL.
 * A rejection with no reason produces a support email nobody can answer, so
 * it is worth refusing at every layer rather than trusting the form.
 */
const reviewSchema = z
  .object({
    documentId: z.string().min(1),
    status: z.enum(['approved', 'rejected']),
    rejectionReason: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) => data.status !== 'rejected' || (data.rejectionReason?.length ?? 0) >= 10,
    { message: 'A rejection needs a reason the student can act on', path: ['rejectionReason'] },
  );

export async function reviewDocument(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = reviewSchema.safeParse({
    documentId: formData.get('documentId'),
    status: formData.get('status'),
    rejectionReason: formData.get('rejectionReason') || undefined,
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: 'crm.errors.invalidInput',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const repos = getRepositories();
  const result = await repos.documents.review(
    repositoryContext(user),
    parsed.data.documentId,
    { status: parsed.data.status, rejectionReason: parsed.data.rejectionReason },
    user.id,
  );

  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };
  return { ok: true, data: undefined };
}
