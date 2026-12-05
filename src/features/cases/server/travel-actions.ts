'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { revalidateAdmin } from '@/lib/data/revalidate';
import { getRepositories, repositoryContext } from '@/lib/data';
import type { ActionResult } from '@/types';

/**
 * TRAVEL
 * ======
 *
 * Three moves, one action, because they are one decision with three values —
 * and because a separate action per step would be three places to forget the
 * role check.
 *
 *   start_preparation  admission_confirmed -> travel_preparation
 *   depart             travel_preparation  -> travel
 *   arrive             travel              -> completed
 *
 * NO NEW STATE. The migration already carries `travel_started_at` and
 * `departed_at`, and arrival is the existing `application_stage = 'arrived'`.
 * The repository writes those columns and nothing else; `CASE_TRANSITIONS`
 * decides whether each move is legal, re-checked against the stage derived
 * from stored records rather than the stage the browser believed.
 */
const travelSchema = z.object({
  applicationId: z.string().min(1),
  step: z.enum(['start_preparation', 'depart', 'arrive']),
});

export async function advanceTravel(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = travelSchema.safeParse({
    applicationId: formData.get('applicationId'),
    step: formData.get('step'),
  });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().applications.advanceTravel(
    repositoryContext(user),
    parsed.data.applicationId,
    parsed.data.step,
    user.id,
  );
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };

  // Travel changes the case stage, so it changes the rail, the next action and
  // every queue rendered from the same records. One layout revalidation covers
  // all four locales.
  revalidateAdmin();
  return { ok: true, data: undefined };
}
