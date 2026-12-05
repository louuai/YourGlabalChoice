-- ============================================================================
--  ADMISSION LETTER OPERATIONS (Sprint F4)
--
--  Issue, revoke and public verification as database functions rather than as
--  application code.
--
--  WHY THESE ARE FUNCTIONS AND NOT TABLE WRITES
--
--  1. HASHING MUST HAPPEN INSIDE THE DATABASE.
--     The verification reference is minted, hashed with SHA-256, and only the
--     hash is stored. If the application hashed it, the raw value would travel
--     as a query parameter and land in connection logs, PostgREST logs and any
--     proxy in between. Generated here, it exists in exactly one place: the
--     function's return value, which is shown to the operator once.
--
--  2. VERIFICATION IS ANONYMOUS.
--     A public visitor holds no session and has no select policy on
--     `verification_tokens` — correctly, since that table's contents would let
--     anyone enumerate letters. SECURITY DEFINER lets the lookup happen with a
--     narrow, fixed shape while the table itself stays unreadable.
--
--  3. ISSUE IS TWO WRITES THAT MUST NOT SEPARATE.
--     Flipping the letter to `issued` and creating its token are one
--     operation. Split across two round trips, a failure between them leaves a
--     letter that claims to be issued and a QR that resolves to nothing.
--
--  Every function pins `search_path`, so a caller cannot shadow `public` with
--  a schema of their own and redirect these lookups.
-- ============================================================================

-- ---------------------------------------------------------------------------
--  Reference alphabet
--
--  No I, O, 0 or 1 — those are the characters people misread off a printed
--  page, and this reference is read off paper and typed into a form.
-- ---------------------------------------------------------------------------

create or replace function public.generate_verification_reference()
returns text
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i integer;
begin
  for i in 1..12 loop
    result := result || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
--  ISSUE  — draft -> issued, and mint the verification token
--
--  Returns the raw reference. This is the ONLY moment it exists in readable
--  form; afterwards only its SHA-256 is stored.
-- ---------------------------------------------------------------------------

create or replace function public.issue_admission_letter(letter_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status public.letter_status;
  v_raw    text;
  v_hash   text;
  v_tries  integer := 0;
begin
  -- SECURITY DEFINER bypasses RLS, so the role check must be explicit and
  -- must come first. `is_admin()` reads the authoritative role from
  -- public.profiles — never from user_metadata.
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select status into v_status
    from public.admission_letters
   where id = letter_id
   for update;

  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  -- Only a draft may be issued. Re-issuing would mint a second live token for
  -- the same letter, leaving two references that both verify.
  if v_status <> 'draft' then
    raise exception 'invalid_state' using errcode = '22023';
  end if;

  -- Retry on the astronomically unlikely hash collision rather than failing
  -- the operator's click.
  loop
    v_tries := v_tries + 1;
    v_raw := public.generate_verification_reference();
   v_hash := encode(extensions.digest(upper(v_raw), 'sha256'), 'hex');

    exit when not exists (
      select 1 from public.verification_tokens where token_hash = v_hash
    );

    if v_tries >= 5 then
      raise exception 'reference_collision' using errcode = '40001';
    end if;
  end loop;

  insert into public.verification_tokens (letter_id, token_hash)
  values (letter_id, v_hash);

  update public.admission_letters
     set status = 'issued',
         issued_at = now()
   where id = letter_id;

  return v_raw;
end;
$$;

revoke all on function public.issue_admission_letter(uuid) from public, anon;
grant execute on function public.issue_admission_letter(uuid) to authenticated;

-- ---------------------------------------------------------------------------
--  REVOKE — issued -> revoked, and stop the token resolving
--
--  Nothing is deleted. The token row stays with `revoked_at` set, so the
--  history of the document remains intact and a scan can be told the letter
--  was withdrawn rather than that it never existed.
-- ---------------------------------------------------------------------------

create or replace function public.revoke_admission_letter(letter_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status public.letter_status;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select status into v_status
    from public.admission_letters
   where id = letter_id
   for update;

  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if v_status <> 'issued' then
    raise exception 'invalid_state' using errcode = '22023';
  end if;

  update public.verification_tokens
     set revoked_at = now()
   where verification_tokens.letter_id = revoke_admission_letter.letter_id
     and revoked_at is null;

  update public.admission_letters
     set status = 'revoked',
         revoked_at = now()
   where id = letter_id;
end;
$$;

revoke all on function public.revoke_admission_letter(uuid) from public, anon;
grant execute on function public.revoke_admission_letter(uuid) to authenticated;

-- ---------------------------------------------------------------------------
--  VERIFY — anonymous, and deliberately uninformative
--
--  Returns at most one row and only the fields a person holding the paper
--  letter needs in order to check it against what they are holding.
--
--  ANTI-ENUMERATION: an unknown reference, a well-formed reference that does
--  not exist, and a reference belonging to a DRAFT letter all return zero
--  rows. The caller cannot use this to discover which references are real.
--  Only `issued` and `revoked` letters are distinguishable, and only to
--  someone who already has the reference.
--
--  NOT RETURNED, EVER: passport number, date of birth, email, phone, storage
--  paths, agency, or any internal id.
-- ---------------------------------------------------------------------------

create or replace function public.verify_admission_letter(raw_reference text)
returns table (
  status        text,
  reference     text,
  student_name  text,
  program_name  text,
  academic_year text,
  issued_at     timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    case when vt.revoked_at is not null or al.status = 'revoked'
         then 'revoked' else 'valid' end as status,
    al.reference,
    s.full_name as student_name,
    p.name      as program_name,
    al.academic_year,
    al.issued_at
  from public.verification_tokens vt
  join public.admission_letters al on al.id = vt.letter_id
  join public.students s           on s.id = al.student_id
  left join public.programs p      on p.id = al.program_id
  where vt.token_hash = encode(extensions.digest(upper(btrim(raw_reference)), 'sha256'), 'hex')
    -- A draft letter's token should not exist, but if one ever did it must not
    -- resolve: a draft has not been issued to anybody.
    and al.status <> 'draft'
    and (vt.expires_at is null or vt.expires_at > now())
  limit 1;
$$;

-- Anonymous execution is the entire point of this one.
revoke all on function public.verify_admission_letter(text) from public;
grant execute on function public.verify_admission_letter(text) to anon, authenticated;
