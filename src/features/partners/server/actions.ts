'use server';

import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import {
  intakeFields,
  intakeSchema,
  intakeDocumentSchema,
  missingMandatory,
  type IntakeDocumentInput,
} from '@/features/applications/intake';
import { DOSSIER_REQUIREMENTS } from '@/features/cases/requirements';
import type { ApplicationSubmission } from '@/lib/data/types';
import type { ActionResult, DocumentKind } from '@/types';

/**
 * PARTNER WRITE ACTIONS
 * =====================
 *
 * The two things an agency does to its own dossiers: file a new student, and
 * add a document to a student it already owns. Everything else an agency can
 * reach is a read.
 *
 * THE AGENCY IS NEVER AN ARGUMENT — not to these functions, not to the
 * repositories they call, and not to the database functions underneath. It is
 * derived three times over, and each derivation is independent of the browser:
 *
 *   1. here, `requireRole('partner')` returns the session, and
 *      `repositoryContext()` reads `agencyId` off it;
 *   2. in the repository, the context decides which rows are in scope;
 *   3. in Postgres, `submit_partner_application()` re-derives the agency from
 *      `current_agency_id()` and the RLS policies re-check it per row.
 *
 * A form field called `agencyId` would be ignored at every one of those steps.
 * There is deliberately nowhere for it to land: `ApplicationSubmission` has no
 * such property, so adding one to the form is a change no compiler, no
 * repository and no policy would honour.
 *
 * WHAT A PARTNER STILL CANNOT DO THROUGH THIS FILE
 *   · choose the stage, the reference, the source, or the document status
 *   · approve or reject a document (`documents.review` is admin-guarded)
 *   · move a case, admit a student, issue a letter, sign a contract, or see
 *     a single financial figure
 *
 * The refusals that matter are in the database. These are the first of three.
 */

/* -------------------------------------------------------------------------- */
/*  1. File a student                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Registers one of the agency's students and submits the dossier, in the same
 * transaction the public wizard uses.
 *
 * VALIDATION IS THE PUBLIC PATH'S, IMPORTED RATHER THAN RESTATED. Two intake
 * paths that disagree about what a complete application is are two definitions
 * of a complete application, and the one that is wrong is whichever the admin
 * is not looking at. `intakeSchema`, `intakeDocumentSchema` and
 * `missingMandatory` are the same modules `/apply` posts through.
 *
 * A SUSPENDED OR PENDING AGENCY IS REFUSED, and not here: `is_active_partner()`
 * decides it inside the database, before a row exists to clean up. The mock
 * repository re-checks `agency.status === 'active'` for the same reason.
 */
