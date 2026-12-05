import 'server-only';

import { createClient } from '@/lib/supabase/server';
import { requireRole, requireAgencyAccess } from '@/lib/auth/guards';
import { createStudentSchema } from '../schemas';
import type { ActionResult, StudentListItem, Student } from '@/types';

/**
 * STUDENTS — DATA ACCESS
 *
 * The pattern every feature follows. Three rules:
 *
 *  1. No raw Supabase call lives in a component. Queries live beside the
 *     feature they serve, so the column list and the authorization check stay
 *     next to each other and cannot drift.
 *
 *  2. Queries are NOT filtered by agency in application code. RLS already
 *     scopes every row to the caller — adding `.eq('agency_id', …)` here would
 *     duplicate the rule in a second place, and the second place is the one
 *     that eventually gets it wrong. The database is the filter.
 *
 *  3. Sensitive columns are opt-in. `passport_number` is never in a list
 *     projection; it takes a deliberate call to read one.
 */

/** Columns safe for any list view. Note the absence of passport_number. */
const LIST_COLUMNS =
  'id, profile_id, full_name, email, phone, nationality, date_of_birth, source, agency_id, status, created_at, updated_at';

/**
 * Students visible to the caller.
 *
 * Admin gets everyone, a partner gets their agency, a student gets themselves
 * — and none of that is expressed here. It is all RLS.
 */
export async function listStudents(): Promise<StudentListItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('students')
    .select(LIST_COLUMNS)
    .order('created_at', { ascending: false });

  if (error) throw new Error(`listStudents: ${error.message}`);
  return (data ?? []) as StudentListItem[];
}

/**
 * A single student including passport number.
 *
 * Separate from the list projection so reading identity-document data is an
 * explicit act that shows up in code review, rather than something that rides
 * along in a `select('*')`.
 */
export async function getStudentWithSensitiveData(id: string): Promise<Student | null> {
  await requireRole(['admin', 'partner']);

  const supabase = await createClient();
  const { data, error } = await supabase.from('students').select('*').eq('id', id).maybeSingle();

  if (error) throw new Error(`getStudent: ${error.message}`);
  return data;
}

/**
 * Creates a student.
 *
 * `agency_id` is taken from the caller's own profile, never from the form.
 * Even if it were taken from the form, the RLS WITH CHECK on
 * students_insert_partner would reject a mismatch — but not sending it at all
 * means there is nothing to reject.
 */
export async function createStudent(input: unknown): Promise<ActionResult<{ id: string }>> {
  const user = await requireRole(['admin', 'partner']);

  const parsed = createStudentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'students.errors.invalidInput',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = await createClient();
  const isPartner = user.role === 'partner';

  const { data, error } = await supabase
    .from('students')
    .insert({
      full_name: parsed.data.fullName,
      email: parsed.data.email,
      phone: parsed.data.phone,
      nationality: parsed.data.nationality,
      date_of_birth: parsed.data.dateOfBirth,
      // Derived from the session, not the request body.
      source: isPartner ? 'agency' : 'direct',
      agency_id: isPartner ? user.agencyId : null,
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: 'students.errors.createFailed' };
  return { ok: true, data: { id: data.id } };
}

/**
 * A short-lived signed URL for a private document.
 *
 * The ownership check is belt and braces: storage policies already enforce it,
 * but checking here means an authorization failure returns a clean error
 * rather than an opaque storage 400. Sixty seconds is long enough to start a
 * download and short enough that a leaked URL is worthless.
 */
export async function getDocumentUrl(
  studentAgencyId: string | null,
  storagePath: string,
): Promise<string | null> {
  if (studentAgencyId && !(await requireAgencyAccess(studentAgencyId))) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from('student-documents')
    .createSignedUrl(storagePath, 60);

  if (error) return null;
  return data.signedUrl;
}

/**
 * Builds the storage key for a document.
 *
 * Exported so there is exactly one implementation. The storage policies parse
 * ownership out of the first path segment, so a client-supplied path would let
 * a partner write into another agency's folder and have the policy agree with
 * them. The path is therefore always constructed server-side from ids the
 * database has already validated.
 */
export function buildDocumentPath(studentId: string, documentId: string, fileName: string) {
  const safeName = fileName.replace(/[^\w.\-]/g, '_').slice(0, 120);
  return `${studentId}/${documentId}/${safeName}`;
}
