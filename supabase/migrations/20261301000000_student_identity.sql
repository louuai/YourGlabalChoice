-- ============================================================================
--  FIX: COLUMN-LEVEL GRANTS BROKE EVERY STUDENT READ
--
--  WHAT WENT WRONG
--
--  20261201000000 revoked table-level SELECT on `students` and re-granted it
--  per column, to keep `passport_number` away from partners. That is the
--  pattern `agencies.commission_rate` uses, and copying it here was wrong.
--
--  A column-level grant does not carry `count(*)`. `count(*)` reads no column,
--  so PostgreSQL requires SELECT on the TABLE — and `students.list()` asks
--  PostgREST for `{ count: 'exact' }` on every page. The result was
--  `42501 permission denied for table students` on every student screen.
--
--  `agencies` survived the same treatment only because nothing counts it or
--  joins it with `!inner`.
--
--  THE RIGHT SHAPE
--
--  RLS filters ROWS, not columns. So the admin-only datum gets its own table
--  and its own policies, and `students` goes back to ordinary table grants.
--  Nothing about the rest of the schema has to know.
--
--  This is also stricter than what it replaces: a partner is not merely unable
--  to SELECT the number, there is no row they can reach at all.
-- ============================================================================

-- ---------------------------------------------------------------------------
--  1. Undo the column-level grants
-- ---------------------------------------------------------------------------

revoke all on public.students from authenticated;
grant select, insert, update, delete on public.students to authenticated;

-- ---------------------------------------------------------------------------
--  2. The identity table
--
--  One row per student, cascading with them — erasing a student must take
--  their passport number with it, and `on delete cascade` makes that true
--  without the delete path having to remember.
-- ---------------------------------------------------------------------------

create table if not exists public.student_identity (
  student_id      uuid primary key references public.students(id) on delete cascade,
  passport_number text not null check (passport_number ~ '^[A-Z0-9]{6,12}$'),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.student_identity is
  'Identity documents, separated from `students` so RLS can restrict them to admins by row. A partner has no policy here at all — not a denied column, an unreachable row.';

drop trigger if exists student_identity_set_updated_at on public.student_identity;
create trigger student_identity_set_updated_at
  before update on public.student_identity
  for each row execute function public.set_updated_at();

alter table public.student_identity enable row level security;
alter table public.student_identity force row level security;

-- Admins only, for every verb. There is deliberately no partner policy and no
-- self-service policy: a student does not read their own number back out of
-- this product, and a partner never sees it.
drop policy if exists student_identity_select_admin on public.student_identity;
create policy student_identity_select_admin on public.student_identity
  for select using (public.is_admin());

drop policy if exists student_identity_write_admin on public.student_identity;
create policy student_identity_write_admin on public.student_identity
  for insert with check (public.is_admin());

drop policy if exists student_identity_update_admin on public.student_identity;
create policy student_identity_update_admin on public.student_identity
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists student_identity_delete_admin on public.student_identity;
create policy student_identity_delete_admin on public.student_identity
  for delete using (public.is_admin());

grant select, insert, update, delete on public.student_identity to authenticated;

-- ---------------------------------------------------------------------------
--  3. Move what is already there, then drop the column
--
--  One source of truth. Leaving `students.passport_number` in place beside the
--  new table is how the two drift, and the old one carries no protection.
-- ---------------------------------------------------------------------------

insert into public.student_identity (student_id, passport_number)
select id, passport_number
  from public.students
 where passport_number is not null
   and passport_number ~ '^[A-Z0-9]{6,12}$'
on conflict (student_id) do nothing;

alter table public.students drop column if exists passport_number;

-- ---------------------------------------------------------------------------
--  4. The accessor now reads the new table
--
--  Still SECURITY DEFINER with an explicit `is_admin()` test: the policy above
--  would already refuse a partner, and this refuses them a second time. The
--  function is what the application calls, so it states the rule where the
--  application can see it.
-- ---------------------------------------------------------------------------

create or replace function public.student_passport_number(p_student_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when public.is_admin()
    then (select passport_number from public.student_identity where student_id = p_student_id)
    else null
  end;
$$;

comment on function public.student_passport_number(uuid) is
  'Admin-only accessor for student_identity.passport_number.';

revoke all on function public.student_passport_number(uuid) from public, anon;
grant execute on function public.student_passport_number(uuid) to authenticated;

-- ---------------------------------------------------------------------------
--  5. The intake writes both rows, still in one transaction
-- ---------------------------------------------------------------------------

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

  v_passport := upper(regexp_replace(coalesce(p_passport_number, ''), '[\s-]', '', 'g'));
  if v_passport !~ '^[A-Z0-9]{6,12}$' then
    raise exception 'passport_invalid' using errcode = 'check_violation';
  end if;

  if p_documents is null or jsonb_typeof(p_documents) <> 'array' then
    raise exception 'documents_missing' using errcode = 'check_violation';
  end if;

  -- Mirrors DOSSIER_REQUIREMENTS. The passport is not among them: it is a
  -- number now, not an upload.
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

revoke all on function public.submit_application(
  text, citext, text, text, text, date, text, public.education_background, uuid, jsonb
) from public;

grant execute on function public.submit_application(
  text, citext, text, text, text, date, text, public.education_background, uuid, jsonb
) to anon, authenticated;
