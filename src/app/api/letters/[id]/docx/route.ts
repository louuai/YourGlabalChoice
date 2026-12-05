import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { buildAdmissionLetterDocx, letterFileName } from '@/features/letters/export/docx';
import { formatDate } from '@/lib/format';
import { letterTemplate } from '@/config/letter-template';

export const dynamic = 'force-dynamic';

/**
 * DOCX DOWNLOAD
 *
 * Authorization is done here, server-side, exactly as on a page: the route
 * requires an admin session and then reads the letter through the repository,
 * which returns null for anything the caller may not see. A route handler is
 * not a back door — it is subject to the same guard and the same RLS.
 *
 * The response is `Content-Disposition: attachment`, so the browser saves it
 * rather than trying to render a zip. Nothing is cached: the document contains
 * a student's identity details and must not sit in a shared proxy.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const user = await requireRole('admin');
  const repos = getRepositories();
  const detail = await repos.letters.getById(repositoryContext(user), id);

  if (!detail) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }

  const { letter, student } = detail;

  // A draft has not been issued. Exporting one would put an unissued document
  // into circulation looking finished, so it is refused.
  if (letter.status === 'draft') {
    return NextResponse.json({ error: 'not_issued' }, { status: 409 });
  }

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

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${letterFileName(student.full_name, letter.reference, 'docx')}"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-store, must-revalidate',
      },
    });
  } catch (error) {
    // The template is a file on disk; if it is missing or malformed the honest
    // answer is a failure, not a blank document.
    console.error('[letters/docx]', error);
    return NextResponse.json({ error: 'template_unavailable' }, { status: 500 });
  }
}
