-- ============================================================================
--  ANONYMOUS INTAKE UPLOADS
--
--  THE PROBLEM
--
--  A prospective student attaches their passport before any student row
--  exists. Two things in 20260101000400_storage.sql make that impossible:
--
--   1. Every policy on `student-documents` is `to authenticated`. An anonymous
--      applicant matches none of them, so the upload is refused outright.
--
--   2. The path contract is `<student_id>/<...>`, and the policies cast the
--      first folder to uuid. There is no student id yet, so the intake writes
--      to `intake/<random>/<...>` — and `'intake'::uuid` does not merely fail
--      the check, it RAISES. The original comment claimed a malformed key
--      "simply denies"; it does not. `invalid_text_representation` aborts the
--      statement.
--
--  THE SHAPE OF THE FIX
--
--  A staging prefix, and nothing wider. Anonymous callers may INSERT under
--  `intake/` and may do NOTHING else — no read, no update, no delete, no
--  access to any other prefix. A leaked object key is unusable without a
--  session, exactly as before.
--
--  WHAT THIS COSTS, STATED PLAINLY
--
--  Anyone on the internet can now write objects into `intake/`. The bucket's
--  own `file_size_limit` (10 MB) and `allowed_mime_types` bound each one, and
--  nothing anonymous can read them back — but unreferenced files will
--  accumulate when somebody abandons a form or a submission rolls back. That
--  is storage rubbish, not a data leak, and it needs a sweep job:
--
--      delete objects under `intake/` older than 24h with no row in
--      public.documents referencing their path.
--
--  The alternative — uploading server-side with the service-role key — was
--  rejected because it would make application code the security boundary
--  instead of the database, which is the one thing this schema consistently
--  refuses to do.
-- ============================================================================

-- ---------------------------------------------------------------------------
--  A cast that cannot raise
--
--  Returns the student id when the first folder looks like a uuid, and NULL
--  otherwise. Every policy below tests for NULL before using it, so a
--  malformed or staged key denies quietly instead of erroring.
-- ---------------------------------------------------------------------------

create or replace function public.student_folder_id(p_name text)
returns uuid
language sql
immutable
set search_path = public, storage, pg_temp
as $$
  select case
    when (storage.foldername(p_name))[1]
         ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then ((storage.foldername(p_name))[1])::uuid
  end;
$$;

comment on function public.student_folder_id(text) is
  'The student id encoded in an object key, or NULL when the key does not carry one (a staged intake upload, or a malformed name). Exists so storage policies never cast text to uuid unguarded — a failed cast raises and aborts the statement rather than denying.';

-- ---------------------------------------------------------------------------
--  Rebuilt policies: guarded cast, and admins read the whole bucket
--
--  Admins could already read every object via can_access_student_files(),
--  which returns true for them — but only once the cast succeeded. Hoisting
--  is_admin() out means an admin can also read a staged intake object, which
--  is what makes a submitted document viewable in the case workspace before
--  anything is moved.
-- ---------------------------------------------------------------------------

drop policy if exists "student documents: read own scope" on storage.objects;
create policy "student documents: read own scope"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'student-documents'
    and (
      public.is_admin()
      or (
        public.student_folder_id(name) is not null
        and public.can_access_student_files(public.student_folder_id(name))
      )
    )
  );

drop policy if exists "student documents: upload into own scope" on storage.objects;
create policy "student documents: upload into own scope"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'student-documents'
    and public.student_folder_id(name) is not null
    and public.can_access_student_files(public.student_folder_id(name))
  );

-- ---------------------------------------------------------------------------
--  The staging prefix
--
--  INSERT only. `anon` gets no select, update or delete policy anywhere on
--  this bucket, so an applicant can put a file in and never read one out —
--  not their own, and not anybody else's.
-- ---------------------------------------------------------------------------

drop policy if exists "student documents: intake upload" on storage.objects;
create policy "student documents: intake upload"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'student-documents'
    and (storage.foldername(name))[1] = 'intake'
  );
