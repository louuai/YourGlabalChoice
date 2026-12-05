-- ============================================================================
--  THE PASSPORT IS A NUMBER *AND* A DOCUMENT
--
--  WHAT CHANGED, AND WHY
--
--  20261201000000 removed the passport SCAN from the mandatory dossier when it
--  introduced the typed passport NUMBER, on the reasoning that the number is
--  what the letter needs and the scan was only a way of reading it.
--
--  That reasoning is right about storage risk and wrong about verification.
--  A number the applicant typed, with no document to check it against, is an
--  unverified claim — and it gets printed on an admission letter that goes to
--  a consulate. The number is what the letter PRINTS; the scan is what an
--  admin CONFIRMS it against. They are two independent facts and the product
--  needs both.
--
--  So `passport` returns to the required list. The number requirement is NOT
--  removed — `v_passport` below is unchanged and still refuses a submission
--  whose number is absent or malformed.
--
--  WHY THIS MIGRATION IS SHAPED THE WAY IT IS
--
--  `create or replace` with a BYTE-IDENTICAL argument list. That matters:
--
--   · a changed signature would need `drop function` + `create`, and PostgREST
--     would then serve 404 `Could not find the function ... in the schema
--     cache` until its cache reloaded;
--   · `create or replace` PRESERVES the function's existing ACL, so the
--     `anon` / `authenticated` grants survive. They are re-issued at the end
--     anyway — idempotent, and it keeps the privilege statement visible next
--     to the function it governs rather than three migrations back.
--
--  NOTHING ELSE IS TOUCHED. No table, no column, no grant on a table, no
--  policy. After the disruption caused by 20261201000000's column-level
--  grants, a migration that only replaces one function body is deliberately
--  the smallest shape this change can take.
--
--  THE DUPLICATED LIST
--
--  `v_required` below mirrors DOSSIER_REQUIREMENTS in
--  features/cases/requirements.ts. The duplication is deliberate: a SQL
--  function cannot import TypeScript, and an incomplete dossier has to be
--  refused even when the application layer is bypassed entirely — which is
--  exactly what `anon` calling PostgREST directly would be doing. Change one,
--  change the other; both files say so.
-- ============================================================================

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

  -- ---- FACT 1: the passport NUMBER ----------------------------------------
  --
  -- Normalised here as well as in the form, because this function is reachable
  -- without the form. Unchanged by this migration; restated so that the two
  -- passport checks sit next to each other and neither can be removed by
  -- somebody who thinks the other one covers it.
  v_passport := upper(regexp_replace(coalesce(p_passport_number, ''), '[\s-]', '', 'g'));
  if v_passport !~ '^[A-Z0-9]{6,12}$' then
    raise exception 'passport_invalid' using errcode = 'check_violation';
  end if;

  if p_documents is null or jsonb_typeof(p_documents) <> 'array' then
    raise exception 'documents_missing' using errcode = 'check_violation';
  end if;

  -- ---- FACT 2: the passport DOCUMENT --------------------------------------
  --
  -- `passport` leads the list because it leads the checklist the applicant and
  -- the admin both see. Mirrors DOSSIER_REQUIREMENTS.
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
  'The only write an anonymous visitor may perform. Creates student, identity, application and document metadata in one transaction, assigning source, agency, stage and reference itself. Requires BOTH a valid passport number and a passport document — neither is derived from the other.';

-- Re-issued rather than assumed. `create or replace` keeps the existing ACL,
-- so these are a restatement, not a repair — but a definer-rights function
-- whose grants live only in a migration three steps back is a grant nobody
-- checks.
revoke all on function public.submit_application(
  text, citext, text, text, text, date, text, public.education_background, uuid, jsonb
) from public;

grant execute on function public.submit_application(
  text, citext, text, text, text, date, text, public.education_background, uuid, jsonb
) to anon, authenticated;
