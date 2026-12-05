-- =============================================================================
-- PARTNER INTAKE
-- =============================================================================
--
-- An agency registers one of its own students and submits the dossier, in one
-- transaction, exactly as a direct applicant does on /apply.
--
-- WHY A SECOND FUNCTION RATHER THAN A PARAMETER ON THE FIRST
-- ----------------------------------------------------------
-- `submit_application()` is granted to `anon`. It writes `source = 'direct'`
-- and `agency_id = null` as literals, and that is the only reason an anonymous
-- visitor may be trusted with it: there is no input through which they could
-- claim to belong to somebody. Adding `p_agency_id` to it would hand every
-- anonymous caller on the internet the ability to file a student under any
-- agency whose id they can guess — the precise impersonation this design
-- exists to prevent.
--
-- So this is a separate function with a separate grant, and it takes NO AGENCY
-- ARGUMENT EITHER. The agency comes from `current_agency_id()`, which reads
-- `profiles` for `auth.uid()`. A partner cannot express another agency because
-- there is no parameter in which to express it.
--
-- WHY IT IS SECURITY DEFINER AT ALL
-- ---------------------------------
-- The three INSERT policies a partner already has would each pass on their own:
--
--   students_insert_partner      source='agency', agency_id=current_agency_id()
--   applications_insert_partner  stage='lead'
--   documents_insert_partner     status='pending', uploaded_by=auth.uid()
--
-- but `applications_insert_partner` pins the stage to `lead`, and a partner has
-- NO UPDATE policy on applications. A caller-side insert would therefore strand
-- every submitted case at `new_lead` with no way forward, and the only way to
-- fix that from the client side would be to grant partners an UPDATE on
-- `applications` — which is the admissions decision itself.
--
-- Doing it here instead keeps the stage a value the DATABASE assigns at
-- submission and the partner still cannot change afterwards. The function
-- checks `is_active_partner()` first, so a pending or suspended agency is
-- refused before it writes anything.
--
-- WHAT IT DOES NOT ACCEPT, AND THEREFORE CANNOT BE MADE TO WRITE
--   · agency_id      — from `current_agency_id()`, never a parameter
--   · source         — the literal 'agency'
--   · stage / status — the literal 'documents_pending'
--   · reference      — the sequence default on `applications`
--   · profile_id     — left null; linking a login to a student is admin work
--   · any admission, letter, contract, payment or travel field
--
-- Everything else is byte-for-byte the validation `submit_application` does,
-- deliberately: two intake paths that disagree about what a complete dossier is
-- would be two definitions of a complete dossier.

create or replace function public.submit_partner_application(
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
  v_agency_id      uuid;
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
  -- ---- who is asking -------------------------------------------------------
  -- `is_active_partner()` joins to `agencies.status`, so a pending agency that
  -- has just registered, and a suspended one, are both refused here — before a
  -- row exists to clean up.
  if not public.is_active_partner() then
    raise exception 'forbidden' using errcode = 'insufficient_privilege';
  end if;

  v_agency_id := public.current_agency_id();
  if v_agency_id is null then
    raise exception 'forbidden' using errcode = 'insufficient_privilege';
  end if;

  -- ---- the same validation the public path performs ------------------------
  if not exists (
    select 1 from public.programs where id = p_program_id and is_active
  ) then
    raise exception 'program_unavailable' using errcode = 'check_violation';
  end if;

  v_passport := upper(regexp_replace(coalesce(p_passport_number, ''), '[\s-]', '', 'g'));
  if v_passport !~ '^[A-Z0-9]{6,12}$' then
    raise exception 'passport_invalid' using errcode = 'check_violation';
  end if;

  if p_documents is null or jsonb_typeof(p_documents) <> 'array' then
    raise exception 'documents_missing' using errcode = 'check_violation';
  end if;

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

  -- ---- the student, owned by the caller's agency ---------------------------
  insert into public.students (
    full_name, email, phone, nationality, city, date_of_birth,
    source, agency_id, status
  )
  values (
    btrim(p_full_name), p_email, btrim(p_phone), upper(p_nationality),
    nullif(btrim(p_city), ''), p_date_of_birth,
    -- Literals. `v_agency_id` came from the caller's own profile, never from
    -- an argument. `profile_id` stays null: attaching a login to a student is
    -- an admin action, and `enforce_student_column_immutability()` will refuse
    -- to let anyone change source or agency afterwards.
    'agency', v_agency_id, 'documents_pending'
  )
  returning id into v_student_id;

  insert into public.student_identity (student_id, passport_number)
  values (v_student_id, v_passport);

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
      storage_path, file_name, size_bytes, mime_type, uploaded_by
    )
    values (
      v_student_id, v_application_id, v_kind, 'pending',
      v_document->>'storage_path',
      v_document->>'file_name',
      (v_document->>'size_bytes')::bigint,
      v_document->>'mime_type',
      -- Recorded, unlike the anonymous path where there is nobody to record.
      -- `documents_insert_partner` requires this to equal `auth.uid()` for a
      -- caller-side insert; setting it here keeps the two paths consistent.
      auth.uid()
    );
  end loop;

  return query select v_student_id, v_application_id, v_reference;
end;
$$;

comment on function public.submit_partner_application is
  'Agency intake. Mirrors submit_application, except that source is ''agency'' and the agency comes from current_agency_id() rather than any argument. Refuses a caller who is not an ACTIVE partner. Assigns agency, source, stage and reference itself; accepts none of them.';

-- `anon` is deliberately absent. The whole point of this function is that it
-- acts for the agency the CALLER belongs to, and an anonymous caller belongs to
-- none.
revoke all on function public.submit_partner_application(
  text, citext, text, text, text, date, text, public.education_background, uuid, jsonb
) from public;

grant execute on function public.submit_partner_application(
  text, citext, text, text, text, date, text, public.education_background, uuid, jsonb
) to authenticated;

-- -----------------------------------------------------------------------------
-- Nothing else changes
-- -----------------------------------------------------------------------------
--
-- No policy is added, relaxed or dropped by this migration.
--
-- A partner adding a document to a student they already own does NOT go through
-- a function: `documents_insert_partner` (hardening, 2026-01-02) already allows
-- exactly that insert, pinned to `status='pending'` with no reviewer and no
-- rejection reason, and the storage policy already allows a write under
-- `student-documents/<their student's uuid>/…`. The object key is still built
-- server-side — a client-chosen path is how somebody writes into another
-- student's folder.
--
-- A partner still has NO update on students beyond the two display columns the
-- existing policy permits, NO update on applications at all, and NO insert on
-- application_events. Reviewing, admitting, lettering, contracting, taking
-- money and opening travel remain admin-only in exactly the places they already
-- were.
