-- ============================================================================
--  DATE OF BIRTH AT INTAKE
--
--  `students.date_of_birth` existed from the first migration and the intake
--  never asked for it, so it was null on every application that came through
--  the public form — and the admission letter rendered its "Date of Birth"
--  field as a ruled blank on a document that goes to a consulate.
--
--  It is collected now, so the function has to accept it.
--
--  A NEW SIGNATURE, NOT AN EDITED ONE. The previous migration has been applied;
--  rewriting it would leave already-migrated databases behind. `create or
--  replace` cannot change a function's argument list either, so the old
--  signature is dropped explicitly and the new one created beside it.
-- ============================================================================

drop function if exists public.submit_application(
  text, citext, text, text, text, public.education_background, uuid, jsonb
);

create or replace function public.submit_application(
  p_full_name            text,
  p_email                citext,
  p_phone                text,
  p_nationality          text,
  p_city                 text,
  p_date_of_birth        date,
  p_education_background public.education_background,
  p_program_id           uuid,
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
  if not exists (
    select 1 from public.programs where id = p_program_id and is_active
  ) then
    raise exception 'program_unavailable' using errcode = 'check_violation';
  end if;

  if p_documents is null or jsonb_typeof(p_documents) <> 'array' then
    raise exception 'documents_missing' using errcode = 'check_violation';
  end if;

  -- Mirrors DOSSIER_REQUIREMENTS in features/cases/requirements.ts. Duplicated
  -- deliberately: a SQL function cannot import TypeScript, and an incomplete
  -- dossier must be refused even if the application layer is bypassed.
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

  insert into public.students (
    full_name, email, phone, nationality, city, date_of_birth,
    source, agency_id, status
  )
  values (
    btrim(p_full_name), p_email, btrim(p_phone), upper(p_nationality),
    nullif(btrim(p_city), ''), p_date_of_birth,
    'direct', null, 'documents_pending'
  )
  returning id into v_student_id;

  insert into public.applications (
    student_id, program_id, stage, education_background, submitted_at
  )
  values (
    v_student_id, p_program_id, 'documents_pending', p_education_background, now()
  )
  returning id, applications.reference into v_application_id, v_reference;

  for v_document in select * from jsonb_array_elements(p_documents)
  loop
    v_kind := (v_document->>'kind')::public.document_kind;

    insert into public.documents (
      student_id, application_id, kind, status,
      storage_path, file_name, size_bytes, mime_type
    )
    values (
      v_student_id, v_application_id, v_kind, 'pending',
      v_document->>'storage_path',
      v_document->>'file_name',
      (v_document->>'size_bytes')::bigint,
      v_document->>'mime_type'
    );
  end loop;

  return query select v_student_id, v_application_id, v_reference;
end;
$$;

comment on function public.submit_application is
  'The only write an anonymous visitor may perform. Creates student, application and document metadata in one transaction, assigning source, agency, stage and reference itself.';

revoke all on function public.submit_application(
  text, citext, text, text, text, date, public.education_background, uuid, jsonb
) from public;

grant execute on function public.submit_application(
  text, citext, text, text, text, date, public.education_background, uuid, jsonb
) to anon, authenticated;
