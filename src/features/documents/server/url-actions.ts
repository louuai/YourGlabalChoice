'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import type { ActionResult } from '@/types';

/**
 * A SIGNED URL, ON DEMAND
 * =======================
 *
 * WHY THIS EXISTS
 *
 * The case page used to mint a signed URL for EVERY document while rendering,
 * so it could hand the whole set to the viewer. With a six-document dossier
 * that is twelve round trips before anything appears — one row read plus one
 * storage signing call per document — and the admin opens at most one of them.
 * It was the largest single cost of opening a case, and all of it was spent on
 * documents nobody had asked to see.
 *
 * Now the page ships metadata only, and the URL for one document is minted
 * when that document is selected.
 *
 * THE AUTHORIZATION IS UNCHANGED, AND THAT IS THE POINT
 *
 * This is not a shortcut around the guard. It runs `requireRole('admin')` and
 * then goes through `documents.signedUrl`, which reads the row first — so RLS
 * decides whether this caller may see the document at all before any URL
 * exists. A guessed id returns null, exactly as it did when the page did this
 * eagerly. The only thing that moved is WHEN the work happens.
 *
 * The URL is short-lived by construction (SIGNED_URL_TTL), so fetching it at
 * the moment of use is also more correct than minting it at render time and
 * letting it age on the page.
 */
const schema = z.object({ documentId: z.string().min(1) });

export async function getDocumentUrl(
  formData: FormData,
): Promise<ActionResult<{ url: string | null }>> {
  const user = await requireRole('admin');

  const parsed = schema.safeParse({ documentId: formData.get('documentId') });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const signed = await getRepositories().documents.signedUrl(
    repositoryContext(user),
    parsed.data.documentId,
  );

  // A null URL is a legitimate answer, not a failure: mock mode has no bucket,
  // and the viewer renders its honest "storage unavailable" state for it.
  return { ok: true, data: { url: signed?.url ?? null } };
}
