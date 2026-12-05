'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { revalidateAdminAndPublic } from '@/lib/data/revalidate';
import { getRepositories, repositoryContext, usingMockData } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import type { ProgramInput } from '@/lib/data/types';
import {
  PROGRAM_IMAGE_MAX_BYTES,
  PROGRAM_IMAGE_MIME_TYPES,
  levelTariffSchema,
  programSchema,
} from '../schemas';
import type { AcademicLevel, ActionResult } from '@/types';

/**
 * PROGRAM CATALOGUE — ADMIN MUTATIONS
 * ===================================
 *
 * Same spine as every other admin action: requireRole → Zod → repository →
 * revalidate. The repository refuses a non-admin as well, and so do the
 * `programs_*_admin` RLS policies. Three layers, because the catalogue decides
 * what students can apply to.
 *
 * WHY REVALIDATION HITS THE PUBLIC SITE TOO
 *
 * A program is not an internal record. Publishing one changes the landing page
 * and the application form for every anonymous visitor, so the layout is
 * revalidated rather than the admin route — which also covers all four locales
 * in one call.
 */

/**
 * Uploads the illustration and returns its public URL.
 *
 * PUBLIC BY DESIGN, and the only object in this product that is. A program
 * image is marketing material shown to anonymous visitors; making it private
 * would mean a signed-URL round trip on every landing-page render. It lives in
 * its own bucket precisely so it is never confused with the private ones
 * holding passports and signed letters.
 *
 * Returns null in mock mode: there is no bucket, and inventing a URL that
 * resolves to nothing would put a broken image on the landing page.
 */
