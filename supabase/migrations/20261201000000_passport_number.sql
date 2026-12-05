-- ============================================================================
--  THE PASSPORT BECOMES A NUMBER, AND THE NUMBER BECOMES THE SENSITIVE THING
--
--  The passport used to be an upload. It is now typed at intake, and the scan
--  is gone from DOSSIER_REQUIREMENTS. The number is what the admission letter
--  and the visa file need; the scan was only ever a way of reading it, and it
--  was the most sensitive object this product could hold.
--
--  That moves the risk rather than removing it. `students.passport_number` is
--  now populated on every application, and until this migration it was:
--
--   · selectable by ANY authenticated user with row access — every active
--     partner could read the passport number of every student at their agency;
--   · unconstrained in shape, so anything could be written into it.
--
--  This migration does three things: constrain the format, lock the column,
--  and teach the intake function to accept it.
-- ============================================================================

-- ---------------------------------------------------------------------------
--  1. Shape
--
--  ICAO 9303 encodes the machine-readable field as nine characters of A–Z and
--  0–9. Issuing states print numbers of varying length, so 6–12 is accepted:
--  refusing a valid passport is a worse failure than storing an odd-looking
--  string an admin will check against the letter anyway.
-- ---------------------------------------------------------------------------

alter table public.students
  drop constraint if exists students_passport_number_ck;

alter table public.students
  add constraint students_passport_number_ck check (
    passport_number is null or passport_number ~ '^[A-Z0-9]{6,12}$'
  );

comment on column public.students.passport_number is
  'Passport number as printed, normalised to upper-case alphanumerics. Revoked at column level from authenticated — read it through student_passport_number(). Never selected into list views.';

-- ---------------------------------------------------------------------------
--  2. Column-level lock
--
--  Exactly the pattern `agencies.commission_rate` already uses, and for the
--  same reason: row access is not fine-grained enough. A partner legitimately
--  reads their own students' rows; that must not hand them passport numbers.
--
--  `revoke ... on students` then `grant select (columns)` removes the implicit
--  whole-table SELECT and re-grants every column EXCEPT this one. Note the
--  separate grant for insert/update/delete — those stay as they were, and RLS
--  still decides which ROWS each role may touch.
--
--  A consequence worth stating: a SELECT that names `passport_number` now
--  raises 42501 rather than returning null. `STUDENT_FULL_COLUMNS` in the
--  Supabase repository is updated in the same change, and tests/supabase-
--  columns.ts asserts the omission stays deliberate.
-- ---------------------------------------------------------------------------

revoke all on public.students from authenticated;

grant select (
  id, profile_id, full_name, email, phone, nationality, city,
  date_of_birth, source, agency_id, status, created_at, updated_at
) on public.students to authenticated;

grant insert, update, delete on public.students to authenticated;

-- The admin-only accessor. SECURITY DEFINER so it can read the column the
-- caller cannot, with `is_admin()` deciding whether it answers at all.
create or replace function public.student_passport_number(p_student_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when public.is_admin()
    then (select passport_number from public.students where id = p_student_id)
    else null
  end;
$$;

comment on function public.student_passport_number(uuid) is
  'Admin-only accessor. passport_number is revoked at column level from authenticated, including from the partner who introduced the student.';

revoke all on function public.student_passport_number(uuid) from public, anon;
grant execute on function public.student_passport_number(uuid) to authenticated;

-- ---------------------------------------------------------------------------
--  3. The intake function accepts it
--
--  New signature again: `create or replace` cannot change an argument list,
--  and the previous one has been applied.
-- ---------------------------------------------------------------------------

drop function if exists public.submit_application(
  text, citext, text, text, text, date, public.education_background, uuid, jsonb
);

create or replace function public.submit_application(
  p_full_name            text,
  p_email                citext,
  p_phone                text,
  p_nationality          text,
  p_city                 text,
  p_date_of_birth        date,
  p_passport_number      text,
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
  v_passport       text;
begin
  if not exists (
    select 1 from public.programs where id = p_program_id and is_active
  ) then
    raise exception 'program_unavailable' using errcode = 'check_violation';
  end if;

  -- Normalised here as well as in the form: this function is reachable without
  -- the form, and the CHECK above refuses anything that is not already clean.
  v_passport := upper(regexp_replace(coalesce(p_passport_number, ''), '[\s-]', '', 'g'));
  if v_passport !~ '^[A-Z0-9]{6,12}$' then
    raise exception 'passport_invalid' using errcode = 'check_violation';
  end if;

  if p_documents is null or jsonb_typeof(p_documents) <> 'array' then
    raise exception 'documents_missing' using errcode = 'check_violation';
  end if;

  -- Mirrors DOSSIER_REQUIREMENTS. The passport is no longer among them.
  v_required := case p_education_background
    when 'transfer' then
      array['photo', 'diploma', 'transcript', 'university_records']::public.document_kind[]
    else
      array['photo', 'diploma']::public.document_kind[]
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
    full_name, email, phone, nationality, city, date_of_birth, passport_number,
    source, agency_id, status
  )
  values (
    btrim(p_full_name), p_email, btrim(p_phone), upper(p_nationality),
    nullif(btrim(p_city), ''), p_date_of_birth, v_passport,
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
  'The only write an anonymous visitor may perform. Creates student, application and document metadata in one transaction, assigning source, agency, stage and reference itself. Validates the passport number and the mandatory dossier kinds.';

revoke all on function public.submit_application(
  text, citext, text, text, text, date, text, public.education_background, uuid, jsonb
) from public;

grant execute on function public.submit_application(
  text, citext, text, text, text, date, text, public.education_background, uuid, jsonb
) to anon, authenticated;
