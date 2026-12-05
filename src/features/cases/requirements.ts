import type {
  DocumentKind,
  DocumentStatus,
  EducationBackground,
  StoredDocument,
} from '@/types';

/**
 * WHAT A COMPLETE DOSSIER CONTAINS
 * ================================
 *
 * Until now the product could say "4 of 5 documents approved" only by counting
 * what happened to arrive. That answers "how much of what we received is
 * settled?" — not "is the dossier complete?", which is the question that
 * actually gates an admission decision. A student who uploaded one passport
 * and nothing else was showing 1/1 approved.
 *
 * This module states the requirement explicitly, so `missing` becomes a real
 * status rather than an absence nobody counted.
 *
 * WHY THE LIST IS HERE AND NOT IN THE DATABASE
 *
 * The requirement is a business rule, not a fact about a student. It changes
 * when YCG changes what it asks for, and it varies by the student's academic
 * situation — a first-year applicant is not asked for university transcripts.
 * Putting it in a table would mean a migration every time the rule changed and
 * a join every time the UI wanted to render a checklist.
 *
 * When F6 introduces the intake form, the same list drives which uploads the
 * student is asked for — one definition feeding both sides of the process.
 */

/**
 * The applicant's academic situation. Decides which documents are required.
 *
 * Re-exported rather than redeclared: the canonical definition is the database
 * enum (`public.education_background`), mirrored in `src/types/database.ts`.
 * Two hand-written copies of the same union is exactly how the two drift.
 */
export type { EducationBackground };

/**
 * Document kinds that used to be read as evidence of a transfer.
 *
 * Kept only for applications recorded before the background became explicit.
 * See `resolveEducationBackground` for why this must never win over a stated
 * value.
 */
const TRANSFER_EVIDENCE: readonly DocumentKind[] = ['transcript', 'university_records'];

/**
 * The background to build the checklist from.
 *
 * THE EXPLICIT VALUE ALWAYS WINS, and the reason is worth stating plainly.
 *
 * Inferring "transfer" from an uploaded transcript is circular: the upload is
 * the thing being required, so its absence removed the requirement. A transfer
 * student who had not yet sent their transcript was read as a first-year
 * applicant, the transcript was never listed as missing, the dossier reported
 * itself complete, and the admission gate opened on an incomplete file. The
 * check was satisfied by the absence of the document it was checking for.
 *
 * The inference survives only as a fallback for rows recorded before the
 * column existed, and only in the direction that can add a requirement — it
 * can promote first_year to transfer, never the reverse.
 */
export function resolveEducationBackground(
  stated: EducationBackground | null | undefined,
  documents: readonly StoredDocument[] = [],
): EducationBackground {
  if (stated) return stated;
  return documents.some((d) => TRANSFER_EVIDENCE.includes(d.kind)) ? 'transfer' : 'first_year';
}

export type DocumentRequirement = {
  kind: DocumentKind;
  /** Required for every applicant, or only for transfers. */
  appliesTo: readonly EducationBackground[];
  /** False for documents that help but do not block a decision. */
  mandatory: boolean;
};

/**
 * The YCG dossier. Order matters — it is the order the checklist renders in
 * and the order the dossier package will use.
 *
 * NOTE ON `medical_certificate`: it is requested but does not block the
 * admission decision, because it is routinely issued after acceptance and
 * before travel. Marking it mandatory would stall every case at the last step.
 */
export const DOSSIER_REQUIREMENTS: readonly DocumentRequirement[] = [
  /*
   * THE PASSPORT IS BOTH A NUMBER AND A DOCUMENT.
   *
   * Two different things, and neither substitutes for the other:
   *
   *  · `student_identity.passport_number` is what the admission letter and the
   *    visa file need in readable form. It is TYPED by the applicant at intake
   *    — see `passportNumber` in features/applications/intake.ts.
   *  · THIS SLOT is the evidence. It is what lets an admin confirm that the
   *    number the applicant typed is the number printed in the booklet.
   *
   * A previous revision removed this slot, reasoning that "the safest copy of a
   * passport is the one never uploaded". That is true about storage risk and
   * false about verification: a typed number nobody can check against a
   * document is an unverified claim printed on a letter that goes to a
   * consulate. The number without the scan cannot be trusted; the scan without
   * the number cannot be read by the letter template.
   *
   * The storage risk that reasoning identified is real, and it is answered
   * where it belongs — the object lives in a PRIVATE bucket and is reachable
   * only through a 60-second signed URL minted server-side after
   * `can_access_student_files()` has already agreed. It is not answered by
   * declining to collect the evidence.
   *
   * DO NOT derive the number from this document. The applicant states the
   * number; the document is what an admin checks it against. Deriving one from
   * the other collapses two independent facts into one and removes the check.
   *
   * FOR WHOEVER EDITS THIS LINE NEXT: the mandatory kinds are duplicated inside
   * `submit_application()` in SQL, because a database function cannot import
   * TypeScript and an incomplete dossier must be refused even when the
   * application layer is bypassed entirely. Change one, change the other.
   */
  { kind: 'passport', appliesTo: ['first_year', 'transfer'], mandatory: true },
  { kind: 'photo', appliesTo: ['first_year', 'transfer'], mandatory: true },
  { kind: 'diploma', appliesTo: ['first_year', 'transfer'], mandatory: true },
  { kind: 'transcript', appliesTo: ['transfer'], mandatory: true },
  // A transfer is an application to continue a degree already begun, so the
  // record of what was already studied is part of the decision, not a nicety.
  // `university_records` entered the enum in the case-workflow migration for
  // exactly this dossier and was required by nothing until now.
  { kind: 'university_records', appliesTo: ['transfer'], mandatory: true },
  { kind: 'medical_certificate', appliesTo: ['first_year', 'transfer'], mandatory: false },
] as const;

