import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/guards';
import { buildCaseDossier } from '@/features/cases/export/dossier';

export const dynamic = 'force-dynamic';

/**
 * COMPLETE DOSSIER DOWNLOAD
 *
 * Same shape as the .docx route, and for the same reasons: an admin session is
 * required here, server-side, and every record is read through the repository,
 * which returns nothing for a student the caller may not see. A route handler
 * is not a back door.
 *
 * 409 WHEN THERE ARE NO BYTES
 *
 * `buildCaseDossier` refuses rather than shipping a partial archive when a
 * document's object cannot be read — which is every document while storage is
 * unconnected. The client shows the honest explanation; it does not receive a
 * zip that looks complete and is not. The names of the unreadable documents
 * come back with the error so the message can be specific.
 *
 * Nothing is cached: the archive contains a student's file.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireRole('admin');

  const result = await buildCaseDossier(user, id);

  if (!result.ok) {
    return NextResponse.json(
      { error: result.reason, missing: result.missing ?? [] },
      { status: result.reason === 'notFound' ? 404 : 409 },
    );
  }

  return new NextResponse(new Uint8Array(result.bytes), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${result.fileName}"`,
      'Content-Length': String(result.bytes.length),
      'Cache-Control': 'no-store, must-revalidate',
    },
  });
}
