-- =============================================================================
-- THE CONTRACT AS A DOCUMENT — THE RETURNED, STUDENT-SIGNED COPY
-- =============================================================================
--
-- `20261801000000_contract_workflow.sql` added the contract's five WORKFLOW
-- STATES. This adds the one thing that workflow was missing: the document the
-- student actually signed and sent back.
--
-- It is the exact counterpart of what `20260301000000_case_workflow.sql` did
-- for the admission letter — three columns (object key, file name, MIME type),
-- a private bucket, and a CHECK that refuses a recorded student signature with
-- no stored file behind it. A signature nobody can produce the paper for is
-- not a signature, and that rule belongs in the database rather than in a
-- React component.
--
-- WHY A SEPARATE BUCKET AND NOT `admission-letters`
--
-- The letters bucket is `array['application/pdf']` only, and its policies are
-- written against the letter's own object-key layout. A returned contract may
-- be a phone photograph as easily as a scan, and mixing two document classes
-- in one bucket means one policy change silently reaching both. The documents
-- bucket already sets the precedent: one bucket per document class, each with
-- its own MIME list and its own policies.
--
-- WHAT THIS MIGRATION DOES NOT DO
--
--   · it does not drop or alter any payment column, index or constraint
--   · it does not touch `applications_travel_order_ck`
--   · it does not add a `contracts` table — see the header of
--     `20261801000000_contract_workflow.sql` for when one should exist
--   · it does not add a contract reference column: the Agreement № printed on
--     the document is `applications.reference`, which is already unique and
--     already ties the contract to its case

-- ---------------------------------------------------------------------------
--  1. The returned document
-- ---------------------------------------------------------------------------

alter table public.applications
  -- Object key inside the PRIVATE student-contracts bucket. Never a URL — the
  -- same rule `documents.storage_path` and `admission_letters
  -- .signed_storage_path` enforce, and for the same reason: a column that can
  -- hold `https://…` is a column somebody will eventually put a public link in.
  add column if not exists contract_signed_storage_path text
    check (contract_signed_storage_path is null
           or contract_signed_storage_path !~* '^https?://'),
  add column if not exists contract_signed_file_name    text,
  add column if not exists contract_signed_mime_type    text
    check (contract_signed_mime_type is null or contract_signed_mime_type in
      ('application/pdf', 'image/jpeg', 'image/png', 'image/webp'));

comment on column public.applications.contract_signed_storage_path is
  'Private object key for the enrolment contract returned signed by the student. Never exposed to the browser; reached only through a short-lived signed URL minted server-side.';
comment on column public.applications.contract_signed_file_name is
  'Original file name as the admin uploaded it. Shown in the case workspace so an operator can tell which file was recorded.';
comment on column public.applications.contract_signed_mime_type is
  'Constrained to the same four types the student-contracts bucket accepts. Three copies of a MIME list is how a browser offers a file the database then refuses, so this one, the bucket and features/contracts/schemas all read the same four.';

-- ---------------------------------------------------------------------------
--  2. A recorded student signature must have the file with it
--
--  `letters_signature_order_ck` has carried this clause for the letter since
--  the case-workflow migration. The contract now carries it too.
-- ---------------------------------------------------------------------------

alter table public.applications
  drop constraint if exists applications_contract_order_ck;

alter table public.applications
  add constraint applications_contract_order_ck check (
    -- YCG signs only a contract that exists.
    (contract_ycg_signed_at is null or contract_generated_at is not null)
    and (contract_ycg_signed_at is null
         or contract_ycg_signed_at >= contract_generated_at)
    -- It is released only after YCG has signed it.
    and (contract_sent_to_student_at is null
         or contract_ycg_signed_at is not null)
    and (contract_sent_to_student_at is null
         or contract_sent_to_student_at >= contract_ycg_signed_at)
    -- The student signs only a contract that reached them.
    and (contract_student_signed_at is null
         or contract_sent_to_student_at is not null)
    and (contract_student_signed_at is null
         or contract_student_signed_at >= contract_sent_to_student_at)
    -- NEW: and the returned document must exist.
    and (contract_student_signed_at is null
         or contract_signed_storage_path is not null)
    -- Confirmation requires the student's signature and a named admin.
    and (contract_confirmed_at is null
         or contract_student_signed_at is not null)
    and (contract_confirmed_at is null or contract_confirmed_by is not null)
  ) not valid;

-- NOT VALID, and unlike the rest of this file that is a deliberate concession.
--
-- The previous migration shipped a `record_student_signature` step that took
-- NO FILE. A case advanced through it between the two deploys has
-- `contract_student_signed_at` set and `contract_signed_storage_path` null,
-- which the clause above refuses. `NOT VALID` means:
--
--   · those rows are LEFT ALONE. No scan, no failure, no data touched.
--   · every INSERT and every UPDATE from now on IS checked.
--
-- So such a case keeps its state and stays visible, but cannot be re-saved
-- until the signed copy is uploaded — which is the correct outcome, and the
-- case workspace now asks for exactly that file. Once none remain,
-- `alter table public.applications validate constraint
-- applications_contract_order_ck` promotes it.

comment on constraint applications_contract_order_ck on public.applications is
  'The contract workflow cannot be skipped, and a recorded student signature must have the returned document with it. NOT VALID: cases advanced through the previous fileless step keep their state.';

-- ---------------------------------------------------------------------------
--  3. The private bucket
--
--  Mirrors `admission-letters` policy for policy. The one deliberate
--  difference is the MIME list and the size: a returned contract arrives as
--  whatever the student could produce — a scan, a phone photograph — which is
--  the same list `student-documents` accepts.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-contracts',
  'student-contracts',
  false,                                    -- never true.
  20971520,                                 -- 20 MB, matches CONTRACT_MAX_BYTES
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,                       -- re-assert on every migration run
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- `can_access_student_files` is the same helper the letters and documents
-- buckets use: admin for anyone, active partner for their own agency's
-- students, a student for themselves. The first path segment of every object
-- key is the student id, which is what makes that check possible.
drop policy if exists "contracts: read own scope" on storage.objects;
create policy "contracts: read own scope"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'student-contracts'
    and public.can_access_student_files((storage.foldername(name))[1]::uuid)
  );

drop policy if exists "contracts: admin write" on storage.objects;
create policy "contracts: admin write"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'student-contracts' and public.is_admin());

drop policy if exists "contracts: admin update" on storage.objects;
create policy "contracts: admin update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'student-contracts' and public.is_admin())
  with check (bucket_id = 'student-contracts' and public.is_admin());

drop policy if exists "contracts: admin delete" on storage.objects;
create policy "contracts: admin delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'student-contracts' and public.is_admin());
