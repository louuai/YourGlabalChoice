'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { sendEmail, isEmailConfigured } from '@/lib/email';
import { buildAdmissionLetterDocx, letterFileName } from '@/features/letters/export/docx';
import { letterTemplate } from '@/config/letter-template';
import { formatDate } from '@/lib/format';
import { absoluteUrl } from '@/lib/utils';
import type { ActionResult } from '@/types';

/**
 * SEND THE ADMISSION LETTER TO THE STUDENT
 *
 * Four things are checked before anything leaves the building, in this order:
 *
 *   1. The caller is an admin. Sending on the organisation's letterhead is not
 *      a partner action.
 *   2. The letter exists and this caller may see it — the repository returns
 *      null otherwise, so a guessed id sends nothing.
 *   3. The letter is ISSUED. A draft has not been approved for release and a
 *      revoked letter has been withdrawn; emailing either would put a document
 *      into a student's inbox that the system does not stand behind.
 *   4. A provider is configured. If not, the action says so plainly instead of
 *      reporting a success that did not happen.
 *
 * THE RECIPIENT IS NOT ACCEPTED FROM THE FORM.
 *
 * The address is read from the student record server-side. A form field would
 * let anyone who can reach this action redirect an official letter — carrying
 * the student's passport number — to an address of their choosing. The UI
 * displays the address so the operator can see where it is going; it does not
 * submit it.
 */
const schema = z.object({ letterId: z.string().min(1) });

export async function sendAdmissionLetter(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = schema.safeParse({ letterId: formData.get('letterId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const repos = getRepositories();
  const detail = await repos.letters.getById(repositoryContext(user), parsed.data.letterId);
  if (!detail) return { ok: false, error: 'crm.errors.notFound' };

  const { letter, student } = detail;

  if (letter.status !== 'issued') {
    return { ok: false, error: 'crm.errors.letterNotIssued' };
  }
  if (!isEmailConfigured) {
    return { ok: false, error: 'crm.errors.emailNotConfigured' };
  }
  if (!student.email) {
    return { ok: false, error: 'crm.errors.noRecipient' };
  }

  let attachment;
  try {
    const buffer = await buildAdmissionLetterDocx({
      fullName: student.full_name,
      dateOfBirth: student.date_of_birth ? formatDate(student.date_of_birth, 'en') : null,
      nationality: student.nationality,
      passportNumber: detail.passportNumber,
      academicYear: letter.academic_year || letterTemplate.academicYear,
      reference: letter.reference.split('-').pop() ?? letter.reference,
      issuedOn: letter.issued_at ? formatDate(letter.issued_at, 'en') : null,
    });
    attachment = {
      filename: letterFileName(student.full_name, letter.reference, 'docx'),
      content: buffer,
      contentType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  } catch (error) {
    console.error('[letters/send] could not build the attachment', error);
    return { ok: false, error: 'crm.errors.templateUnavailable' };
  }

  // Plain text only. An admission letter is forwarded to embassies and
  // universities, and plain text survives that intact where HTML often does
  // not. The document itself is the attachment.
  const text = [
    `Dear ${student.full_name},`,
    '',
    'Please find attached your official admission and acceptance letter for',
    'Bukhara State Medical Institute named after Abu Ali ibn Sino.',
    '',
    `Reference: ${letter.reference}`,
    '',
    'Please read the conditions in the letter carefully, in particular the',
    'tuition payment deadline and the registration requirements on arrival.',
    '',
    'Kind regards,',
    letterTemplate.organisation.name,
    letterTemplate.organisation.subtitle,
    absoluteUrl('/'),
  ].join('\n');

  const result = await sendEmail({
    to: student.email,
    subject: `Admission letter — ${letter.reference}`,
    text,
    attachments: [attachment],
    replyTo: letterTemplate.organisation.email,
  });

  if (!result.ok) {
    return {
      ok: false,
      error:
        result.reason === 'not_configured'
          ? 'crm.errors.emailNotConfigured'
          : 'crm.errors.emailFailed',
    };
  }

  // NOTE: delivery is not recorded on the letter. There is no `sent_at` column
  // and adding one is a schema change, so the UI does not claim a send history.
  return { ok: true, data: undefined };
}
