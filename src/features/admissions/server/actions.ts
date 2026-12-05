'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { revalidateAdmin } from '@/lib/data/revalidate';
import { getRepositories, repositoryContext } from '@/lib/data';
import type { AdmissionDecision } from '@/lib/data/types';
import { admissionDecisionSchema } from '../schemas';
import type { ActionResult } from '@/types';

/**
 * THE ADMISSION DECISION
 * ======================
 *
 * Same spine as `features/documents/server/actions.ts`:
 *
 *   requireRole → Zod → repository (which re-reads and re-checks) → revalidate
 *
 * WHAT THIS FUNCTION DELIBERATELY DOES NOT DO
 *
 * It does not read the case stage, build the dossier, or judge whether the
 * decision is legal. All three happen inside the repository, against the
 * stored records, in the same transaction-shaped step as the write.
 *
 * The reason is that any check performed here would be performed on data this
 * function fetched a moment earlier — and "the dossier was complete when I
 * looked" is not the same claim as "the dossier is complete". Worse, a check
 * here would be a check the Supabase implementation could quietly skip. One
 * gate, at the point of the write, in the layer that owns the records.
 *
 * So this function's whole job is: prove who is calling, prove the input has a
 * shape, hand it over, and refresh the screens the answer changed.
 */
/**
 * Takes a validated dossier into the admission queue.
 *
 * The step that was missing: `nextActionFor('documents_validated')` has always
 * said "begin the admission review", and nothing implemented it. The fixtures
 * were seeded with the override already set, so the decision panel appeared —
 * but a case that arrived through the public form had no way to reach it.
 */
export async function startAdmissionReview(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = z
    .object({ applicationId: z.string().min(1) })
    .safeParse({ applicationId: formData.get('applicationId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().applications.startAdmissionReview(
    repositoryContext(user),
    parsed.data.applicationId,
    user.id,
  );
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };

  revalidateAdmin();
  return { ok: true, data: undefined };
}

export async function decideAdmission(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = admissionDecisionSchema.safeParse({
    applicationId: formData.get('applicationId'),
    decision: formData.get('decision'),
    reason: formData.get('reason') || undefined,
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: 'crm.errors.invalidInput',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  // Widened into the repository's discriminated union, which makes "rejected
  // with no reason" unrepresentable rather than merely refused.
  const { applicationId, decision, reason } = parsed.data;
  const command: AdmissionDecision =
    decision === 'admit'
      ? { type: 'admit' }
      : decision === 'reject'
        ? { type: 'reject', reason: reason! }
        : { type: 'request_information', note: reason! };

  const repos = getRepositories();
  const result = await repos.applications.decideAdmission(
    repositoryContext(user),
    applicationId,
    command,
    user.id,
  );

  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };

  /**
   * REVALIDATION
   *
   * A decision changes the case stage, which changes the next action, the
   * lifecycle rail, the applications list, the dashboard queues and the
   * letters screen's notion of what is ready to prepare. Those are rendered by
   * different routes from the same records, so revalidating the layout is
   * correct and revalidating only the case page would leave the queue showing
   * a case that has already been decided.
   *
   * The path is locale-agnostic on purpose: `/[locale]/...` segments all hang
   * off the root layout, so one call covers EN, FR, AR and RU rather than
   * four calls that must be kept in step with the locale list.
   */
  revalidateAdmin();
  return { ok: true, data: undefined };
}
