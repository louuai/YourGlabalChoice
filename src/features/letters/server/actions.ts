'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { revalidateAdmin } from '@/lib/data/revalidate';
import { getRepositories, repositoryContext } from '@/lib/data';
import { SIGNED_LETTER_MAX_BYTES, SIGNED_LETTER_MIME_TYPES } from '../schemas';
import type { ActionResult } from '@/types';

/**
 * Letter mutations. All admin-only, matching the RLS model: partners have no
 * INSERT or UPDATE policy on `admission_letters`, so a partner reaching these
 * is refused before a repository is touched.
 */

const idSchema = z.object({ letterId: z.string().min(1) });

const createSchema = z.object({
  applicationId: z.string().min(1),
  // Format matches the database CHECK: academic_year ~ '^\d{4}/\d{4}$'
  academicYear: z.string().regex(/^\d{4}\/\d{4}$/, 'Use the form 2026/2027'),
});

export async function createLetter(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const user = await requireRole('admin');

  const parsed = createSchema.safeParse({
    applicationId: formData.get('applicationId'),
    academicYear: formData.get('academicYear'),
  });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().letters.createForApplication(
    repositoryContext(user),
    parsed.data.applicationId,
    parsed.data.academicYear,
  );

  if (!result.ok || !result.id) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };
  return { ok: true, data: { id: result.id } };
}

/** draft -> issued. Mints the verification reference. */
export async function issueLetter(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');
  const parsed = idSchema.safeParse({ letterId: formData.get('letterId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().letters.issue(
    repositoryContext(user),
    parsed.data.letterId,
  );
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };
  return { ok: true, data: undefined };
}

/* ==========================================================================
   THE CASE-WORKSPACE WORKFLOW
   ==========================================================================

   Five actions, one shape, deliberately:

     requireRole('admin') → Zod → repository → revalidate

   None of them decides anything. Every precondition — is the case at the right
   stage, is the letter issued, has YCG signed, does the returned document
   exist — is re-derived inside the repository from stored records, because a
   check here would run on data this process fetched a moment earlier and would
   be a check the other repository implementation could skip.

   The UI hides controls it knows will fail. That is a courtesy. These are the
   controls.
   ========================================================================== */

/**
 * A decision changes the case stage, which changes the next action, the
 * lifecycle rail, the queues on the dashboard and the letters list. Those are
 * rendered by different routes from the same records, so the layout is
 * revalidated rather than one path — and locale-agnostically, since every
 * `/[locale]/…` segment hangs off the root layout.
 */
function revalidateWorkflow() {
  revalidateAdmin();
}

/** admitted -> letter_generated. Prepares and issues in one operation. */
export async function generateAdmissionLetter(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  const user = await requireRole('admin');

  const parsed = z
    .object({ applicationId: z.string().min(1) })
    .safeParse({ applicationId: formData.get('applicationId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().letters.generateForCase(
    repositoryContext(user),
    parsed.data.applicationId,
    user.id,
  );
  if (!result.ok || !result.id) {
    return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };
  }

  revalidateWorkflow();
  return { ok: true, data: { id: result.id } };
}

/** letter_generated -> ycg_signed. A scanned/visual signature, not a digital one. */
export async function signLetterByYcg(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');
  const parsed = idSchema.safeParse({ letterId: formData.get('letterId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().letters.signByYcg(
    repositoryContext(user),
    parsed.data.letterId,
    user.id,
  );
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };

  revalidateWorkflow();
  return { ok: true, data: undefined };
}

/**
 * ycg_signed -> waiting_student_signature.
 *
 * Records that the letter left YCG. It does NOT send anything — `sendAdmission
 * Letter` in `send-actions.ts` is the only code that talks to a mail provider,
 * and it is unavailable until one is configured. Marking the release honestly
 * is better than an action named "send" that quietly sends nothing.
 */
export async function markLetterSentToStudent(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');
  const parsed = idSchema.safeParse({ letterId: formData.get('letterId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().letters.markSentToStudent(
    repositoryContext(user),
    parsed.data.letterId,
    user.id,
  );
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };

  revalidateWorkflow();
  return { ok: true, data: undefined };
}

/**
 * waiting_student_signature -> student_signed.
 *
 * THE FILE IS THE EVIDENCE. `letters_signature_order_ck` refuses a student
 * signature with no stored document, so this action refuses one too: an admin
 * cannot tick "the student signed" without producing what they signed.
 *
 * In mock mode the bytes have nowhere to go, so the repository records the
 * file's name and type — real facts about what was handed over — and the UI
 * states plainly that the document itself is not retained because storage is
 * not connected. Nothing pretends a file was stored.
 */
const signedLetterSchema = z.object({
  letterId: z.string().min(1),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.enum(SIGNED_LETTER_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(SIGNED_LETTER_MAX_BYTES),
});

export async function recordStudentSignature(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const file = formData.get('signedLetter');
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: 'crm.errors.signedLetterMissing' };
  }

  const parsed = signedLetterSchema.safeParse({
    letterId: formData.get('letterId'),
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: 'crm.errors.unsupportedFileType',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const repos = getRepositories();
  const result = await repos.letters.recordStudentSignature(
    repositoryContext(user),
    parsed.data.letterId,
    {
      fileName: parsed.data.fileName,
      mimeType: parsed.data.mimeType,
      sizeBytes: parsed.data.sizeBytes,
      // The bytes are read once, here, and handed straight to the repository.
      // Whether they are stored is the repository's business — the Supabase
      // implementation uploads them, the mock has no bucket and keeps none.
      bytes: new Uint8Array(await file.arrayBuffer()),
    },
    user.id,
  );
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };

  revalidateWorkflow();
  return { ok: true, data: undefined };
}

/** student_signed -> admission_confirmed. Both signatures required. */
export async function confirmAdmission(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');
  const parsed = idSchema.safeParse({ letterId: formData.get('letterId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().letters.confirmAdmission(
    repositoryContext(user),
    parsed.data.letterId,
    user.id,
  );
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };

  revalidateWorkflow();
  return { ok: true, data: undefined };
}

/** issued -> revoked. Public verification stops resolving immediately. */
export async function revokeLetter(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');
  const parsed = idSchema.safeParse({ letterId: formData.get('letterId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().letters.revoke(
    repositoryContext(user),
    parsed.data.letterId,
  );
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };
  return { ok: true, data: undefined };
}