/** Status of one slot in the checklist. */
export type RequirementStatus = DocumentStatus | 'missing';

export type RequirementSlot = {
  kind: DocumentKind;
  status: RequirementStatus;
  mandatory: boolean;
  /** The document filling this slot, if one has been uploaded. */
  documentId: string | null;
  fileName: string | null;
  uploadedAt: string | null;
  rejectionReason: string | null;
};

export type DossierState = {
  slots: readonly RequirementSlot[];
  /** Documents on file that are not part of the requirement list. */
  extras: readonly RequirementSlot[];
  uploaded: number;
  required: number;
  approved: number;
  pending: number;
  rejected: number;
  /** Mandatory slots with nothing approved in them yet. Gates the decision. */
  missingRequired: number;
  complete: boolean;
};

/**
 * Builds the checklist for one student.
 *
 * When several documents share a kind — a student re-uploading after a
 * rejection — the most recent wins, because that is the one under review.
 * The earlier ones remain in the record; they simply do not represent the
 * current state of the slot.
 */
export function buildDossier(
  documents: readonly StoredDocument[],
  background: EducationBackground = 'first_year',
): DossierState {
  const newestByKind = new Map<DocumentKind, StoredDocument>();
  for (const document of documents) {
    const existing = newestByKind.get(document.kind);
    if (!existing || document.created_at > existing.created_at) {
      newestByKind.set(document.kind, document);
    }
  }

  const applicable = DOSSIER_REQUIREMENTS.filter((r) => r.appliesTo.includes(background));

  const slots: RequirementSlot[] = applicable.map((requirement) => {
    const document = newestByKind.get(requirement.kind);
    return {
      kind: requirement.kind,
      status: document ? document.status : 'missing',
      mandatory: requirement.mandatory,
      documentId: document?.id ?? null,
      fileName: document?.file_name ?? null,
      uploadedAt: document?.created_at ?? null,
      rejectionReason: document?.rejection_reason ?? null,
    };
  });

  // Anything uploaded that the checklist did not ask for still belongs in the
  // dossier — an admin must be able to see and review it.
  const required = new Set(applicable.map((r) => r.kind));
  const extras: RequirementSlot[] = [...newestByKind.values()]
    .filter((d) => !required.has(d.kind))
    .map((d) => ({
      kind: d.kind,
      status: d.status,
      mandatory: false,
      documentId: d.id,
      fileName: d.file_name,
      uploadedAt: d.created_at,
      rejectionReason: d.rejection_reason,
    }));

  const all = [...slots, ...extras];
  const count = (s: RequirementStatus) => all.filter((x) => x.status === s).length;

  const missingRequired = slots.filter(
    (s) => s.mandatory && s.status !== 'approved',
  ).length;

  return {
    slots,
    extras,
    uploaded: all.filter((s) => s.status !== 'missing').length,
    required: slots.filter((s) => s.mandatory).length,
    approved: count('approved'),
    pending: count('pending'),
    rejected: count('rejected'),
    missingRequired,
    complete: missingRequired === 0,
  };
}

/**
 * The next document an admin should look at: the oldest still pending.
 * Returns null when nothing is waiting, which is what ends the review loop.
 */
export function nextPendingSlot(dossier: DossierState): RequirementSlot | null {
  const waiting = [...dossier.slots, ...dossier.extras]
    .filter((s) => s.status === 'pending' && s.documentId)
    .sort((a, b) => (a.uploadedAt ?? '').localeCompare(b.uploadedAt ?? ''));
  return waiting[0] ?? null;
}
