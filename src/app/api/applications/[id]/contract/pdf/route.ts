import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { buildContractPdf, contractFileName } from '@/features/contracts/export/pdf';

export const dynamic = 'force-dynamic';

/**
 * CONTRACT PDF DOWNLOAD
 *
 * Authorization is done here, server-side, exactly as on a page: the route
 * requires an admin session and then reads the contract through the
 * repository, which returns null for anything the caller may not see. A route
 * handler is not a back door — it is subject to the same guard and the same
 * RLS.
 *
 * A CASE WITH NO GENERATED CONTRACT IS A 409, not an empty document. Exporting
 * one would put an unissued instrument into circulation looking finished,
 * which is the same rule the letter's export applies to a draft.
 *
 * ONE ROUTE, TWO DISPOSITIONS. Without `?download=1` the response is `inline`,
 * so the browser renders the contract in a tab — that is what "open the
 * contract" now does, and it shows the client's real document rather than an
 * HTML lookalike. With it, the browser saves the file.
 *
 * Nothing is cached: the document carries a student's passport number and must
 * not sit in a shared proxy.
 *
 * THE SEAL IS GATED ON THE RECORD, here, and passed to the exporter as a
 * boolean. A renderer that could decide to stamp a document on its own is a
 * renderer that will eventually stamp an unsigned one.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const download = new URL(request.url).searchParams.get('download') === '1';

  const user = await requireRole('admin');
  const detail = await getRepositories().contracts.getForCase(repositoryContext(user), id);

  if (!detail) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }
  if (!detail.generatedAt) {
    return NextResponse.json({ error: 'not_generated' }, { status: 409 });
  }

  try {
    const generated = new Date(detail.generatedAt);
    const buffer = await buildContractPdf({
      agreementNumber: detail.reference,
      day: String(generated.getUTCDate()),
      month: new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(
        generated,
      ),
      fullName: detail.studentName,
      nationality: detail.nationality,
      passportNumber: detail.passportNumber,
      speciality: detail.speciality,
      phone: detail.phone,
      email: detail.email,
      // THE SEAL GATE, read from the record. The exporter never decides this.
      ycgSigned: Boolean(detail.ycgSignedAt),
    });

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${contractFileName(detail.studentName, detail.reference, 'pdf')}"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-store, must-revalidate',
      },
    });
  } catch (error) {
    // The document is built from a template module rather than a file on disk,
    // so this is unlikely — but a failure is reported as a failure rather than
    // as a blank document.
    console.error('[contracts/pdf]', error);
    return NextResponse.json({ error: 'template_unavailable' }, { status: 500 });
  }
}
