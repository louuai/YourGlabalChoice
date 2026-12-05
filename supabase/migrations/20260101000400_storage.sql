-- =============================================================================
-- 0005 — PRIVATE STORAGE FOR STUDENT DOCUMENTS
-- =============================================================================
--
-- Passports, diplomas and medical certificates. There is no version of this
-- bucket that is public.
--
-- PATH CONTRACT
--   student-documents/{student_id}/{document_id}/{filename}
--
-- The first path segment is the student's UUID, which is what makes the
-- policies below possible: ownership is readable from the object name without
-- a lookup, so `storage.foldername(name)[1]` is the student id.
--
-- The client never chooses this path. It is built server-side from a validated
-- student id (see uploadDocument in the data-access layer). If the client
-- could supply it, a partner could write into another agency's folder and the
-- path-derived ownership check would happily agree with them.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-documents',
  'student-documents',
  false,                                    -- never true. see above.
  10485760,                                 -- 10 MB, mirrors documents.size_bytes
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,                       -- re-assert on every migration run
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- Helper: does the caller own, or supervise, this student?
-- -----------------------------------------------------------------------------
--
-- Storage policies must enforce the same model as table RLS. Rather than
-- duplicating the logic (and letting the two drift apart, which is how storage
-- ends up more permissive than the database), both call this one function.
create or replace function public.can_access_student_files(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    public.is_admin()
    or exists (
      select 1 from public.students s
      where s.id = p_student_id
        and (
          -- the student themselves
          s.profile_id = auth.uid()
          -- or an active partner at the owning agency
          or (public.is_active_partner() and s.agency_id = public.current_agency_id())
        )
    );
$$;

comment on function public.can_access_student_files(uuid) is
  'Single source of truth shared by storage policies and the documents table, so object access and row access cannot drift apart.';

-- -----------------------------------------------------------------------------
-- Object policies
-- -----------------------------------------------------------------------------
-- `storage.foldername(name)` splits the object key on '/', so element 1 is the
-- student id under the path contract above. A malformed key yields a value
-- that will not cast to uuid, and the policy simply denies.

create policy "student documents: read own scope"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'student-documents'
    and public.can_access_student_files((storage.foldername(name))[1]::uuid)
  );

create policy "student documents: upload into own scope"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'student-documents'
    and public.can_access_student_files((storage.foldername(name))[1]::uuid)
  );

-- Overwriting an approved passport scan is not an edit, it is a substitution.
-- Only admins may replace or remove an object; everyone else uploads a new
-- one, which leaves the original auditable.
create policy "student documents: admin update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'student-documents' and public.is_admin())
  with check (bucket_id = 'student-documents' and public.is_admin());

create policy "student documents: admin delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'student-documents' and public.is_admin());

-- Anonymous visitors have no policy here at all, so a leaked object key is
-- still unusable without a session. Downloads happen through short-lived
-- signed URLs minted server-side after the same check.

-- -----------------------------------------------------------------------------
-- Letter PDFs
-- -----------------------------------------------------------------------------
-- Separate bucket: a letter is derived from a decision, not uploaded by a
-- user, so nobody outside the admissions office may write here. Students and
-- partners read their own; the public verification endpoint never serves the
-- PDF, only the metadata in verify_letter().
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('admission-letters', 'admission-letters', false, 10485760, array['application/pdf'])
on conflict (id) do update set public = false;

create policy "letters: read own scope"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'admission-letters'
    and public.can_access_student_files((storage.foldername(name))[1]::uuid)
  );

create policy "letters: admin write"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'admission-letters' and public.is_admin());

create policy "letters: admin update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'admission-letters' and public.is_admin())
  with check (bucket_id = 'admission-letters' and public.is_admin());

create policy "letters: admin delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'admission-letters' and public.is_admin());
