import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { buildReceiptPdf } from '@/features/payments/export/pdf';
import { buildReceipt, receiptFileName } from '@/features/payments/receipt';

export const dynamic = 'force-dynamic';

/**
 * THE RECEIPT FOR A CASE RECORDED UNDER THE OLD ALL-OR-NOTHING SCHEME
 *
 * Kept because those payments exist and their slips must keep resolving. It
 * reads the superseded `applications.payment_*` columns, and `buildReceipt`
 * with no `ledger` block produces exactly what the old scheme meant: account
 * equals payment, balance zero. New payments go through the ledger route.
 *
 * Authorization happens here, server-side, exactly as on a page: an admin
 * session is required and the application is then read through the repository,
 * which returns null for anything the caller may not see.
 *
 * An application with no recorded payment gets a 409 rather than a blank form —
 * a receipt slip for money nobody received should not exist as a file.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const download = new URL(request.url).searchParams.get('download') === '1';

  const user = await requireRole('admin');
  const ctx = repositoryContext(user);
  const repos = getRepositories();

  const detail = await repos.applications.getById(ctx, id);
  if (!detail) return NextResponse.json({ error: 'not_found' }, { status: 404 });

  const { application, student } = detail;
  if (!application.payment_received_at || application.payment_amount === null) {
    return NextResponse.json({ error: 'not_paid' }, { status: 409 });
  }

  const program = application.program_id
    ? await repos.programs.getById(ctx, application.program_id)
    : null;

  try {
    const buffer = await buildReceiptPdf(
      buildReceipt({
        applicationReference: application.reference,
        studentName: student.full_name,
        programTitle: program?.name ?? null,
        paymentReceivedAt: application.payment_received_at,
        paymentAmount: application.payment_amount,
        paymentCurrency: application.payment_currency ?? 'USD',
        paymentMethod: application.payment_method ?? 'cash',
        paymentReference: application.payment_reference,
        recordedByName: null,
      }),
    );

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${receiptFileName(application.reference, 'pdf')}"`,
        'Content-Length': String(buffer.length),
        // A student's name and a sum of money. Never in a shared cache.
        'Cache-Control': 'no-store, must-revalidate',
      },
    });
  } catch (error) {
    console.error('[applications/receipt/pdf]', error);
    return NextResponse.json({ error: 'export_failed' }, { status: 500 });
  }
}
