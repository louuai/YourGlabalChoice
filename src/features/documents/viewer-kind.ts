/**
 * What the viewer can actually render for a given MIME type.
 *
 * WHY THIS IS ITS OWN MODULE
 *
 * It lives outside `document-viewer.tsx` because that file is `'use client'`,
 * and a client module may only export components across the server/client
 * boundary — a plain function exported from one becomes a reference the server
 * cannot invoke. Calling it from a Server Component fails at runtime with
 * "Attempted to call viewerKindFor() from the server", and the page renders
 * its shell with an empty body.
 *
 * Keeping the pure logic in a neutral module means both sides can use it: the
 * page decides the kind server-side, the viewer renders accordingly.
 */
export type ViewerKind = 'pdf' | 'image' | 'unsupported';

export function viewerKindFor(mimeType: string): ViewerKind {
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType.startsWith('image/')) return 'image';
  return 'unsupported';
}
