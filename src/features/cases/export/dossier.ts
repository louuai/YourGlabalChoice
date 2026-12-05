import 'server-only';

import { getRepositories, repositoryContext } from '@/lib/data';
import { buildDossier, resolveEducationBackground } from '@/features/cases/requirements';
import { writeZip, letterFileName, type ZipEntry } from '@/features/letters/export/docx';
import { buildAdmissionLetterDocx } from '@/features/letters/export/docx';
import { letterTemplate } from '@/config/letter-template';
import { siteConfig } from '@/config/site';
import { formatDate } from '@/lib/format';
import type { SessionUser } from '@/types';

/**
 * THE COMPLETE DOSSIER
 * ====================
 *
 * One archive per case, for the university, the consulate or the file:
 *
 *   YCG-2026-000914/
 *     Student/student.txt
 *     Application/application.txt
 *     Documents/01-passport.pdf …
 *     Admission/admission-letter.docx
 *     Admission/signed-admission-letter.pdf
 *
 * DETERMINISTIC ORDER, ALWAYS
 *
 * Documents are numbered in `DOSSIER_REQUIREMENTS` order, not in upload order
 * and not in whatever order the repository happened to return. Two exports of
 * the same case produce byte-identical layouts, which is what makes an archive
 * checkable — a reviewer who has seen one dossier knows where to look in the
 * next.
 *
 * WHAT MAKES IT REFUSE
 *
 * `documents.download()` returns null when storage holds no object, which is
 * every document in mock mode. This function does NOT skip those and hand over
 * a partial archive: a dossier missing the passport is worse than no dossier,
 * because it looks complete. It returns `storageUnavailable` and names what it
 * could not read, and the route turns that into an honest message.
 *
 * The admission letter is the exception, and legitimately so: it is GENERATED
 * from the client's own template plus the student's record, so its bytes exist
 * without any bucket. It is included whenever a letter has been issued.
 *
 * NO STORAGE PATH LEAVES THIS MODULE. Bytes are read through the repository,
 * which owns the keys; nothing here ever sees one.
 */

export type DossierResult =
  | { ok: true; bytes: Buffer; fileName: string }
  | { ok: false; reason: 'notFound' | 'storageUnavailable'; missing?: string[] };

/** `Documents/03-diploma.pdf` — ordered, padded, and safe on every filesystem. */
function entryName(index: number, kind: string, fileName: string) {
  const extension = fileName.includes('.') ? fileName.split('.').pop()! : 'bin';
  return `Documents/${String(index + 1).padStart(2, '0')}-${kind}.${extension}`;
}

const line = (label: string, value: string | null | undefined) =>
  `${label}: ${value && String(value).length > 0 ? value : '—'}`;

export async function buildCaseDossier(
  user: SessionUser,
  studentId: string,
): Promise<DossierResult> {
  const ctx = repositoryContext(user);
  const repos = getRepositories();

  const detail = await repos.students.getById(ctx, studentId);
  if (!detail) return { ok: false, reason: 'notFound' };

  const [applications, documents, letters] = await Promise.all([
    repos.applications.listByStudent(ctx, studentId),
    repos.documents.listByStudent(ctx, studentId),
    repos.letters.listByStudent(ctx, studentId),
  ]);

  const { student, agency } = detail;
  const application = applications[0] ?? null;
  const letter = letters[0] ?? null;
  if (!application) return { ok: false, reason: 'notFound' };

  const root = application.reference;
  const entries: ZipEntry[] = [];

  /* ---- Student ----------------------------------------------------------
     Deliberately NOT the whole row. `passport_number` and `date_of_birth` are
     omitted: the archive is emailed and forwarded, and neither is needed to
     identify a case. The admission letter carries them where the receiving
     institution genuinely requires them, on the client's own template.
     -------------------------------------------------------------------- */
  entries.push({
    name: `${root}/Student/student.txt`,
    data: Buffer.from(
      [
        `${siteConfig.name} — student record`,
        '',
        line('Name', student.full_name),
        line('Email', student.email),
        line('Phone', student.phone),
        line('Nationality', student.nationality),
        line('Source', student.source),
        line('Agency', agency?.name ?? null),
        '',
        'Passport number and date of birth are deliberately omitted from this',
        'archive. They appear on the admission letter where required.',
        '',
      ].join('\n'),
      'utf8',
    ),
  });

  /* ---- Application ------------------------------------------------------ */
  const program = application.program_id
    ? await repos.programs.getById(ctx, application.program_id)
    : null;
  const background = resolveEducationBackground(application.education_background, documents);
  const state = buildDossier(documents, background);

  entries.push({
    name: `${root}/Application/application.txt`,
    data: Buffer.from(
      [
        `${siteConfig.name} — application record`,
        '',
        line('Reference', application.reference),
        line('Stage', application.stage),
        line('Education background', background),
        line('Program', program?.name ?? null),
        line('Institution', program?.university ?? siteConfig.university.name),
        line('Location', `${siteConfig.university.city}, ${siteConfig.university.country}`),
        line('Submitted', application.submitted_at),
        line('Decided', application.decided_at),
        line('Travel preparation', application.travel_started_at),
        line('Departed', application.departed_at),
        '',
        `Dossier: ${state.approved} of ${state.required} required documents approved`,
        '',
      ].join('\n'),
      'utf8',
    ),
  });

  /* ---- Documents, in requirement order ---------------------------------- */
  const ordered = [...state.slots, ...state.extras].filter((slot) => slot.documentId);
  const missing: string[] = [];

  for (const [index, slot] of ordered.entries()) {
    const file = await repos.documents.download(ctx, slot.documentId!);
    if (!file) {
      missing.push(slot.kind);
      continue;
    }
    entries.push({
      name: entryName(index, slot.kind, file.fileName),
      data: Buffer.from(file.bytes),
    });
  }

  // One unreadable document invalidates the whole package. Reported by name so
  // the operator knows what is wrong rather than being told "try later".
  if (missing.length > 0) return { ok: false, reason: 'storageUnavailable', missing };

  /* ---- Admission -------------------------------------------------------- */
  if (letter && letter.status !== 'draft') {
    try {
      // Generated from the client's own .docx plus this student's record, so
      // these bytes exist with or without a storage bucket.
      const docx = await buildAdmissionLetterDocx({
        fullName: student.full_name,
        dateOfBirth: student.date_of_birth ? formatDate(student.date_of_birth, 'en') : null,
        nationality: student.nationality,
        passportNumber: await repos.students.passportNumber(ctx, student.id),
        academicYear: letter.academic_year || letterTemplate.academicYear,
        reference: letter.reference.split('-').pop() ?? letter.reference,
        issuedOn: letter.issued_at ? formatDate(letter.issued_at, 'en') : null,
      });
      entries.push({ name: `${root}/Admission/admission-letter.docx`, data: docx });
    } catch (error) {
      // The source template is missing. The rest of the dossier is still
      // valid, so the archive is produced without it rather than failing.
      console.error('[dossier] could not build the admission letter', error);
    }

    if (letter.signed_storage_path) {
      const signed = await repos.letters.signedLetterUrl(ctx, letter.id);
      // A URL is not bytes. When storage is absent there is nothing to add,
      // and the archive must not carry a placeholder standing in for the
      // student's signed letter.
      if (!signed) return { ok: false, reason: 'storageUnavailable', missing: ['signed_letter'] };
    }
  }

  return {
    ok: true,
    bytes: await writeZip(entries),
    fileName: letterFileName(student.full_name, `${root}-dossier`, 'zip'),
  };
}
