'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { revalidateAdmin } from '@/lib/data/revalidate';
import { getRepositories, repositoryContext } from '@/lib/data';
import { CONTRACT_MAX_BYTES, CONTRACT_MIME_TYPES } from '../schemas';
import type { ActionResult } from '@/types';

/**
 * THE CONTRACT WORKFLOW — SERVER ACTIONS
 * ======================================
 *
 * Five actions, one shape, deliberately identical to the letter's:
 *
 *   requireRole('admin') → Zod → repository → revalidate
 *
 * NONE OF THEM DECIDES ANYTHING. Every precondition — is the case at the right
 * stage, does the contract exist, has YCG signed, did it reach the student,
 * does the returned document exist — is re-derived inside the repository from
 * stored records. A check here would run on data this process fetched a moment
 * earlier and would be a check the other repository implementation could skip.
 *
 * Below that, `applications_contract_order_ck` says the same thing in the
 * database, so the rule survives a caller that never reaches this file. Three
 * levels, and the UI's hiding of controls is a courtesy on top, not one of
 * them.
 *
 * ALL ADMIN-ONLY, matching the RLS model: partners have no UPDATE policy on
 * `applications`, so a partner reaching these is refused at `requireRole`,
 * again in the repository, and again by PostgREST.
 *
 * WHAT IS NOT HERE: any mail provider. `markSent` records that the contract
 * left YCG — by email, by hand or by courier. Nothing is sent from this file,
 * exactly as nothing is sent by the letter's `markLetterSentToStudent`.
 */

const idSchema = z.object({ applicationId: z.string().min(1) });

/**
 * A contract step changes the case stage, which changes the next action, the
 * lifecycle rail, the dashboard queues and the applications list. Those are
 * rendered by different routes from the same records, so the layout is
 * revalidated rather than one path.
 */
function revalidateWorkflow() {
  revalidateAdmin();
}

/** admission_confirmed -> contract_generated. */
export async function generateContract(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');
  const parsed = idSchema.safeParse({ applicationId: formData.get('applicationId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().contracts.generateForCase(
    repositoryContext(user),
    parsed.data.applicationId,
    user.id,
  );
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };

  revalidateWorkflow();
  return { ok: true, data: undefined };
}

/**
 * contract_generated -> contract_ycg_signed.
 *
 * A scanned/visual signature applied to the paper, not a digital one — and
 * unlike the letter, nothing is rendered onto the generated document, because
 * no signed-contract asset was supplied and a plausible-looking mark on an
 * unexecuted contract is a forgery of your own instrument.
 */
export async function signContractByYcg(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');
  const parsed = idSchema.safeParse({ applicationId: formData.get('applicationId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().contracts.signByYcg(
    repositoryContext(user),
    parsed.data.applicationId,
    user.id,
  );
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };

  revalidateWorkflow();
  return { ok: true, data: undefined };
}

/** contract_ycg_signed -> contract_sent_to_student. Records that it left YCG. */
export async function markContractSentToStudent(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');
  const parsed = idSchema.safeParse({ applicationId: formData.get('applicationId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().contracts.markSentToStudent(
    repositoryContext(user),
    parsed.data.applicationId,
    user.id,
  );
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };

  revalidateWorkflow();
  return { ok: true, data: undefined };
}

/**
 * contract_sent_to_student -> contract_student_signed.
 *
 * THE FILE IS THE EVIDENCE. `applications_contract_order_ck` refuses a student
 * signature with no stored document, so this action refuses one too: an admin
 * cannot tick "the student signed" without producing what they signed.
 *
 * Three separate refusals, and they are not redundant:
 *   · no File, or a zero-byte one   → signedContractMissing
 *   · a type outside the four       → unsupportedFileType
 *   · over the bucket's size limit  → unsupportedFileType (with field errors)
 *
 * In mock mode the bytes have nowhere to go, so the repository records the
 * file's name and type — real facts about what was handed over — and the panel
 * states plainly that the document itself is not retained because storage is
 * not connected. Nothing pretends a file was stored.
 */
const signedContractSchema = z.object({
  applicationId: z.string().min(1),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.enum(CONTRACT_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(CONTRACT_MAX_BYTES),
});

export async function recordContractStudentSignature(
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireRole('admin');

  const file = formData.get('signedContract');
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: 'crm.errors.signedContractMissing' };
  }

  const parsed = signedContractSchema.safeParse({
    applicationId: formData.get('applicationId'),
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

  const result = await getRepositories().contracts.recordStudentSignature(
    repositoryContext(user),
    parsed.data.applicationId,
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

/**
 * contract_student_signed -> contract_confirmed.
 *
 * THE GATE ON TRAVEL. Both signatures and the stored document are required,
 * and the confirming admin is recorded — which the database also requires.
 */
export async function confirmContract(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');
  const parsed = idSchema.safeParse({ applicationId: formData.get('applicationId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const result = await getRepositories().contracts.confirmContract(
    repositoryContext(user),
    parsed.data.applicationId,
    user.id,
  );
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };

  revalidateWorkflow();
  return { ok: true, data: undefined };
}