async function uploadProgramImage(file: File): Promise<string | null> {
  if (usingMockData) return null;

  const supabase = await createClient();
  // The path is built server-side from a random id. A client-supplied path is
  // how somebody overwrites another program's image.
  const path = `${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;

  const { error } = await supabase.storage
    .from('program-images')
    .upload(path, new Uint8Array(await file.arrayBuffer()), {
      contentType: file.type,
      upsert: false,
    });
  if (error) return null;

  const { data } = supabase.storage.from('program-images').getPublicUrl(path);
  return data.publicUrl;
}

/** Reads the shared shape out of FormData, including an optional new image. */
async function readInput(
  formData: FormData,
): Promise<{ ok: true; input: ProgramInput } | { ok: false; error: string }> {
  const parsed = programSchema.safeParse({
    name: formData.get('name'),
    slug: formData.get('slug'),
    degree: formData.get('degree') ?? '',
    description: formData.get('description') ?? '',
    durationYears: formData.get('durationYears') || null,
    language: formData.get('language') ?? '',
    imageUrl: formData.get('imageUrl') ?? '',
    position: formData.get('position') || 0,
    isActive: formData.get('isActive') === 'true',
    level: formData.get('level') ?? '',
    speciality: formData.get('speciality') ?? '',
    // `|| null` again: an empty field means "inherit the level's fee", and
    // coercing '' would give 0, which means "this program charges no fee" —
    // a different claim entirely.
    companyFee: formData.get('companyFee') || null,
    // `|| null` rather than `?? null`: an empty string means "no price on
    // file", and coercing '' would give 0, which the CHECK refuses anyway but
    // with an error the admin cannot act on.
    tuitionAmount: formData.get('tuitionAmount') || null,
    tuitionCurrency: formData.get('tuitionCurrency') || 'USD',
  });
  if (!parsed.success) return { ok: false, error: 'admin.programs.errors.invalidInput' };

  /**
   * A PROGRAM MUST END UP WITH A PRICE — from its level, or from its own field.
   *
   * This used to demand `tuitionAmount` outright. It cannot any more, and the
   * change is the point of the level tariffs: a bachelor program with no
   * tuition of its own is not priceless, it charges the contract's bachelor
   * tariff. Demanding the figure again would force an admin to retype 3,800 on
   * every bachelor program and would make the level's price a decoration.
   *
   * So the rule is the one that actually matters: SOMETHING must resolve. A
   * program with neither a level nor a tuition has no price anywhere, cannot
   * take a payment, and shows a blank on the landing page — which is worth
   * refusing at the point somebody could still fix it.
   *
   * THE COLUMN STAYS NULLABLE. Rows created before any of this exist and a
   * migration inventing figures for them would be a lie that ends on a
   * receipt; they simply render without a price until an admin classifies them.
   */
  const level = parsed.data.level || null;
  if ((parsed.data.tuitionAmount ?? null) === null && level === null) {
    return { ok: false, error: 'admin.programs.errors.tuitionRequired' };
  }

  let imageUrl = parsed.data.imageUrl || null;

  const file = formData.get('imageFile');
  if (file instanceof File && file.size > 0) {
    if (!(PROGRAM_IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
      return { ok: false, error: 'admin.programs.errors.unsupportedImage' };
    }
    if (file.size > PROGRAM_IMAGE_MAX_BYTES) {
      return { ok: false, error: 'admin.programs.errors.imageTooLarge' };
    }
    const uploaded = await uploadProgramImage(file);
    if (!uploaded) return { ok: false, error: 'admin.programs.errors.imageUploadFailed' };
    // An uploaded file wins over a pasted URL — the admin just chose it.
    imageUrl = uploaded;
  }

  return {
    ok: true,
    input: {
      name: parsed.data.name,
      slug: parsed.data.slug,
      degree: parsed.data.degree || null,
      description: parsed.data.description || null,
      durationYears: parsed.data.durationYears ?? null,
      language: parsed.data.language || null,
      imageUrl,
      position: parsed.data.position,
      isActive: parsed.data.isActive,
      tuitionAmount: parsed.data.tuitionAmount ?? null,
      tuitionCurrency: parsed.data.tuitionCurrency,
      level: level as ProgramInput['level'],
      speciality: parsed.data.speciality || null,
      companyFee: parsed.data.companyFee ?? null,
    },
  };
}

export async function createProgram(formData: FormData): Promise<ActionResult<{ id: string }>> {
  const user = await requireRole('admin');

  const read = await readInput(formData);
  if (!read.ok) return { ok: false, error: read.error };

  const result = await getRepositories().programs.create(repositoryContext(user), read.input);
  if (!result.ok || !result.id) {
    return { ok: false, error: `admin.programs.errors.${result.error ?? 'unknown'}` };
  }

  revalidateAdminAndPublic();
  return { ok: true, data: { id: result.id } };
}

export async function updateProgram(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsedId = z
    .object({ id: z.string().min(1) })
    .safeParse({ id: formData.get('id') });
  if (!parsedId.success) return { ok: false, error: 'admin.programs.errors.invalidInput' };

  const read = await readInput(formData);
  if (!read.ok) return { ok: false, error: read.error };

  const result = await getRepositories().programs.update(
    repositoryContext(user),
    parsedId.data.id,
    read.input,
  );
  if (!result.ok) return { ok: false, error: `admin.programs.errors.${result.error ?? 'unknown'}` };

  revalidateAdminAndPublic();
  return { ok: true, data: undefined };
}

/**
 * EDITS ONE LEVEL TARIFF.
 *
 * Admin only three times over: `requireRole` here, the role check in the
 * repository, and `program_levels_update_admin` in the database. There is no
 * create and no delete, in this file or in SQL — the three categories are the
 * contract's, and adding a fourth is a migration.
 *
 * WHAT IT CANNOT DO: move money that already exists. Every payment account
 * holds a `total_due` snapshotted when an admin opened it, and every receipt
 * prints figures copied onto the payment row. This changes what the NEXT
 * account is offered as a suggestion. No balance moves.
 */
export async function updateLevelTariff(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = levelTariffSchema.safeParse({
    level: formData.get('level'),
    tuitionAmount: formData.get('tuitionAmount'),
    tuitionCurrency: formData.get('tuitionCurrency') || 'USD',
    companyFee: formData.get('companyFee') ?? 0,
  });
  if (!parsed.success) return { ok: false, error: 'admin.programs.errors.invalidInput' };

  const result = await getRepositories().programs.updateLevel(
    repositoryContext(user),
    parsed.data.level as AcademicLevel,
    {
      tuitionAmount: parsed.data.tuitionAmount,
      tuitionCurrency: parsed.data.tuitionCurrency,
      companyFee: parsed.data.companyFee,
    },
  );
  if (!result.ok) return { ok: false, error: `admin.programs.errors.${result.error ?? 'unknown'}` };

  revalidateAdminAndPublic();
  return { ok: true, data: undefined };
}

/**
 * Publish or withdraw. There is no delete.
 *
 * A program an application already selected must keep showing on that case
 * forever; deleting it would either break the foreign key or null the column
 * and rewrite a student's history. Withdrawing removes it from the application
 * form and leaves every existing case untouched.
 */
export async function setProgramActive(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = z
    .object({ id: z.string().min(1), isActive: z.enum(['true', 'false']) })
    .safeParse({ id: formData.get('id'), isActive: formData.get('isActive') });
  if (!parsed.success) return { ok: false, error: 'admin.programs.errors.invalidInput' };

  const result = await getRepositories().programs.setActive(
    repositoryContext(user),
    parsed.data.id,
    parsed.data.isActive === 'true',
  );
  if (!result.ok) return { ok: false, error: `admin.programs.errors.${result.error ?? 'unknown'}` };

  revalidateAdminAndPublic();
  return { ok: true, data: undefined };
}
