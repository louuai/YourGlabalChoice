-- ============================================================================
--  PUBLIC APPLICATION SUBMISSION — ONE TRANSACTION
--
--  THE PROBLEM THIS SOLVES
--
--  A prospective student is anonymous. They have no auth.uid(), no profile and
--  no student row, so every INSERT policy in 20260101000300_rls.sql refuses
--  them: `students_insert_partner`, `students_insert_admin`,
--  `applications_insert_*` and `documents_insert_*` all require a role the
--  visitor does not have. The public intake form cannot write a single row.
--
--  The wrong fix is to grant `anon` INSERT on those tables. That would let
--  anybody create arbitrary students, attach them to any agency, and set any
--  stage they liked — including `admitted`.
--
--  The right fix is ONE narrow, validating entry point. `anon` may call this
--  function and nothing else; the function decides every value that matters.
--
--  WHY SECURITY DEFINER IS JUSTIFIED HERE
--
--  This is the textbook case: a caller who must be able to perform a specific,
--  fully-validated operation that they may not perform in general. The guards
--  that make it safe:
--
--   · `set search_path = public, pg_temp` — pinned, so a caller cannot shadow
--     a table or function name with something of their own.
--   · No dynamic SQL anywhere. Every statement is fixed; only values are
--     parameters.
--   · The function assigns `source`, `agency_id`, `stage` and the reference
--     itself. The caller cannot propose any of them.
--   · Program must exist AND be active — a withdrawn program cannot be applied
--     to even with a stale id.
--   · The mandatory document kinds are re-checked here, so a submission that
--     skipped the form arrives complete or not at all.
--   · Storage paths are accepted but the function never grants access to
--     storage; object-level policies still apply.
--
--  ATOMICITY
--
--  A PL/pgSQL function body runs inside the caller's transaction, so every
--  insert below commits together or not at all. Any raised exception — a
--  constraint violation on the fourth document, say — rolls back the student,
--  the application, the event and the earlier documents with it. There is no
--  path that leaves an orphaned student row, which is the failure the
--  application-side unwind logic could never fully prevent.
-- ============================================================================

create or replace function public.submit_application(
  p_full_name            text,
  p_email                citext,
  p_phone                text,
  p_nationality          text,
  p_city                 text,
  p_education_background public.education_background,
  p_program_id           uuid,
  -- [{ "kind": "passport", "storage_path": "...", "file_name": "...",
  --    "size_bytes": 123, "mime_type": "application/pdf" }, ...]
  p_documents            jsonb
)
returns table (student_id uuid, application_id uuid, reference text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student_id     uuid;
  v_application_id uuid;
  v_reference      text;
  v_document       jsonb;
  v_kind           public.document_kind;
  v_required       public.document_kind[];
  v_supplied       public.document_kind[];
  v_missing        public.document_kind[];
begin
  -- ---- the program must be real and open -----------------------------------
  if not exists (
    select 1 from public.programs
    where id = p_program_id and is_active
  ) then
    raise exception 'program_unavailable' using errcode = 'check_violation';
  end if;

  if p_documents is null or jsonb_typeof(p_documents) <> 'array' then
    raise exception 'documents_missing' using errcode = 'check_violation';
  end if;

  -- ---- the dossier must be complete ----------------------------------------
  --
  -- Mirrors DOSSIER_REQUIREMENTS in features/cases/requirements.ts. The list
  -- is short and changes rarely; duplicating it here is deliberate, because a
  -- database function cannot import TypeScript and an incomplete dossier must
  -- be refused even if the application layer is bypassed entirely.
  --
  -- If the TypeScript list changes, this must change with it. That coupling is
  -- stated in the requirements module.
  v_required := case p_education_background
    when 'transfer' then
      array['passport', 'photo', 'diploma', 'transcript', 'university_records']::public.document_kind[]
    else
      array['passport', 'photo', 'diploma']::public.document_kind[]
  end;

  select coalesce(array_agg(distinct (d->>'kind')::public.document_kind), '{}')
    into v_supplied
    from jsonb_array_elements(p_documents) as d;

  select coalesce(array_agg(k), '{}')
    into v_missing
    from unnest(v_required) as k
   where k <> all (v_supplied);

  if array_length(v_missing, 1) is not null then
    raise exception 'documents_missing: %', v_missing using errcode = 'check_violation';
  end if;

  -- ---- the student ---------------------------------------------------------
  --
  -- `source` and `agency_id` are set here, never accepted: a direct applicant
  -- belongs to no agency, and that is what keeps them out of every partner's
  -- scope. `passport_number` and `date_of_birth` stay null — the intake does
  -- not collect them; see features/applications/intake.ts.
  insert into public.students (
    full_name, email, phone, nationality, city, source, agency_id, status
  )
  values (
    btrim(p_full_name), p_email, btrim(p_phone), upper(p_nationality),
    nullif(btrim(p_city), ''), 'direct', null, 'documents_pending'
  )
  returning id into v_student_id;

  -- ---- the application -----------------------------------------------------
  --
  -- `reference` comes from the column default, so two concurrent submissions
  -- cannot collide on it.
  insert into public.applications (
    student_id, program_id, stage, education_background, submitted_at
  )
  values (
    v_student_id, p_program_id, 'documents_pending', p_education_background, now()
  )
  returning id, applications.reference into v_application_id, v_reference;

  -- ---- the documents -------------------------------------------------------
  --
  -- Every upload arrives unreviewed, which is what puts the case into the
  -- admin's document-review queue rather than straight to a decision.
  for v_document in select * from jsonb_array_elements(p_documents)
  loop
    v_kind := (v_document->>'kind')::public.document_kind;

    insert into public.documents (
      student_id, application_id, kind, status,
      storage_path, file_name, size_bytes, mime_type
    )
    values (
      v_student_id,
      v_application_id,
      v_kind,
      'pending',
      v_document->>'storage_path',
      v_document->>'file_name',
      (v_document->>'size_bytes')::bigint,
      v_document->>'mime_type'
    );
  end loop;

  -- The stage-change trigger writes the opening timeline row. It is not
  -- written by hand here: one source of history, and no code path that can
  -- forget it.

  return query select v_student_id, v_application_id, v_reference;
end;
$$;

comment on function public.submit_application is
  'The only write an anonymous visitor may perform. Creates student, application and document metadata in one transaction, assigning source, agency, stage and reference itself. Re-checks that the program is active and that the mandatory dossier kinds are present, so a submission that bypassed the form is refused.';

-- ---------------------------------------------------------------------------
--  Who may call it
--
--  `anon` and `authenticated`, and nothing wider. EXECUTE is revoked from
--  PUBLIC first, because PostgreSQL grants EXECUTE to PUBLIC on new functions
--  by default and a definer-rights function left at that default is a hole.
-- ---------------------------------------------------------------------------

revoke all on function public.submit_application(
  text, citext, text, text, text, public.education_background, uuid, jsonb
) from public;

grant execute on function public.submit_application(
  text, citext, text, text, text, public.education_background, uuid, jsonb
) to anon, authenticated;