export async function submitPartnerApplication(
  formData: FormData,
): Promise<ActionResult<{ reference: string; studentId: string }>> {
  const user = await requireRole('partner');
  const ctx = repositoryContext(user);

  // Belt and braces against a future where `repositoryContext` is relaxed: a
  // partner session with no agency has nothing to file a student under, and
  // must never fall through to a repository that might read `null` as "all".
  if (ctx.role !== 'partner' || !ctx.agencyId) {
    return { ok: false, error: 'partner.intake.errors.noAgency' };
  }

  /**
   * Every key of `intakeSchema`, read from the schema itself.
   *
   * A field the schema requires and this object omits parses as `undefined`
   * and fails on a form that was filled in correctly — which is exactly what
   * happened to `city` on the public path. `intakeFields` is derived from the
   * schema so the two cannot drift apart again.
   */
  const parsed = intakeSchema.safeParse(
    Object.fromEntries(intakeFields.map((field) => [field, formData.get(field)])),
  );

  if (!parsed.success) {
    return {
      ok: false,
      error: 'partner.intake.errors.invalidInput',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const documents: (IntakeDocumentInput & { bytes: Uint8Array })[] = [];

  for (const [field, value] of formData.entries()) {
    const match = /^documents\[(.+)\]$/.exec(field);
    if (!match || !(value instanceof File)) continue;
    if (value.size === 0) return { ok: false, error: 'partner.intake.errors.emptyFile' };

    const document = intakeDocumentSchema.safeParse({
      kind: match[1],
      fileName: value.name,
      mimeType: value.type,
      sizeBytes: value.size,
    });
    if (!document.success) return { ok: false, error: 'partner.intake.errors.unsupportedFile' };

    documents.push({ ...document.data, bytes: new Uint8Array(await value.arrayBuffer()) });
  }

  const missing = missingMandatory(parsed.data.educationBackground, documents);
  if (missing.length > 0) return { ok: false, error: 'partner.intake.errors.documentsMissing' };

  const submission: ApplicationSubmission = { ...parsed.data, documents };
  const result = await getRepositories().applications.submitForAgency(ctx, submission);

  if (!result.ok) return { ok: false, error: `partner.intake.errors.${result.error}` };

  /**
   * No `revalidatePath`. Every partner and admin screen is `force-dynamic`, so
   * the new student is on the next read either way — and a partner request
   * invalidating admin route caches would be a partner reaching into the
   * operator's process.
   */
  return { ok: true, data: { reference: result.reference, studentId: result.studentId } };
}

/* -------------------------------------------------------------------------- */
/*  2. Add a document to a student the agency already owns                    */
/* -------------------------------------------------------------------------- */

/** The kinds a dossier slot can be. Anything else is not a requirement. */
const DOCUMENT_KINDS = new Set<string>(DOSSIER_REQUIREMENTS.map((r) => r.kind));

/**
 * Uploads one document against an existing student.
 *
 * `studentId` IS THE ONLY THING THE CALLER CHOOSES, and choosing it wrong is
 * not a way in: the repository re-reads the student through the caller's own
 * scope before it writes, so an id belonging to another agency comes back as
 * "not found" rather than as a write. In production that read is an RLS-filtered
 * `select` — the database refuses it, not this function.
 *
 * THE STORAGE KEY IS BUILT SERVER-SIDE from the id the read confirmed. A path
 * from the client is how somebody writes into another student's folder.
 *
 * REPLACING A REJECTED DOCUMENT IS AN INSERT. `buildDossier` reads the newest
 * of each kind, so the new file supersedes the refused one and the refusal
 * survives as the record of what was wrong. A partner has no UPDATE on
 * `documents` precisely so a rejection cannot be edited away.
 */
export async function uploadStudentDocument(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  const user = await requireRole('partner');
  const ctx = repositoryContext(user);

  if (ctx.role !== 'partner' || !ctx.agencyId) {
    return { ok: false, error: 'partner.intake.errors.noAgency' };
  }

  const studentId = String(formData.get('studentId') ?? '');
  const kind = String(formData.get('kind') ?? '');
  const file = formData.get('file');

  if (!studentId) return { ok: false, error: 'partner.intake.errors.invalidInput' };
  if (!DOCUMENT_KINDS.has(kind)) return { ok: false, error: 'partner.intake.errors.invalidInput' };
  if (!(file instanceof File)) return { ok: false, error: 'partner.intake.errors.invalidInput' };
  if (file.size === 0) return { ok: false, error: 'partner.intake.errors.emptyFile' };

  // The same MIME and size rules the wizard applies, from the same module. The
  // repository applies them again — this is for the message, not the refusal.
  const document = intakeDocumentSchema.safeParse({
    kind,
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
  });
  if (!document.success) return { ok: false, error: 'partner.intake.errors.unsupportedFile' };

  const result = await getRepositories().documents.upload(ctx, {
    studentId,
    kind: kind as DocumentKind,
    fileName: document.data.fileName,
    mimeType: document.data.mimeType,
    sizeBytes: document.data.sizeBytes,
    bytes: new Uint8Array(await file.arrayBuffer()),
  });

  if (!result.ok || !result.id) {
    return { ok: false, error: `partner.intake.errors.${result.error ?? 'uploadFailed'}` };
  }

  return { ok: true, data: { id: result.id } };
}
