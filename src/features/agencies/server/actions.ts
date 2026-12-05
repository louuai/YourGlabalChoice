'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { revalidateAdmin } from '@/lib/data/revalidate';
import { getRepositories, repositoryContext } from '@/lib/data';
import type { AgencyInput } from '@/lib/data/types';
import type { ActionResult } from '@/types';
import { agencySchema, agencyStatusSchema } from '../schemas';

/**
 * AGENCY MANAGEMENT — ADMIN MUTATIONS
 * ===================================
 *
 * The same spine as every other admin action: requireRole → Zod → repository →
 * revalidate. Three layers refuse a non-admin: this guard, the repository's own
 * role check, and `agencies_*_admin` in RLS. The third is the only one an
 * attacker cannot route around, and the first two exist so the UI gets a typed
 * error instead of a 42501.
 *
 * WHY STATUS HAS ITS OWN ACTION
 *
 * `agencies.status` is not a label on a record. `is_active_partner()` — the
 * helper behind every partner-facing RLS policy — joins to it and requires
 * `'active'`. Suspending an agency therefore revokes every one of its users'
 * access on their very next request, at the database, with no session to expire
 * and no cache to bust.
 *
 * That is far too consequential to ride along on a form that also edits a phone
 * number, so it is `setAgencyStatus`, it takes one explicit target status, and
 * the UI puts a confirmation in front of it.
 *
 * THERE IS NO DELETE, deliberately. An agency owns students, and
 * `profiles.agency_id` is `on delete restrict` — removing one would either fail
 * on the constraint or orphan a live pipeline. Suspension is reversible and is
 * what the business actually means by "stop working with them".
 */

/** Percent in, fraction out — the database CHECK is `between 0 and 1`. */
function toRepositoryInput(data: z.infer<typeof agencySchema>): AgencyInput {
  return {
    name: data.name,
    legalName: data.legalName,
    country: data.country,
    // Empty string is an absent contact, not a blank one. `|| null` rather
    // than `?? null`: Zod's `.or(z.literal(''))` produces '', never undefined.
    contactEmail: data.contactEmail || null,
    contactPhone: data.contactPhone || null,
    commissionRate: data.commissionPercent / 100,
    contractSignedAt: data.contractSignedAt || null,
  };
}

function readForm(formData: FormData) {
  return agencySchema.safeParse({
    name: formData.get('name'),
    legalName: formData.get('legalName'),
    country: formData.get('country'),
    contactEmail: formData.get('contactEmail') ?? '',
    contactPhone: formData.get('contactPhone') ?? '',
    commissionPercent: formData.get('commissionPercent') || 0,
    contractSignedAt: formData.get('contractSignedAt') ?? '',
  });
}

export async function createAgency(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const user = await requireRole('admin');

  const parsed = readForm(formData);
  if (!parsed.success) return { ok: false, error: 'admin.agencies.errors.invalidInput' };

  const result = await getRepositories().partners.create(
    repositoryContext(user),
    toRepositoryInput(parsed.data),
  );
  if (!result.ok || !result.id) {
    return { ok: false, error: `admin.agencies.errors.${result.error ?? 'unknown'}` };
  }

  revalidateAdmin();
  return { ok: true, data: { id: result.id } };
}

export async function updateAgency(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsedId = z.object({ id: z.string().min(1) }).safeParse({ id: formData.get('id') });
  if (!parsedId.success) return { ok: false, error: 'admin.agencies.errors.invalidInput' };

  const parsed = readForm(formData);
  if (!parsed.success) return { ok: false, error: 'admin.agencies.errors.invalidInput' };

  const result = await getRepositories().partners.update(
    repositoryContext(user),
    parsedId.data.id,
    toRepositoryInput(parsed.data),
  );
  if (!result.ok) return { ok: false, error: `admin.agencies.errors.${result.error ?? 'unknown'}` };

  revalidateAdmin();
  return { ok: true, data: undefined };
}

/**
 * Grant or revoke a whole company's access to the product.
 *
 * The target status is stated explicitly rather than toggled. A toggle derives
 * its meaning from what the server currently holds, so two admins clicking at
 * once, or one clicking on a stale page, can land on the opposite of what they
 * read on screen. Naming the destination makes the request idempotent and makes
 * the confirmation dialog able to say what will actually happen.
 */
export async function setAgencyStatus(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = z
    .object({ id: z.string().min(1), status: agencyStatusSchema })
    .safeParse({ id: formData.get('id'), status: formData.get('status') });
  if (!parsed.success) return { ok: false, error: 'admin.agencies.errors.invalidInput' };

  const result = await getRepositories().partners.setStatus(
    repositoryContext(user),
    parsed.data.id,
    parsed.data.status,
  );
  if (!result.ok) return { ok: false, error: `admin.agencies.errors.${result.error ?? 'unknown'}` };

  revalidateAdmin();
  return { ok: true, data: undefined };
}
