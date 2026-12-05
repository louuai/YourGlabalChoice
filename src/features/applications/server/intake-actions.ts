'use server';

import { getRepositories } from '@/lib/data';
import {
  intakeFields,
  intakeSchema,
  intakeDocumentSchema,
  missingMandatory,
  type IntakeDocumentInput,
} from '../intake';
import type { ApplicationSubmission } from '@/lib/data/types';
import type { ActionResult } from '@/types';

/**
 * PUBLIC APPLICATION SUBMISSION
 * =============================
 *
 * The one action on the public site that writes. Deliberately different from
 * every admin action in this codebase, and the differences are the design:
 *
 *   · NO `requireRole`. The caller is an anonymous prospective student. That
 *     is the whole point of the route.
 *   · NO agency, NO stage, NO reference from the client. Every one of those is
 *     assigned by the repository. A form field carrying `stage` would let a
 *     visitor post themselves an admitted application.
 *   · The repository re-checks the document requirements. This action checks
 *     them too, so the student gets a specific message instead of a generic
 *     failure — but the refusal that matters is the one further down.
 *
 * WHAT IS NOT VALIDATED HERE: whether the program exists and is published.
 * That is a fact about stored records, so the repository reads it. A check
 * here would run against a list this process fetched a moment earlier.
 */
export async function submitApplication(
  formData: FormData,
): Promise<ActionResult<{ reference: string; studentId: string }>> {
  /**
   * Every key of `intakeSchema` must be read here.
   *
   * A field the schema requires and this object omits parses as `undefined`
   * and fails validation on a form the applicant filled in correctly — which
   * is exactly what happened when `city` was added to the schema and not to
   * this list. `intakeFields` below is derived from the schema itself so the
   * two cannot drift again.
   */
  const parsed = intakeSchema.safeParse(
    Object.fromEntries(intakeFields.map((field) => [field, formData.get(field)])),
  );

  if (!parsed.success) {
    return {
      ok: false,
      error: 'apply.errors.invalidInput',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  /**
   * Files arrive as `documents[<kind>]`, one per requirement slot.
   *
   * Keying by kind rather than by index means a partially-filled form cannot
   * shift every subsequent document into the wrong slot — a passport filed as
   * a diploma is a rejection and a support thread.
   */
  const documents: (IntakeDocumentInput & { bytes: Uint8Array })[] = [];

  for (const [field, value] of formData.entries()) {
    const match = /^documents\[(.+)\]$/.exec(field);
    if (!match || !(value instanceof File)) continue;
    if (value.size === 0) return { ok: false, error: 'apply.errors.emptyFile' };

    const document = intakeDocumentSchema.safeParse({
      kind: match[1],
      fileName: value.name,
      mimeType: value.type,
      sizeBytes: value.size,
    });
    if (!document.success) return { ok: false, error: 'apply.errors.unsupportedFile' };

    documents.push({ ...document.data, bytes: new Uint8Array(await value.arrayBuffer()) });
  }

  const missing = missingMandatory(parsed.data.educationBackground, documents);
  if (missing.length > 0) return { ok: false, error: 'apply.errors.documentsMissing' };

  const submission: ApplicationSubmission = { ...parsed.data, documents };
  const result = await getRepositories().applications.submitApplication(submission);

  if (!result.ok) return { ok: false, error: `apply.errors.${result.error}` };

  // No `revalidatePath`. The admin queues are `force-dynamic`, so the new lead
  // is visible on their next read; and revalidating admin routes from an
  // anonymous request would let a visitor invalidate the operator's cache.
  return { ok: true, data: { reference: result.reference, studentId: result.studentId } };
}
