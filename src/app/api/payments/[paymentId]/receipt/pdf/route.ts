import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { buildReceiptPdf } from '@/features/payments/export/pdf';
import { buildReceipt, receiptFileName } from '@/features/payments/receipt';

export const dynamic = 'force-dynamic';

/**
 * THE RECEIPT FOR ONE PAYMENT
 *
 * One document and one route. The .docx export and the HTML print sheet are
 * gone: neither could carry YCG's own slip, and each was a second place the
 * figures could drift from the payment row. `?download=1` changes only the
 * Content-Disposition — the bytes are identical either way.
 *
 * Authorization is done here, server-side, exactly as on a page: an admin
 * session, then a repository read that returns null for a non-admin and for
 * anything RLS hides. A route handler is not a back door.
 *
 * NO STORAGE PATH IS INVOLVED, anywhere. There is no stored object to leak:
 * the file is built in memory from the payment row and streamed. The URL
 * carries a payment id, which is meaningless without an admin session.
 *
 * `Cache-Control: no-store` — a student's name and a sum of money must not sit
 * in a shared cache.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ paymentId: string }> },
) {
  const { paymentId } = await params;
  const download = new URL(request.url).searchParams.get('download') === '1';

  const user = await requireRole('admin');
  const detail = await getRepositories().payments.receipt(
    repositoryContext(user),
    paymentId,
  );
  if (!detail) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }

  const { payment } = detail;

  try {
    const receipt = buildReceipt({
      applicationReference: detail.applicationReference,
      studentName: detail.studentName,
      programTitle: detail.programName,
      paymentReceivedAt: payment.paidOn,
      paymentAmount: payment.amount,
      paymentCurrency: payment.currency,
      paymentMethod: payment.method,
      paymentReference: payment.reference,
      recordedByName: null,
      // THE FROZEN SNAPSHOT, not a live sum. See `receipt.ts`.
      ledger: {
        sequence: payment.sequence,
        totalDueAtPayment: payment.totalDueAtPayment,
        balanceAfter: payment.balanceAfter,
      },
    });
    const buffer = await buildReceiptPdf(receipt);

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/pdf',
        // `receipt-YCG-2026-000012-02.pdf` — the slash in the receipt number
        // is not a filename character, and `receiptFileName` strips it.
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${receiptFileName(receipt.number, 'pdf')}"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-store, must-revalidate',
      },
    });
  } catch (error) {
    console.error('[payments/receipt/pdf]', error);
    return NextResponse.json({ error: 'export_failed' }, { status: 500 });
  }
}
