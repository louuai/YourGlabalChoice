'use server';

import { z } from 'zod';
import { requireRole } from '@/lib/auth/guards';
import { revalidateAdmin } from '@/lib/data/revalidate';
import { getRepositories, repositoryContext } from '@/lib/data';
import type { ActionResult } from '@/types';

/**
 * DELETE A STUDENT, PERMANENTLY
 * =============================
 *
 * The only hard delete in the product. Everything else withdraws: a program is
 * deactivated, a letter revoked, an application rejected — because an
 * admissions file is a history somebody may need to read years later. This
 * exists for the cases where there is nothing to keep: a duplicate, a test
 * record, or a person exercising a right to erasure.
 *
 * THE NAME IS REQUIRED, AND IT IS NOT THEATRE
 *
 * The action refuses unless the caller sends back the student's exact name.
 * The control lives in a row menu on a list, one item below "view student",
 * and it destroys an entire case including passport scans. A dialog with a
 * Confirm button is dismissed by reflex; typing a name is not something anyone
 * does by accident, and it forces the operator to look at WHICH row they are
 * on before it happens.
 *
 * It is checked on the server rather than only in the dialog, because the
 * dialog is not a control.
 */
const schema = z.object({
  studentId: z.string().min(1),
  /** Must equal the student's `full_name`, verified server-side. */
  confirmation: z.string().min(1),
});

export async function deleteStudent(formData: FormData): Promise<ActionResult> {
  const user = await requireRole('admin');

  const parsed = schema.safeParse({
    studentId: formData.get('studentId'),
    confirmation: formData.get('confirmation'),
  });
  if (!parsed.success) return { ok: false, error: 'crm.errors.invalidInput' };

  const repos = getRepositories();
  const ctx = repositoryContext(user);

  // Read the student first, so the confirmation is compared against the stored
  // name rather than against anything the form supplied about itself.
  const detail = await repos.students.getById(ctx, parsed.data.studentId);
  if (!detail) return { ok: false, error: 'crm.errors.notFound' };

  const expected = detail.student.full_name.trim().toLowerCase();
  if (parsed.data.confirmation.trim().toLowerCase() !== expected) {
    return { ok: false, error: 'crm.errors.confirmationMismatch' };
  }

  const result = await repos.students.delete(ctx, parsed.data.studentId);
  if (!result.ok) return { ok: false, error: `crm.errors.${result.error ?? 'unknown'}` };

  // The student disappears from the list, the dashboard counters, the document
  // queue and the letters screen at once.
  revalidateAdmin();
  return { ok: true, data: undefined };
}
